import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, BackHandler, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemeBackdrop } from '@/components/backdrop';
import { FloatingHearts } from '@/components/floating-hearts';
import { useReducedMotion } from '@/components/hero';
import { BeatingHeart, Bubble, Characters, LockBackdrop, lockShades, Speech, type Mood, type Stage } from '@/components/lock-scene';
import { LoveBirdsMark } from '@/components/mark';
import { PadKey, PinPad } from '@/components/pin-pad';
import { Glyph, Row, T } from '@/components/ui';
import { DANCING, DECREES, KISS, LINES, linesFor, LOCKED_OUT, NEARLY, pickLine, RIGHT, TYPING, WINK, WOKEN, WRONG, type Line, type Speaker } from '@/content/lock-lines';
import { beatMs, type Script } from '@/content/lock-scenes';
import { Alert } from '@/lib/alert';
import { deviceWord, onComputer } from '@/lib/device';
import {
  biometricsAvailable,
  checkPin,
  clearLock,
  leftOnPurpose,
  lockedOutUntil,
  PIN_LENGTH,
  readLock,
  setBiometrics,
  setPin,
  unlockWithBiometrics,
  type LockSettings,
} from '@/lib/lock';
import {
  countVisit,
  festiveFor,
  greetingFor,
  loadLook,
  loadPerson,
  loadPlayed,
  loadSaid,
  loadVisits,
  rememberPerson,
  rememberPlayed,
  rememberSaid,
  sceneFor,
  specialToday,
  underGreeting,
  type LockLook,
  type LockPerson,
  type Visits,
} from '@/lib/lock-look';
import { seeLockNote, waitingNote, type LockNote } from '@/lib/lock-notes';
import { showMoment } from '@/lib/moments';
import { useSession } from '@/lib/session';
import { space, useColors } from '@/lib/theme';
import type { Couple, Profile } from '@/lib/types';

/** On a computer, how long without the mouse or keyboard before it locks. */
const IDLE_MS = 5 * 60_000;

const OFF: LockSettings = { on: false, biometrics: false, after: 0 };

const LockContext = createContext<{ settings: LockSettings; reload: () => Promise<void>; unlocked: boolean; lockNow: () => void }>({
  settings: OFF,
  reload: async () => {},
  unlocked: true,
  lockNow: () => {},
});

/**
 * The lock's settings on this phone, a way to re-read them after changing them, and whether
 * you're past the lock screen (always, when the lock is off). lockNow shows the lock screen right away.
 */
export function useAppLock() {
  return useContext(LockContext);
}

/* The lock screen -------------------------------------------------------- */

/** How long the hearts and the jump get before the app opens. Tapping skips it. */
const CHEER_MS = 750;
/** Left alone this long, the animals nod off. */
const SLEEPY_MS = 25_000;

/** With no scene to play, they just wave. */
const WAVING: Stage = { parts: { kangaroo: { pose: 'wave' }, panda: { pose: 'wave' } }, beat: 0, run: false, sofa: false, hearts: false };

type Scene = { look: LockLook; person: LockPerson | null; visits: Visits; roll: number; at: Date; script: Script | null };

