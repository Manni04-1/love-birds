import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useSyncExternalStore } from 'react';

import type { Speaker, Tone } from '@/content/lock-lines';

import { daysBetween, greeting, parseISODate, toISODate } from './dates';
import { specialDays, type SpecialDay } from './special-days';

/** How the lock screen looks and talks, chosen in Settings and kept on this phone. */
export type LockLook = {
  /** What it calls you, instead of your name. */
  callMe: string;
  /** Your own welcome, instead of the changing ones. */
  welcome: string;
  tone: Tone;
  greeter: Speaker | 'both';
  /** Show your partner's note before you unlock, instead of only after. */
  noteFirst: boolean;
  /** A soft sparkle when the PIN is right. */
  sound: boolean;
};

export const DEFAULT_LOOK: LockLook = { callMe: '', welcome: '', tone: 'cute', greeter: 'both', noteFirst: false, sound: false };

const LOOK = 'lock.look';
const VISITS = 'lock.visits';
const PERSON = 'lock.person';
const SAID = 'lock.said';

async function readJson<X>(key: string): Promise<X | null> {
  try {
    return JSON.parse((await AsyncStorage.getItem(key)) ?? 'null') as X | null;
  } catch {
    return null;
  }
}
const writeJson = (key: string, value: unknown) => AsyncStorage.setItem(key, JSON.stringify(value)).catch(() => {});

let look: LockLook = DEFAULT_LOOK;
let loading: Promise<LockLook> | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((cb) => cb());

export function loadLook(): Promise<LockLook> {
  loading ??= readJson<Partial<LockLook>>(LOOK).then((saved) => {
    look = { ...DEFAULT_LOOK, ...saved };
    tell();
    return look;
  });
  return loading.then(() => look);
}

export function saveLook(changes: Partial<LockLook>) {
  look = { ...look, ...changes };
  tell();
  writeJson(LOOK, look);
}

export function useLockLook(): LockLook {
  useEffect(() => {
    loadLook();
  }, []);
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    () => look,
    () => look,
  );
}

/* Who's at the door --------------------------------------------------------- */

/** Just enough to greet you before (or without) a connection. */
export type LockPerson = {
  id: string;
  name: string;
  animal: string | null;
  birthday: string | null;
  partnerName: string | null;
  partnerBirthday: string | null;
  togetherSince: string | null;
};

export const rememberPerson = (p: LockPerson) => writeJson(PERSON, p);

export async function loadPerson(userId: string | undefined): Promise<LockPerson | null> {
  const p = await readJson<LockPerson>(PERSON);
  return p && p.id === userId ? p : null;
}

/** Signing out: the next person starts fresh. */
export async function forgetLook() {
  look = DEFAULT_LOOK;
  tell();
  await AsyncStorage.multiRemove([LOOK, VISITS, PERSON, SAID]).catch(() => {});
}

/* Visits -------------------------------------------------------------------- */

export type Visits = { count: number; /** The last day you unlocked it, YYYY-MM-DD. */ day: string | null };

export const loadVisits = async (): Promise<Visits> => (await readJson<Visits>(VISITS)) ?? { count: 0, day: null };

/** Counts an unlock. Says how many there have been, and whether it's today's first. */
export async function countVisit(now = new Date()): Promise<{ count: number; first: boolean }> {
  const before = await loadVisits();
  const day = toISODate(now);
  const count = before.count + 1;
  await writeJson(VISITS, { count, day });
  return { count, first: before.day !== day };
}

/** What the animals have said lately, so they don't repeat themselves. */
export const loadSaid = async (): Promise<string[]> => (await readJson<string[]>(SAID)) ?? [];
export async function rememberSaid(text: string) {
  const said = (await loadSaid()).filter((t) => t !== text);
  await writeJson(SAID, [...said, text].slice(-6));
}

/* The greeting --------------------------------------------------------------- */

export type Festive = 'birthday' | 'hearts' | null;

/** Today's birthday, anniversary, hundredth day or Valentine's Day, if it is one. */
export function specialToday(person: LockPerson | null, now: Date): SpecialDay | null {
  if (!person) return null;
  const day = parseISODate(toISODate(now));
  const found = specialDays(day, day, {
    togetherSince: person.togetherSince,
    myBirthday: person.birthday,
    partnerBirthday: person.partnerBirthday,
    partnerName: person.partnerName ?? 'Your love',
  });
  return (['birthday', 'anniversary', 'milestone', 'valentine'] as const).map((kind) => found.find((d) => d.kind === kind)).find(Boolean) ?? null;
}

export function festiveFor(day: SpecialDay | null): Festive {
  return !day ? null : day.kind === 'birthday' ? 'birthday' : 'hearts';
}

/** The big line at the top of the lock screen. roll (0 to 1) picks between the ones that fit. */
export function greetingFor({ now, person, look: l, visits, roll }: { now: Date; person: LockPerson | null; look: LockLook; visits: Visits; roll: number }): string {
  const name = l.callMe.trim() || person?.name || '';
  const to = name ? `, ${name}` : '';
  const special = specialToday(person, now);
  if (special) {
    if (special.kind === 'birthday') return special.title === 'Your birthday' ? `Happy birthday${to}! 🎂` : `It's ${special.title} 🎂`;
    if (special.kind === 'valentine') return `Happy Valentine's Day${to} 💘`;
    return `${special.title} ${special.emoji}`;
  }
  if (l.welcome.trim()) return l.welcome.trim();

  const hour = now.getHours();
  const plain = `${greeting(now)}${to}`;
  if (l.tone === 'minimal') return plain;
  const today = toISODate(now);
  const away = visits.day ? daysBetween(parseISODate(visits.day), parseISODate(today)) : 0;
  if (away >= 3) return 'Well, well, someone finally showed up!';

  const night = hour < 4 || hour >= 21;
  const pool = [`${plain} ${hour >= 17 || hour < 4 ? '🌙' : hour < 12 ? '☀️' : '🌿'}`, 'Your little world missed you ❤️'];
  if (visits.day !== today) pool.push('Look who\'s back! ❤️');
  if (hour >= 4 && hour < 11) pool.push('Good morning, sleepyhead ☀️');
  if (night) pool.push('Up late? So are we 🌙');
  if ([0, 6].includes(now.getDay())) pool.push('Ready for some us-time?');
  if (l.tone === 'romantic') pool.push(`Welcome home${to} ❤️`, 'There\'s my favourite person');
  if (l.tone === 'cheeky') pool.push(`Oh, hello${to} 😏`, 'You again? Lucky us.');
  if (l.tone === 'cute') pool.push(`Yay, it's you${to}!`);
  const days = person?.togetherSince ? daysBetween(parseISODate(person.togetherSince), parseISODate(today)) : 0;
  if (days > 0) pool.push(`${days.toLocaleString('en-GB')} days and counting!`);
  // The emoji stays with the word before it.
  return pool[Math.min(pool.length - 1, Math.floor(roll * pool.length))].replace(/ (?=[^ \w]+$)/, '\u00A0');
}
