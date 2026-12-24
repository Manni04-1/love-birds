import { Platform } from 'react-native';

/** Love Birds open in a browser on a computer, rather than the app on a phone. */
export const onComputer = Platform.OS === 'web';

/** What to call the thing you're holding (or sitting at). */
export const deviceWord = onComputer ? 'computer' : 'phone';

/** Props that make a right-click do what holding does on a phone. Nothing on phones. */
export function rightClick(fn: (() => void) | undefined): object {
  if (!onComputer || !fn) return {};
  return {
    onContextMenu: (e: { preventDefault: () => void; stopPropagation: () => void }) => {
      e.preventDefault();
      e.stopPropagation();
      fn();
    },
  };
}

/** Keeps a switch's knob the same colour when it's on. Browsers colour it separately. */
export function switchKnob(color: string): object {
  return onComputer ? { activeThumbColor: color } : {};
}
