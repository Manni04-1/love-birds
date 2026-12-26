import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { Appearance, useColorScheme as usePhoneScheme } from 'react-native';

import { onComputer } from './device';

/**
 * Light or dark, for the whole app. It follows the phone until you pick one with the sun and moon
 * switch, and the choice is kept on this phone (or computer) only.
 *
 * Use useColorScheme from here, never react-native's, or a screen won't follow the switch.
 */
export type Scheme = 'light' | 'dark';
export type SchemeChoice = Scheme | 'auto';

const KEY = 'light-or-dark';
let choice: SchemeChoice = 'auto';
let loaded = false;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((cb) => cb());
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

/** Date pickers, the keyboard and the status bar belong to the phone, so it's told too. Browsers have nothing to tell. */
function tellPhone() {
  if (!onComputer) Appearance.setColorScheme(choice);
}

AsyncStorage.getItem(KEY)
  .then((v) => {
    // Picked already, before this finished loading? That one wins.
    if (loaded || (v !== 'light' && v !== 'dark')) return;
    choice = v;
    tellPhone();
  })
  .catch(() => {})
  .finally(() => {
    loaded = true;
    tell();
  });

export function setSchemeChoice(next: SchemeChoice) {
  loaded = true;
  choice = next;
  tellPhone();
  tell();
  AsyncStorage.setItem(KEY, next).catch(() => {});
}

/** False for the moment it takes to read the saved choice, so the app never opens in the wrong one. */
export function useSchemeLoaded(): boolean {
  return useSyncExternalStore(subscribe, () => loaded, () => loaded);
}

export function useSchemeChoice(): SchemeChoice {
  return useSyncExternalStore(subscribe, () => choice, () => choice);
}

export function useColorScheme(): Scheme {
  const phone = usePhoneScheme();
  const picked = useSchemeChoice();
  if (picked !== 'auto') return picked;
  return phone === 'dark' ? 'dark' : 'light';
}
