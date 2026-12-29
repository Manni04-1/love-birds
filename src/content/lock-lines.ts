/**
 * What the panda and the kangaroo say on the lock screen. The panda is sweet, affectionate and a
 * bit dramatic. The kangaroo is funny, a little sarcastic, and loves teasing the panda.
 */
export type Speaker = 'panda' | 'kangaroo';
export type Tone = 'cute' | 'romantic' | 'cheeky' | 'minimal';

export type Line = {
  who: Speaker;
  text: string;
  /** Talks about the other animal, so it's skipped for the person whose animal that is. */
  about?: Speaker;
};

const p = (text: string, about?: Speaker): Line => ({ who: 'panda', text, about });
const k = (text: string, about?: Speaker): Line => ({ who: 'kangaroo', text, about });

/** Nothing here gives away what's inside the app: anyone holding the phone can read it. */
export const LINES: Record<Exclude<Tone, 'minimal'>, Line[]> = {
  cute: [
    p('I kept your seat warm.'),
    p('I have something to tell you…'),
    p('I counted the minutes. There were lots.'),
    p('Is it hug o’clock yet?'),
    p('I practised my wave all day. Did you see it?'),
    p('I saved you the last bamboo. Almost.'),
    k('Panda has been waiting for you!', 'panda'),
    k('I promise I haven’t touched your snacks.'),
    k('There’s room in my pouch if you’re cold.'),
    k('I hopped here as fast as I could.'),
    k('Panda waved at the door for an hour. The door didn’t wave back.', 'panda'),
    k('You smell like good news.'),
  ],
  romantic: [
    p('Have you told someone you love them today?'),
    p('My favourite sound is you coming back.'),
    p('Every little heart in here is for you.'),
    p('Someone’s heart just did a little jump.'),
    p('Home isn’t a place. It’s this.'),
    k('Don’t tell anyone, but I missed you too.'),
    k('You two are my favourite story.'),
    k('I looked it up. You’re somebody’s whole world.'),
    k('Even I get soft when you walk in.'),
    k('Panda sighed when you left. Very romantic. Very loud.', 'panda'),
  ],
  cheeky: [
    p('Five kisses before you enter!'),
    p('I’m not dramatic. I only fainted twice.'),
    p('Password hint: you’re cute.'),
    p('Kangaroo cried at an advert. I have witnesses.', 'kangaroo'),
    p('You took your time. I aged.'),
    k('You better have brought snacks.'),
    k('Oh, it’s you. Good. I was running out of jokes.'),
    k('Panda says hi. Panda says a lot of things.', 'panda'),
    k('Entry fee: one kiss. I don’t make the rules.'),
    k('Act natural. We were talking about you.'),
  ],
};

/** The first digit, and the last one but one. */
export const TYPING: Line[] = [p('Ooooh, it’s happening!'), p('Eek! Here we go!'), k('Ooh, somebody knows the secret.')];
export const NEARLY: Line[] = [k('Almost there, superstar!'), k('One more! One more!'), p('So close, I can feel it!')];
export const WRONG: Line[] = [
  p('Hmm… that’s not our secret code!'),
  p('Hmm? That doesn’t look right…'),
  p('Oh no. My paws are sweating. Try again?'),
  k('Bold guess. Wrong, but bold.'),
  k('Your thumb slipped. We’ll say it slipped.'),
];
export const LOCKED_OUT: Line[] = [p('Let’s all take a deep breath together.'), k('Time out. I’ll hum something while we wait.')];
export const WOKEN: Line[] = [p('I wasn’t asleep! I was resting my eyes.'), k('Huh? What? I was guarding the door.')];
export const RIGHT: Line[] = [k('LET’S GOOO! ❤️'), p('It’s you!'), k('Told you it was them.'), p('Yay, come in!'), k('In you hop.')];
export const DANCING: Line[] = [k('You found our dance! Nobody was meant to see that.'), p('Five taps! Now we have to dance.')];
export const KISS: Line = p('Mwah! 💋');
export const WINK: Line = k('😉 That one’s just for you.');

/** Now and then one of these pops up just after you unlock. */
export const DECREES: Line[] = [
  p('Panda says you’re legally required to give a kiss today.', 'panda'),
  p('Panda has ruled: one long hug before bedtime.', 'panda'),
  p('Panda demands a compliment for someone. You know who.', 'panda'),
  k('Kangaroo bets you can’t make someone laugh before lunch.', 'kangaroo'),
  k('Kangaroo says you owe someone a dance. A silly one.', 'kangaroo'),
  k('Kangaroo hid a kiss somewhere. Go and find it.', 'kangaroo'),
];

/** The lines this person can hear: nobody is told that they're waiting for themselves. */
export function linesFor(lines: Line[], animal: string | null | undefined, who: Speaker | 'both' = 'both'): Line[] {
  const heard = lines.filter((l) => l.about !== animal || !l.about);
  const chosen = who === 'both' ? heard : heard.filter((l) => l.who === who);
  return chosen.length ? chosen : heard;
}

/** Picks one that hasn't been said lately. `recent` is oldest first. */
export function pickLine(lines: Line[], recent: string[] = [], roll = Math.random()): Line | null {
  if (!lines.length) return null;
  const fresh = lines.filter((l) => !recent.includes(l.text));
  const from = fresh.length ? fresh : lines;
  return from[Math.min(from.length - 1, Math.floor(roll * from.length))];
}
