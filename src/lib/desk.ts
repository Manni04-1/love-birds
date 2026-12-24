import { useWindowDimensions } from 'react-native';

import { onComputer } from './device';

/** Narrower than this, a computer window works like a phone, with the menu along the bottom. */
export const NARROW = 820;
/** Narrower than this, the side menu shows icons only, to leave the room to the screen. */
export const FULL_MENU = 1160;
/** The widest a tab's contents get, so nothing stretches across a very big monitor. */
export const PAGE = 1320;

export const menuWidth = (window: number) => (window < NARROW ? 0 : window < FULL_MENU ? 76 : 232);

/**
 * How much room a screen has. `wide` is true only on a computer with space for things side by side;
 * phones and small windows keep the one-column layout.
 */
export function useDesk(): { wide: boolean; room: number } {
  const { width } = useWindowDimensions();
  const room = onComputer ? width - menuWidth(width) : width;
  return { wide: onComputer && room >= 880, room };
}

/** Keeps a wide screen's contents in the middle of the window. */
export const pageWidth = { width: '100%', maxWidth: PAGE, alignSelf: 'center' } as const;
