import type { Line, Speaker, Tone } from './lock-lines';

/**
 * The tiny scenes the panda and the kangaroo play when the lock screen opens. They run beside the
 * keypad, which works from the first moment: a tap or a digit ends the scene.
 */

/** How one of them is drawn: waving, laughing, or waiting for you with big eyes. */
export type Pose = 'wave' | 'joy' | 'wait';
export type Prop = 'mug' | 'phone' | 'pillow' | 'sign' | 'heart';
/** The movement when the beat starts. Leaning is towards the other one. */
export type Act = 'hop' | 'giggle' | 'lean' | 'yawn';
/** The waiting drawings hold a sign that something always has to cover. */
export type Part = { pose: Exclude<Pose, 'wait'>; prop?: Prop; act?: Act } | { pose: 'wait'; prop: Prop; act?: Act };

/** One line, and what both of them are doing while it's said. */
export type Beat = { line: Line; kangaroo: Part; panda: Part };

/** When a scene fits. Without one, it fits any time. */
export type When = 'first' | 'morning' | 'night' | 'away' | 'again' | 'birthday' | 'hearts';

export type Script = {
  id: string;
  when?: When;
  /** Only for this way of talking. */
  tone?: Tone;
  sofa?: boolean;
  /** The kangaroo comes running in from the side. */
  run?: boolean;
  /** Little hearts rise above them. */
  hearts?: boolean;
  beats: Beat[];
};

const say = (who: Speaker, text: string, kangaroo: Part, panda: Part): Beat => ({ line: { who, text }, kangaroo, panda });
const P = 'panda' as const;
const K = 'kangaroo' as const;
const wave: Part = { pose: 'wave' };
const joy: Part = { pose: 'joy' };

