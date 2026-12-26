import type { Scheme } from './scheme';

/**
 * The switch between light and dark: an eclipse in the sun and moon switch, then daylight spreading
 * from it over the whole app (or drawing back into it at night). SkySwitch starts one, and
 * DaybreakHost (src/components/daybreak.tsx), which sits above every screen, plays it.
 */
export type Daybreak = {
  to: Scheme;
  /** Which switch started it. */
  by: string;
  /** Where the switch is in the window, so a copy of it can carry on above the light. */
  x: number;
  y: number;
  height: number;
  icon: number;
  /** How far along the eclipse already is, if you dragged it: 0 is night, 1 is day. */
  from: number;
  key: number;
};

let current: Daybreak | null = null;
let count = 0;
/** The switch whose copy is on screen. */
let shown: string | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((cb) => cb());

export const daybreaks = {
  subscribe(cb: () => void) {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  },
  get: () => current,
  start(d: Omit<Daybreak, 'key'>) {
    if (current) return;
    current = { ...d, key: ++count };
    tell();
  },
  /** The copy is up, so the real switch can hide. */
  show(d: Daybreak) {
    shown = d.by;
    tell();
  },
  shownFor: (id: string) => shown === id,
  done(key: number) {
    if (current?.key !== key) return;
    current = null;
    shown = null;
    tell();
  },
};
