import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { chimeChannel, chimeFor, chimeInfo, isChimeChannel, type ChimeKey } from './chimes';
import { addDays, parseISODate, timeLabel, toISODate, today } from './dates';
import { go } from './go';
import { whileAway } from './lock';
import { iconFor } from './plan-icons';
import { loadPlans, occurrencesBetween, shortDay } from './plans';
import { loadQuestions, questionFor } from './questions';
import { supabase } from './supabase';
import type { SpecialDay } from './special-days';
import type { Plan } from './types';

// ---------------------------------------------------------------------------
// Chimes. Each has its own Android channel (see chimes.ts), and only the one
// you picked is kept, so the phone's settings list Love Birds notifications once.
// ---------------------------------------------------------------------------

const CHIME_SETTING = 'chime';
let chime: ChimeKey = 'love';
// Read before any channel is made, so the app never swaps channels while it starts.
const chimeLoaded: Promise<void> =
  Platform.OS === 'web'
    ? Promise.resolve()
    : AsyncStorage.getItem(CHIME_SETTING)
        .then((saved) => {
          chime = chimeFor(saved);
        })
        .catch(() => {});

// Channel changes run one at a time, so a change and a start-up check can't cross.
let channelQueue: Promise<unknown> = Promise.resolve();
function inTurn<T>(task: () => Promise<T>): Promise<T> {
  const run = channelQueue.then(task, task);
  channelQueue = run.catch(() => {});
  return run;
}

/** What scheduled reminders play: the channel and, for older Androids, the sound. */
function sound(): { channelId: string; file: string | undefined } {
  const file = chimeInfo(chime).file;
  return { channelId: chimeChannel(chime), file: file === null ? undefined : (file ?? 'default') };
}

async function makeChannel(key: ChimeKey) {
  const file = chimeInfo(key).file;
  await Notifications.setNotificationChannelAsync(chimeChannel(key), {
    name: 'Love notes',
    description: 'Messages, plans, memories, answers and reminders',
    importance: AndroidImportance.HIGH,
    // Left out, Android plays the phone's own sound. Null plays none.
    ...(file === undefined ? {} : { sound: file }),
    vibrationPattern: [0, 110, 130, 110], // a heartbeat
    lightColor: '#E0218A',
  });
}

async function dropOtherChannels(key: ChimeKey) {
  const keep = chimeChannel(key);
  const all = await Notifications.getNotificationChannelsAsync();
  await Promise.all(all.filter((ch) => ch.id !== keep && isChimeChannel(ch.id)).map((ch) => Notifications.deleteNotificationChannelAsync(ch.id)));
}

// Plan and evening reminders listen, so they move to the new chime's channel.
const chimeWatchers = new Set<() => void>();

async function adoptChime(key: ChimeKey) {
  chime = key;
  await AsyncStorage.setItem(CHIME_SETTING, key).catch(() => {});
  if (Platform.OS === 'android') {
    await makeChannel(key);
    await dropOtherChannels(key);
  }
  chimeWatchers.forEach((watch) => watch());
}

/** The chime this phone plays now. */
export async function currentChime(): Promise<ChimeKey> {
  await chimeLoaded;
  return chime;
}

/**
 * Picks the chime this phone plays. Its channel is made first and your profile saved second,
 * so the server never sends through a channel the phone doesn't have yet.
 */
export function changeChime(userId: string, key: ChimeKey): Promise<{ message: string; code?: string } | null> {
  return inTurn(async () => {
    await chimeLoaded;
    const android = Platform.OS === 'android';
    if (android) await makeChannel(key);
    const { error } = await supabase.from('profiles').update({ chime: key }).eq('id', userId);
    if (error) {
      if (android && key !== chime) await Notifications.deleteNotificationChannelAsync(chimeChannel(key)).catch(() => {});
      return error;
    }
    await adoptChime(key);
    return null;
  });
}

/** Follows the chime saved on your profile, for example after reinstalling or picking one on another phone. */
export function followChime(saved: string | null | undefined) {
  return inTurn(async () => {
    await chimeLoaded;
    const key = chimeFor(saved);
    if (key !== chime) await adoptChime(key);
  });
}

// True while the chat is on screen, so new messages don't also pop up as notifications.
let chatOpen = false;
export function setChatOpen(open: boolean) {
  chatOpen = open;
}
export const isChatOpen = () => chatOpen;

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async (n) => {
      const quiet = chatOpen && n.request.content.data?.url === '/chat';
      return { shouldShowBanner: !quiet, shouldShowList: !quiet, shouldPlaySound: !quiet, shouldSetBadge: false };
    },
  });
}

/** Makes sure this phone has the channel for its chime, and only that one. */
async function ensureChannel() {
  if (Platform.OS !== 'android') return;
  await inTurn(async () => {
    await chimeLoaded;
    await makeChannel(chime);
    await dropOtherChannels(chime);
  });
}

