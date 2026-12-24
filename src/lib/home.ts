import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

import { addDays, clockLabel, parseISODate, shortDate, toISODate, today } from './dates';
import { supabase } from './supabase';
import type { Coupon, JarNote, Letter, Memory, Wish } from './types';

/* Arranging Home --------------------------------------------------------- */

export type HomeSection = 'waiting' | 'today' | 'us' | 'world' | 'coming' | 'lookback';

export const SECTIONS: { key: HomeSection; emoji: string; label: string }[] = [
  { key: 'waiting', emoji: '🎁', label: "Something's waiting" },
  { key: 'today', emoji: '☀️', label: 'Today' },
  { key: 'us', emoji: '💓', label: 'Moods, surprises, home safe' },
  { key: 'world', emoji: '🏡', label: 'Our little world' },
  { key: 'coming', emoji: '📅', label: 'Coming up' },
  { key: 'lookback', emoji: '🕰️', label: 'On this day' },
];

const DEFAULT_ORDER = SECTIONS.map((s) => s.key);
const LAYOUT_KEY = 'home-layout';

export type HomeLayout = { order: HomeSection[]; hidden: HomeSection[] };

/** Puts any section a newer version added (or an older one dropped) right, keeping your order. */
function tidy(l: Partial<HomeLayout> | null): HomeLayout {
  const known = new Set<string>(DEFAULT_ORDER);
  const order = (l?.order ?? []).filter((k) => known.has(k));
  for (const k of DEFAULT_ORDER) if (!order.includes(k)) order.splice(DEFAULT_ORDER.indexOf(k), 0, k);
  return { order, hidden: (l?.hidden ?? []).filter((k) => known.has(k)) };
}

/** The order of the cards on Home and which are hidden. Kept on this phone. */
export function useHomeLayout() {
  const [layout, setLayout] = useState<HomeLayout>(() => tidy(null));
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(LAYOUT_KEY)
      .then((v) => live && v && setLayout(tidy(JSON.parse(v))))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const save = useCallback((next: HomeLayout) => {
    const t = tidy(next);
    setLayout(t);
    AsyncStorage.setItem(LAYOUT_KEY, JSON.stringify(t)).catch(() => {});
  }, []);
  const move = useCallback(
    (key: HomeSection, by: -1 | 1) => {
      const order = [...layout.order];
      const i = order.indexOf(key);
      const j = i + by;
      if (i < 0 || j < 0 || j >= order.length) return;
      [order[i], order[j]] = [order[j], order[i]];
      save({ ...layout, order });
    },
    [layout, save],
  );
  const toggle = useCallback(
    (key: HomeSection) => save({ ...layout, hidden: layout.hidden.includes(key) ? layout.hidden.filter((k) => k !== key) : [...layout.hidden, key] }),
    [layout, save],
  );
  const reset = useCallback(() => save(tidy(null)), [save]);
  return { layout, move, toggle, reset };
}

/* Little times ----------------------------------------------------------- */