function LockScreen({ settings, onUnlock }: { settings: LockSettings; onUnlock: () => void }) {
  const c = useColors();
  const { profile, partner, couple, session, signOut } = useSession();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const userId = session?.user.id;
  const [waitUntil, setWaitUntil] = useState(0);
  const [scene, setScene] = useState<Scene | null>(null);
  const [mood, setMood] = useState<Mood>('hello');
  const [line, setLine] = useState<Line | null>(null);
  const [cheer, setCheer] = useState(0);
  const [hearts, setHearts] = useState(0);
  const [nudged, setNudged] = useState<Record<Speaker, number>>({ panda: 0, kangaroo: 0 });
  const [touched, setTouched] = useState(0);
  const [beat, setBeat] = useState(0);
  const [note, setNote] = useState<LockNote | null>(null);
  const [letIn, setLetIn] = useState(false);
  const taps = useRef({ n: 0, at: 0 });
  const spoke = useRef(0);
  const opening = useRef<{ timer: ReturnType<typeof setTimeout>; open: () => void } | null>(null);

  // What this phone knows about you is enough to say hello before the server answers.
  const person: LockPerson | null = profile && userId ? personFrom(profile, partner, couple) : (scene?.person ?? null);
  const look = scene?.look ?? null;
  const chatty = !!look && look.tone !== 'minimal';
  const animal = person?.animal;
  const festive = festiveFor(scene ? specialToday(person, scene.at) : null);
  const script = scene?.script ?? null;
  const last = script ? script.beats.length - 1 : 0;
  const playing = !!script && beat < last;
  const now = script?.beats[beat];
  const stage: Stage | null = !scene ? null : script && now ? { parts: now, beat, run: !!script.run, sofa: !!script.sofa, hearts: !!script.hearts } : WAVING;
  const greeting = scene ? greetingFor({ now: scene.at, person, look: scene.look, visits: scene.visits, roll: scene.roll }) : '';

  useEffect(() => {
    let active = true;
    Promise.all([loadLook(), loadPerson(userId), loadVisits(), loadSaid(), loadPlayed()]).then(([l, p, visits, said, played]) => {
      if (!active) return;
      const at = new Date();
      const script = sceneFor({ now: at, look: l, visits, festive: festiveFor(specialToday(p, at)), played, roll: Math.random() });
      setScene({ look: l, person: p, visits, roll: Math.random(), at, script });
      setBeat(0);
      if (l.tone === 'minimal') return;
      if (script) {
        setLine(script.beats[0].line);
        rememberPlayed(played, script.id);
        return;
      }
      const first = pickLine(linesFor(LINES[l.tone], p?.animal, l.greeter), said);
      if (!first) return;
      setLine(first);
      rememberSaid(first.text);
    });
    return () => {
      active = false;
    };
  }, [userId]);

  const coupleId = couple?.id;
  useEffect(() => {
    if (!coupleId || !userId) return;
    let active = true;
    waitingNote(coupleId, userId)
      .then((n) => active && setNote(n))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [coupleId, userId]);

  // The scene goes on to its next line by itself. The keypad never waits for it.
  useEffect(() => {
    if (!script || !playing || mood !== 'hello') return;
    const t = setTimeout(
      () => {
        setBeat(beat + 1);
        setLine(script.beats[beat + 1].line);
      },
      beatMs(script.beats[beat].line),
    );
    return () => clearTimeout(t);
  }, [script, playing, beat, mood]);

  // Nobody touching anything: they fall asleep. After a wrong PIN they cheer up again on their own.
  useEffect(() => {
    if (mood === 'asleep' || mood === 'happy') return;
    const t = setTimeout(() => setMood(mood === 'worried' ? 'hello' : 'asleep'), mood === 'worried' ? 3200 : SLEEPY_MS);
    return () => clearTimeout(t);
  }, [mood, touched]);

  useEffect(
    () => () => {
      if (opening.current) clearTimeout(opening.current.timer);
    },
    [],
  );

  function say(lines: Line[]) {
    if (!chatty || !look) return;
    const next = pickLine(linesFor(lines, animal, look.greeter), line ? [line.text] : []);
    if (next) setLine(next);
  }

  /** Straight to the end of the opening scene. */
  function skipScene() {
    if (!script || !playing) return;
    setBeat(last);
    if (mood === 'hello') setLine(script.beats[last].line);
  }

  function touch() {
    setTouched((n) => n + 1);
    skipScene();
    if (mood === 'asleep') {
      setMood('hello');
      say(WOKEN);
    } else if (mood === 'worried') setMood('hello');
  }

  /** The panda can hardly watch, and the kangaroo cheers you on. */
  function typing(digits: number) {
    touch();
    if (!chatty) return;
    if (!digits) return setMood('hello');
    if (digits >= PIN_LENGTH) return;
    const waking = mood === 'asleep';
    setMood('typing');
    // Someone typing fast gets one remark, not a flicker of them.
    const quiet = Date.now() - spoke.current > 700;
    if (digits === 1 && !waking && quiet) {
      spoke.current = Date.now();
      say(TYPING);
    } else if (digits === PIN_LENGTH - 1) {
      setNudged((n) => ({ ...n, kangaroo: n.kangaroo + 1 }));
      if (!quiet) return;
      spoke.current = Date.now();
      say(NEARLY);
    }
  }

  function dance() {
    setMood('happy');
    setCheer((n) => n + 1);
    setTimeout(() => setMood((m) => (m === 'happy' && !opening.current ? 'hello' : m)), 1100);
  }

  /** You're in. Hearts, a jump, and then the app, straight away if you'd rather not wait. */
  const welcome = useCallback(async () => {
    if (opening.current) return;
    if (note && look?.noteFirst) seeLockNote(note.id);
    const visit = await countVisit();
    if (look && look.tone !== 'minimal') afterUnlock(visit, animal, !!note && !look.noteFirst);
    const open = () => {
      if (opening.current) clearTimeout(opening.current.timer);
      onUnlock();
    };
    if (reduced || !look || look.tone === 'minimal') return open();
    if (look.sound) playSparkle();
    setLetIn(true);
    setMood('happy');
    setCheer((n) => n + 1);
    setHearts((n) => n + 1);
    setLine(pickLine(linesFor(RIGHT, animal, look.greeter)));
    opening.current = { timer: setTimeout(open, CHEER_MS), open };
  }, [animal, look, note, onUnlock, reduced]);

  const welcomeNow = useRef(welcome);
  useEffect(() => {
    welcomeNow.current = welcome;
  });
  const tryBiometrics = useCallback(async () => {
    if (await unlockWithBiometrics()) await welcomeNow.current();
  }, []);

  useEffect(() => {
    lockedOutUntil().then(setWaitUntil);
    if (settings.biometrics) tryBiometrics();
  }, [settings.biometrics, tryBiometrics]);

  async function submit(pin: string) {
    const result = await checkPin(pin);
    if (result.ok) {
      await welcome();
      // Keeps the hearts full, and the keys quiet, until the app has opened.
      await new Promise((done) => setTimeout(done, CHEER_MS));
      return null;
    }
    setMood('worried');
    say(result.waitUntil ? LOCKED_OUT : WRONG);
    setWaitUntil(result.waitUntil);
    if (result.waitUntil) return null;
    return `Wrong PIN. ${result.triesLeft} ${result.triesLeft === 1 ? 'try' : 'tries'} left before a short wait.`;
  }

  function forgot() {
    Alert.alert(
      'Forgot your PIN?',
      'Sign out to remove the lock. Sign back in with your email and password, and everything is still there.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign out',
          style: 'destructive',
          onPress: async () => {
            await clearLock();
            await signOut();
            onUnlock();
          },
        },
      ],
    );
  }

  // Little discoveries. None of them are written down anywhere in the app.
  function tapName() {
    touch();
    const now = Date.now();
    taps.current = { n: now - taps.current.at < 900 ? taps.current.n + 1 : 1, at: now };
    if (taps.current.n < 5) return;
    taps.current.n = 0;
    dance();
    say(DANCING);
  }
  function tapAnimal(who: Speaker) {
    touch();
    if (mood === 'asleep' || !look || look.tone === 'minimal') return;
    setNudged((n) => ({ ...n, [who]: n[who] + 1 }));
    const next = pickLine(linesFor(LINES[look.tone], animal, who), line ? [line.text] : []);
    if (next) setLine(next);
  }
  function holdAnimal(who: Speaker) {
    touch();
    setNudged((n) => ({ ...n, [who]: n[who] + 1 }));
    if (chatty) setLine(who === 'panda' ? KISS : WINK);
    if (who === 'panda') setHearts((n) => n + 1);
  }

  // Everything fits on one screen: the keys and the animals shrink on a short one.
  const room = height - insets.top - insets.bottom;
  const short = room < 800;
  const noteFirst = !!note && !!look?.noteFirst;
  const keySize = Math.max(50, Math.min(76, Math.round(room * (short ? 0.084 : 0.09)), Math.floor((width - 72) / 3.6)));
  // The animals get whatever the words and the keys leave.
  const rest = keySize * 4.45 + (short ? 310 : 395) + (noteFirst ? 44 : 0) + (festive ? 28 : 0) + (width < 350 ? 30 : 0);
  const size = Math.max(64, Math.min(132, Math.round(room - rest)));

  return (
    <Modal visible animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => BackHandler.exitApp()}>
      {/* A tap anywhere ends the opening scene. Taps on keys do too, and still count. */}
      <View onTouchStart={skipScene} onPointerDown={skipScene} style={{ flex: 1, backgroundColor: lockShades(c).middle }}>
        <LockBackdrop festive={festive} />
        <ScrollView
          bounces={false}
          contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'space-between', gap: short ? space.xs : space.md, paddingHorizontal: space.lg, paddingTop: insets.top + (festive ? 40 : short ? space.sm : space.lg), paddingBottom: insets.bottom + (short ? space.xs : space.md) }}>
          <View style={{ alignItems: 'center', gap: space.sm, width: '100%' }}>
            <Row gap={space.sm}>
              <Pressable onPress={tapName} accessibilityLabel="Love Birds" style={{ outlineStyle: 'solid', outlineWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                <LoveBirdsMark size={34} />
                <T variant="strong" color="#FFFFFF" maxFontSizeMultiplier={1.2} style={{ fontSize: 18 }}>
                  Love Birds
                </T>
              </Pressable>
              <Pressable
                onPress={() => {
                  touch();
                  setHearts((n) => n + 1);
                }}
                hitSlop={12}
                accessibilityElementsHidden
                importantForAccessibility="no">
                <BeatingHeart size={18} />
              </Pressable>
            </Row>
            <Pressable
              onPress={() => {
                touch();
                say(LINES.romantic);
              }}
              style={{ minHeight: 34, justifyContent: 'center' }}>
              <T variant="title" color="#FFFFFF" maxFontSizeMultiplier={1.15} style={{ textAlign: 'center', fontSize: 24, lineHeight: 30, maxWidth: 420 }}>
                {greeting}
              </T>
              {scene && chatty && !short ? (
                <T variant="small" color="rgba(255,255,255,0.88)" maxFontSizeMultiplier={1.15} style={{ textAlign: 'center' }}>
                  {underGreeting(greeting, scene.roll)}
                </T>
              ) : null}
            </Pressable>
            {/* Someone is always saying something here, so there's always room for two lines. */}
            <View style={{ minHeight: chatty || note ? 56 : 0, justifyContent: 'flex-end', marginTop: space.xs }}>
              {note && !playing && mood !== 'happy' && mood !== 'worried' ? (
                <NoteOnTheDoor note={note} from={partner?.name ?? person?.partnerName ?? 'your love'} open={noteFirst} width={Math.min(width - 48, 360)} />
              ) : line ? (
                <Speech key={line.text} line={line} width={Math.min(width - 48, 320)} />
              ) : null}
            </View>
            <Characters size={size} mood={mood} stage={stage} hug={letIn} cheer={cheer} variant={scene?.visits.count ?? 0} nudged={nudged} onTap={tapAnimal} onHold={holdAnimal} />
          </View>
          {/* Held to the bottom together, so the keys never move under your thumb. */}
          <View style={{ width: '100%', gap: short ? space.sm : space.xl }}>
            <PinPad
              light
              title={settings.biometrics ? 'Use your fingerprint or enter your PIN' : 'Enter your PIN'}
              onDone={submit}
              onTouch={typing}
              waitUntil={waitUntil}
              keySize={keySize}
              extra={settings.biometrics ? <PadKey light special label="Use fingerprint" icon="fingerprint" size={keySize} onPress={tryBiometrics} /> : null}
            />
            <View style={{ alignItems: 'center', gap: 2 }}>
              <Row gap={6}>
                <Glyph name="lock" color="rgba(255,255,255,0.9)" size={14} />
                <T variant="small" color="rgba(255,255,255,0.92)" maxFontSizeMultiplier={1.2}>
                  {onComputer ? 'Made with love, just for the two of you.' : 'Your little world is private and secure.'}
                </T>
              </Row>
              <Pressable onPress={forgot} accessibilityRole="button" hitSlop={8} style={({ pressed }) => ({ paddingHorizontal: space.md, paddingVertical: 6, opacity: pressed ? 0.6 : 1 })}>
                <T variant="small" color="#FFFFFF" maxFontSizeMultiplier={1.2} style={{ fontWeight: '700', textDecorationLine: 'underline' }}>
                  Forgot your PIN?
                </T>
              </Pressable>
            </View>
          </View>
        </ScrollView>
        <FloatingHearts burst={hearts} />
        {/* Celebrating never holds you up: a tap anywhere goes straight in. */}
        {letIn ? <Pressable onPress={() => opening.current?.open()} accessibilityLabel="Open Love Birds" style={[StyleSheet.absoluteFill, { zIndex: 60 }]} /> : null}
      </View>
    </Modal>
  );
}

