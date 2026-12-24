import type { IdeaCategory } from '@/content/ideas';

export type BubbleStyle = 'hearts' | 'roses' | 'stars' | 'waves' | 'letter' | 'clouds' | 'daisies' | 'bamboo';

export type Profile = {
  id: string;
  name: string;
  couple_id: string | null;
  /** Chat bubble look: fuchsia with hearts, or thorny vines with roses. Null until chosen. */
  bubble?: BubbleStyle | null;
  /** Extra question decks switched on: 0 off, 1 flirty, 2 flirty and erotic. */
  heat?: number | null;
  /** App theme: rose, steampunk, meadow, serengeti, diani, starry or golden. */
  theme?: string | null;
  /** YYYY-MM-DD */
  birthday?: string | null;
  /** The animal that stands for you, from src/content/animals.ts. Null shows your initial. */
  animal?: string | null;
  /** classic, playful or handwritten. */
  font?: string | null;
  /** What you call your partner in the app, such as "Babe". */
  partner_nickname?: string | null;
  /** Set on your partner's profile only: their own name, when you've given them a pet name. */
  real_name?: string;
  /** Notifications say "New message" instead of showing what your partner wrote. */
  private_notifications?: boolean | null;
  /** The chime your phone plays for notifications, from src/lib/chimes.ts. Null is the original. Missing until chimes.sql has run. */
  chime?: string | null;
};

export type Couple = {
  id: string;
  invite_code: string | null;
  invite_expires_at: string | null;
  together_since: string | null;
};

export type Plan = {
  id: string;
  couple_id: string;
  title: string;
  /** YYYY-MM-DD */
  day: string;
  /** HH:MM:SS, or null for all day */
  time: string | null;
  note: string | null;
  remind: boolean;
  created_by: string;
  created_at: string;
  /** The last day of a plan that lasts several days. Missing until calendar.sql has run. */
  end_day?: string | null;
  /** daily, weekly, fortnightly, monthly or yearly. */
  repeats?: string | null;
  /** The last day a repeating plan can start. */
  repeat_until?: string | null;
  /** Start days of times that were skipped. */
  skip_days?: string[] | null;
  /** The plan's emoji, also for notifications and widgets. Missing until plan-icons.sql has run. */
  emoji?: string | null;
  /** A drawn icon (a Material Symbol) picked instead of an emoji. */
  glyph?: string | null;
};

export type Message = {
  id: string;
  couple_id: string;
  sender_id: string;
  body: string | null;
  image_path: string | null;
  hearted: boolean;
  read_at: string | null;
  created_at: string;
  /** The message this one answers. */
  reply_to?: string | null;
  /** Set when the message waits to be delivered later. */
  deliver_at?: string | null;
  delivered_at?: string | null;
  edited_at?: string | null;
  unsent_at?: string | null;
  audio_path?: string | null;
  audio_ms?: number | null;
  /** An animal sticker, such as lion:miss-you. */
  sticker?: string | null;
  /** The photo of the day this message answers, and the day it was for. */
  quote_photo?: string | null;
  quote_day?: string | null;
  /** The latest pin on the message, and who made it. */
  pinned_at?: string | null;
  pinned_by?: string | null;
  /** Everyone's pin on the message: user id to when they pinned it. Missing until own-pins.sql has run. */
  pins?: Record<string, string> | null;
  /** Sent with hearts, confetti, kisses or stars filling the screen. */
  effect?: string | null;
  /** A talk deck card sent into the chat: its deck (light, deep, flirty or erotic). The question is the body. */
  talk_card?: string | null;
  /** A daily question sent into the chat to talk about: the day it was for. The question and both answers are the body. */
  daily_day?: string | null;
  /** Said loud (big and shaking) or whispered (small and fading in). */
  tone?: string | null;
  /** Arrives covered, and your partner scratches it off to see it. */
  secret?: boolean | null;
  /** When your partner scratched off a secret message, or opened a spicy photo. */
  revealed_at?: string | null;
  /** A spicy photo: how it's covered ('steam', or 'sticker:<emoji>:<x>:<y>:<size>'). Spicy photos are secrets too. */
  spicy?: string | null;
  /** A spicy photo that burns 10 seconds after it's opened. */
  view_once?: boolean | null;
  /** A spicy photo that stays locked until a spicy photo comes back, and when one did. */
  pair_ask?: boolean | null;
  paired_at?: string | null;
  /** A spicy photo sent back to unlock this one. */
  pair_of?: string | null;
  /** When a view-once photo burned. Its photo is gone. */
  burned_at?: string | null;
};

/** One person's reaction to a message. A null emoji means it was taken back. */
export type Reaction = { message_id: string; user_id: string; emoji: string | null; updated_at: string };

