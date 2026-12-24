import { ANIMALS } from './animals';

/** Sticker captions. A sticker is saved as animal:caption, so never change a key. */
export const STICKER_CAPTIONS: { key: string; text: string; extra: string }[] = [
  { key: 'miss-you', text: 'Miss you!', extra: '🥺' },
  { key: 'love-you', text: 'Love you', extra: '❤️' },
  { key: 'good-morning', text: 'Good morning', extra: '☀️' },
  { key: 'good-night', text: 'Good night', extra: '🌙' },
  { key: 'hugs', text: 'Hugs', extra: '🤗' },
  { key: 'kisses', text: 'Kisses', extra: '💋' },
  { key: 'sorry', text: 'Sorry…', extra: '🥀' },
  { key: 'proud-of-you', text: 'Proud of you', extra: '🏆' },
  { key: 'on-my-way', text: 'On my way', extra: '🏃' },
  { key: 'hungry', text: 'Hungry!', extra: '🍕' },
  { key: 'thinking-of-you', text: 'Thinking of you', extra: '💭' },
  { key: 'yay', text: 'Yay!', extra: '🎉' },
  { key: 'busy', text: 'Busy, talk soon', extra: '💼' },
  { key: 'come-home', text: 'Come home', extra: '🏠' },
  { key: 'you-got-this', text: 'You got this', extra: '💪' },
  { key: 'hehe', text: 'Hehe', extra: '😜' },
  { key: 'thank-you', text: 'Thank you', extra: '💐' },
  { key: 'so-excited', text: 'So excited!', extra: '🤩' },
  { key: 'sulking', text: 'I’m sulking', extra: '💢' },
  { key: 'behave', text: 'Behave…', extra: '😈' },
];

/** The two of you together on one sticker. Saved like an animal, as duo:caption. */
export const DUO_KEY = 'duo';

/** Captions where a drawn animal looks sad, and where it waves from close up. The rest are happy. */
const SAD = ['miss-you', 'sorry', 'sulking', 'come-home'];
const CLOSE = ['good-morning', 'on-my-way', 'you-got-this', 'proud-of-you', 'hehe', 'behave', 'thinking-of-you', 'thank-you', 'busy'];

export type StickerMood = 'happy' | 'sad' | 'close';

export type ParsedSticker = { animal: string; emoji: string; text: string; extra: string; mood: StickerMood };

/** Reads a saved sticker such as lion:miss-you. Unknown parts fall back gently. */
export function parseSticker(sticker: string | null | undefined): ParsedSticker | null {
  if (!sticker) return null;
  const [animal, caption] = sticker.split(':');
  // A hug or a kiss from the chat is saved as hug:animal or kiss:animal, with the animal of whoever sent it.
  if (animal === 'hug' || animal === 'kiss')
    return { animal: caption, emoji: ANIMALS.find((x) => x.key === caption)?.emoji ?? '🦜', text: animal === 'hug' ? 'Sent a hug' : 'Sent a kiss', extra: animal === 'hug' ? '🤗' : '💋', mood: 'happy' };
  const a = ANIMALS.find((x) => x.key === animal);
  const cap = STICKER_CAPTIONS.find((x) => x.key === caption);
  return {
    animal,
    emoji: animal === DUO_KEY ? '💑' : (a?.emoji ?? '🦜'),
    text: cap?.text ?? (caption ? caption.replace(/-/g, ' ') : ''),
    extra: cap?.extra ?? '💕',
    mood: SAD.includes(caption) ? 'sad' : CLOSE.includes(caption) ? 'close' : 'happy',
  };
}

export type Touch = 'hug' | 'kiss';

/** A hug or a kiss sent in the chat and the animal of whoever sent it, or null when it's neither. */
export function touchOf(sticker: string | null | undefined): { kind: Touch; from: string } | null {
  const m = /^(hug|kiss):(.+)$/.exec(sticker ?? '');
  return m ? { kind: m[1] as Touch, from: m[2] } : null;
}
