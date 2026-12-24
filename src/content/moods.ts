/** What a mood's panel is coloured. */
const TINT = { love: '#E0527A', sunny: '#E2A126', calm: '#3E9C7B', tired: '#8A7CC2', blue: '#4F86CC', spicy: '#C255C4', hot: '#D9653B' } as const;

/** The moods you can pick on Home. */
export const MOODS: { emoji: string; word: string; tint: string }[] = [
  { emoji: '🥰', word: 'In love', tint: TINT.love },
  { emoji: '😊', word: 'Happy', tint: TINT.sunny },
  { emoji: '🥺', word: 'Missing you', tint: TINT.blue },
  { emoji: '🤗', word: 'Need a hug', tint: TINT.love },
  { emoji: '❤️', word: 'Romantic', tint: TINT.love },
  { emoji: '😏', word: 'Cheeky', tint: TINT.spicy },
  { emoji: '😝', word: 'Playful', tint: TINT.spicy },
  { emoji: '🤪', word: 'Silly', tint: TINT.spicy },
  { emoji: '🥳', word: 'Excited', tint: TINT.sunny },
  { emoji: '😌', word: 'Calm', tint: TINT.calm },
  { emoji: '😎', word: 'Confident', tint: TINT.calm },
  { emoji: '🙏', word: 'Grateful', tint: TINT.calm },
  { emoji: '🥱', word: 'Tired', tint: TINT.tired },
  { emoji: '😴', word: 'Sleepy', tint: TINT.tired },
  { emoji: '🤯', word: 'Busy', tint: TINT.hot },
  { emoji: '😤', word: 'Stressed', tint: TINT.hot },
  { emoji: '😔', word: 'Low', tint: TINT.blue },
  { emoji: '😢', word: 'Sad', tint: TINT.blue },
  { emoji: '🤒', word: 'Unwell', tint: TINT.tired },
  { emoji: '🙈', word: 'Shy', tint: TINT.love },
];

/** The five on Home itself, one tap each. The rest are behind More. */
export const QUICK_MOODS = MOODS.slice(0, 5);

/** A mood's colour, or null for one that isn't on the list. */
export const moodTint = (emoji: string | null | undefined): string | null => MOODS.find((m) => m.emoji === emoji)?.tint ?? null;
