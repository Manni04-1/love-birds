import type { RealtimeChannel } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { heartbeat } from './daily';
import { BURSTS } from './emoji';
import { supabase } from './supabase';

/** Where your partner's thumb is on a thumb kiss: x and y from 0 to 1 across their screen. */
export type ThumbTouch = { open: boolean; down: boolean; x: number; y: number };

type Room = {
  /** Your partner has Love Birds open right now. */
  partnerOnline: boolean;
  /** Your partner is typing a message. */
  partnerTyping: boolean;
  /** Tell your partner you're typing. Safe to call on every key press. */
  typing: () => void;
  /** Tell your partner you've stopped (for example, you sent the message). */
  stopTyping: () => void;
  /** Float hearts up both screens, or one of the chat reactions instead of hearts. */
  sendHearts: (emoji?: string) => void;
  /** Goes up by one each time hearts should float on this screen. */
  hearts: number;
  /** What floats with the latest burst: a reaction emoji, or null for hearts. */
  heartsEmoji: string | null;
  /** Float hearts (or an emoji) up this screen only. */
  floatHere: (emoji?: string) => void;
  /** Your partner has thumb kiss open and is waiting for you. */
  partnerThumb: boolean;
  /** Tell your partner where your thumb is on a thumb kiss. */
  sendThumb: (t: ThumbTouch) => void;
  /** Hear where your partner's thumb is. Returns a function that stops listening. */
  listenThumb: (cb: (t: ThumbTouch) => void) => () => void;
};

/** The chat reactions. Each one floats up both screens when you pick it. */
export const REACTIONS = ['❤️', '😂', '😍', '🥺', '😮', '🔥', '👍'];

/** Hearts float as heart shapes; any other reaction, or an emoji sent on its own, floats as itself. */
function floatEmoji(emoji: unknown): string | null {
  return typeof emoji === 'string' && emoji !== '❤️' && (REACTIONS.includes(emoji) || BURSTS.includes(emoji)) ? emoji : null;
}

const unit = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.5);

/** How long your partner counts as waiting on a thumb kiss after the last word from their phone. */
const THUMB_QUIET = 7000;

const RoomContext = createContext<Room>({
  partnerOnline: false,
  partnerTyping: false,
  typing: () => {},
  stopTyping: () => {},
  sendHearts: () => {},
  hearts: 0,
  heartsEmoji: null,
  floatHere: () => {},
  partnerThumb: false,
  sendThumb: () => {},
  listenThumb: () => () => {},
});

/**
 * A live connection between your two phones while the app is open: whether your
 * partner is here, whether they're typing, and hearts you send each other.
 * Nothing here is saved.
 */
export function RoomProvider({ coupleId, userId, children }: { coupleId: string | undefined; userId: string | undefined; children: ReactNode }) {
  const [partnerOnline, setPartnerOnline] = useState(false);
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [hearts, setHearts] = useState(0);
  const [heartsEmoji, setHeartsEmoji] = useState<string | null>(null);
  const channel = useRef<RealtimeChannel | null>(null);
  const lastTyping = useRef(0);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [partnerThumb, setPartnerThumb] = useState(false);
  const thumbTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const thumbListeners = useRef(new Set<(t: ThumbTouch) => void>());

  useEffect(() => {
    if (!coupleId || !userId) return;
    const ch = supabase.channel(`room:${coupleId}`, { config: { presence: { key: userId }, broadcast: { self: false } } });
    channel.current = ch;
    const clearThumb = () => {
      if (thumbTimer.current) clearTimeout(thumbTimer.current);
      thumbTimer.current = null;
      setPartnerThumb(false);
    };
    const clearTyping = () => {
      if (typingTimer.current) clearTimeout(typingTimer.current);
      typingTimer.current = null;
      setPartnerTyping(false);
    };
    ch.on('presence', { event: 'sync' }, () => {
      const here = Object.keys(ch.presenceState()).some((k) => k !== userId);
      setPartnerOnline(here);
      if (!here) {
        clearTyping();
        clearThumb();
      }
    })
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        if (payload?.from === userId) return;
        if (!payload?.on) return clearTyping();
        setPartnerTyping(true);
        if (typingTimer.current) clearTimeout(typingTimer.current);
        typingTimer.current = setTimeout(() => setPartnerTyping(false), 4500);
      })
      .on('broadcast', { event: 'hearts' }, ({ payload }) => {
        if (payload?.from === userId) return;
        setHeartsEmoji(floatEmoji(payload?.emoji));
        setHearts((n) => n + 1);
        heartbeat();
      })
      .on('broadcast', { event: 'thumb' }, ({ payload }) => {
        if (!payload || payload.from === userId) return;
        const t: ThumbTouch = { open: !!payload.open, down: !!payload.down && !!payload.open, x: unit(payload.x), y: unit(payload.y) };
        thumbListeners.current.forEach((cb) => cb(t));
        if (!t.open) return clearThumb();
        setPartnerThumb(true);
        if (thumbTimer.current) clearTimeout(thumbTimer.current);
        thumbTimer.current = setTimeout(clearThumb, THUMB_QUIET);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED' && AppState.currentState === 'active') ch.track({ at: Date.now() });
      });
    // Only "here" while the app is on screen.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') ch.track({ at: Date.now() });
      else ch.untrack();
    });
    return () => {
      sub.remove();
      clearTyping();
      clearThumb();
      channel.current = null;
      supabase.removeChannel(ch);
    };
  }, [coupleId, userId]);

  const typing = useCallback(() => {
    const now = Date.now();
    if (now - lastTyping.current < 2500) return;
    lastTyping.current = now;
    channel.current?.send({ type: 'broadcast', event: 'typing', payload: { from: userId, on: true } });
  }, [userId]);

  const stopTyping = useCallback(() => {
    lastTyping.current = 0;
    channel.current?.send({ type: 'broadcast', event: 'typing', payload: { from: userId, on: false } });
  }, [userId]);

  const sendHearts = useCallback(
    (emoji?: string) => {
      setHeartsEmoji(floatEmoji(emoji));
      setHearts((n) => n + 1);
      channel.current?.send({ type: 'broadcast', event: 'hearts', payload: { from: userId, emoji: emoji ?? '❤️' } });
    },
    [userId],
  );

  const floatHere = useCallback((emoji?: string) => {
    setHeartsEmoji(floatEmoji(emoji));
    setHearts((n) => n + 1);
  }, []);

  const sendThumb = useCallback(
    (t: ThumbTouch) => {
      channel.current?.send({ type: 'broadcast', event: 'thumb', payload: { from: userId, ...t } });
    },
    [userId],
  );

  const listenThumb = useCallback((cb: (t: ThumbTouch) => void) => {
    const set = thumbListeners.current;
    set.add(cb);
    return () => {
      set.delete(cb);
    };
  }, []);

  const value = useMemo(
    () => ({ partnerOnline, partnerTyping, typing, stopTyping, sendHearts, hearts, heartsEmoji, floatHere, partnerThumb, sendThumb, listenThumb }),
    [partnerOnline, partnerTyping, typing, stopTyping, sendHearts, hearts, heartsEmoji, floatHere, partnerThumb, sendThumb, listenThumb],
  );
  return <RoomContext.Provider value={value}>{children}</RoomContext.Provider>;
}

export function useRoom(): Room {
  return useContext(RoomContext);
}
