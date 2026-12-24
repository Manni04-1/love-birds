import { useSyncExternalStore } from 'react';
import { useWindowDimensions } from 'react-native';

import { onComputer } from './device';

/** Narrower than this, a computer window works like a phone, with the menu along the bottom. */
export const NARROW = 820;
/** Narrower than this, the side menu shows icons only, to leave the room to the screen. */
export const FULL_MENU = 1160;
/** The widest a tab's contents get, so nothing stretches across a very big monitor. */
export const PAGE = 1320;

const FOLDED = 'pc.menu-folded';
const listeners = new Set<() => void>();
let folded = false;
try {
  folded = onComputer && localStorage.getItem(FOLDED) === '1';
} catch {
  // Storage can be switched off in a browser. The menu just starts open.
}

/** Whether you've folded the side menu down to its icons. Kept on this computer. */
export function useMenuFolded(): boolean {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => folded,
    () => false,
  );
}

export function foldMenu(on: boolean) {
  folded = on;
  try {
    localStorage.setItem(FOLDED, on ? '1' : '0');
  } catch {
    // Folds for now, just not remembered.
  }
  listeners.forEach((cb) => cb());
}

export const menuWidth = (window: number, isFolded = false) => (window < NARROW ? 0 : window < FULL_MENU || isFolded ? 72 : 216);

/**
 * How much room a screen has. `wide` is true only on a computer with space for things side by side;
 * phones and small windows keep the one-column layout.
 */
export function useDesk(): { wide: boolean; room: number } {
  const { width } = useWindowDimensions();
  const isFolded = useMenuFolded();
  const room = onComputer ? width - menuWidth(width, isFolded) : width;
  return { wide: onComputer && room >= 880, room };
}

/** Keeps a wide screen's contents in the middle of the window. */
export const pageWidth = { width: '100%', maxWidth: PAGE, alignSelf: 'center' } as const;
