import Constants from 'expo-constants';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { Alert } from './alert';

// How often to look for a new version while the window stays open.
const CHECK_EVERY_MS = 30 * 60 * 1000;

export const updatesEnabled = !__DEV__;

/** When this version was built, set by tools/web/build.js. */
const builtAt = process.env.EXPO_PUBLIC_BUILT_AT;

/** "1.6.0", plus when the version you're looking at was published. */
export function versionLabel(): string {
  const version = Constants.expoConfig?.version ?? '';
  if (!builtAt) return version;
  const at = new Date(builtAt);
  const day = at.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const time = at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `${version}, updated ${day} ${time}`;
}

const mainScript = (html: string) => /\/_expo\/static\/js\/web\/index-[0-9a-f]+\.js/.exec(html)?.[0] ?? null;

/** True when the website has a newer version than the one that's open. */
export async function downloadUpdate(): Promise<boolean> {
  const src = [...document.querySelectorAll('script[src]')].map((s) => (s as HTMLScriptElement).src).find((s) => mainScript(s));
  if (!src) return false;
  const home = src.slice(0, src.indexOf('/_expo/') + 1);
  const res = await fetch(home, { cache: 'no-store' });
  if (!res.ok) throw new Error('No connection');
  const now = mainScript(await res.text());
  return !!now && now !== mainScript(src);
}

export function restartIntoUpdate() {
  window.location.reload();
}

/** A window can stay open for days, so it looks for a new version now and then and offers to reload. */
export function useAppUpdates() {
  const offered = useRef(false);
  useEffect(() => {
    if (!updatesEnabled) return;
    let last = Date.now();
    const look = () => {
      if (offered.current || Date.now() - last < CHECK_EVERY_MS) return;
      last = Date.now();
      downloadUpdate()
        .then((ready) => {
          if (!ready || offered.current) return;
          offered.current = true;
          Alert.alert('A new version of Love Birds is ready', 'Reload to get the latest changes.', [
            { text: 'Later', style: 'cancel' },
            { text: 'Reload', onPress: restartIntoUpdate },
          ]);
        })
        .catch(() => {});
    };
    const timer = setInterval(look, 60_000);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && look());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);
}
