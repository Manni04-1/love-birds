import { useCallback, useEffect, useState } from 'react';

import { addDays, parseISODate, toISODate, today } from './dates';
import { supabase } from './supabase';

/** The dailies that can become IOUs. */
export type IouKind = 'question' | 'checkin' | 'photo' | 'mood';

export const IOU_KINDS: { kind: IouKind; emoji: string; label: string; short: string }[] = [
  { kind: 'question', emoji: '💬', label: 'Daily question', short: 'question' },
  { kind: 'checkin', emoji: '🌹', label: 'Rose, thorn and bud', short: 'rose, thorn and bud' },
  { kind: 'photo', emoji: '📸', label: 'Photo of the day', short: 'photo' },
  { kind: 'mood', emoji: '🫶', label: 'Mood', short: 'mood' },
];

export const kindInfo = (k: IouKind) => IOU_KINDS.find((x) => x.kind === k) ?? IOU_KINDS[0];

export type Slip = {
  day: string;
  kind: IouKind;
  /** Set when your partner bundled this slip into a forfeit that hasn't happened yet. */
  forfeit: { id: string; title: string; emoji: string | null } | null;
};

export type Jar = { owed: Slip[]; passed: string[]; passes_left: number };

export type Ious = {
  active: boolean;
  since: string | null;
  kinds: IouKind[];
  me_on: boolean;
  partner_on: boolean;
  me: Jar | null;
  partner: Jar | null;
};

const OFF: Ious = { active: false, since: null, kinds: [], me_on: false, partner_on: false, me: null, partner: null };

const todayISO = () => toISODate(today());

/** "Tuesday's", or "Mon 23 Nov's" for older days. */
export function dayName(iso: string): string {
  const d = parseISODate(iso);
  const diff = Math.round((today().getTime() - d.getTime()) / 86_400_000);
  if (diff === 1) return "Yesterday's";
  return `${d.toLocaleDateString('en-GB', diff < 7 ? { weekday: 'long' } : { weekday: 'short', day: 'numeric', month: 'short' })}'s`;
}

/** How many days are left to pay a slip back, counting today. */
export function daysLeft(iso: string): number {
  const last = addDays(parseISODate(iso), 7);
  return Math.max(0, Math.round((last.getTime() - today().getTime()) / 86_400_000) + 1);
}

/**
 * How guilty an animal looks: 0 fine, 1 sheepish (1-2 owed), 2 dunce cap (3-4), 3 sent to the corner (5+).
 */
export function guiltLevel(owed: number): 0 | 1 | 2 | 3 {
  if (owed <= 0) return 0;
  if (owed <= 2) return 1;
  if (owed <= 4) return 2;
  return 3;
}

/** Both jars. Reloads when either of you pays back, forgives or picks a forfeit. Quietly off until iou.sql has run. */
export function useIous(coupleId: string | undefined) {
  const [ious, setIous] = useState<Ious>(OFF);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    if (!coupleId) return;
    const { data, error } = await supabase.rpc('get_ious', { p_today: todayISO() });
    setIous(error || !data ? OFF : { ...OFF, ...(data as Partial<Ious>) });
    setLoaded(true);
  }, [coupleId]);

  useEffect(() => {
    if (!coupleId) return;
    // Home, Chat and Settings each keep their own copy open at once, so each needs its own channel name.
    const channel = supabase
      .channel(`iou:${coupleId}:${Math.random().toString(36).slice(2, 10)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'iou_clears', filter: `couple_id=eq.${coupleId}` }, () => load())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [coupleId, load]);

  return { ious, loaded, reload: load };
}

export type PayData =
  | { kind: 'question'; question_id: number; body: string }
  | { kind: 'checkin'; rose: string; thorn: string; bud: string }
  | { kind: 'photo'; path: string; caption: string }
  | { kind: 'mood'; emoji: string; word: string };

/** Pays a slip back by doing that day's daily now. */
export async function payIou(day: string, data: PayData) {
  const { kind, ...rest } = data;
  const { error } = await supabase.rpc('pay_iou', { p_day: day, p_kind: kind, p_today: todayISO(), p_data: rest });
  if (error) throw error;
}

/** Forgives some of your partner's slips, or all of them. */
export async function forgiveIous(slips: Slip[] | 'all') {
  const { error } = await supabase.rpc('forgive_ious', {
    p_days: slips === 'all' ? null : slips.map((s) => s.day),
    p_kinds: slips === 'all' ? null : slips.map((s) => s.kind),
    p_today: todayISO(),
  });
  if (error) throw error;
}

/** Picks a forfeit for 3 or more of your partner's slips. It lands in your coupon wallet. */
export async function giveForfeit(slips: Slip[], title: string, emoji: string) {
  const { error } = await supabase.rpc('give_forfeit', {
    p_days: slips.map((s) => s.day),
    p_kinds: slips.map((s) => s.kind),
    p_title: title,
    p_emoji: emoji,
    p_today: todayISO(),
  });
  if (error) throw error;
}

/** Switches IOUs on (counting from tomorrow) or off for you. */
export async function setIou(on: boolean) {
  const { error } = await supabase.rpc('set_iou', { p_on: on, p_from: on ? toISODate(addDays(today(), 1)) : null });
  if (error) throw error;
}

export async function setIouKinds(kinds: IouKind[]) {
  const { error } = await supabase.rpc('set_iou_kinds', { p_kinds: kinds });
  if (error) throw error;
}
