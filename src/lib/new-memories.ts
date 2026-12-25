import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { showMoment } from './moments';
import { supabase } from './supabase';

// How many memories your partner has added since you last opened Memories. Kept per device.

const SEEN = 'memories-seen';
let count = 0;
const listeners = new Set<() => void>();

function set(n: number) {
  if (n === count) return;
  if (n > count) showMoment({ kind: 'memory', text: n === 1 ? 'There’s a new memory to see!' : `${n} new memories to see!`, to: '/memories' });
  count = n;
  listeners.forEach((cb) => cb());
}

export async function countNewMemories(coupleId: string, userId: string) {
  const seen = await AsyncStorage.getItem(SEEN).catch(() => null);
  // The first time, everything already there counts as seen.
  if (!seen) return seeMemories();
  const { count: n, error } = await supabase
    .from('memories')
    .select('id', { count: 'exact', head: true })
    .eq('couple_id', coupleId)
    .neq('created_by', userId)
    .gt('created_at', seen);
  // If you opened Memories while this was counting, it's out of date.
  if (!error && (await AsyncStorage.getItem(SEEN).catch(() => null)) === seen) set(n ?? 0);
}

/** You've opened Memories. */
export async function seeMemories() {
  set(0);
  await AsyncStorage.setItem(SEEN, new Date().toISOString()).catch(() => {});
}

export function useNewMemoriesShown(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => count,
    () => 0,
  );
}

/** The same, counted again when the app comes to the front. For the tab bar. */
export function useNewMemories(coupleId: string | undefined, userId: string | undefined): number {
  useEffect(() => {
    if (!coupleId || !userId) return;
    countNewMemories(coupleId, userId);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && countNewMemories(coupleId, userId));
    return () => sub.remove();
  }, [coupleId, userId]);
  return useNewMemoriesShown();
}