/** "just now", "20 min ago", "3 h ago", "yesterday at 9:14 PM", or a date. */
export function ago(iso: string, now = Date.now()): string {
  const at = new Date(iso);
  const mins = Math.floor((now - at.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const day = toISODate(at);
  if (day === toISODate(today())) return `${Math.floor(mins / 60)} h ago`;
  if (day === toISODate(addDays(today(), -1))) return `yesterday at ${clockLabel(iso)}`;
  return shortDate(day);
}

/* What your partner's been up to ----------------------------------------- */

export type Activity = { at: string; text: string };

/** The most recent thing on the list, or null. */
export function latestActivity(list: (Activity | null | undefined | false | '')[]): Activity | null {
  return list.reduce<Activity | null>((a, x) => (x && (!a || x.at > a.at) ? x : a), null);
}

/** When your partner last sent you a message (one that's been delivered). */
export async function loadLastMessageFrom(coupleId: string, partnerId: string): Promise<string | null> {
  const { data } = await supabase
    .from('messages')
    .select('created_at, deliver_at, delivered_at')
    .eq('couple_id', coupleId)
    .eq('sender_id', partnerId)
    .order('created_at', { ascending: false })
    .limit(5);
  const rows = (data ?? []) as { created_at: string; deliver_at?: string | null; delivered_at?: string | null }[];
  const sent = rows.find((r) => !r.deliver_at || r.delivered_at);
  return sent ? (sent.delivered_at ?? sent.created_at) : null;
}

/* On this day ------------------------------------------------------------ */

export type LookBack = { label: string; day: string; kind: 'memory' | 'photo'; path: string | null; caption: string; memory?: Memory };

function monthsAgo(n: number): Date | null {
  const d = today();
  const date = d.getDate();
  d.setMonth(d.getMonth() - n);
  // 31 March has no "a month ago": skip it rather than land on 3 March.
  return d.getDate() === date ? d : null;
}

/** The days to look back on, furthest first, so the oldest one with something wins. */
function lookBackDays(): { label: string; day: string }[] {
  const out: { label: string; day: string }[] = [];
  for (let years = 5; years >= 1; years--) {
    const d = monthsAgo(12 * years);
    if (d) out.push({ label: years === 1 ? 'A year ago today' : `${years} years ago today`, day: toISODate(d) });
  }
  const six = monthsAgo(6);
  if (six) out.push({ label: 'Six months ago today', day: toISODate(six) });
  const one = monthsAgo(1);
  if (one) out.push({ label: 'A month ago today', day: toISODate(one) });
  return out;
}

// Photos of the day only go back so far, so these are enough to check.
const PHOTO_LABELS = ['A year ago today', 'Six months ago today', 'A month ago today'];

let lookBackCache: { key: string; value: LookBack | null } | null = null;

/** A memory or photo of the day from a month, six months or a year (or more) ago today. Checked once a day. */
export async function loadLookBack(coupleId: string, userId: string): Promise<LookBack | null> {
  const key = `${coupleId}:${toISODate(today())}`;
  if (lookBackCache?.key === key) return lookBackCache.value;
  const days = lookBackDays();
  if (!days.length) return null;
  const [mems, ...photoDays] = await Promise.all([
    supabase.from('memories').select('*').eq('couple_id', coupleId).in('happened_on', days.map((d) => d.day)).order('created_at', { ascending: true }),
    ...days.filter((d) => PHOTO_LABELS.includes(d.label)).map((d) => supabase.rpc('get_daily_photos', { p_from: d.day, p_to: d.day })),
  ]);
  if (mems.error) return null;
  const memories = (mems.data ?? []) as Memory[];
  const photos = photoDays.flatMap((r) => (r.data ?? []) as { day: string; user_id: string; photo_path: string | null; caption: string | null }[]);
  let value: LookBack | null = null;
  for (const d of days) {
    const m = memories.find((x) => x.happened_on === d.day && x.photo_path) ?? memories.find((x) => x.happened_on === d.day);
    if (m) {
      value = { label: d.label, day: d.day, kind: 'memory', path: m.photo_path, caption: m.caption, memory: m };
      break;
    }
    const ps = photos.filter((p) => p.day === d.day && p.photo_path);
    const p = ps.find((x) => x.user_id !== userId) ?? ps[0];
    if (p) {
      value = { label: d.label, day: d.day, kind: 'photo', path: p.photo_path, caption: p.caption || (p.user_id === userId ? 'Your photo of the day' : 'Their photo of the day') };
      break;
    }
  }
  lookBackCache = { key, value };
  return value;
}

/* Something's waiting for you -------------------------------------------- */

/** look: how its card is drawn. status: a word or two on what it's waiting for. */
export type Waiting = { key: string; emoji: string; title: string; sub: string; status: string; look: 'letter' | 'coupon' | 'plain'; href: string };

const SEEN_KEY = 'home-waiting-seen';
const FRESH_DAYS = 14;

/** Unopened letters, new coupons and wishes, and coupons to make happen, newest first. */
export async function loadWaiting(coupleId: string, userId: string, partnerName: string): Promise<Waiting[]> {
  const since = addDays(today(), -FRESH_DAYS).toISOString();
  const [letters, coupons, wishes, jar] = await Promise.all([
    supabase.rpc('get_letters'),
    supabase.from('coupons').select('*').eq('couple_id', coupleId).order('created_at', { ascending: false }).limit(50),
    supabase.from('wishes').select('*').eq('couple_id', coupleId).neq('user_id', userId).gte('created_at', since).order('created_at', { ascending: false }).limit(10),
    // Missing until love-jar.sql has run: then there's nothing in it.
    supabase.rpc('get_jar'),
  ]);
  const out: (Waiting & { at: string })[] = [];
  const now = Date.now();
  for (const l of (letters.data ?? []) as Letter[]) {
    if (l.from_user === userId || l.opened_at) continue;
    if (l.unlock_at && new Date(l.unlock_at).getTime() > now) continue;
    out.push({
      key: `letter:${l.id}`,
      at: l.unlock_at ?? l.created_at,
      emoji: l.unlock_at ? '⏳' : '💌',
      title: l.occasion,
      sub: l.unlock_at ? `A time capsule from ${partnerName}, now unlocked` : `A letter from ${partnerName}`,
      status: 'Open it',
      look: 'letter',
      href: '/letters',
    });
  }
  for (const x of (coupons.data ?? []) as Coupon[]) {
    if (x.from_user !== userId && !x.redeemed_at && x.created_at >= since)
      out.push({ key: `coupon:${x.id}`, at: x.created_at, emoji: x.emoji || '🎟️', title: 'A love coupon', sub: x.surprise ? 'A surprise, just for you' : `A little something from ${partnerName}`, status: 'Open it', look: 'coupon', href: '/coupons' });
    if (x.from_user === userId && x.redeemed_at && !x.done_at)
      out.push({ key: `redeemed:${x.id}`, at: x.redeemed_at, emoji: x.emoji || '🎟️', title: x.title, sub: `${partnerName} cashed in this coupon`, status: 'Make it happen', look: 'plain', href: '/coupons' });
  }
  for (const w of (wishes.data ?? []) as Wish[]) {
    if (w.received_on) continue;
    out.push({ key: `wish:${w.id}`, at: w.created_at, emoji: w.emoji || '🎁', title: w.title, sub: `New on ${partnerName}'s wishlist`, status: 'Take a look', look: 'plain', href: '/wishlist?who=partner' });
  }
  const folded = ((jar.data ?? []) as JarNote[]).filter((n) => n.from_user !== userId && !n.opened_at);
  if (folded.length)
    out.push({
      key: `jar:${folded[0].id}`,
      at: folded[0].created_at,
      emoji: '🫙',
      title: folded.length === 1 ? 'A note in your Love Jar' : `${folded.length} notes in your Love Jar`,
      sub: `Dropped in by ${partnerName}`,
      status: 'Pull one out',
      look: 'plain',
      href: '/love-jar',
    });
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** The waiting things you've already looked at or put away. Kept on this phone. */
export function useSeen() {
  const [seen, setSeen] = useState<Set<string> | null>(null);
  useEffect(() => {
    AsyncStorage.getItem(SEEN_KEY)
      .then((v) => setSeen(new Set(v ? (JSON.parse(v) as string[]) : [])))
      .catch(() => setSeen(new Set()));
  }, []);
  const mark = useCallback((key: string) => {
    setSeen((s) => {
      const next = new Set(s ?? []);
      next.add(key);
      AsyncStorage.setItem(SEEN_KEY, JSON.stringify([...next].slice(-300))).catch(() => {});
      return next;
    });
  }, []);
  return { seen, mark };
}

/** A letter stays until it's opened, so only the rest can be put away. */
export const canDismiss = (w: Waiting) => !w.key.startsWith('letter:');

/** "in 23 days" for a day ahead. */
export function inDays(iso: string): string {
  const n = Math.round((parseISODate(iso).getTime() - today().getTime()) / 86400000);
  if (n <= 0) return 'today';
  if (n === 1) return 'tomorrow';
  return `in ${n} days`;
}