/** Like the other lines, nothing here gives away what's inside the app. */
export const SCRIPTS: Script[] = [
  // The very first time: a little longer.
  {
    id: 'intro', when: 'first', sofa: true, hearts: true,
    beats: [
      say(P, 'I think someone’s here…', { pose: 'wave', act: 'lean' }, { pose: 'wait', prop: 'phone' }),
      say(K, 'FINALLY! 🥹', { pose: 'joy', act: 'hop' }, joy),
      say(P, 'Someone’s been waiting for you ❤️', { pose: 'wave', prop: 'heart' }, wave),
    ],
  },

  // Any time.
  {
    id: 'finally', sofa: true, hearts: true,
    beats: [
      say(P, 'I think someone’s here…', { pose: 'wave', act: 'lean' }, { pose: 'wait', prop: 'phone' }),
      say(K, 'FINALLY! 🥹', { pose: 'wave', prop: 'heart', act: 'hop' }, wave),
    ],
  },
  {
    id: 'natural', run: true,
    beats: [say(P, 'Quick! Act natural!', joy, { pose: 'joy', act: 'hop' }), say(K, 'I AM acting natural!', wave, { pose: 'wave', act: 'lean' })],
  },
  {
    id: 'impatient',
    beats: [say(K, 'How long does it take to type four numbers?', { pose: 'wave', act: 'lean' }, wave), say(P, 'Be patient!', wave, { pose: 'wave', act: 'lean' })],
  },
  {
    id: 'spot', sofa: true, hearts: true,
    beats: [say(P, 'There you are!', wave, { pose: 'joy', act: 'hop' }), say(K, 'We saved you a spot!', { pose: 'wave', prop: 'heart', act: 'hop' }, wave)],
  },
  {
    id: 'giggles',
    beats: [
      say(K, 'So I told the door: you’re a-door-able.', { pose: 'joy', act: 'giggle' }, wave),
      say(P, 'Hehehe. Stop it. My tummy hurts.', { pose: 'joy', act: 'giggle' }, { pose: 'joy', act: 'giggle' }),
    ],
  },
  {
    id: 'excited', run: true, hearts: true,
    beats: [say(K, 'You’re here! You’re here! You’re here!', { pose: 'joy', act: 'hop' }, wave), say(P, 'Breathe, Kangaroo. Breathe.', { pose: 'wave', prop: 'heart' }, { pose: 'wave', act: 'lean' })],
  },
  {
    id: 'crumbs', sofa: true,
    beats: [say(P, 'Did you clean up the crumbs?', wave, { pose: 'wave', act: 'lean' }), say(K, 'What crumbs? I see no crumbs.', { pose: 'wave', act: 'hop' }, wave)],
  },
  {
    id: 'first-hop', tone: 'romantic', hearts: true,
    beats: [say(K, 'Do you believe in love at first hop?', { pose: 'wave', act: 'hop' }, wave), say(P, 'I do now ❤️', { pose: 'wave', prop: 'heart' }, { pose: 'joy', act: 'lean' })],
  },
  {
    id: 'soft', tone: 'romantic', sofa: true, hearts: true,
    beats: [say(P, 'My heart just did a little jump.', wave, { pose: 'joy', act: 'hop' }), say(K, 'Mine too. Don’t tell anyone.', { pose: 'wave', prop: 'heart', act: 'lean' }, wave)],
  },
  {
    id: 'entry-fee', tone: 'cheeky',
    beats: [say(P, 'Do we let them in?', wave, { pose: 'wave', act: 'lean' }), say(K, 'Only if they brought snacks.', { pose: 'wave', act: 'lean' }, joy)],
  },
  {
    id: 'about-you', tone: 'cheeky', run: true,
    beats: [say(K, 'Shh, stop talking about them!', { pose: 'joy', act: 'lean' }, joy), say(P, 'You started it!', wave, { pose: 'wave', act: 'hop' })],
  },

  // Sleepy mornings.
  {
    id: 'coffee', when: 'morning', sofa: true,
    beats: [say(P, '*yaaawn* Is it morning already?', { pose: 'wave', prop: 'mug' }, { pose: 'joy', act: 'yawn' }), say(K, 'Coffee first. Then cuddles.', { pose: 'wave', prop: 'mug', act: 'lean' }, wave)],
  },
  {
    id: 'five-minutes', when: 'morning', sofa: true,
    beats: [say(P, 'Five more minutes…', { pose: 'wave', prop: 'mug' }, { pose: 'wait', prop: 'pillow', act: 'yawn' }), say(K, 'You said that an hour ago.', { pose: 'wave', prop: 'mug', act: 'lean' }, { pose: 'joy', act: 'yawn' })],
  },
  // Late.
  {
    id: 'goodnight', when: 'night', sofa: true,
    beats: [say(P, 'I can’t sleep without a goodnight.', wave, { pose: 'wait', prop: 'pillow' }), say(K, 'Good thing someone’s here.', { pose: 'wave', prop: 'heart', act: 'lean' }, joy)],
  },
  // Not opened yesterday or today.
  {
    id: 'quiet', when: 'away', hearts: true,
    beats: [say(P, 'It’s been so quiet…', { pose: 'wait', prop: 'sign' }, { pose: 'wait', prop: 'pillow' }), say(K, 'Not anymore! 🥹', { pose: 'joy', act: 'hop' }, { pose: 'joy', act: 'hop' })],
  },
  {
    id: 'sign', when: 'away', hearts: true,
    beats: [say(K, 'I made a sign and everything.', { pose: 'wait', prop: 'sign' }, { pose: 'wait', prop: 'phone' }), say(P, 'Put it down, they’re HERE!', { pose: 'wave', prop: 'heart' }, { pose: 'joy', act: 'hop' })],
  },
  // Back within a few minutes.
  {
    id: 'knew-it', when: 'again',
    beats: [say(K, 'Back already? I knew it.', { pose: 'wave', act: 'hop' }, wave), say(P, 'We can’t get enough of you either.', wave, { pose: 'joy', act: 'lean' })],
  },
  {
    id: 'forgot', when: 'again',
    beats: [say(P, 'Did you forget something?', wave, { pose: 'wave', act: 'lean' }), say(K, 'A kiss, probably.', { pose: 'wave', prop: 'heart', act: 'hop' }, joy)],
  },
  // Big days.
  {
    id: 'cake', when: 'birthday', hearts: true,
    beats: [say(P, 'Did you hide the cake?', wave, { pose: 'wave', act: 'lean' }), say(K, 'Cake? What cake? There’s no cake. 🎂', { pose: 'joy', act: 'giggle' }, joy)],
  },
  {
    id: 'fancy', when: 'hearts', hearts: true,
    beats: [say(P, 'Do I look fancy enough for today?', wave, { pose: 'wave', act: 'lean' }), say(K, 'You look like a love letter.', { pose: 'wave', prop: 'heart', act: 'hop' }, joy)],
  },
];

/** The scenes that fit right now, skipping ones played lately. `played` is oldest first, or null if none ever were. */
export function pickScript({ when, tone, played, roll = Math.random() }: { when: When[]; tone: Tone; played: string[] | null; roll?: number }): Script {
  const intro = SCRIPTS[0];
  if (!played) return intro;
  const lately = (s: Script) => played.includes(s.id);
  // Being away, back in a minute, or a big day matters more than anything else.
  const special = SCRIPTS.filter((s) => s.when && ['away', 'again', 'birthday', 'hearts'].includes(s.when) && when.includes(s.when));
  const usual = SCRIPTS.filter((s) => (!s.when || when.includes(s.when)) && (!s.tone || s.tone === tone) && s !== intro && !special.includes(s));
  // The time of day comes up twice as often as the rest.
  const pool = [...usual, ...usual.filter((s) => s.when)].filter((s) => !lately(s));
  const fresh = special.filter((s) => !lately(s));
  const from = fresh.length ? fresh : pool.length ? pool : usual;
  return from[Math.min(from.length - 1, Math.floor(roll * from.length))];
}

/** How long a line stays before the next one: long enough to read, never long enough to wait for. */
export const beatMs = (line: Line) => Math.min(2000, Math.max(1300, 900 + line.text.length * 26));
