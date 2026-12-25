import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { TALK, type Level } from '@/content/games';
import { hashRank } from './games';
import { friendlyError, supabase } from './supabase';

/**
 * A talk deck you play together. Both phones show the same card: whoever draws, skips or says you've both
 * answered moves it on for the two of you. The database keeps the card on the table (talk_table), the ones
 * you've answered (talk_talked) and each person's favourites (talk_favourites). Until love-notes.sql has run,
 * the deck works on this phone only.
 */

/** A short fingerprint of a card, so the words themselves never go into the database until you send one to the chat. */
export const cardKey = (text: string) => hashRank('talk', text).toString(36);

export type TableAction = 'draw' | 'skip' | 'answered' | 'shuffle' | 'pick';

export type Table = {
  card_key: string | null;
  seed: number;
  /** Cards put at the back of the deck, the first one skipped first. */
  back_keys: string[];
  turn: number;
  last_action: TableAction | null;
  last_by: string | null;
};

const COLUMNS = 'card_key, seed, back_keys, turn, last_action, last_by';
const soloKey = (level: Level) => `talk-table:${level}`;
/** Cards this phone showed before decks were shared. They go to the back, so new ones come first. */
const seenKey = (level: Level) => `talk-seen:${level}`;

const missing = (error: { code?: string } | null) => error?.code === 'PGRST205' || error?.code === '42P01';

/** The card that comes next: a fresh one, then the skipped ones in the order you skipped them. Null when the deck is done. */
export function nextCard(level: Level, t: Pick<Table, 'seed' | 'back_keys'>, answered: Set<string>, not?: string | null): string | null {
  const back = new Set(t.back_keys);
  const keys = TALK[level].map(cardKey).filter((k) => !answered.has(k) && k !== not);
  const fresh = keys.filter((k) => !back.has(k)).sort((a, b) => hashRank(String(t.seed), a) - hashRank(String(t.seed), b));
  if (fresh.length) return fresh[0];
  const left = new Set(keys);
  return t.back_keys.find((k) => left.has(k)) ?? null;
}

export type Answered = { card_key: string; created_at: string };
export type Favourite = { card_key: string; user_id: string };