/** Your partner's note: waiting under the lock, or open on it if you chose that in Settings. */
function NoteOnTheDoor({ note, from, open, width }: { note: LockNote; from: string; open: boolean; width: number }) {
  return (
    <View style={{ maxWidth: width }}>
      <Bubble tail="47%">
        <T variant="small" maxFontSizeMultiplier={1.2} color="#2B1A22" style={{ fontWeight: '700', textAlign: 'center' }}>
          {open ? `💌 From ${from}` : `💌 ${from} left you a note. Unlock to read it.`}
        </T>
        {open ? (
          <T maxFontSizeMultiplier={1.2} color="#2B1A22" style={{ textAlign: 'center', fontSize: 15, lineHeight: 20 }}>
            {note.body}
          </T>
        ) : null}
      </Bubble>
    </View>
  );
}

/** Now and then, one of them has something to say once you're in. */
function afterUnlock(visit: { count: number; first: boolean }, animal: string | null | undefined, noteNext: boolean) {
  if (visit.count % 100 === 0) return showMoment({ kind: 'milestone', text: `That's ${visit.count.toLocaleString('en-GB')} times you've come home to us!` });
  // Your partner's note is about to open, and that matters more.
  if (noteNext || Math.random() > 0.12) return;
  const decree = pickLine(linesFor(DECREES, animal));
  if (decree) showMoment({ kind: 'note', by: decree.who, text: decree.text });
}

