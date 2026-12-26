import { useEffect } from 'react';

/**
 * Little moments the animals react to: one of them pops up from the bottom of the screen for a second or two.
 * Anything in the app can call showMoment; the host (src/components/critter-moment.tsx) sits above every screen.
 */
export type MomentKind = 'note' | 'win' | 'milestone' | 'memory' | 'skip';

export type Moment = {
  kind: MomentKind;
  /** What the animal says. Short: it's gone in a couple of seconds. */
  text: string;
  /** Where a tap goes, if anywhere. */
  to?: '/chat' | '/memories' | '/our-story';
  /** Which animal says it, when it isn't the usual one. The other peeks out beside it, embarrassed. */
  by?: 'panda' | 'kangaroo';
  key: number;
};

let current: Moment | null = null;
let count = 0;
const listeners = new Set<() => void>();

export function showMoment(m: Omit<Moment, 'key'>) {
  current = { ...m, key: ++count };
  listeners.forEach((cb) => cb());
}

export const moments = {
  subscribe(cb: () => void) {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  },
  get: () => current,
};

/** Cheers once when a round you've just played turns out to be a win. `key` is the round, or null when you haven't played one yet. */
export function useWinMoment(key: string | null, won: boolean, text: string) {
  useEffect(() => {
    if (key && won) showMoment({ kind: 'win', text });
  }, [key, won, text]);
}