export function useTalkTable(coupleId: string | undefined, userId: string | undefined, level: Level, on: boolean) {
  const [table, setTable] = useState<Table | null>(null);
  const [answered, setAnswered] = useState<Answered[]>([]);
  const [favourites, setFavourites] = useState<Favourite[]>([]);
  // Whether the deck is shared. False until love-notes.sql has run.
  const [shared, setShared] = useState(true);
  const [error, setError] = useState('');
  // Your partner has this deck open right now.
  const [partnerHere, setPartnerHere] = useState(false);
  const busy = useRef(false);
  const answeredKeys = useMemo(() => new Set(answered.map((a) => a.card_key)), [answered]);

  const load = useCallback(async () => {
    if (!coupleId || !userId || !on) return;
    const [t, done, favs] = await Promise.all([
      supabase.from('talk_table').select(COLUMNS).eq('couple_id', coupleId).eq('level', level).maybeSingle(),
      supabase.from('talk_talked').select('card_key, created_at').eq('couple_id', coupleId).eq('level', level).order('created_at', { ascending: false }),
      supabase.from('talk_favourites').select('card_key, user_id').eq('couple_id', coupleId).eq('level', level),
    ]);
    const marks = (done.data ?? []) as Answered[];
    if (!done.error) setAnswered(marks);
    if (!favs.error) setFavourites((favs.data ?? []) as Favourite[]);
    if (t.error && !missing(t.error)) {
      setError(friendlyError(t.error));
      return;
    }
    setError('');
    const keys = new Set(marks.map((m) => m.card_key));
    const solo = !!t.error;
    setShared(!solo);
    let now = t.data as Table | null;
    if (solo) {
      const raw = await AsyncStorage.getItem(soloKey(level)).catch(() => null);
      now = raw ? (JSON.parse(raw) as Table) : null;
    }
    // A card is on the table unless it's the very first time, or it's since been marked as answered in the chat.
    if (now?.card_key && !keys.has(now.card_key)) return setTable(now);
    let back = now?.back_keys ?? [];
    if (!now) {
      const seen = await AsyncStorage.getItem(seenKey(level)).catch(() => null);
      if (seen) back = (JSON.parse(seen) as string[]).slice(0, 300);
    }
    const seed = now?.seed ?? Math.floor(Math.random() * 1e6);
    const first: Table = { card_key: nextCard(level, { seed, back_keys: back }, keys), seed, back_keys: back, turn: (now?.turn ?? 0) + 1, last_action: 'draw', last_by: userId };
    // The deck is finished: leave the table as it is.
    if (now && !first.card_key) return setTable({ ...now, card_key: null });
    if (solo) {
      AsyncStorage.setItem(soloKey(level), JSON.stringify(first)).catch(() => {});
      return setTable(first);
    }
    if (now) await supabase.from('talk_table').update({ ...first, updated_at: new Date().toISOString() }).eq('couple_id', coupleId).eq('level', level).eq('turn', now.turn);
    else await supabase.from('talk_table').upsert({ couple_id: coupleId, level, ...first }, { onConflict: 'couple_id,level', ignoreDuplicates: true });
    // Both of you may have opened the deck at once, so show what the table says rather than what this phone dealt.
    const { data } = await supabase.from('talk_table').select(COLUMNS).eq('couple_id', coupleId).eq('level', level).maybeSingle();
    setTable((data as Table | null) ?? first);
  }, [coupleId, userId, level, on]);

  useEffect(() => {
    if (!coupleId || !userId || !on) return;
    const first = setTimeout(load, 0);
    // The filter is only the couple, so changes to your other decks load this one again too, which is harmless.
    const filter = `couple_id=eq.${coupleId}`;
    const channel = supabase
      .channel(`talk:${coupleId}:${level}`, { config: { presence: { key: userId } } })
      .on('presence', { event: 'sync' }, () => setPartnerHere(Object.keys(channel.presenceState()).some((k) => k !== userId)))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'talk_table', filter }, (payload) => {
        const row = payload.new as (Table & { level?: string }) | undefined;
        if (row?.level === level) setTable((prev) => (prev && prev.turn > row.turn ? prev : row));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'talk_talked', filter }, () => load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'talk_favourites', filter }, () => load())
      .subscribe((status) => {
        if (status === 'SUBSCRIBED' && AppState.currentState === 'active') channel.track({ at: Date.now() });
      });
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return void channel.untrack();
      channel.track({ at: Date.now() });
      load();
    });
    return () => {
      clearTimeout(first);
      sub.remove();
      supabase.removeChannel(channel);
    };
  }, [coupleId, userId, level, on, load]);

  /** Puts a new state on the table for both of you, unless your partner got there first. */
  const put = useCallback(
    async (next: Omit<Table, 'turn' | 'last_by'>) => {
      if (!coupleId || !userId || !table) return;
      const row: Table = { ...next, back_keys: next.back_keys.slice(-300), turn: table.turn + 1, last_by: userId };
      const before = table;
      setTable(row);
      if (!shared) {
        AsyncStorage.setItem(soloKey(level), JSON.stringify(row)).catch(() => {});
        return;
      }
      const { data, error: err } = await supabase
        .from('talk_table')
        .update({ ...row, updated_at: new Date().toISOString() })
        .eq('couple_id', coupleId)
        .eq('level', level)
        .eq('turn', before.turn)
        .select('turn');
      if (err) {
        setTable(before);
        setError(friendlyError(err));
      } else if (!data?.length) await load();
    },
    [coupleId, userId, table, shared, level, load],
  );

  /** Runs one change at a time, so a double tap can't move two cards on. */
  const once = useCallback(async (work: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    setError('');
    try {
      await work();
    } catch (e) {
      setError(friendlyError(e));
    }
    busy.current = false;
  }, []);

  /** Marks a card answered for both of you, or puts it back in the deck. */
  const mark = useCallback(
    async (key: string, yes: boolean) => {
      if (!coupleId) return;
      setAnswered((prev) => (yes ? [{ card_key: key, created_at: new Date().toISOString() }, ...prev.filter((a) => a.card_key !== key)] : prev.filter((a) => a.card_key !== key)));
      const { error: err } = yes
        ? await supabase.from('talk_talked').upsert({ couple_id: coupleId, level, card_key: key }, { onConflict: 'couple_id,level,card_key', ignoreDuplicates: true })
        : await supabase.from('talk_talked').delete().eq('couple_id', coupleId).eq('level', level).eq('card_key', key);
      if (err) {
        await load();
        throw err;
      }
    },
    [coupleId, level, load],
  );

  const bothAnswered = () =>
    once(async () => {
      const key = table?.card_key;
      if (!key || !table) return;
      await mark(key, true);
      const done = new Set([...answeredKeys, key]);
      await put({ ...table, card_key: nextCard(level, table, done), last_action: 'answered' });
    });

  /** To the back of the deck, no harm done. It comes round again after the others. */
  const skip = () =>
    once(async () => {
      const key = table?.card_key;
      if (!key || !table) return;
      const back_keys = [...table.back_keys.filter((k) => k !== key), key];
      const next = nextCard(level, { seed: table.seed, back_keys }, answeredKeys, key);
      if (!next) return setError('That’s the last card left in this deck.');
      await put({ ...table, back_keys, card_key: next, last_action: 'skip' });
    });

  /** Mixes the cards you haven't answered, skipped ones included, and draws from the top. */
  const shuffle = () =>
    once(async () => {
      if (!table) return;
      const seed = Math.floor(Math.random() * 1e6);
      await put({ seed, back_keys: [], card_key: nextCard(level, { seed, back_keys: [] }, answeredKeys, table.card_key) ?? table.card_key, last_action: 'shuffle' });
    });

  /** Puts a card you've had before back on the table, for both of you. */
  const pick = (key: string) =>
    once(async () => {
      if (!table) return;
      if (answeredKeys.has(key)) await mark(key, false);
      await put({ ...table, card_key: key, last_action: 'pick' });
    });

  const startAgain = () =>
    once(async () => {
      if (!coupleId || !table) return;
      const { error: err } = await supabase.from('talk_talked').delete().eq('couple_id', coupleId).eq('level', level);
      if (err) throw err;
      setAnswered([]);
      const seed = Math.floor(Math.random() * 1e6);
      await put({ seed, back_keys: [], card_key: nextCard(level, { seed, back_keys: [] }, new Set()), last_action: 'shuffle' });
    });

  const favourite = async (key: string) => {
    if (!coupleId || !userId) return;
    const had = favourites.some((f) => f.card_key === key && f.user_id === userId);
    setFavourites((prev) => (had ? prev.filter((f) => !(f.card_key === key && f.user_id === userId)) : [...prev, { card_key: key, user_id: userId }]));
    const { error: err } = had
      ? await supabase.from('talk_favourites').delete().eq('couple_id', coupleId).eq('user_id', userId).eq('level', level).eq('card_key', key)
      : await supabase.from('talk_favourites').insert({ couple_id: coupleId, level, card_key: key });
    if (err && err.code !== '23505') {
      setError(friendlyError(err));
      load();
    }
  };

  return { table, answered, answeredKeys, favourites, shared, partnerHere, error, bothAnswered, skip, shuffle, pick, startAgain, favourite, mark };
}

