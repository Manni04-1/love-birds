/**
 * Finding messages that are only emoji, so the chat can show them big. Written with plain ranges
 * rather than Unicode property escapes so it reads the same on every phone.
 */

// One picture: a symbol from the older blocks, or anything from the emoji planes (but not a flag letter).
const PICT =
  '(?:[\\u00A9\\u00AE\\u203C\\u2049\\u2122\\u2139\\u2194-\\u21AA\\u231A-\\u23FF\\u24C2\\u25AA-\\u27BF\\u2934\\u2935\\u2B05-\\u2B55\\u3030\\u303D\\u3297\\u3299]' +
  '|\\uD83C[\\uDC00-\\uDDE5\\uDE00-\\uDFFF]|[\\uD83D\\uD83E][\\uDC00-\\uDFFF])';
// What can follow a picture: the colour switch, a skin tone, or the letters of a tag flag such as England's.
const MOD = '(?:\\uFE0F|\\uD83C[\\uDFFB-\\uDFFF]|\\uDB40[\\uDC20-\\uDC7F])*';
const FLAG = '\\uD83C[\\uDDE6-\\uDDFF]\\uD83C[\\uDDE6-\\uDDFF]';
const KEYCAP = '[0-9#*]\\uFE0F?\\u20E3';
// Pictures joined into one, like a family or a heart on fire.
const ONE = `(?:${FLAG}|${KEYCAP}|${PICT}${MOD}(?:\\u200D${PICT}${MOD})*)`;

const ONLY = new RegExp(`^\\s*(?:${ONE}\\s*){1,3}$`);
const EACH = new RegExp(ONE, 'g');

/** The emoji in a message that is nothing but one to three emoji, or an empty list. */
export function onlyEmoji(text: string | null | undefined): string[] {
  if (!text || text.length > 64 || !ONLY.test(text)) return [];
  return text.match(EACH) ?? [];
}

const HEARTS = ['❤', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '🩷', '💕', '💖', '💗', '💓', '💞', '💘', '💝', '❣'];
/** Emoji that burst up both screens when one is sent on its own. Hearts float as heart shapes. */
export const BURSTS = ['😍', '🥰', '😘', '💋', '😂', '🤣', '🔥', '🎉', '🥳', '😻'];

/**
 * What floats up the screen when a message is only emoji: '❤️' for heart shapes, one of BURSTS,
 * or null when it doesn't burst.
 */
export function burstFor(text: string | null | undefined): string | null {
  const list = onlyEmoji(text);
  if (!list.length) return null;
  const first = list[0].replace(/️/g, '');
  if (HEARTS.includes(first)) return '❤️';
  return BURSTS.includes(first) ? first : null;
}
