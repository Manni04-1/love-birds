import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import { showMoment } from './moments';
import { isChatOpen } from './notifications';
import { supabase } from './supabase';

let shared = 0;
let counted = false;
const listeners = new Set<() => void>();

/** The count the tab bar already keeps, for anywhere else that shows it, without a second live connection. */
export function useUnreadShown(): number {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => shared,
    () => 0,
  );
}

/** How many of your partner's messages you haven't read yet, or null until they've been counted. Updates live. */
export function useUnreadCount(coupleId: string | undefined, userId: string | undefined): number | null {
  const [count, setCount] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!coupleId || !userId) return;
    const { count: n, error } = await supabase
      .from('messages')
      .select('id', { count: 'exact', head: true })
      .eq('couple_id', coupleId)
      .neq('sender_id', userId)
      .is('read_at', null)
      .is('unsent_at', null);
    // Offline, the last count stands.
    if (error) return;
    setCount(n ?? 0);
    // A love note that arrives while you're elsewhere in the app gets a cheer. Ones from before you opened it don't.
    if (counted && (n ?? 0) > shared && !isChatOpen() && AppState.currentState === 'active') showMoment({ kind: 'note', text: 'A love note just arrived 💌', to: '/chat' });
    counted = true;
    shared = n ?? 0;
    listeners.forEach((cb) => cb());
  }, [coupleId, userId]);

  useEffect(() => {
    if (!coupleId || !userId) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    // Several changes often arrive together (a message, then it being read), so count once they settle.
    const soon = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(load, 400);
    };
    soon();
    const channel = supabase
      .channel(`unread:${coupleId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `couple_id=eq.${coupleId}` }, soon)
      .subscribe();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && soon());
    return () => {
      if (timer) clearTimeout(timer);
      sub.remove();
      supabase.removeChannel(channel);
    };
  }, [coupleId, userId, load]);

  return count;
}