/** How far you are in each deck, for the cards on Together. Loaded each time it's asked for. */
export async function deckProgress(coupleId: string): Promise<Record<Level, { answered: number; favourites: number }>> {
  const out: Record<Level, { answered: number; favourites: number }> = {
    light: { answered: 0, favourites: 0 },
    deep: { answered: 0, favourites: 0 },
    flirty: { answered: 0, favourites: 0 },
    erotic: { answered: 0, favourites: 0 },
  };
  const [done, favs] = await Promise.all([
    supabase.from('talk_talked').select('level, card_key').eq('couple_id', coupleId).limit(1000),
    supabase.from('talk_favourites').select('level, card_key').eq('couple_id', coupleId).limit(1000),
  ]);
  const count = (rows: { level: Level; card_key: string }[], as: 'answered' | 'favourites') => {
    for (const l of Object.keys(out) as Level[]) {
      // Only cards still in the deck, and a favourite you share counts once.
      const deck = new Set(TALK[l].map(cardKey));
      out[l][as] = new Set(rows.filter((r) => r.level === l && deck.has(r.card_key)).map((r) => r.card_key)).size;
    }
  };
  if (!done.error) count((done.data ?? []) as { level: Level; card_key: string }[], 'answered');
  if (!favs.error) count((favs.data ?? []) as { level: Level; card_key: string }[], 'favourites');
  return out;
}