/**
 * - on: notifications work, including ones from your partner.
 * - reminders-only: allowed, but this phone couldn't get a push address, so only plan reminders work.
 * - off: not allowed yet. The app can ask.
 * - blocked: turned off in Android settings. Only the person can turn them back on there.
 */
export type NotificationStatus = 'on' | 'reminders-only' | 'off' | 'blocked';

/** Asks for permission (if `ask`), then saves this phone's push address to your profile. */
export async function enableNotifications(userId: string, ask: boolean): Promise<NotificationStatus> {
  if (Platform.OS === 'web') return 'reminders-only';
  await ensureChannel();

  let perm = await Notifications.getPermissionsAsync();
  if (perm.status !== 'granted' && ask && perm.canAskAgain) perm = await whileAway(() => Notifications.requestPermissionsAsync());
  if (perm.status !== 'granted') return perm.canAskAgain ? 'off' : 'blocked';

  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
  if (!Device.isDevice || !projectId) return 'reminders-only';
  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    const { error } = await supabase.from('profiles').update({ push_token: token }).eq('id', userId);
    return error ? 'reminders-only' : 'on';
  } catch {
    return 'reminders-only';
  }
}

/** Stops this account's notifications reaching this phone (used when signing out). */
export async function forgetThisPhone(userId: string) {
  await supabase.from('profiles').update({ push_token: null }).eq('id', userId);
}

/**
 * Registers for notifications once the couple is linked, asking the first time. `chime` is the
 * one saved on your profile: the phone makes its channel before the server sends through it.
 */
export function useNotificationSetup(userId: string | undefined, chime: string | null | undefined) {
  useEffect(() => {
    if (!userId) return;
    followChime(chime)
      .catch(() => {})
      .then(() => enableNotifications(userId, true))
      .catch(() => {});
  }, [userId, chime]);
}

/** Opens the right screen when a notification is tapped. */
function useNotificationTapsNative() {
  const last = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!last || last.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const url = last.notification.request.content.data?.url;
    Notifications.clearLastNotificationResponse();
    if (typeof url === 'string' && url.startsWith('/')) go(url);
  }, [last]);
}

/** Opens the right screen when a notification is tapped (phones only: the web preview has no notifications). */
export const useNotificationTaps = Platform.OS === 'web' ? () => {} : useNotificationTapsNative;

/**
 * Clears Love Birds notifications from the phone's notification list once you're in the app, when
 * it opens and each time you come back to it, since everything they say is in here. While the app
 * lock is showing they stay, so whoever picks up a locked phone can't wipe them away.
 */
function useClearNotificationsNative(unlocked: boolean) {
  const [active, setActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setActive(state === 'active'));
    return () => sub.remove();
  }, []);
  // Coming back after the lock's time sets locked in the same moment, so this waits for the unlock.
  useEffect(() => {
    if (active && unlocked) Notifications.dismissAllNotificationsAsync().catch(() => {});
  }, [active, unlocked]);
}

export const useClearNotifications: (unlocked: boolean) => void = Platform.OS === 'web' ? () => {} : useClearNotificationsNative;

// ---------------------------------------------------------------------------
// Plan reminders (scheduled on the phone, so they work even offline)
// ---------------------------------------------------------------------------

/** One hour before a plan with a time, or 9 AM on the day for an all-day plan. */
export function reminderTime(plan: Pick<Plan, 'day' | 'time'>): Date {
  const at = parseISODate(plan.day);
  if (plan.time) {
    const [h, m] = plan.time.split(':').map(Number);
    at.setHours(h - 1, m, 0, 0);
  } else {
    at.setHours(9, 0, 0, 0);
  }
  return at;
}

const EVENING = 'evening-';