let sparkle: AudioPlayer | null = null;
function playSparkle() {
  try {
    sparkle ??= createAudioPlayer(require('../../assets/sounds/sparkle.mp3'));
    sparkle.volume = 0.35;
    sparkle.seekTo(0).catch(() => {});
    sparkle.play();
  } catch {
    // The lock never waits on a sound.
  }
}

function personFrom(profile: Profile, partner: Profile | null, couple: Couple | null): LockPerson {
  return {
    id: profile.id,
    name: profile.name,
    animal: profile.animal ?? null,
    birthday: profile.birthday ?? null,
    partnerName: partner?.name ?? null,
    partnerBirthday: partner?.birthday ?? null,
    togetherSince: couple?.together_since ?? null,
  };
}

/* Turning the lock on, changing the PIN, turning it off ------------------- */

export type PinTask = 'on' | 'change' | 'off';

const STEP_TITLE = { current: 'Enter your current PIN', new: 'Choose a 4-digit PIN', confirm: 'Enter it again' } as const;

export function PinSetup({ task, onClose }: { task: PinTask | null; onClose: () => void }) {
  const c = useColors();
  const { reload } = useAppLock();
  const first = task === 'on' ? 'new' : 'current';
  const [step, setStep] = useState<'current' | 'new' | 'confirm'>(first);
  const [chosen, setChosen] = useState('');
  const [waitUntil, setWaitUntil] = useState(0);
  const [notice, setNotice] = useState('');
  const [lastTask, setLastTask] = useState(task);

  // Start from the first step each time it opens.
  if (task !== lastTask) {
    setLastTask(task);
    setStep(first);
    setChosen('');
    setNotice('');
  }

  async function done(pin: string): Promise<string | null> {
    if (step === 'current') {
      const result = await checkPin(pin);
      if (!result.ok) {
        setWaitUntil(result.waitUntil);
        return result.waitUntil ? null : `Wrong PIN. ${result.triesLeft} ${result.triesLeft === 1 ? 'try' : 'tries'} left.`;
      }
      if (task === 'off') {
        await clearLock();
        await reload();
        onClose();
        return null;
      }
      setStep('new');
      return null;
    }
    if (step === 'new') {
      if (/^(\d)\1+$/.test(pin) || '0123456789'.includes(pin) || '9876543210'.includes(pin)) return 'That one is easy to guess. Try another.';
      setChosen(pin);
      setNotice('');
      setStep('confirm');
      return null;
    }
    if (pin !== chosen) {
      setStep('new');
      setChosen('');
      setNotice('Those didn\'t match. Choose your PIN again.');
      return null;
    }
    await setPin(pin);
    if (task === 'on') await setBiometrics(await biometricsAvailable());
    await reload();
    onClose();
    return null;
  }

  return (
    <Modal visible={!!task} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.page, padding: space.lg, gap: space.xl }}>
        <ThemeBackdrop />
        <Row style={{ justifyContent: 'flex-end' }}>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Cancel" hitSlop={10} style={{ padding: space.sm }}>
            <T variant="strong" accent>
              Cancel
            </T>
          </Pressable>
        </Row>
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <PinPad
            key={step}
            title={STEP_TITLE[step]}
            note={notice || (step === 'new' ? `You'll use it to open Love Birds on this ${deviceWord}.` : step === 'confirm' ? 'Just to be sure.' : undefined)}
            onDone={done}
            waitUntil={waitUntil}
          />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