/**
 * An open-when letter. The body (and photo) are null for a letter to you that you haven't opened yet.
 * A time capsule has an unlock_at and can't be opened before then.
 */
export type Letter = {
  id: string;
  from_user: string;
  occasion: string;
  body: string | null;
  opened_at: string | null;
  created_at: string;
  unlock_at?: string | null;
  photo_path?: string | null;
};

export type BucketItem = {
  id: string;
  couple_id: string;
  title: string;
  emoji: string | null;
  created_by: string;
  done_on: string | null;
  memory_id: string | null;
  created_at: string;
};

export type Memory = {
  id: string;
  couple_id: string;
  happened_on: string;
  caption: string;
  place: string | null;
  photo_path: string | null;
  created_by: string;
  created_at: string;
  memory_loves?: { user_id: string }[];
  /** A bit of your chat kept with the memory, oldest line first. Missing until love-notes.sql has run. */
  chat?: ChatLine[] | null;
};

/** One line of a chat kept with a memory: who said it, the words and when. */
export type ChatLine = { by: string; text: string; at: string };

/** category is the theme of a themed day's question, once love-jar.sql has run. The everyday ones have none. */
export type Question = { id: number; text: string; category?: QuestionCategory | null };

export type QuestionCategory = 'fun' | 'deep' | 'flirty' | 'intimate';

export type Answer = {
  day: string;
  question_id: number;
  user_id: string;
  /** Null when it's your partner's answer and you haven't answered yet. */
  body: string | null;
  created_at: string;
  /** Set once the answer has been changed (it can be changed once). */
  edited_at?: string | null;
};

export type DateIdea = {
  id: string;
  /** Set for built-in ideas. */
  slug: string | null;
  /** Set for ideas you two added. */
  couple_id: string | null;
  title: string;
  details: string | null;
  category: IdeaCategory;
  /** 0 free to 3 splurge, or null for your own ideas. */
  cost: number | null;
  created_by: string | null;
  created_at: string;
};

export type DateMatch = {
  couple_id: string;
  idea_id: string;
  matched_at: string;
  event_id: string | null;
  memory_id: string | null;
  done_on: string | null;
  date_ideas: DateIdea | null;
  events: Pick<Plan, 'id' | 'day' | 'time'> | null;
};

/** One question in a game, from get_game_answers(). Your partner's picks stay null until you've answered. */
export type GameAnswer = {
  question_key: string;
  my_choice: number | null;
  my_guess: number | null;
  partner_answered: boolean;
  partner_choice: number | null;
  partner_guess: number | null;
};

/** Tonight: the latest thing you're deciding together, from get_tonight(). */
export type Decider = {
  id: string;
  kind: 'eat' | 'watch' | 'do';
  options: { key: string; emoji: string; label: string }[];
  created_by: string;
  /** Who has swiped through every option. */
  done_by: string[];
  winner: string | null;
  decided_at: string | null;
  created_at: string;
  /** Your own swipes: option key to liked. */
  mine: Record<string, boolean>;
};

export type ListName = 'groceries' | 'todo' | 'watch';

export type ListItem = {
  id: string;
  couple_id: string;
  list: ListName;
  text: string;
  done_at: string | null;
  done_by: string | null;
  created_by: string;
  created_at: string;
};

export type HomeSafe = { id: number; from_user: string; kind: 'ask' | 'safe'; created_at: string };

export type Wish = {
  id: string;
  couple_id: string;
  user_id: string;
  title: string;
  emoji: string | null;
  note: string | null;
  link: string | null;
  received_on: string | null;
  created_at: string;
};

export type Milestone = {
  id: string;
  couple_id: string;
  title: string;
  emoji: string | null;
  /** YYYY-MM-DD */
  happened_on: string;
  note: string | null;
  yearly: boolean;
  created_by: string;
  created_at: string;
};

export type Coupon = {
  id: string;
  couple_id: string;
  from_user: string;
  title: string;
  emoji: string | null;
  note: string | null;
  redeemed_at: string | null;
  done_at: string | null;
  created_at: string;
  /** Turned up on its own, from Love Birds. Missing until love-jar.sql has run. */
  surprise?: boolean;
};

export type JarKind = 'reason' | 'compliment' | 'memory' | 'message';

/** A note in the Love Jar. kind and body stay null on your partner's until you pull it out. */
export type JarNote = { id: string; from_user: string; kind: JarKind | null; body: string | null; opened_at: string | null; created_at: string };

export type Fund = {
  id: string;
  couple_id: string;
  title: string;
  emoji: string | null;
  /** Kenyan shillings. */
  target: number;
  bucket_item: string | null;
  reached_at: string | null;
  created_by: string;
  created_at: string;
};

export type FundEntry = { id: string; fund_id: string; user_id: string; amount: number; note: string | null; created_at: string };