async function cancelScheduled(match: (identifier: string) => boolean) {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(all.filter((n) => match(n.identifier)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
}

const SPECIAL_BODY: Record<SpecialDay['kind'], string> = {
  anniversary: 'Happy anniversary, you two 💞',
  birthday: 'A day to make extra special 🎉',
  milestone: 'Another hundred days of you two. Celebrate a little today.',
  valentine: 'Happy Valentine\'s Day, love birds 💘',
  holiday: '',
  story: 'A little anniversary of your story. Remember it together today 💞',
};

// How far ahead plan reminders are set, and at most how many, so a plan that repeats every day
// doesn't fill the phone's alarms. They're set again each time the app opens.
const REMIND_DAYS = 45;
const MOST_REMINDERS = 60;

async function scheduleReminders(plans: Plan[], specials: SpecialDay[]) {
  const perm = await Notifications.getPermissionsAsync();
  if (perm.status !== 'granted') return;
  await ensureChannel();
  await cancelScheduled((id) => !id.startsWith(EVENING));
  const soon = Date.now() + 60_000;
  const from = toISODate(today());
  const to = toISODate(addDays(today(), REMIND_DAYS));
  // Each time a plan comes round gets its own reminder; a plan over several days, on its first day.
  const times = occurrencesBetween(plans.filter((p) => p.remind), from, to).filter((o) => o.start >= from);
  for (const { plan, start, end } of times.slice(0, MOST_REMINDERS)) {
    const at = reminderTime({ day: start, time: plan.time });
    if (at.getTime() < soon) continue;
    const several = end > start;
    const icon = iconFor(plan).emoji;
    const { channelId, file } = sound();
    const when = several ? [plan.time && timeLabel(plan.time), `Until ${shortDay(end)}`] : [plan.time ? timeLabel(plan.time) : 'All day'];
    await Notifications.scheduleNotificationAsync({
      content: {
        title: plan.time ? `${icon} In an hour: ${plan.title}` : several ? `${icon} Starts today: ${plan.title}` : `${icon} Today: ${plan.title}`,
        body: [...when, plan.note].filter(Boolean).join(' · '),
        sound: file,
        data: { url: `/calendar?day=${start}` },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId },
    });
  }
  // Anniversaries, birthdays and milestones: 8 AM on the day.
  for (const s of specials) {
    if (s.kind === 'holiday') continue;
    const at = parseISODate(s.day);
    at.setHours(8, 0, 0, 0);
    if (at.getTime() < soon) continue;
    const { channelId, file } = sound();
    await Notifications.scheduleNotificationAsync({
      content: { title: `${s.emoji} ${s.title}`, body: SPECIAL_BODY[s.kind], sound: file, data: { url: `/calendar?day=${s.day}` } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId },
    });
  }
}

/** Keeps reminders in step with the calendar: on open, when plans change, and when the app comes back. */
export function useReminders(coupleId: string | undefined, specials: SpecialDay[] = []) {
  // Compared by content, so a new but identical list doesn't reschedule everything.
  const specialsKey = JSON.stringify(specials);
  useEffect(() => {
    const special = JSON.parse(specialsKey) as SpecialDay[];
    if (!coupleId || Platform.OS === 'web') return;
    let queue = Promise.resolve();
    const sync = () => {
      queue = queue
        .then(async () => {
          // Plans that repeat or last several days can start before today, so loadPlans finds those too.
          const plans = await loadPlans(coupleId, toISODate(today()), toISODate(addDays(today(), REMIND_DAYS)));
          // With no signal, the reminders already set stay as they are.
          if (plans) await scheduleReminders(plans, special);
        })
        .catch(() => {});
    };
    const evening = () => {
      queue = queue.then(() => scheduleEvening(coupleId)).catch(() => {});
      queue = queue.then(() => scheduleQuestion()).catch(() => {});
    };
    sync();
    evening();
    // A new chime has a new channel: set the reminders again on it.
    const moved = () => {
      sync();
      evening();
    };
    chimeWatchers.add(moved);
    const channel = supabase
      .channel(`reminders:${coupleId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'events', filter: `couple_id=eq.${coupleId}` }, sync)
      .subscribe();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        sync();
        evening();
      }
    });
    return () => {
      chimeWatchers.delete(moved);
      supabase.removeChannel(channel);
      sub.remove();
    };
  }, [coupleId, specialsKey]);
}

// ---------------------------------------------------------------------------
// The evening moment: 8 PM, a nudge to share your rose, thorn and bud and
// your photo of the day. Scheduled a week ahead, and skipped for today once
// you've checked in.
// ---------------------------------------------------------------------------

const EVENING_SETTING = 'evening-reminder';

export async function eveningReminderOn(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(EVENING_SETTING)) !== 'off';
  } catch {
    return true;
  }
}

async function scheduleEvening(coupleId: string) {
  if (Platform.OS === 'web') return;
  const perm = await Notifications.getPermissionsAsync();
  if (perm.status !== 'granted') return;
  await ensureChannel();
  await cancelScheduled((id) => id.startsWith(EVENING));
  if (!(await eveningReminderOn())) return;

  const t = today();
  const { data } = await supabase.from('checkins').select('day').eq('couple_id', coupleId).eq('day', toISODate(t));
  const doneToday = !!data?.length;
  const soon = Date.now() + 60_000;
  for (let i = 0; i < 7; i++) {
    if (i === 0 && doneToday) continue;
    const at = addDays(t, i);
    at.setHours(20, 0, 0, 0);
    if (at.getTime() < soon) continue;
    const { channelId, file } = sound();
    await Notifications.scheduleNotificationAsync({
      identifier: `${EVENING}${toISODate(at)}`,
      content: {
        title: '🌹 Your evening moment',
        body: 'Share a rose, a thorn and a bud, and your photo of the day.',
        sound: file,
        data: { url: '/checkin' },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId },
    });
  }
}

/** Reschedules the 8 PM reminder, for example after you check in or switch it off. */
export async function refreshEveningReminder(coupleId: string) {
  await scheduleEvening(coupleId).catch(() => {});
}

export async function setEveningReminder(coupleId: string, on: boolean) {
  await AsyncStorage.setItem(EVENING_SETTING, on ? 'on' : 'off').catch(() => {});
  await refreshEveningReminder(coupleId);
}

// ---------------------------------------------------------------------------
// The daily question: a reminder at the hour you pick, with the day's question
// in it. Scheduled a week ahead, and skipped for today once you've answered.
// ---------------------------------------------------------------------------

const QUESTION = 'question-';
const QUESTION_SETTING = 'question-reminder';

/** When the daily question reminder comes: an hour of the day, or off. */
export type QuestionReminder = 'off' | '8' | '12' | '18';
export const QUESTION_TIMES: { value: QuestionReminder; label: string }[] = [
  { value: '8', label: '8 AM' },
  { value: '12', label: '12 PM' },
  { value: '18', label: '6 PM' },
  { value: 'off', label: 'Off' },
];

export async function questionReminder(): Promise<QuestionReminder> {
  try {
    const v = await AsyncStorage.getItem(QUESTION_SETTING);
    return QUESTION_TIMES.some((t) => t.value === v) ? (v as QuestionReminder) : '12';
  } catch {
    return '12';
  }
}

async function scheduleQuestion() {
  if (Platform.OS === 'web') return;
  const perm = await Notifications.getPermissionsAsync();
  if (perm.status !== 'granted') return;
  await ensureChannel();
  await cancelScheduled((id) => id.startsWith(QUESTION));
  const when = await questionReminder();
  if (when === 'off') return;

  const { data: session } = await supabase.auth.getSession();
  const me = session.session?.user.id;
  if (!me) return;
  const t = today();
  const [questions, { data }] = await Promise.all([loadQuestions(), supabase.rpc('get_answers', { p_from: toISODate(t), p_to: toISODate(t) })]);
  const answered = ((data ?? []) as { user_id: string }[]).some((a) => a.user_id === me);
  const soon = Date.now() + 60_000;
  for (let i = 0; i < 7; i++) {
    if (i === 0 && answered) continue;
    const at = addDays(t, i);
    at.setHours(Number(when), 0, 0, 0);
    if (at.getTime() < soon) continue;
    const q = questionFor(questions, at);
    const { channelId, file } = sound();
    await Notifications.scheduleNotificationAsync({
      identifier: `${QUESTION}${toISODate(at)}`,
      content: {
        title: "💬 Today's question",
        body: q ? q.text : "Today's question is waiting for you both.",
        sound: file,
        data: { url: '/question' },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId },
    });
  }
}

/** Reschedules the daily question reminder, for example after you answer or pick a new time. */
export async function refreshQuestionReminder() {
  await scheduleQuestion().catch(() => {});
}

export async function setQuestionReminder(when: QuestionReminder) {
  await AsyncStorage.setItem(QUESTION_SETTING, when).catch(() => {});
  await refreshQuestionReminder();
}

/* Reminders about a message ------------------------------------------------ */

const MESSAGE_REMINDER = 'message-reminder-';

/**
 * Reminds you about a message at a time you pick, on this phone only. Tapping the reminder opens the
 * chat at that message. Returns a note to show when it couldn't be set.
 */
export async function remindAboutMessage(id: string, at: Date, title: string, body: string): Promise<string | null> {
  if (Platform.OS === 'web') return 'Reminders work in the app on your phone.';
  let perm = await Notifications.getPermissionsAsync();
  if (perm.status !== 'granted' && perm.canAskAgain) perm = await whileAway(() => Notifications.requestPermissionsAsync());
  if (perm.status !== 'granted') return 'Turn on notifications for Love Birds in your phone\'s settings to get reminders.';
  await ensureChannel();
  const { channelId, file } = sound();
  await Notifications.scheduleNotificationAsync({
    identifier: `${MESSAGE_REMINDER}${id}`,
    content: { title, body, sound: file, data: { url: `/chat?msg=${id}` } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId },
  });
  return null;
}

export async function cancelMessageReminder(id: string) {
  if (Platform.OS === 'web') return;
  await Notifications.cancelScheduledNotificationAsync(`${MESSAGE_REMINDER}${id}`).catch(() => {});
}

/** The messages you've set a reminder for that hasn't come yet. */
export async function messageReminders(): Promise<Set<string>> {
  if (Platform.OS === 'web') return new Set();
  const all = await Notifications.getAllScheduledNotificationsAsync().catch(() => []);
  return new Set(all.flatMap((n) => (n.identifier.startsWith(MESSAGE_REMINDER) ? [n.identifier.slice(MESSAGE_REMINDER.length)] : [])));
}