/* Keeping the app locked -------------------------------------------------- */

/**
 * Shows the lock screen when the app opens, and when you come back to it after
 * it's been in the background longer than you chose. While it's in the
 * background a plain cover hides your chats from the recent apps view.
 */
export function AppLock({ children }: { children: ReactNode }) {
  const background = lockShades(useColors()).middle;
  const { session, profile, partner, couple } = useSession();
  const userId = session?.user.id;
  const [settings, setSettings] = useState<LockSettings | null>(null);
  const [locked, setLocked] = useState(true);
  const [covered, setCovered] = useState(false);

  const reload = useCallback(async () => {
    setSettings(await readLock());
  }, []);

  // Read the settings when the app opens, and again after signing in or out.
  useEffect(() => {
    readLock().then((s) => {
      setSettings(s);
      if (!s.on) setLocked(false);
    });
  }, [userId]);

  // Kept on this phone, so the lock screen can greet you by name (and on the right days) at once.
  useEffect(() => {
    if (profile) rememberPerson(personFrom(profile, partner, couple));
  }, [profile, partner, couple]);

  const on = !!settings?.on;
  const after = settings?.after ?? 0;
  useEffect(() => {
    if (!on) return;
    let leftAt = 0;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        if (leftOnPurpose()) return;
        leftAt = Date.now();
        setCovered(true);
      } else if (state === 'active') {
        const since = leftAt;
        leftAt = 0;
        // "Right away" still allows a few seconds, for pulling down the notification shade.
        if (since && !leftOnPurpose() && Date.now() - since > Math.max(after * 1000, 5000)) setLocked(true);
        setCovered(false);
      }
    });
    return () => sub.remove();
  }, [on, after]);

  // A window on a computer often stays open and on screen after you've walked away, so it also locks
  // once nobody has touched the mouse or keyboard for a while.
  useEffect(() => {
    if (!onComputer || !on) return;
    let last = Date.now();
    const used = () => {
      last = Date.now();
    };
    const events = ['pointermove', 'pointerdown', 'keydown', 'wheel'] as const;
    events.forEach((e) => window.addEventListener(e, used, { passive: true, capture: true }));
    const timer = setInterval(() => {
      if (Date.now() - last > IDLE_MS) setLocked(true);
    }, 5000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, used, { capture: true }));
      clearInterval(timer);
    };
  }, [on]);

  const signedIn = !!session;
  const unlock = useCallback(() => setLocked(false), []);
  const lockNow = useCallback(() => setLocked(true), []);

  return (
    <LockContext.Provider value={{ settings: settings ?? OFF, reload, unlocked: settings !== null && !(on && locked), lockNow }}>
      {children}
      {signedIn && (settings === null || (on && covered && !locked)) && <View style={[StyleSheet.absoluteFill, { backgroundColor: background }]} />}
      {signedIn && on && locked && settings && <LockScreen settings={settings} onUnlock={unlock} />}
    </LockContext.Provider>
  );
}
