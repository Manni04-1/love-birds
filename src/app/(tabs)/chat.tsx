import AsyncStorage from '@react-native-async-storage/async-storage';
import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } from 'expo-audio';
import * as Clipboard from 'expo-clipboard';
import { randomUUID } from 'expo-crypto';
import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ActivityIndicator, Animated, FlatList, PanResponder, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemeBackdrop } from '@/components/backdrop';
import { useReducedMotion } from '@/components/hero';
import { ChatIou } from '@/components/iou';
import { buzz, ChatLoadFailed, ChatSkeleton, HoldToConfirm, LiquidHeart, MessageMenu, type Anchor } from '@/components/chat-feel';
import { ChatSide, SIDE_WIDTH } from '@/components/chat-side';
import { Composer, type ComposerHandle } from '@/components/composer';
import { HoverTools, type HoverTool } from '@/components/hover-tools';
import { KeyboardPad } from '@/components/keyboard-pad';
import { PinBoard } from '@/components/pin-board';
import { firstLink, LinkedText, LinkPreview } from '@/components/links';
import { BigEmoji, HugBadge, HugScene, isTone, Scratch, toneText, ToneIn, TONES, type HugPlay, type Tone } from '@/components/chat-fun';
import { bubbleGutter, bubbleInk, LoveBubble } from '@/components/love-bubble';
import { EFFECTS, effectEmoji, isEffect, MessageEffect, type Effect } from '@/components/message-effect';
import { PartnerCard } from '@/components/partner-card';
import { ChatPhoto, Photo } from '@/components/photo';
import { PhotoEditor } from '@/components/photo-editor';
import { PhotoViewer, type ViewerPhoto } from '@/components/photo-viewer';
import { SongCard } from '@/components/song-card';
import { encodeCover, SpicyOptions, SpicyPhoto, spicyStatus, StickerPlacer, type SpicyPick } from '@/components/spicy';
import { StickerArt, StickerPicker } from '@/components/sticker';
import { DailyCardBubble, dailySnippet } from '@/components/daily-card';
import { isTalkLevel, TalkCardBubble } from '@/components/talk-card';
import { Avatar, Button, DateField, Glyph, IconButton, Row, Sheet, T } from '@/components/ui';
import { TypingCritter } from '@/components/typing-critter';
import { useVoicePlayback, VoiceNote, VoiceRecorder, type RecorderHandle } from '@/components/voice';
import { levelInfo } from '@/content/games';
import { parseSticker, touchOf, type Touch } from '@/content/stickers';
import { addDays, clockLabel, dayLabel, daysBetween, parseISODate, toISODate, today } from '@/lib/dates';
import { useDesk } from '@/lib/desk';
import { onComputer, rightClick } from '@/lib/device';
import { useDropPhotos } from '@/lib/drop-photos';
import { burstFor, onlyEmoji } from '@/lib/emoji';
import { hashRank } from '@/lib/games';
import { go } from '@/lib/go';
import { whileAway } from '@/lib/lock';
import { setVibe, songKey, songLink, useSongs, withoutLink, type Song, type SongInfo } from '@/lib/music';
import { cancelMessageReminder, messageReminders, remindAboutMessage, setChatOpen } from '@/lib/notifications';
import { MAX_PHOTOS, pickPhotos, photosFromFiles, takeDraftPhoto, uploadPhoto, type DraftPhoto } from '@/lib/photos';
import { inOrder, pinnedAt, pinsOf, withPin } from '@/lib/pins';
import { REACTIONS, useRoom } from '@/lib/room';
import { useColorScheme } from '@/lib/scheme';
import { useCouple } from '@/lib/session';
import { friendlyError, supabase } from '@/lib/supabase';
import { alpha, radius, space, tabBarInset, useColors } from '@/lib/theme';
import type { Message, Reaction } from '@/lib/types';
import { deleteRecording, durationLabel, uploadVoiceNote } from '@/lib/voice';

const EDIT_WINDOW = 15 * 60 * 1000;
/** How many of the newest messages the chat loads when it opens, and how many more each time you reach the top. */
const NEWEST = 200;
const EARLIER = 100;

/** When a message counts as sent: its delivery time if it was scheduled. */
const sentAt = (m: Message) => m.deliver_at ?? m.created_at;
const now = () => Date.now();
const waiting = (m: Message) => !!m.deliver_at && new Date(m.deliver_at).getTime() > now();
/** You can change or unsend your message for 15 minutes, or any time before a scheduled one goes. */
const changeable = (m: Message) => !m.unsent_at && (waiting(m) || now() - new Date(sentAt(m)).getTime() < EDIT_WINDOW);
/** A secret your partner sent that you haven't scratched off yet. */
const covered = (m: Message, me: string | undefined) => !!m.secret && !m.revealed_at && !m.unsent_at && m.sender_id !== me;
const snippet = (m: Message | undefined, me: string | undefined) => {
  if (!m) return 'A message';
  if (m.unsent_at) return 'Unsent message';
  if (m.spicy) return m.burned_at ? '🔥 Spicy photo, burned' : '🔥 Spicy photo';
  if (covered(m, me)) return m.image_path ? '🙈 Secret photo' : '🙈 Secret message';
  const touch = touchOf(m.sticker);
  if (touch) return touch.kind === 'kiss' ? '💋 Kiss' : '🤗 Hug';
  if (m.body && m.daily_day) return dailySnippet(m.body);
  if (m.body) return isTalkLevel(m.talk_card) ? `${levelInfo(m.talk_card).emoji} ${m.body}` : m.body;
  const sticker = parseSticker(m.sticker);
  if (sticker) return `${sticker.emoji} Sticker: ${sticker.text}`;
  return m.audio_path ? `🎤 Voice note${m.audio_ms ? ` · ${durationLabel(m.audio_ms)}` : ''}` : '📷 Photo';
};

/**
 * A text you sent that the database hasn't confirmed yet. It shows in the chat straight away, and is kept
 * on the phone until it goes, so it survives the app closing. It has its own id from the start, so trying
 * again can never send it twice.
 */
type Outgoing = { id: string; row: Record<string, unknown>; plain: Record<string, unknown> | null; at: string; state: 'sending' | 'failed' };
const outboxKey = (userId: string) => `chat-outbox:${userId}`;

/** A photo of the day you're answering in chat. */
type PhotoQuote = { path: string; day: string };

/** How a message goes: loud or whispered, as a secret to scratch off, or as a spicy photo. */
type How = { tone?: Tone; secret?: boolean; spicy?: { cover: string; viewOnce: boolean; askBack: boolean; pairOf?: string } };

/** A photo that can show outside its own bubble (in a quote, a pin or look-back): not a secret still covered, never a spicy one. */
const showable = (m: Message, me: string | undefined) => !m.spicy && !covered(m, me);

function sortMessages(list: Message[]) {
  return [...list].sort((a, b) => sentAt(b).localeCompare(sentAt(a)));
}

/** Photos sent one after another within this long show together as one album. */
const ALBUM_GAP = 2 * 60 * 1000;

/** A photo that can sit in an album: not a reply, not a secret, not unsent and not waiting to be sent. */
const albumable = (m: Message) => !!m.image_path && !m.unsent_at && !m.reply_to && !m.quote_photo && !m.sticker && !m.audio_path && !m.secret && !waiting(m);

/** One row of the chat: a message, or an album of photos (oldest first) shown at its newest photo `m`. */
type ChatRow = { key: string; m: Message; album: Message[] | null };

/**
 * Turns the messages (newest first) into rows, putting photos from one person that went within two
 * minutes of each other into one album. Only the first photo of an album can carry a caption.
 */
function toRows(list: Message[]): ChatRow[] {
  const rows: ChatRow[] = [];
  let run: Message[] = [];
  const flush = () => {
    if (run.length === 1) rows.push({ key: run[0].id, m: run[0], album: null });
    else if (run.length > 1) {
      const album = [...run].reverse();
      rows.push({ key: album[0].id, m: run[0], album });
    }
    run = [];
  };
  for (const m of list) {
    const newer = run[run.length - 1];
    if (newer && albumable(m) && m.sender_id === newer.sender_id && !newer.body && new Date(sentAt(newer)).getTime() - new Date(sentAt(m)).getTime() <= ALBUM_GAP) {
      run.push(m);
      continue;
    }
    flush();
    if (albumable(m)) run = [m];
    else rows.push({ key: m.id, m, album: null });
  }
  flush();
  return rows;
}

/** Puts a message in the database. Sending one that's already there (a retry after a lost answer) counts as sent. */
async function insertMessage(fancy: Record<string, unknown>, plain: Record<string, unknown> | null): Promise<Message> {
  let { data, error: err } = await supabase.from('messages').insert(fancy).select().single();
  if (err && plain && /effect|tone/i.test(err.message)) ({ data, error: err } = await supabase.from('messages').insert(plain).select().single());
  if (err && err.code === '23505' && typeof fancy.id === 'string') {
    ({ data, error: err } = await supabase.from('messages').select('*').eq('id', fancy.id).single());
  }
  if (err) throw err;
  return data as Message;
}

/** The messages with the texts still on their way added as the newest, until the database has them. */
function withOutbox(list: Message[], outbox: Outgoing[], me: string | undefined): Message[] {
  if (!outbox.length) return list;
  const have = new Set(list.map((m) => m.id));
  const extra = outbox
    .filter((o) => !have.has(o.id))
    .map(
      (o) => ({ ...(o.row as Partial<Message>), id: o.id, sender_id: me ?? '', hearted: false, read_at: null, created_at: o.at, image_path: null, deliver_at: null }) as Message,
    );
  return extra.length ? sortMessages([...extra, ...list]) : list;
}

const rowHas = (r: ChatRow, id: string) => (r.album ? r.album.some((x) => x.id === id) : r.m.id === id);

/** How far up you scroll before the button back to the newest message shows. */
const FAR_UP = 500;

/** Messages from one person this close together read as one: they sit closer, and share one time. */
const RUN_GAP = 5 * 60 * 1000;
const oneRun = (a: Message | undefined, b: Message | undefined) =>
  !!a &&
  !!b &&
  a.sender_id === b.sender_id &&
  !waiting(a) &&
  !waiting(b) &&
  toISODate(new Date(sentAt(a))) === toISODate(new Date(sentAt(b))) &&
  Math.abs(new Date(sentAt(a)).getTime() - new Date(sentAt(b)).getTime()) <= RUN_GAP;

/**
 * Whether a bubble gets its decorations (the bamboo, roses, stars). Only the first message after a quiet spell
 * does, and now and then one in between, so the chat stays easy to read. The same message always looks the same.
 */
function decorated(m: Message, older: Message | undefined): boolean {
  if (!older) return true;
  if (oneRun(older, m)) return false;
  if (new Date(sentAt(m)).getTime() - new Date(sentAt(older)).getTime() > 30 * 60 * 1000) return true;
  return hashRank('bubble', m.id) % 4 === 0;
}

/** One tick for sent, two for seen. */
function Ticks({ seen }: { seen: boolean }) {
  const c = useColors();
  const color = seen ? c.accent : c.muted;
  return (
    <View accessible accessibilityLabel={seen ? 'Seen' : 'Sent'} style={{ flexDirection: 'row', width: seen ? 19 : 13 }}>
      <Glyph name="check" color={color} size={13} />
      {seen ? (
        <View style={{ marginLeft: -7 }}>
          <Glyph name="check" color={color} size={13} />
        </View>
      ) : null}
    </View>
  );
}

/** The time the oldest of these messages was written. */
const oldestWritten = (list: Message[]) => list.reduce((min, m) => (m.created_at < min ? m.created_at : min), list[0]?.created_at ?? '');

/** Fetches the messages that replies in `list` quote but that aren't in `have`, so those quotes can show what they answer. */
async function fetchQuoted(coupleId: string, list: Message[], have: Set<string>): Promise<Message[]> {
  const ids = [...new Set(list.flatMap((m) => (m.reply_to && !have.has(m.reply_to) ? [m.reply_to] : [])))].slice(0, 50);
  if (!ids.length) return [];
  const { data } = await supabase.from('messages').select('*').eq('couple_id', coupleId).in('id', ids);
  return (data ?? []) as Message[];
}

/** A photo message as the full-screen viewer shows it. */
const viewerPhoto = (m: Message): ViewerPhoto => ({
  path: m.image_path!,
  caption: m.body,
  note: `${dayLabel(toISODate(new Date(sentAt(m))))} · ${clockLabel(sentAt(m))}`,
});

/** How far you drag a message before letting go replies to it. */
const REPLY_AT = 56;

/**
 * Drag a message to the right to reply to it. It follows your finger, then stretches like elastic past
 * the reply point; the reply arrow grows and the phone buzzes once letting go will reply, and the
 * message springs back with a little bounce.
 */
function SwipeToReply({ onReply, children }: { onReply: () => void; children: ReactNode }) {
  const c = useColors();
  const [x] = useState(() => new Animated.Value(0));
  const latest = useRef(onReply);
  const armed = useRef(false);
  useEffect(() => {
    latest.current = onReply;
  });
  const responder = useMemo(
    () =>
      // The gesture handlers read `latest` and `armed` only while a finger is moving, never during render.
      // eslint-disable-next-line react-hooks/refs
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => g.dx > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          armed.current = false;
        },
        onPanResponderMove: (_e, g) => {
          const d = Math.max(0, g.dx);
          // Past the reply point it gets harder to pull, like a rubber band.
          x.setValue(d <= REPLY_AT ? d : REPLY_AT + (1 - 1 / ((d - REPLY_AT) / 90 + 1)) * 60);
          const now = d > REPLY_AT;
          if (now && !armed.current) buzz(14);
          armed.current = now;
        },
        onPanResponderRelease: () => {
          if (armed.current) latest.current();
          armed.current = false;
          Animated.spring(x, { toValue: 0, useNativeDriver: true, friction: 4, tension: 120 }).start();
        },
        onPanResponderTerminate: () => {
          armed.current = false;
          Animated.spring(x, { toValue: 0, useNativeDriver: true }).start();
        },
      }),
    [x],
  );
  const hint = x.interpolate({ inputRange: [0, REPLY_AT * 0.4, REPLY_AT], outputRange: [0, 0.4, 1], extrapolate: 'clamp' });
  const grow = x.interpolate({ inputRange: [0, REPLY_AT, REPLY_AT + 8, REPLY_AT + 60], outputRange: [0.5, 0.9, 1.25, 1.25], extrapolate: 'clamp' });
  return (
    <View {...responder.panHandlers}>
      <Animated.View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, justifyContent: 'center', opacity: hint, transform: [{ scale: grow }] }}>
        <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accentSoft }}>
          <Glyph name="reply" color={c.accent} size={18} />
        </View>
      </Animated.View>
      <Animated.View style={{ transform: [{ translateX: x }] }}>{children}</Animated.View>
    </View>
  );
}

/** Times to send a message later. */
function scheduleOptions(): { label: string; at: Date }[] {
  const current = new Date();
  const at = (dayOffset: number, h: number) => {
    const d = addDays(today(), dayOffset);
    d.setHours(h, 0, 0, 0);
    return d;
  };
  const out: { label: string; at: Date }[] = [];
  if (current < at(0, 5)) out.push({ label: 'This morning at 7 AM', at: at(0, 7) });
  if (current < at(0, 20)) out.push({ label: 'Tonight at 9 PM', at: at(0, 21) });
  out.push({ label: 'Tomorrow morning at 7 AM', at: at(1, 7) });
  out.push({ label: 'Tomorrow at lunchtime', at: at(1, 13) });
  out.push({ label: 'Tomorrow night at 9 PM', at: at(1, 21) });
  return out;
}

/** "today at 7:00 AM" or "Fri 21 Nov at 7:00 AM". */
function whenLabel(iso: string) {
  const day = dayLabel(toISODate(new Date(iso)));
  return `${day === 'Today' ? 'today' : day === 'Tomorrow' ? 'tomorrow' : day} at ${clockLabel(iso)}`;
}

const ALBUM_WIDTH = 240;

/** Photos sent together, as a grid. Tap one to open it, two quick taps for a heart, hold it for more. */
function AlbumGrid({ photos, onTap, onHold }: { photos: Message[]; onTap: (m: Message) => void; onHold: (m: Message) => void }) {
  const cols = photos.length <= 4 ? 2 : 3;
  const size = Math.floor((ALBUM_WIDTH - (cols - 1) * 4) / cols);
  return (
    <View style={{ width: ALBUM_WIDTH, flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
      {photos.map((p, i) => (
        <Pressable
          key={p.id}
          onPress={() => onTap(p)}
          onLongPress={() => onHold(p)}
          {...rightClick(() => onHold(p))}
          delayLongPress={350}
          accessibilityRole="button"
          accessibilityLabel={`Photo ${i + 1} of ${photos.length}`}
          accessibilityHint="Opens the photo. Hold for more."
          // A short last row stretches to the full width.
          style={({ pressed }) => ({ flexGrow: 1, flexBasis: size, height: photos.length === 2 ? 170 : size, opacity: pressed ? 0.85 : 1 })}>
          <Photo path={p.image_path} label={`Photo ${i + 1} of ${photos.length}`} style={{ flex: 1, borderRadius: radius.sm }} />
        </Pressable>
      ))}
    </View>
  );
}

/** Times to be reminded about a message. */
function remindOptions(): { label: string; at: Date }[] {
  const current = new Date();
  const at = (dayOffset: number, h: number) => {
    const d = addDays(today(), dayOffset);
    d.setHours(h, 0, 0, 0);
    return d;
  };
  const out: { label: string; at: Date }[] = [{ label: 'In an hour', at: new Date(current.getTime() + 60 * 60 * 1000) }];
  if (current < at(0, 17)) out.push({ label: 'This evening at 6 PM', at: at(0, 18) });
  if (current < at(0, 20)) out.push({ label: 'Tonight at 9 PM', at: at(0, 21) });
  out.push({ label: 'Tomorrow morning at 8 AM', at: at(1, 8) });
  out.push({ label: 'Tomorrow evening at 6 PM', at: at(1, 18) });
  return out;
}

/** The days the "looking back" card checks, furthest first, so the oldest one with messages wins. */
function lookBackDays(): { label: string; day: Date }[] {
  const out: { label: string; day: Date }[] = [];
  const monthsAgo = (n: number) => {
    const d = today();
    const date = d.getDate();
    d.setMonth(d.getMonth() - n);
    // 31 March has no "a month ago": skip it rather than land on 3 March.
    return d.getDate() === date ? d : null;
  };
  for (const [n, label] of [
    [12, 'A year ago today'],
    [6, 'Six months ago today'],
    [1, 'A month ago today'],
  ] as const) {
    const d = monthsAgo(n);
    if (d) out.push({ label, day: d });
  }
  out.push({ label: 'A week ago today', day: addDays(today(), -7) });
  return out;
}

const LOOK_BACK_HIDDEN = 'chat-look-back-hidden';

/** A way to send a message, in the sheet that holding Send opens. */
function ExtraTile({ emoji, label, says, hint, wide, onPress }: { emoji: string; label: string; says: string; hint: string; wide: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={says}
      accessibilityHint={hint}
      style={({ pressed }) => ({
        flexGrow: 1,
        flexBasis: wide ? '45%' : '30%',
        alignItems: 'center',
        gap: 4,
        paddingVertical: space.md,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: c.line,
        backgroundColor: pressed ? c.accentSoft : c.surface,
      })}>
      <T style={{ fontSize: 32, lineHeight: 40 }}>{emoji}</T>
      <T variant="strong">{label}</T>
    </Pressable>
  );
}

function MenuRow({ icon, label, danger, onPress }: { icon: 'reply' | 'copy' | 'edit' | 'trash' | 'pin' | 'bell' | 'send' | 'smile' | 'sparkles'; label: string; danger?: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10, opacity: pressed ? 0.6 : 1 })}>
      <Glyph name={icon} color={danger ? c.danger : c.ink} />
      <T variant="strong" color={danger ? c.danger : c.ink}>
        {label}
      </T>
    </Pressable>
  );
}

export default function Chat() {
  const c = useColors();
  // A photo in the chat is about two thirds of the screen wide, like other messaging apps.
  const photoWidth = Math.min(Math.round(useWindowDimensions().width * 0.68), 320);
  const { wide, room: deskRoom } = useDesk();
  // A wide computer window has room for a panel beside the chat.
  const beside = wide && deskRoom >= 980;
  // Messages and the box you type in keep to the middle rather than the far edges.
  const gutter = wide ? Math.max(space.lg, Math.round((deskRoom - (beside ? SIDE_WIDTH : 0) - 900) / 2)) : space.lg;
  const dark = useColorScheme() === 'dark';
  const ctx = useCouple();
  const room = useRoom();
  const coupleId = ctx?.couple.id;
  const userId = ctx?.userId;
  const [messages, setMessages] = useState<Message[]>([]);
  // Whether the chat has loaded once, and whether the last try to open it failed.
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  // Texts on their way, shown right away; and the outbox as it is now, for code that runs after a wait.
  const [outbox, setOutbox] = useState<Outgoing[]>([]);
  const outboxRef = useRef<Outgoing[]>([]);
  const [retryAll, setRetryAll] = useState(0);
  // Where the message you're holding sits, so its menu opens beside it, and how it looks lit up.
  const [menuAt, setMenuAt] = useState<{ anchor: Anchor; preview: ReactNode } | null>(null);
  const bubbleRefs = useRef(new Map<string, ComponentRef<typeof View>>());
  // Hearts just given, which fill up as they appear.
  const [newHearts, setNewHearts] = useState<Set<string>>(new Set());
  const [reactions, setReactions] = useState<Map<string, Reaction[]>>(new Map());
  // Photos picked to send, which you can crop or rotate first, and the one open in the editor.
  const [drafts, setDrafts] = useState<DraftPhoto[]>([]);
  const [editingPhoto, setEditingPhoto] = useState<DraftPhoto | null>(null);
  const [photoProgress, setPhotoProgress] = useState<{ done: number; total: number } | null>(null);
  const [cardOpen, setCardOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [photoQuote, setPhotoQuote] = useState<PhotoQuote | null>(null);
  // Messages either of you pinned, and which of each person's pins shows at the top.
  const [pins, setPins] = useState<Message[]>([]);
  const params = useLocalSearchParams<{ photo?: string; day?: string; msg?: string; talk?: string; listen?: string }>();
  const music = useSongs(coupleId, userId);
  const [editing, setEditing] = useState<Message | null>(null);
  const [menu, setMenu] = useState<Message | null>(null);
  const [scheduling, setScheduling] = useState(false);
  const [pickDay, setPickDay] = useState<string | null>(null);
  const [pickTime, setPickTime] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{ photos: ViewerPhoto[]; start: number; noSave?: boolean } | null>(null);
  const [stickers, setStickers] = useState(false);
  // Recording a voice note: hands-free after a tap, or for as long as you hold the mic.
  const [recording, setRecording] = useState<'tap' | 'hold' | false>(false);
  const holding = useRef(false);
  const recorder = useRef<RecorderHandle>(null);
  // Reacting with a sticker: the picker is open to answer this message.
  const [stickerFor, setStickerFor] = useState<Message | null>(null);
  // The first of your partner's messages you hadn't seen when the chat opened, and how many there were.
  const [newFrom, setNewFrom] = useState<{ id: string; count: number } | null>(null);
  const [sealed, setSealed] = useState(0);
  const [, setTick] = useState(0);
  // Messages that replies quote but that are older than the ones loaded.
  const [farQuotes, setFarQuotes] = useState<Map<string, Message>>(new Map());
  // Whether there may be earlier messages to load when you scroll to the top, and whether the last try failed.
  const [hasEarlier, setHasEarlier] = useState(true);
  const [earlierFailed, setEarlierFailed] = useState(false);
  const loadingEarlier = useRef(false);
  // The message a tapped quote just scrolled to, glowing for a moment so you can spot it.
  const [flashId, setFlashId] = useState<string | null>(null);
  const [glow] = useState(() => new Animated.Value(0));
  const listRef = useRef<FlatList<ChatRow>>(null);
  // Scrolled up away from the newest messages, and how many came in from your partner since.
  const [away, setAway] = useState(false);
  const awayRef = useRef(false);
  const [unseen, setUnseen] = useState(0);
  // What you were writing before you started changing a message, to put back after.
  const stash = useRef('');
  // Effects: the picker that holding Send opens, the one playing now, and the ones already played.
  const [effectsOpen, setEffectsOpen] = useState(false);
  const [play, setPlay] = useState<{ effect: Effect; key: number } | null>(null);
  const played = useRef(new Set<string>());
  // Messages you've asked to be reminded about, and the one you're picking a time for.
  const [reminders, setReminders] = useState<Set<string>>(new Set());
  const [remindFor, setRemindFor] = useState<Message | null>(null);
  const [note, setNote] = useState('');
  // A hug playing across the screen, and whether picked photos go as secrets.
  const [hugPlay, setHugPlay] = useState<HugPlay | null>(null);
  const hugAt = useRef(0);
  const [secretPhotos, setSecretPhotos] = useState(false);
  // Whether picked photos go as spicy, and how; and whether you're placing the sticker over them.
  const [spicy, setSpicy] = useState<SpicyPick | null>(null);
  const [placing, setPlacing] = useState(false);
  const burning = useRef(new Set<string>());
  // Once the tray empties, the next photos start plain again.
  const hadDrafts = useRef(false);
  useEffect(() => {
    if (drafts.length) hadDrafts.current = true;
    else if (hadDrafts.current) {
      hadDrafts.current = false;
      setSpicy(null);
    }
  }, [drafts.length]);
  // A message from a week, a month, six months or a year ago today.
  const [lookBack, setLookBack] = useState<{ label: string; m: Message } | null>(null);
  const lookBackDay = useRef('');
  // The messages as they are now, for code that runs after a wait.
  const messagesRef = useRef<Message[]>([]);
  // A message a reminder opened the chat to show.
  const [wantMsg, setWantMsg] = useState<string | null>(null);
  const [seenMsg, setSeenMsg] = useState<string | null>(null);
  const jumpTries = useRef(0);
  const reduced = useReducedMotion();
  const focused = useRef(false);
  const lastTap = useRef<{ id: string; at: number; timer: ReturnType<typeof setTimeout> | null }>({ id: '', at: 0, timer: null });
  const composer = useRef<ComposerHandle>(null);
  const voice = useVoicePlayback();
  const { current: playingId, loading: loadingId, failed: failedId, pause: pauseVoice } = voice;

  const { floatHere } = room;
  /** What a message says in one line. A secret you haven't scratched off yet stays a secret. */
  const say = (m: Message | undefined) => snippet(m, userId);

  // A hug across the screen: whoever sent it runs in from the left.
  const myAnimal = ctx?.profile.animal;
  const theirAnimal = ctx?.partner.animal;
  const theirName = ctx?.partner.name ?? '';
  const playHug = useCallback(
    (from: string | null | undefined, mine: boolean, kind: Touch = 'hug') =>
      setHugPlay({
        kind,
        from: from ?? (mine ? myAnimal : theirAnimal),
        to: mine ? theirAnimal : myAnimal,
        caption: mine ? `You sent ${theirName} a ${kind}` : `${theirName} sent you a ${kind}`,
        key: Date.now(),
      }),
    [myAnimal, theirAnimal, theirName],
  );
  // For the live updates, which shouldn't reconnect each time this changes.
  const playHugLive = useRef(playHug);
  useEffect(() => {
    playHugLive.current = playHug;
  });

  const markRead = useCallback(async () => {
    if (!coupleId || !userId) return;
    await supabase.from('messages').update({ read_at: new Date().toISOString() }).eq('couple_id', coupleId).neq('sender_id', userId).is('read_at', null);
  }, [coupleId, userId]);

  // Photo of the day's "Reply in chat" opens the chat with that photo quoted.
  const askedPhoto = params.photo && params.day ? `${params.day}|${params.photo}` : null;
  const [seenPhoto, setSeenPhoto] = useState<string | null>(null);
  if (askedPhoto !== seenPhoto) {
    setSeenPhoto(askedPhoto);
    if (params.photo && params.day) {
      setPhotoQuote({ path: params.photo, day: params.day });
      setReplyTo(null);
      setEditing(null);
    }
  }
  useEffect(() => {
    if (!askedPhoto) return;
    // Clears the link so the photo isn't quoted again later, and opens the keyboard.
    router.setParams({ photo: undefined, day: undefined });
    setTimeout(() => composer.current?.focus(), 300);
  }, [askedPhoto]);

  // A reminder opens the chat at its message.
  const askedMsg = params.msg ?? null;
  if (askedMsg !== seenMsg) {
    setSeenMsg(askedMsg);
    if (askedMsg) setWantMsg(askedMsg);
  }
  useEffect(() => {
    if (askedMsg) router.setParams({ msg: undefined });
  }, [askedMsg]);

  // A daily question's "Tell me more" opens the chat at the card it sent, with the keyboard up to add a line.
  const askedTalk = params.talk ?? null;
  const [seenTalk, setSeenTalk] = useState<string | null>(null);
  if (askedTalk !== seenTalk) {
    setSeenTalk(askedTalk);
    if (askedTalk) setWantMsg(askedTalk);
  }
  useEffect(() => {
    if (!askedTalk) return;
    router.setParams({ talk: undefined });
    setTimeout(() => composer.current?.focus(), 600);
  }, [askedTalk]);

  // An invite to listen together (or Listen together on Our soundtrack) opens the listening screen.
  const askedListen = params.listen ?? null;
  const { openListen } = room;
  const listenTo = askedListen ? music.songs.find((s) => s.id === askedListen) : undefined;
  useEffect(() => {
    if (!askedListen || (!listenTo && !music.loaded)) return;
    router.setParams({ listen: undefined });
    if (listenTo) openListen({ id: listenTo.id, key: listenTo.key, url: listenTo.url, title: listenTo.title ?? 'A song', artist: listenTo.artist, cover: listenTo.cover });
  }, [askedListen, listenTo, music.loaded, openListen]);

  useEffect(() => {
    messagesRef.current = messages;
  });

  const playEffect = useCallback((effect: unknown) => {
    if (isEffect(effect)) setPlay({ effect, key: Date.now() });
  }, []);

  /** Finds a message from a week, a month, six months or a year ago today, once a day. */
  const loadLookBack = useCallback(async () => {
    if (!coupleId) return;
    const day = toISODate(today());
    if (lookBackDay.current === day) return;
    lookBackDay.current = day;
    const hidden = await AsyncStorage.getItem(LOOK_BACK_HIDDEN).catch(() => null);
    if (hidden === day) return setLookBack(null);
    for (const { label, day: d } of lookBackDays()) {
      const { data, error: err } = await supabase
        .from('messages')
        .select('*')
        .eq('couple_id', coupleId)
        .is('unsent_at', null)
        .gte('created_at', d.toISOString())
        .lt('created_at', addDays(d, 1).toISOString())
        .order('created_at')
        .limit(80);
      if (err) return;
      // A secret you never scratched off stays one.
      // Nor does a spicy photo ever come back.
      const list = ((data ?? []) as Message[]).filter((m) => !covered(m, userId) && !m.spicy);
      // A photo if there was one, otherwise the longest message.
      const best = list.find((m) => m.image_path) ?? [...list].filter((m) => (m.body ?? '').length >= 8).sort((a, b) => (b.body ?? '').length - (a.body ?? '').length)[0];
      if (best) return setLookBack({ label, m: best });
    }
    setLookBack(null);
  }, [coupleId, userId]);

  const load = useCallback(async () => {
    if (!coupleId) return;
    const [msgs, reacts, letters, pinned] = await Promise.all([
      supabase.from('messages').select('*').eq('couple_id', coupleId).order('created_at', { ascending: false }).limit(NEWEST),
      supabase.from('message_reactions').select('message_id, user_id, emoji, updated_at').eq('couple_id', coupleId).not('emoji', 'is', null),
      supabase.rpc('get_letters'),
      supabase.from('messages').select('*').eq('couple_id', coupleId).not('pinned_at', 'is', null).order('pinned_at', { ascending: false }).limit(200),
    ]);
    if (msgs.error) {
      setLoadFailed(true);
      return;
    }
    setLoaded(true);
    setLoadFailed(false);
    if (outboxRef.current.some((o) => o.state === 'failed')) setRetryAll((n) => n + 1);
    if (!pinned.error) setPins((pinned.data ?? []) as Message[]);
    const loaded = (msgs.data ?? []) as Message[];
    const fresh = new Set(loaded.map((m) => m.id));
    const cutoff = oldestWritten(loaded);
    // Earlier messages you loaded by scrolling up stay, so coming back to the chat keeps your place.
    // A short batch is the whole chat, so then there is nothing earlier to keep.
    const whole = loaded.length < NEWEST;
    setMessages((prev) => sortMessages([...loaded, ...(whole ? [] : prev.filter((m) => !fresh.has(m.id) && m.created_at < cutoff))]));
    if (whole) setHasEarlier(false);
    const unread = loaded.filter((m) => m.sender_id !== userId && !m.read_at && !m.unsent_at);
    if (unread.length) setNewFrom({ id: unread[unread.length - 1].id, count: unread.length });
    // A message sent with an effect plays it when you first see it.
    const fresh1 = loaded.find((m) => m.sender_id !== userId && !m.read_at && !m.unsent_at && m.effect && !played.current.has(m.id));
    if (fresh1) {
      played.current.add(fresh1.id);
      setTimeout(() => playEffect(fresh1.effect), 400);
    }
    // So does a hug, and an emoji sent on its own that you haven't seen yet bursts up the screen.
    const hug = loaded.find((m) => m.sender_id !== userId && !m.read_at && !m.unsent_at && touchOf(m.sticker) && !played.current.has(m.id));
    if (hug) {
      played.current.add(hug.id);
      const t = touchOf(hug.sticker)!;
      setTimeout(() => playHug(t.from, false, t.kind), 500);
    }
    const newest = loaded[0];
    const burst = newest && newest.sender_id !== userId && !newest.read_at && !newest.unsent_at && !newest.secret && !played.current.has(newest.id) ? burstFor(newest.body) : null;
    if (burst) {
      played.current.add(newest.id);
      setTimeout(() => floatHere(burst), 300);
    }
    const map = new Map<string, Reaction[]>();
    for (const r of (reacts.data ?? []) as Reaction[]) map.set(r.message_id, [...(map.get(r.message_id) ?? []), r]);
    setReactions(map);
    setSealed(((letters.data ?? []) as { from_user: string; opened_at: string | null }[]).filter((l) => l.from_user !== userId && !l.opened_at).length);
    // A reply can quote a message from before the ones loaded. Fetch those so the quote still shows what it answers.
    const quoted = await fetchQuoted(coupleId, loaded, fresh);
    if (quoted.length) setFarQuotes((prev) => new Map([...prev, ...quoted.map((m) => [m.id, m] as const)]));
  }, [coupleId, userId, playEffect, playHug, floatHere]);

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      setChatOpen(true);
      load().then(markRead);
      loadLookBack();
      messageReminders().then(setReminders);
      // Keeps "Sends at" labels and the edit window honest while you look.
      const t = setInterval(() => setTick((n) => n + 1), 30_000);
      return () => {
        focused.current = false;
        setChatOpen(false);
        setNewFrom(null);
        clearInterval(t);
        pauseVoice();
      };
    }, [load, markRead, pauseVoice, loadLookBack]),
  );

  // Live updates: new messages, hearts, edits, read receipts, scheduled messages arriving, and reactions.
  useEffect(() => {
    if (!coupleId) return;
    const upsert = (m: Message) => {
      setMessages((prev) => sortMessages(prev.some((x) => x.id === m.id) ? prev.map((x) => (x.id === m.id ? m : x)) : [m, ...prev]));
      setPins((prev) => {
        const rest = prev.filter((x) => x.id !== m.id);
        return m.pinned_at && !m.unsent_at ? [m, ...rest] : rest.length === prev.length ? prev : rest;
      });
    };
    const channel = supabase
      .channel(`messages:${coupleId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `couple_id=eq.${coupleId}` }, (payload) => {
        const m = payload.new as Message;
        upsert(m);
        if (focused.current && m.sender_id !== userId) markRead();
        if (awayRef.current && m.sender_id !== userId) setUnseen((n) => n + 1);
        if (focused.current && m.sender_id !== userId && m.effect && !played.current.has(m.id)) {
          played.current.add(m.id);
          playEffect(m.effect);
        }
        const touch = touchOf(m.sticker);
        if (focused.current && m.sender_id !== userId && touch && !played.current.has(m.id)) {
          played.current.add(m.id);
          playHugLive.current(touch.from, false, touch.kind);
        }
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: `couple_id=eq.${coupleId}` }, (payload) => {
        const m = payload.new as Message;
        // A heart that just arrived fills up as it appears.
        if (m.hearted && messagesRef.current.some((x) => x.id === m.id && !x.hearted)) setNewHearts((prev) => new Set([...prev, m.id]));
        upsert(m);
        if (focused.current && m.sender_id !== userId && !m.read_at) markRead();
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, (payload) => {
        const id = (payload.old as { id?: string }).id;
        if (!id) return;
        setMessages((prev) => prev.filter((x) => x.id !== id));
        setPins((prev) => prev.filter((x) => x.id !== id));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions', filter: `couple_id=eq.${coupleId}` }, (payload) => {
        const r = payload.new as Reaction;
        if (!r?.message_id) return;
        setReactions((prev) => {
          const next = new Map(prev);
          const list = (next.get(r.message_id) ?? []).filter((x) => x.user_id !== r.user_id);
          next.set(r.message_id, r.emoji ? [...list, r] : list);
          return next;
        });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [coupleId, userId, markRead, playEffect]);

  /** Changes the outbox, and keeps it on the phone. */
  const changeOutbox = useCallback(
    (change: (list: Outgoing[]) => Outgoing[]) => {
      const next = change(outboxRef.current);
      outboxRef.current = next;
      setOutbox(next);
      if (userId) {
        const key = outboxKey(userId);
        (next.length ? AsyncStorage.setItem(key, JSON.stringify(next)) : AsyncStorage.removeItem(key)).catch(() => {});
      }
    },
    [userId],
  );

  /** Tries to put a waiting text in the database. */
  const deliver = useCallback(
    async (item: Outgoing) => {
      changeOutbox((list) => list.map((o) => (o.id === item.id ? { ...o, state: 'sending' } : o)));
      try {
        const data = await insertMessage(item.row, item.plain);
        setMessages((prev) => sortMessages(prev.some((x) => x.id === data.id) ? prev : [data, ...prev]));
        changeOutbox((list) => list.filter((o) => o.id !== item.id));
      } catch {
        changeOutbox((list) => list.map((o) => (o.id === item.id ? { ...o, state: 'failed' } : o)));
      }
    },
    [changeOutbox],
  );

  // Texts that didn't go get another try when the app reopens or the chat loads again.
  useEffect(() => {
    if (retryAll) outboxRef.current.filter((o) => o.state === 'failed').forEach(deliver);
  }, [retryAll, deliver]);

  // Texts still on their way show as the newest messages, until the database has them.
  const shownMessages = useMemo(() => withOutbox(messages, outbox, userId), [messages, outbox, userId]);
  const outgoing = useMemo(() => new Map(outbox.map((o) => [o.id, o])), [outbox]);
  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const rows = useMemo(() => toRows(shownMessages), [shownMessages]);

  // Texts that hadn't gone when the app last closed come back, and get one more try.
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    AsyncStorage.getItem(outboxKey(userId))
      .then((saved) => {
        if (!alive || !saved) return;
        const list = (JSON.parse(saved) as Outgoing[]).filter((o) => o && typeof o.id === 'string' && o.row);
        if (!list.length) return;
        const have = new Set(outboxRef.current.map((o) => o.id));
        const back = list.filter((o) => !have.has(o.id)).map((o) => ({ ...o, state: 'failed' as const }));
        outboxRef.current = [...back, ...outboxRef.current];
        setOutbox(outboxRef.current);
        setRetryAll((n) => n + 1);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [userId]);
  // Redraws the messages when reactions change, a voice note starts or stops loading, an older quoted
  // message arrives, or a message glows after a tapped quote.
  // A song you just sent (or that just arrived) reaches Our soundtrack a moment after its message. If
  // the live update about it doesn't come, look again once, so its card gets its buttons.
  const askedSongs = useRef(new Set<string>());
  const { reload: reloadSongs, loaded: songsLoaded, byKey: songsByKey } = music;
  useEffect(() => {
    if (!songsLoaded) return;
    const missing = messages
      .filter((m) => !m.unsent_at && !m.secret)
      .map((m) => songLink(m.body))
      .filter((u): u is string => !!u && !songsByKey.has(songKey(u)) && !askedSongs.current.has(songKey(u)));
    if (!missing.length) return;
    const t = setTimeout(() => {
      missing.forEach((u) => askedSongs.current.add(songKey(u)));
      reloadSongs();
    }, 2500);
    return () => clearTimeout(t);
  }, [messages, songsLoaded, songsByKey, reloadSongs]);

  const listExtra = useMemo(
    () => ({ reactions, playingId, loadingId, failedId, farQuotes, flashId, reminders, songs: music.byKey, ours: music.ours, newHearts, newFrom }),
    [reactions, playingId, loadingId, failedId, farQuotes, flashId, reminders, music.byKey, music.ours, newHearts, newFrom],
  );
  const photos = useMemo<ViewerPhoto[]>(() => messages.filter((m) => m.image_path && !m.unsent_at && showable(m, userId)).map(viewerPhoto), [messages, userId]);

  // Shows the message a reminder opened the chat for, once the chat has loaded.
  const hasMessages = messages.length > 0;
  useEffect(() => {
    if (!wantMsg || !hasMessages) return;
    const t = setTimeout(() => {
      setWantMsg(null);
      // Declared further down, after the early return; it only runs once the screen has drawn.
      // eslint-disable-next-line react-hooks/immutability
      revealById(wantMsg);
    }, 300);
    return () => clearTimeout(t);
    // revealById reads the latest messages itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantMsg, hasMessages]);

  /** Photos dropped on the window or pasted, on a computer. They wait in the tray like picked ones. */
  async function addDropped(files: Blob[]) {
    if (editing || recording || sending) return;
    setError('');
    const room = MAX_PHOTOS - drafts.length;
    if (room <= 0) return setError(`You can send up to ${MAX_PHOTOS} photos at once.`);
    const added = await photosFromFiles(files.slice(0, room));
    if (!added.length) return setError('That photo couldn\'t be opened. Try a JPG or PNG.');
    setDrafts((prev) => [...prev, ...added].slice(0, MAX_PHOTOS));
    composer.current?.focus();
  }

  const dropping = useDropPhotos(addDropped);

  if (!ctx) return null;
  const { partner, couple, profile } = ctx;
  const myPins = pinsOf(pins, userId);
  const theirPins = pinsOf(pins, partner.id);
  /** Whose pin is on a message (or an album), for the small line under it. */
  const pinNote = (list: Message[]) => {
    const mine = list.some((x) => pinnedAt(x, userId));
    const theirs = list.some((x) => pinnedAt(x, partner.id));
    return mine && theirs ? '📌 Both' : mine ? '📌 You' : theirs ? `📌 ${partner.name}` : null;
  };

  /** What a new message answers: a message, or a photo of the day. */
  const answers = () => ({ reply_to: replyTo?.id ?? null, ...(photoQuote ? { quote_photo: photoQuote.path, quote_day: photoQuote.day } : {}) });

  function clearAnswer() {
    setReplyTo(null);
    setPhotoQuote(null);
  }

  /** The row a new message goes in as: with its effect, tone or secret, and a plain one for before the database knew about those. */
  function messageRow(body: string | null, imagePath: string | null, deliverAt?: Date, effect?: Effect, how?: How) {
    const row = { couple_id: couple.id, body, image_path: imagePath, ...answers(), deliver_at: deliverAt?.toISOString() ?? null };
    const fancy: typeof row & { effect?: Effect; tone?: Tone; secret?: boolean; spicy?: string; view_once?: boolean; pair_ask?: boolean; pair_of?: string } = {
      ...row,
      ...(effect ? { effect } : {}),
      ...(how?.tone ? { tone: how.tone } : {}),
      ...(how?.secret ? { secret: true } : {}),
      // A spicy photo is a secret too, so it stays covered everywhere until it's opened.
      ...(how?.spicy
        ? { secret: true, spicy: how.spicy.cover, view_once: how.spicy.viewOnce, pair_ask: how.spicy.askBack, ...(how.spicy.pairOf ? { pair_of: how.spicy.pairOf } : {}) }
        : {}),
    };
    // Before the database knows about effects or loud and whisper, the message goes plainly. A secret
    // never goes plainly: it waits until it can go as a secret.
    const plain = (effect || how?.tone) && !how?.secret && !how?.spicy ? row : null;
    return { fancy, plain };
  }

  async function send(body: string | null, imagePath: string | null, deliverAt?: Date, effect?: Effect, how?: How) {
    setError('');
    const { fancy, plain } = messageRow(body, imagePath, deliverAt, effect, how);
    const data = await insertMessage(fancy, plain);
    if (effect && data.effect) {
      played.current.add(data.id);
      playEffect(effect);
    }
    clearAnswer();
    setMessages((prev) => sortMessages(prev.some((x) => x.id === data.id) ? prev : [data, ...prev]));
    toNewest();
  }

  /**
   * Sends a text the moment you tap Send: it shows in the chat at once and goes in the background. If it
   * doesn't go, it stays, marked so you can tap it to try again.
   */
  function sendNow(body: string, effect?: Effect, how?: How) {
    setError('');
    const id = randomUUID();
    const { fancy, plain } = messageRow(body, null, undefined, effect, how);
    const item: Outgoing = { id, row: { ...fancy, id }, plain: plain ? { ...plain, id } : null, at: new Date().toISOString(), state: 'sending' };
    changeOutbox((list) => [...list, item]);
    if (effect) {
      played.current.add(id);
      playEffect(effect);
    }
    clearAnswer();
    toNewest();
    deliver(item);
  }

  /** Lets go of a text that didn't send. */
  function dropOutgoing(id: string) {
    setMenu(null);
    changeOutbox((list) => list.filter((o) => o.id !== id));
  }

  /** Scrolls down to the newest message. */
  function toNewest() {
    listRef.current?.scrollToOffset({ offset: 0, animated: !reduced });
    setUnseen(0);
  }

  async function sendText(deliverAt?: Date, effect?: Effect, how?: How) {
    const body = (composer.current?.getText() ?? '').trim();
    if (drafts.length && !editing) return sendPhotos(body);
    if (!body || sending) return;
    setSending(true);
    composer.current?.setText('');
    room.stopTyping();
    try {
      if (editing) {
        const { error: err } = await supabase.rpc('edit_message', { p_id: editing.id, p_body: body });
        if (err) throw err;
        const id = editing.id;
        setMessages((prev) => prev.map((x) => (x.id === id ? { ...x, body, edited_at: new Date().toISOString() } : x)));
        setEditing(null);
        composer.current?.setText(stash.current);
        stash.current = '';
      } else if (deliverAt) {
        // A text for later goes straight to the database, which holds it until then.
        await send(body, null, deliverAt, effect, how);
      } else {
        sendNow(body, effect, how);
        // An emoji on its own bursts up both screens (hearts, kisses, laughs and more), unless it's a secret.
        const burst = how?.secret ? null : burstFor(body);
        if (burst) room.sendHearts(burst);
      }
    } catch (e) {
      composer.current?.setText(body);
      setError(friendlyError(e));
    } finally {
      setSending(false);
    }
  }

  /** Sends the picked photos one after another, with what you typed as the caption on the first. */
  async function sendPhotos(caption: string) {
    if (sending || !drafts.length) return;
    const queue = [...drafts];
    setSending(true);
    setError('');
    composer.current?.setText('');
    room.stopTyping();
    let sent = 0;
    setPhotoProgress({ done: 0, total: queue.length });
    try {
      const hot = spicy;
      for (const photo of queue) {
        const path = await uploadPhoto(couple.id, photo, hot ? 'spicy' : undefined);
        const how: How | undefined = hot
          ? { spicy: { cover: encodeCover(hot.cover, hot.spots[photo.id]), viewOnce: hot.viewOnce, askBack: hot.askBack && !hot.pairOf, pairOf: hot.pairOf } }
          : secretPhotos
            ? { secret: true }
            : undefined;
        await send(sent === 0 && caption ? caption : null, path, undefined, undefined, how);
        sent++;
        setDrafts((prev) => prev.filter((d) => d.id !== photo.id));
        setPhotoProgress({ done: sent, total: queue.length });
      }
    } catch (e) {
      // What didn't go stays in the tray to try again, with the caption if the first photo didn't go either.
      if (sent === 0 && caption) composer.current?.setText(caption);
      setError(friendlyError(e));
    } finally {
      setSending(false);
      setPhotoProgress(null);
      if (sent === queue.length) {
        setSecretPhotos(false);
        setSpicy(null);
      }
    }
  }

  async function addPhotos() {
    setError('');
    const room = MAX_PHOTOS - drafts.length;
    if (room <= 0) return setError(`You can send up to ${MAX_PHOTOS} photos at once.`);
    try {
      const picked = await pickPhotos(room);
      if (picked.length) setDrafts((prev) => [...prev, ...picked].slice(0, MAX_PHOTOS));
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  async function addCameraPhoto() {
    setError('');
    if (drafts.length >= MAX_PHOTOS) return setError(`You can send up to ${MAX_PHOTOS} photos at once.`);
    try {
      const taken = await takeDraftPhoto();
      if (taken) setDrafts((prev) => [...prev, taken].slice(0, MAX_PHOTOS));
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  async function sendSticker(sticker: string) {
    setStickers(false);
    const answering = stickerFor;
    setStickerFor(null);
    setError('');
    const { data, error: err } = await supabase.from('messages').insert({ couple_id: couple.id, sticker, ...(answering ? { reply_to: answering.id } : answers()) }).select().single();
    if (err) return setError(friendlyError(err));
    if (!answering) clearAnswer();
    setMessages((prev) => sortMessages(prev.some((x) => x.id === data.id) ? prev : [data as Message, ...prev]));
    toNewest();
  }

  /** A hug or a kiss: your animal runs over to theirs, on both phones. Tapping their animal sends a hug. */
  async function sendTouch(kind: Touch) {
    setStickers(false);
    if (now() - hugAt.current < 2500) return;
    hugAt.current = now();
    setError('');
    playHug(profile.animal, true, kind);
    const { data, error: err } = await supabase
      .from('messages')
      .insert({ couple_id: couple.id, sticker: `${kind}:${profile.animal ?? 'love-bird'}` })
      .select()
      .single();
    if (err) return setError(friendlyError(err));
    played.current.add(data.id);
    setMessages((prev) => sortMessages(prev.some((x) => x.id === data.id) ? prev : [data as Message, ...prev]));
    toNewest();
  }

  const sendHug = () => sendTouch('hug');

  /** The same tap as on Home: a gentle notification, with hearts on both screens. */
  async function sendThinking() {
    setStickers(false);
    setError('');
    const { error: err } = await supabase.rpc('send_nudge');
    if (err) return setError(friendlyError(err));
    room.sendHearts();
    showNote(`${partner.name} knows you’re thinking of them 💭`);
  }

  /** Moves one of your pins up or down in your own list. */
  async function movePin(m: Message, by: -1 | 1) {
    if (!userId) return;
    const at = myPins.findIndex((x) => x.id === m.id);
    const to = at + by;
    if (at < 0 || to < 0 || to >= myPins.length) return;
    const list = [...myPins];
    [list[at], list[to]] = [list[to], list[at]];
    const before = pins;
    const moved = new Map(inOrder(list, userId).map((x) => [x.id, x] as const));
    setPins((prev) => prev.map((x) => moved.get(x.id) ?? x));
    const { error: err } = await supabase.rpc('order_pins', { p_ids: list.map((x) => x.id) });
    if (err) {
      setPins(before);
      setError(friendlyError(err));
    }
  }

  /** Scratching off a secret: it shows for good, and your partner sees you've opened it. */
  async function revealSecret(m: Message) {
    const at = new Date().toISOString();
    setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, revealed_at: at } : x)));
    const { error: err } = await supabase.rpc('reveal_message', { p_id: m.id });
    if (err) setError(friendlyError(err));
  }

  /** Wiping the steam or peeling the sticker off a spicy photo. Your partner hears you opened it. */
  async function openSpicy(m: Message) {
    const at = new Date().toISOString();
    setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, revealed_at: at } : x)));
    const { error: err } = await supabase.rpc('open_spicy', { p_id: m.id });
    if (err) setError(friendlyError(err));
  }

  /** A view-once photo's time is up: it burns, and the photo is deleted. */
  async function burnSpicy(m: Message) {
    if (burning.current.has(m.id)) return;
    burning.current.add(m.id);
    const { data, error: err } = await supabase.rpc('burn_spicy', { p_id: m.id });
    if (err) {
      burning.current.delete(m.id);
      return;
    }
    const at = new Date().toISOString();
    setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, image_path: null, burned_at: x.burned_at ?? at } : x)));
    if (typeof data === 'string' && data) await supabase.storage.from('photos').remove([data]).catch(() => {});
  }

  /** Sending a spicy photo back to unlock the one your partner sent. */
  async function sendBack(m: Message, from: 'camera' | 'gallery') {
    setReplyTo(m);
    setPhotoQuote(null);
    setSecretPhotos(false);
    setSpicy({ cover: 'steam', viewOnce: false, askBack: false, pairOf: m.id, spots: {} });
    if (from === 'camera') await addCameraPhoto();
    else await addPhotos();
  }

  /** Holding the mic records straight away. The first time, the phone asks for the microphone, so you hold it again after. */
  async function holdVoice() {
    setError('');
    holding.current = true;
    const has = await getRecordingPermissionsAsync().catch(() => null);
    if (!has?.granted) {
      holding.current = false;
      const perm = await whileAway(() => requestRecordingPermissionsAsync()).catch(() => null);
      if (perm?.granted) showNote('Ready. Hold the mic again and talk.');
      else setError('Allow the microphone to record a voice note.');
      return;
    }
    if (!holding.current) return;
    voice.pause();
    room.stopTyping();
    setRecording('hold');
  }

  function endHold(cancelled: boolean) {
    holding.current = false;
    if (!recorder.current) setRecording(false);
    else if (cancelled) recorder.current.cancel();
    else recorder.current.send();
  }

  async function startVoice() {
    setError('');
    // A voice note you held the mic for and that didn't send: this tries it again.
    if (recording === 'hold') return recorder.current?.send();
    const perm = await whileAway(() => requestRecordingPermissionsAsync()).catch(() => null);
    if (!perm?.granted) {
      return setError(
        perm && !perm.canAskAgain
          ? `The microphone is off for Love Birds. Turn it on in your ${onComputer ? 'browser' : 'phone'}'s settings to send voice notes.`
          : 'Allow the microphone to record a voice note.',
      );
    }
    voice.pause();
    room.stopTyping();
    setRecording('tap');
  }

  async function sendVoice(uri: string, ms: number): Promise<boolean> {
    setError('');
    try {
      const path = await uploadVoiceNote(couple.id, uri);
      const { data, error: err } = await supabase
        .from('messages')
        .insert({ couple_id: couple.id, audio_path: path, audio_ms: Math.round(ms), ...answers() })
        .select()
        .single();
      if (err) throw err;
      deleteRecording(uri);
      clearAnswer();
      setRecording(false);
      setMessages((prev) => sortMessages(prev.some((x) => x.id === data.id) ? prev : [data as Message, ...prev]));
      toNewest();
      return true;
    } catch (e) {
      setError(friendlyError(e));
      return false;
    }
  }

  async function vibe(song: Song, v: 'repeat' | 'skip' | null) {
    music.patch(song.id, { vibe: v });
    if (v === 'repeat') room.sendHearts('🔥');
    const err = await setVibe(song.id, v);
    if (err) {
      music.patch(song.id, { vibe: song.vibe });
      showNote(friendlyError(err));
    }
  }

  function listenTogether(song: Song, info: SongInfo) {
    room.openListen({ id: song.id, key: song.key, url: song.url, title: info.title, artist: info.artist, cover: info.cover });
  }

  /** Holding a message: the chat dims, the message stays lit where it is, and its menu opens beside it. */
  function openMenu(m: Message, key: string, preview: ReactNode) {
    if (m.unsent_at) return;
    buzz(10);
    const mine = m.sender_id === userId;
    const open = (anchor: Anchor, lit: ReactNode) => {
      setMenu(m);
      setMenuAt({ anchor, preview: lit });
    };
    const node = bubbleRefs.current.get(key);
    // If the message can't be found on screen, the menu opens near the top without the lit copy.
    if (!node) return open({ x: 16, y: 160, w: 0, h: 0, mine }, null);
    node.measureInWindow((x, y, w, h) => (w > 0 && h > 0 ? open({ x, y, w, h, mine }, preview) : open({ x: 16, y: 160, w: 0, h: 0, mine }, null)));
  }

  async function toggleHeart(m: Message) {
    if (m.unsent_at || outgoing.has(m.id)) return;
    if (!m.hearted) {
      room.sendHearts();
      setNewHearts((prev) => new Set([...prev, m.id]));
    }
    setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, hearted: !m.hearted } : x)));
    await supabase.from('messages').update({ hearted: !m.hearted }).eq('id', m.id);
  }

  // One tap opens a photo; two quick taps send a heart.
  function tap(m: Message) {
    // A text that didn't send goes again when you tap it.
    const out = outgoing.get(m.id);
    if (out) {
      if (out.state === 'failed') deliver(out);
      return;
    }
    const touch = touchOf(m.sticker);
    const at = now();
    const last = lastTap.current;
    if (last.id === m.id && at - last.at < 300) {
      if (last.timer) clearTimeout(last.timer);
      lastTap.current = { id: '', at: 0, timer: null };
      toggleHeart(m);
      return;
    }
    if (last.timer) clearTimeout(last.timer);
    const timer = m.spicy
      ? // A spicy photo opens on its own, without the save button, once it's uncovered and if it stays.
        m.image_path && !m.view_once && !m.unsent_at && (m.sender_id === userId || m.revealed_at)
        ? setTimeout(() => setViewer({ photos: [{ path: m.image_path!, caption: null, note: '🔥 Spicy' }], start: 0, noSave: true }), 300)
        : null
      : m.image_path
      ? setTimeout(() => {
          const start = photos.findIndex((p) => p.path === m.image_path);
          if (start >= 0) setViewer({ photos, start });
        }, 300)
      : isEffect(m.effect) && !m.unsent_at
        ? // One tap on a message sent with an effect plays it again.
          setTimeout(() => playEffect(m.effect), 300)
        : touch && !m.unsent_at
          ? // And one tap on a hug or a kiss plays it again.
            setTimeout(() => playHug(touch.from, m.sender_id === userId, touch.kind), 300)
          : null;
    lastTap.current = { id: m.id, at, timer };
  }

  async function react(m: Message, emoji: string | null) {
    setMenu(null);
    if (!userId) return;
    const mine = reactions.get(m.id)?.find((r) => r.user_id === userId)?.emoji ?? null;
    const next = mine === emoji ? null : emoji;
    setReactions((prev) => {
      const map = new Map(prev);
      const list = (map.get(m.id) ?? []).filter((r) => r.user_id !== userId);
      map.set(m.id, next ? [...list, { message_id: m.id, user_id: userId, emoji: next, updated_at: new Date().toISOString() }] : list);
      return map;
    });
    if (next) room.sendHearts(next);
    const { error: err } = await supabase.rpc('react_to_message', { p_message: m.id, p_emoji: next });
    if (err) {
      setError(friendlyError(err));
      load();
    }
  }

  async function unsend(m: Message) {
    setMenu(null);
    if (voice.current === m.id) voice.pause();
    const { error: err } = await supabase.rpc('unsend_message', { p_id: m.id });
    if (err) return setError(friendlyError(err));
    if (waiting(m)) setMessages((prev) => prev.filter((x) => x.id !== m.id));
    else setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, unsent_at: new Date().toISOString(), body: null, image_path: null, audio_path: null, quote_photo: null, pinned_at: null, hearted: false } : x)));
    setPins((prev) => prev.filter((x) => x.id !== m.id));
  }

  function startEdit(m: Message) {
    setMenu(null);
    clearAnswer();
    if (!editing) stash.current = composer.current?.getText() ?? '';
    setEditing(m);
    composer.current?.setText(m.body ?? '');
    setTimeout(() => composer.current?.focus(), 150);
  }

  function startReply(m: Message) {
    setMenu(null);
    setEditing(null);
    setPhotoQuote(null);
    setReplyTo(m);
    setTimeout(() => composer.current?.focus(), 150);
  }

  /** Loads the next batch of earlier messages, when you scroll to the top of the chat. */
  async function loadEarlier() {
    if (!coupleId || !hasEarlier || !messages.length || loadingEarlier.current) return;
    loadingEarlier.current = true;
    setEarlierFailed(false);
    const { data, error: err } = await supabase
      .from('messages')
      .select('*')
      .eq('couple_id', coupleId)
      .lt('created_at', oldestWritten(messages))
      .order('created_at', { ascending: false })
      .limit(EARLIER);
    loadingEarlier.current = false;
    if (err) return setEarlierFailed(true);
    const earlier = (data ?? []) as Message[];
    if (earlier.length < EARLIER) setHasEarlier(false);
    if (!earlier.length) return;
    setMessages((prev) => {
      const have = new Set(prev.map((m) => m.id));
      return sortMessages([...prev, ...earlier.filter((m) => !have.has(m.id))]);
    });
    const have = new Set([...messages.map((m) => m.id), ...earlier.map((m) => m.id), ...farQuotes.keys()]);
    const quoted = await fetchQuoted(coupleId, earlier, have);
    if (quoted.length) setFarQuotes((prev) => new Map([...prev, ...quoted.map((m) => [m.id, m] as const)]));
  }

  async function pin(m: Message, on: boolean) {
    setMenu(null);
    if (!userId) return;
    const next = withPin(m, userId, on);
    setMessages((prev) => prev.map((x) => (x.id === m.id ? next : x)));
    setPins((prev) => {
      const rest = prev.filter((x) => x.id !== m.id);
      return next.pinned_at ? [next, ...rest] : rest;
    });
    const { error: err } = await supabase.rpc('pin_message', { p_id: m.id, p_pin: on });
    if (err) {
      setError(friendlyError(err));
      load();
    }
  }

  /** Scrolls to a message, loading earlier ones first if it's further up than what's loaded. */
  async function reveal(p: Message) {
    const list = messagesRef.current;
    if (list.some((x) => x.id === p.id)) return jumpTo(p.id, list);
    if (!coupleId || !list.length) return;
    const { data, error: err } = await supabase
      .from('messages')
      .select('*')
      .eq('couple_id', coupleId)
      .gte('created_at', p.created_at)
      .lt('created_at', oldestWritten(list))
      .order('created_at', { ascending: false })
      .limit(2000);
    if (err) return setError(friendlyError(err));
    const have = new Set(list.map((m) => m.id));
    const merged = sortMessages([...list, ...((data ?? []) as Message[]).filter((m) => !have.has(m.id))]);
    setMessages(merged);
    setTimeout(() => jumpTo(p.id, merged), 150);
  }

  async function revealById(id: string) {
    const have = messagesRef.current.find((x) => x.id === id);
    if (have) return reveal(have);
    const { data } = await supabase.from('messages').select('*').eq('id', id).maybeSingle();
    if (data) reveal(data as Message);
  }

  function showNote(text: string) {
    setNote(text);
    setTimeout(() => setNote((n) => (n === text ? '' : n)), 4000);
  }

  async function remind(m: Message, at: Date) {
    setRemindFor(null);
    const who = m.sender_id === userId ? 'You' : partner.name;
    const body = profile.private_notifications ? 'A message you asked to be reminded about' : `${who}: ${say(m)}`;
    const problem = await remindAboutMessage(m.id, at, '🔔 Reminder', body).catch(() => 'Couldn\'t set the reminder. Try again.');
    if (problem) return setError(problem);
    setReminders((prev) => new Set([...prev, m.id]));
    showNote(`I'll remind you ${whenLabel(at.toISOString())}.`);
  }

  async function cancelRemind(m: Message) {
    setRemindFor(null);
    await cancelMessageReminder(m.id);
    setReminders((prev) => {
      const next = new Set(prev);
      next.delete(m.id);
      return next;
    });
    showNote('Reminder cancelled.');
  }

  function hideLookBack() {
    setLookBack(null);
    AsyncStorage.setItem(LOOK_BACK_HIDDEN, toISODate(today())).catch(() => {});
  }

  /** Tapping the quote on a reply shows what it answers: a photo opens, anything else is scrolled to and glows. */
  function openQuoted(q: Message) {
    if (q.image_path) {
      const start = photos.findIndex((p) => p.path === q.image_path);
      setViewer(start >= 0 ? { photos, start } : { photos: [viewerPhoto(q)], start: 0 });
      return;
    }
    jumpTo(q.id, messages);
  }

  /** Scrolls to a message and makes it glow for a moment. */
  function jumpTo(id: string, list: Message[]) {
    const index = toRows(withOutbox(list, outboxRef.current, userId)).findIndex((r) => rowHas(r, id));
    if (index < 0) return;
    jumpTries.current = 0;
    listRef.current?.scrollToIndex({ index, animated: !reduced, viewPosition: 0.5 });
    setFlashId(id);
    glow.stopAnimation();
    glow.setValue(0);
    Animated.sequence([
      Animated.delay(reduced ? 0 : 350),
      Animated.timing(glow, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.delay(800),
      Animated.timing(glow, { toValue: 0, duration: 900, useNativeDriver: true }),
    ]).start(({ finished }) => {
      if (finished) setFlashId(null);
    });
  }

  function scheduleAt(at: Date) {
    if (at.getTime() < now() + 60_000) return setError('Pick a time in the future.');
    setScheduling(false);
    setPickDay(null);
    setPickTime(null);
    sendText(at);
  }

  const lastMineId = messages.find((m) => m.sender_id === userId && !waiting(m))?.id;
  const status = room.partnerTyping ? 'typing…' : room.partnerOnline ? 'Here now' : 'Just the two of you';
  const togetherSince = couple.together_since;
  const menuMine = menu?.sender_id === userId;
  const menuOut = menu ? outgoing.get(menu.id) : undefined;
  const menuEditable = !!menu && menuMine && changeable(menu);
  const myReaction = menu ? (reactions.get(menu.id)?.find((r) => r.user_id === userId)?.emoji ?? null) : null;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.page, ...(beside && { paddingRight: SIDE_WIDTH }) }}>
      <ThemeBackdrop />
      <Row gap={space.sm} style={{ paddingHorizontal: space.lg, paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: c.line }}>
        {/* Their animal sends a hug; their name opens their card. */}
        <Pressable
          onPress={sendHug}
          accessibilityRole="button"
          accessibilityLabel={`Send ${partner.name} a hug`}
          accessibilityHint="Your animal runs over and hugs theirs, on both phones"
          hitSlop={6}
          style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.9 : 1 }] })}>
          <Avatar name={partner.name} partner size={36} />
          {room.partnerOnline && (
            <View style={{ position: 'absolute', right: 1, bottom: 1, width: 12, height: 12, borderRadius: 6, backgroundColor: '#2BB673', borderWidth: 2, borderColor: c.page }} />
          )}
          <View
            pointerEvents="none"
            style={{ position: 'absolute', right: -5, top: -4, width: 20, height: 20, borderRadius: 10, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center' }}>
            <T style={{ fontSize: 11, lineHeight: 14 }} allowFontScaling={false}>
              🤗
            </T>
          </View>
        </Pressable>
        <Pressable
          onPress={() => setCardOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`Open ${partner.name}'s profile`}
          style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, opacity: pressed ? 0.75 : 1 })}>
          <View style={{ flex: 1, paddingLeft: 4 }}>
            <Row gap={6}>
              <T variant="strong" numberOfLines={1} style={{ fontSize: 17, flexShrink: 1 }}>
                {partner.name}
              </T>
              {unseen > 0 ? (
                <View style={{ backgroundColor: c.accent, borderRadius: 9, paddingHorizontal: 7, height: 18, justifyContent: 'center' }}>
                  <T variant="fine" color={c.onAccent} style={{ fontWeight: '800', lineHeight: 15 }}>
                    {unseen} new
                  </T>
                </View>
              ) : null}
            </Row>
            <T variant="fine" color={room.partnerTyping || room.partnerOnline ? c.accent : undefined}>
              {status}
            </T>
          </View>
        </Pressable>
        <IconButton label="Search and saved messages" onPress={() => router.push('/chat-search')}>
          <Glyph name="search" color={c.ink} />
        </IconButton>
        <View>
          <IconButton label={sealed ? `Open-when letters, ${sealed} sealed for you` : 'Open-when letters'} onPress={() => router.push('/letters')}>
            <Glyph name="mail" color={c.ink} />
          </IconButton>
          {sealed > 0 && (
            <View
              pointerEvents="none"
              style={{ position: 'absolute', right: 0, top: 0, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
              <T variant="fine" color={c.onAccent} style={{ fontWeight: '800', lineHeight: 15 }}>
                {sealed}
              </T>
            </View>
          )}
        </View>
      </Row>
      {!profile.bubble && (
        <Pressable
          onPress={() => router.push('/settings')}
          accessibilityRole="button"
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginHorizontal: space.lg, marginTop: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: c.accentSoft }}>
          <T style={{ fontSize: 18 }}>💖🌹</T>
          <T variant="small" style={{ flex: 1 }}>
            Pick your chat bubble: hearts, roses, stars, waves and more. Tap to choose.
          </T>
        </Pressable>
      )}
      <ChatIou />
      {!beside && (
        <PinBoard
          mine={myPins}
          theirs={theirPins}
          partnerName={partner.name}
          say={say}
          photoOf={(m) => (m.image_path && showable(m, userId) ? m.image_path : null)}
          onShow={reveal}
          onMove={movePin}
          onUnpin={(m) => pin(m, false)}
        />
      )}
      {lookBack && (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: space.lg, marginTop: space.sm, borderRadius: radius.md, backgroundColor: c.accentSoft }}>
          <Pressable
            onPress={() => reveal(lookBack.m)}
            accessibilityRole="button"
            accessibilityLabel={`${lookBack.label}: ${lookBack.m.sender_id === userId ? 'you' : partner.name} said ${say(lookBack.m)}`}
            accessibilityHint="Shows it in the chat"
            style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: space.md, paddingVertical: space.sm, opacity: pressed ? 0.75 : 1 })}>
            <T style={{ fontSize: 20, lineHeight: 26 }}>🕰️</T>
            <View style={{ flex: 1 }}>
              <T variant="fine" accent style={{ fontWeight: '700' }}>
                {lookBack.label}
              </T>
              <T variant="small" numberOfLines={1}>
                {lookBack.m.sender_id === userId ? 'You' : partner.name}: {say(lookBack.m)}
              </T>
            </View>
            {lookBack.m.image_path ? <Photo path={lookBack.m.image_path} label="The photo from then" style={{ width: 34, height: 34, borderRadius: 6 }} /> : null}
          </Pressable>
          <Pressable onPress={hideLookBack} accessibilityRole="button" accessibilityLabel="Hide until tomorrow" hitSlop={8} style={{ padding: space.md }}>
            <Glyph name="close" color={c.muted} size={16} />
          </Pressable>
        </View>
      )}
      {/*
        On iPhone the tab bar floats over the screen, so the composer leaves room for it, and that room
        can sit behind the keyboard too. On Android the screen already ends above the tab bar, so the
        composer sits right on it (tabBarInset is 0), and KeyboardPad lifts it exactly above the keyboard.
      */}
      <KeyboardPad style={{ flex: 1 }} iosOffset={-tabBarInset}>
        {/* The chat, with a button back down to the newest message once you scroll up. */}
        <View style={{ flex: 1 }}>
          <FlatList
            ref={listRef}
            inverted
            data={rows}
            keyExtractor={(r) => r.key}
            onScrollToIndexFailed={(info) => {
              // Messages have different heights, so one far up may not be measured yet: go near it, then try again.
              if (jumpTries.current++ > 3) return;
              listRef.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false });
              setTimeout(() => listRef.current?.scrollToIndex({ index: info.index, animated: !reduced, viewPosition: 0.5 }), 120);
            }}
            contentContainerStyle={{ paddingVertical: space.lg, paddingHorizontal: gutter }}
            keyboardShouldPersistTaps="handled"
            scrollEventThrottle={100}
            onScroll={(e) => {
              // The list is upside down, so how far you are from the bottom is its scroll offset.
              const far = e.nativeEvent.contentOffset.y > FAR_UP;
              if (far === awayRef.current) return;
              awayRef.current = far;
              setAway(far);
              if (!far) setUnseen(0);
            }}
            extraData={listExtra}
            // The list is upside down, so its end is the top of the chat: earlier messages load as you get near it.
            onEndReached={loadEarlier}
            onEndReachedThreshold={0.5}
            // Room at the bottom for their animal while they type, so it doesn't sit on their last message.
            ListHeaderComponent={room.partnerTyping ? <View style={{ height: 44 }} /> : undefined}
            ListFooterComponent={
              hasEarlier && messages.length ? (
                <View style={{ alignItems: 'center', paddingVertical: space.md }}>
                  {earlierFailed ? (
                    <Pressable onPress={loadEarlier} accessibilityRole="button" style={({ pressed }) => ({ padding: space.sm, opacity: pressed ? 0.6 : 1 })}>
                      <T variant="small" accent>
                        Couldn’t load earlier messages. Tap to try again.
                      </T>
                    </Pressable>
                  ) : (
                    <ActivityIndicator color={c.accent} accessibilityLabel="Loading earlier messages" />
                  )}
                </View>
              ) : !loaded ? undefined : (
                // Hidden while the chat opens, so it doesn't sit under the loading shapes.
                <T variant="fine" style={{ textAlign: 'center', marginBottom: space.md }}>
                  {onComputer
                    ? 'Point at a message to reply, send a heart or see more. Drop or paste photos to send them. Click '
                    : 'Double tap a message to send a heart. Hold it for more. Swipe right to reply. Tap '}
                  {partner.name}’s animal at the top to send a hug.
                </T>
              )
            }
            ListEmptyComponent={
              !loaded ? undefined : (
                <T muted style={{ textAlign: 'center', marginTop: space.xl, transform: [{ scaleY: -1 }] }}>
                  Say hi to {partner.name}. Only the two of you can read this chat.
                </T>
              )
            }
            renderItem={({ item: row, index }) => {
              const { m, album } = row;
              const members = album ?? [m];
              const out = outgoing.get(m.id);
              // Holding it lights it up where it is, ringed, while its menu opens beside it. The lit copy is set below, once the bubble is drawn.
              const lit: { node: ReactNode } = { node: null };
              const hold = (x: Message) => openMenu(x, row.key, lit.node);
              const caption = album ? album[0].body : m.body;
              const mine = m.sender_id === userId;
              const unsent = !!m.unsent_at;
              const hidden = covered(m, userId);
              const hug = unsent ? null : touchOf(m.sticker);
              const isSticker = !!m.sticker && !unsent && !hug;
              // A talk deck card draws its own card instead of a bubble.
              const talk = !unsent && isTalkLevel(m.talk_card) ? m.talk_card : null;
              // So does a daily question sent to talk about.
              const daily = !unsent && !talk && m.daily_day && m.body ? m.daily_day : null;
              const card = !!talk || !!daily;
              // One to three emoji on their own show big, with no bubble.
              const big = !unsent && !card && !album && !hidden && !m.image_path && !m.reply_to && !m.quote_photo ? onlyEmoji(m.body).length : 0;
              const tone = !unsent && !card && !big && isTone(m.tone) ? m.tone : null;
              // Just sent, or just arrived and not read yet: loud ones shake, whispers fade in, emoji bounce.
              const fresh = !unsent && ((!mine && !m.read_at) || now() - new Date(sentAt(m)).getTime() < 15_000);
              const bare = isSticker || card || !!big || !!hug;
              // A song link draws as a song card instead of a link preview, without repeating the link as text.
              const songUrl = !m.unsent_at && !album && !card && !big && !hidden ? songLink(caption) : null;
              const song = songUrl ? (music.byKey.get(songKey(songUrl)) ?? null) : null;
              const link = !songUrl && !m.unsent_at && !album && !card && !big ? firstLink(caption) : null;
              const shownCaption = songUrl ? withoutLink(caption, songUrl) : caption;
              // One ordinary photo: shown at its own shape, with its caption and time inside the bubble.
              const single = !unsent && !hidden && !album && !m.spicy && !!m.image_path && !waiting(m);
              const clock = clockLabel(sentAt(m));
              const look = unsent || bare ? null : ((mine ? profile.bubble : partner.bubble) ?? null);
              const onAccent = mine && !unsent && !bare;
              const textColor = look ? bubbleInk(look, dark).text : onAccent ? c.onAccent : c.ink;
              const fineColor = look ? bubbleInk(look, dark).fine : onAccent ? c.onAccent : c.muted;
              const quoted = m.reply_to ? (byId.get(m.reply_to) ?? farQuotes.get(m.reply_to)) : undefined;
              const quotedWho = quoted ? (quoted.sender_id === userId ? 'You' : partner.name) : null;
              const quotedPhoto = quoted && !quoted.unsent_at && showable(quoted, userId) ? quoted.image_path : null;
              // A quoted photo always opens. Anything else can be scrolled to while it's in the list.
              const canOpenQuote = !!quoted && !quoted.unsent_at && (!!quotedPhoto || byId.has(quoted.id));
              const content = unsent ? (
                <T color={c.muted} style={{ paddingHorizontal: 14, paddingVertical: 10, fontStyle: 'italic' }}>
                  {mine ? 'You unsent a message' : `${partner.name} unsent a message`}
                </T>
              ) : (
                <>
                  {m.reply_to && (
                    <Pressable
                      onPress={() => quoted && openQuoted(quoted)}
                      onLongPress={() => hold(m)}
                      {...rightClick(() => hold(m))}
                      delayLongPress={350}
                      disabled={!canOpenQuote}
                      accessibilityRole={canOpenQuote ? 'button' : undefined}
                      accessibilityLabel={`In reply to ${quotedWho ?? 'a message'}: ${say(quoted)}`}
                      accessibilityHint={canOpenQuote ? (quotedPhoto ? 'Opens the photo' : 'Shows that message') : undefined}
                      style={({ pressed }) => ({
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 8,
                        marginHorizontal: 8,
                        marginTop: 8,
                        paddingLeft: 10,
                        paddingRight: quotedPhoto ? 6 : 10,
                        paddingVertical: 6,
                        borderLeftWidth: 3,
                        borderLeftColor: onAccent && !look ? c.onAccent : c.accent,
                        borderRadius: 8,
                        backgroundColor: 'rgba(127,127,127,0.15)',
                        opacity: pressed ? 0.7 : 1,
                      })}>
                      <View style={{ flexGrow: 1, flexShrink: 1 }}>
                        {quotedWho ? (
                          <T variant="fine" color={fineColor} style={{ fontWeight: '700' }}>
                            {quotedWho}
                          </T>
                        ) : null}
                        <T variant="small" color={textColor} numberOfLines={2}>
                          {say(quoted)}
                        </T>
                      </View>
                      {quotedPhoto ? <Photo path={quotedPhoto} label="The photo this replies to" style={{ width: 44, height: 44, borderRadius: 6 }} /> : null}
                    </Pressable>
                  )}
                  {m.quote_photo && (
                    <Pressable
                      onPress={() => setViewer({ photos: [{ path: m.quote_photo!, caption: null, note: m.quote_day ? `Photo of the day · ${dayLabel(m.quote_day)}` : 'Photo of the day' }], start: 0 })}
                      onLongPress={() => hold(m)}
                      {...rightClick(() => hold(m))}
                      delayLongPress={350}
                      accessibilityRole="button"
                      accessibilityLabel={`In reply to ${mine ? `${partner.name}'s` : 'your'} photo of the day`}
                      accessibilityHint="Opens the photo"
                      style={({ pressed }) => ({
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 8,
                        marginHorizontal: 8,
                        marginTop: 8,
                        paddingLeft: 10,
                        paddingRight: 6,
                        paddingVertical: 6,
                        borderLeftWidth: 3,
                        borderLeftColor: onAccent && !look ? c.onAccent : c.accent,
                        borderRadius: 8,
                        backgroundColor: 'rgba(127,127,127,0.15)',
                        opacity: pressed ? 0.7 : 1,
                      })}>
                      <View style={{ flexGrow: 1, flexShrink: 1 }}>
                        <T variant="fine" color={fineColor} style={{ fontWeight: '700' }}>
                          {mine ? `${partner.name}'s photo of the day` : 'Your photo of the day'}
                        </T>
                        <T variant="small" color={textColor} numberOfLines={1}>
                          {m.quote_day ? `📷 ${dayLabel(m.quote_day)}` : '📷 Photo'}
                        </T>
                      </View>
                      <Photo path={m.quote_photo} label="The photo of the day this replies to" style={{ width: 44, height: 44, borderRadius: 6 }} />
                    </Pressable>
                  )}
                  {album ? (
                    <AlbumGrid photos={album} onTap={tap} onHold={(x) => hold(x)} />
                  ) : m.spicy ? (
                    <SpicyPhoto
                      m={m}
                      mine={mine}
                      partnerName={partner.name}
                      onOpen={() => openSpicy(m)}
                      onBurn={() => burnSpicy(m)}
                      onSendBack={(from) => sendBack(m, from)}
                    />
                  ) : m.image_path ? (
                    <ChatPhoto path={m.image_path} width={photoWidth} label={shownCaption ? `Photo: ${shownCaption}` : 'Photo'} stamp={single && !shownCaption && !link && !songUrl ? clock : undefined} />
                  ) : null}
                  {isSticker && (
                    <View style={{ paddingHorizontal: 6, paddingVertical: 4 }}>
                      <StickerArt sticker={m.sticker!} />
                    </View>
                  )}
                  {hug ? (
                    <HugBadge
                      kind={hug.kind}
                      from={hug.from}
                      to={mine ? partner.animal : profile.animal}
                      label={hug.kind === 'kiss' ? (mine ? `You kissed ${partner.name}` : `${partner.name} kissed you`) : mine ? `You hugged ${partner.name}` : `${partner.name} hugged you`}
                    />
                  ) : null}
                  {m.audio_path ? <VoiceNote voice={voice} id={m.id} path={m.audio_path} ms={m.audio_ms} ink={textColor} fine={fineColor} /> : null}
                  {talk ? (
                    <TalkCardBubble level={talk} text={m.body ?? ''} answerHint={!mine && !messages.some((x) => x.reply_to === m.id)} />
                  ) : daily ? (
                    <DailyCardBubble day={daily} body={m.body ?? ''} myName={profile.name} senderName={mine ? profile.name : partner.name} mine={mine} answerHint={!mine && !messages.some((x) => x.reply_to === m.id)} />
                  ) : big ? (
                    <BigEmoji text={m.body ?? ''} count={big} fresh={fresh} />
                  ) : single && shownCaption ? (
                    <View style={{ width: photoWidth, flexDirection: 'row', alignItems: 'flex-end', paddingLeft: 10, paddingRight: 6, paddingTop: 7, paddingBottom: 3 }}>
                      <LinkedText text={shownCaption} color={textColor} style={[{ flexShrink: 1, flexGrow: 1 }, tone ? toneText(tone) : null]} />
                      <T variant="fine" color={fineColor} style={{ marginLeft: 8, opacity: 0.85 }}>
                        {clock}
                      </T>
                    </View>
                  ) : shownCaption ? (
                    <LinkedText
                      text={shownCaption}
                      color={textColor}
                      style={[{ paddingHorizontal: 13, paddingVertical: 8, maxWidth: album ? ALBUM_WIDTH : undefined }, tone ? toneText(tone) : null]}
                    />
                  ) : null}
                  {link ? <LinkPreview url={link} ink={textColor} fine={fineColor} /> : null}
                  {songUrl ? (
                    <SongCard
                      url={songUrl}
                      song={song}
                      mine={mine}
                      partnerName={partner.name}
                      ours={!!song && music.ours?.id === song.id}
                      ink={textColor}
                      fine={fineColor}
                      onVibe={(v) => song && vibe(song, v)}
                      onListen={(info) => song && listenTogether(song, info)}
                    />
                  ) : null}
                </>
              );
              const older = rows[index + 1]?.m;
              // Several messages in a row from one person sit close together, with the time under the last one.
              const startsRun = !oneRun(older, m);
              const endsRun = !oneRun(rows[index - 1]?.m, m);
              const fancy = decorated(m, older);
              const firstNew = !!newFrom && rowHas(row, newFrom.id);
              const day = toISODate(new Date(sentAt(m)));
              const newDay = !older || toISODate(new Date(sentAt(older))) !== day;
              // Hearts and reactions on any photo of an album show together under it.
              const hearted = members.filter((x) => x.hearted);
              const list = members.flatMap((x) => (reactions.get(x.id) ?? []).map((r) => ({ r, on: x })));
              const pending = waiting(m);
              // A secret from your partner sits under a foil until you scratch it off.
              // A spicy photo draws its own steam or sticker, and its caption shows straight away.
              const shown = hidden && !m.spicy ? (
                <Scratch label={`A secret ${m.image_path ? 'photo' : 'message'} from ${partner.name}`} onReveal={() => revealSecret(m)}>
                  <View style={{ minWidth: 190, minHeight: 64, justifyContent: 'center' }}>{content}</View>
                </Scratch>
              ) : (
                content
              );
              const bubble = (
                <Pressable
                  onPress={() => tap(m)}
                  onLongPress={() => !unsent && hold(m)}
                  {...rightClick(() => !unsent && hold(m))}
                  delayLongPress={350}
                  accessibilityRole="button"
                  accessibilityLabel={
                    album
                      ? `${album.length} photos${caption ? `: ${caption}` : ''}. Hold for more.`
                      : `${tone === 'loud' ? 'Said loud: ' : tone === 'whisper' ? 'Whispered: ' : ''}${say(m)}. Double tap to ${m.hearted ? 'remove the heart' : 'send a heart'}. Hold for more.`
                  }
                  style={
                    look || bare
                      ? undefined
                      : {
                          backgroundColor: unsent ? 'transparent' : mine ? c.accent : c.surface,
                          borderColor: unsent ? c.line : mine ? c.accent : c.line,
                          borderStyle: unsent ? 'dashed' : 'solid',
                          borderWidth: 1,
                          borderRadius: radius.lg,
                          borderBottomRightRadius: mine ? 6 : radius.lg,
                          borderBottomLeftRadius: mine ? radius.lg : 6,
                          padding: m.image_path || m.spicy ? 3 : 0,
                          overflow: 'hidden',
                        }
                  }>
                  {look ? (
                    <LoveBubble look={look} mine={mine} plain={!fancy}>
                      <View style={{ padding: m.image_path || m.spicy ? 3 : 0 }}>{shown}</View>
                    </LoveBubble>
                  ) : (
                    shown
                  )}
                </Pressable>
              );
              // On a computer, what you'd hold or double tap for shows beside the message as you point at it.
              const tools: HoverTool[] =
                unsent || out
                  ? []
                  : [
                      { icon: 'reply', label: 'Reply', onPress: () => startReply(m) },
                      { icon: m.hearted ? 'heart' : 'heartOutline', label: m.hearted ? 'Take the heart off' : 'Send a heart', onPress: () => toggleHeart(m) },
                      { icon: 'more', label: 'More', onPress: () => hold(m) },
                    ];
              // A plain object made for this row just above, filled in now that the bubble exists; nothing reads it until a hold.
              // eslint-disable-next-line react-hooks/immutability
              lit.node = (
                <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', margin: -3, padding: 3, borderRadius: radius.lg + 3, backgroundColor: c.surface }}>{bubble}</View>
              );
              return (
                <View style={{ gap: 2, marginTop: startsRun ? 10 : look ? 0 : 3 }}>
                  {firstNew && (
                    <Row gap={space.sm} style={{ marginVertical: space.sm }}>
                      <View style={{ flex: 1, height: 1, backgroundColor: c.accent, opacity: 0.5 }} />
                      <T variant="fine" accent style={{ fontWeight: '800' }}>
                        {newFrom.count === 1 ? 'New love note' : `${newFrom.count} new love notes`}
                      </T>
                      <View style={{ flex: 1, height: 1, backgroundColor: c.accent, opacity: 0.5 }} />
                    </Row>
                  )}
                  {newDay && (
                    <T variant="eyebrow" muted style={{ textAlign: 'center', marginVertical: space.sm }}>
                      {dayLabel(day)}
                    </T>
                  )}
                  <View>
                    {!!flashId && rowHas(row, flashId) && (
                      <Animated.View
                        pointerEvents="none"
                        style={{ position: 'absolute', left: -space.lg, right: -space.lg, top: -4, bottom: -4, backgroundColor: alpha(c.accent, dark ? 0.26 : 0.18), opacity: glow }}
                      />
                    )}
                    <SwipeToReply onReply={() => !unsent && !out && startReply(m)}>
                      <View style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: wide ? 620 : '80%', alignItems: mine ? 'flex-end' : 'flex-start', opacity: pending || out ? 0.7 : 1 }}>
                        <HoverTools side={mine ? 'left' : 'right'} tools={tools}>
                          <View
                            collapsable={false}
                            ref={(v) => {
                              if (v) bubbleRefs.current.set(row.key, v);
                              else bubbleRefs.current.delete(row.key);
                            }}>
                            {tone ? (
                              <ToneIn tone={tone} fresh={fresh}>
                                {bubble}
                              </ToneIn>
                            ) : (
                              bubble
                            )}
                          </View>
                        </HoverTools>
                        {(hearted.length > 0 || list.length > 0) && (
                          <Row gap={4} style={{ marginTop: -8, marginHorizontal: 8 }}>
                            {hearted.map((x) => (
                              <View key={x.id} style={{ backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 6, paddingVertical: 2 }}>
                                <LiquidHeart animate={newHearts.has(x.id)} />
                              </View>
                            ))}
                            {list.map(({ r, on }) => (
                              <Pressable
                                key={`${on.id}:${r.user_id}`}
                                onPress={() => r.user_id === userId && react(on, null)}
                                accessibilityLabel={`${r.user_id === userId ? 'You' : partner.name} reacted ${r.emoji}`}
                                style={{ backgroundColor: r.user_id === userId ? c.accentSoft : c.surface, borderColor: c.line, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 6, paddingVertical: 1 }}>
                                <T style={{ fontSize: 13, lineHeight: 17 }}>{r.emoji}</T>
                              </Pressable>
                            ))}
                          </Row>
                        )}
                        {(() => {
                          // A single photo already shows its time inside the bubble, so only the rest goes here.
                          const notes = [
                            pending ? `🕒 Sends ${whenLabel(m.deliver_at!)}` : single || !endsRun ? null : clock,
                            members.some((x) => x.edited_at) && !unsent ? 'edited' : null,
                            pinNote(members),
                            isEffect(m.effect) && !unsent ? effectEmoji(m.effect) : null,
                            m.spicy && mine && !unsent ? spicyStatus(m, partner.name) : null,
                            m.secret && !m.spicy && mine && !unsent ? (m.revealed_at ? '🙈 Scratched' : '🙈 Not scratched yet') : null,
                            members.some((x) => reminders.has(x.id)) ? '🔔' : null,
                            out?.state === 'sending' ? 'Sending…' : null,
                          ].filter(Boolean);
                          if (out?.state === 'failed') {
                            return (
                              <Pressable
                                onPress={() => deliver(out)}
                                accessibilityRole="button"
                                accessibilityHint="Sends it again"
                                hitSlop={6}
                                style={{ marginHorizontal: 6, marginTop: 2 }}>
                                <T variant="fine" color={c.danger} style={{ fontWeight: '700' }} accessibilityLiveRegion="polite">
                                  Didn’t send. Tap to try again.
                                </T>
                              </Pressable>
                            );
                          }
                          const ticks = mine && !unsent && !pending && !out && (endsRun || m.id === lastMineId);
                          return notes.length || ticks ? (
                            <Row gap={4} style={{ marginHorizontal: look ? bubbleGutter(look) : 6, marginTop: look ? 0 : 2 }}>
                              {notes.length ? <T variant="fine">{notes.join(' · ')}</T> : null}
                              {ticks ? <Ticks seen={members.every((x) => !!x.read_at)} /> : null}
                            </Row>
                          ) : null;
                        })()}
                      </View>
                    </SwipeToReply>
                  </View>
                </View>
              );
            }}
          />
          {/* Until the chat has loaded once: soft message shapes, or a way to try again. */}
          {!loaded && !shownMessages.length ? (
            <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>
              {loadFailed ? (
                <ChatLoadFailed
                  onRetry={() => {
                    setLoadFailed(false);
                    load().then(markRead);
                  }}
                />
              ) : (
                <ChatSkeleton />
              )}
            </View>
          ) : null}
          {away && (
            <Pressable
              onPress={toNewest}
              accessibilityRole="button"
              accessibilityLabel={unseen ? `${unseen === 1 ? '1 new message' : `${unseen} new messages`}. Go to the newest` : 'Go to the newest message'}
              hitSlop={6}
              style={({ pressed }) => ({
                position: 'absolute',
                right: space.lg,
                bottom: space.md,
                width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: c.surface,
                borderWidth: 1,
                borderColor: c.line,
                alignItems: 'center',
                justifyContent: 'center',
                elevation: 3,
                shadowColor: '#000',
                shadowOpacity: 0.15,
                shadowRadius: 6,
                shadowOffset: { width: 0, height: 2 },
                opacity: pressed ? 0.8 : 1,
              })}>
              <Glyph name="down" color={c.ink} />
              {unseen > 0 && (
                <View
                  pointerEvents="none"
                  style={{ position: 'absolute', top: -6, right: -4, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 }}>
                  <T variant="fine" color={c.onAccent} style={{ fontWeight: '800', lineHeight: 15 }}>
                    {unseen > 99 ? '99+' : unseen}
                  </T>
                </View>
              )}
            </Pressable>
          )}
        </View>
        <TypingCritter typing={room.partnerTyping} animal={partner.animal} name={partner.name} />
        {error ? (
          <T variant="small" color={c.danger} style={{ paddingHorizontal: space.lg }}>
            {error}
          </T>
        ) : note ? (
          <T variant="small" accent style={{ paddingHorizontal: space.lg }} accessibilityLiveRegion="polite">
            {note}
          </T>
        ) : null}
        {(replyTo || editing || photoQuote) && (
          <Row style={{ paddingHorizontal: gutter, paddingVertical: space.sm, backgroundColor: c.surface2, borderTopWidth: 1, borderTopColor: c.line }}>
            <Glyph name={editing ? 'edit' : 'reply'} color={c.accent} size={18} />
            <View style={{ flex: 1 }}>
              <T variant="fine" accent style={{ fontWeight: '700' }}>
                {editing
                  ? 'Changing your message'
                  : photoQuote
                    ? `Replying to ${partner.name}'s photo of the day`
                    : `Replying to ${replyTo?.sender_id === userId ? 'yourself' : partner.name}`}
              </T>
              <T variant="small" numberOfLines={1}>
                {!editing && photoQuote ? `📷 ${dayLabel(photoQuote.day)}` : say(editing ?? replyTo ?? undefined)}
              </T>
            </View>
            {!editing && (photoQuote?.path ?? replyTo?.image_path) ? (
              <Photo path={(photoQuote?.path ?? replyTo?.image_path)!} label="The photo you're replying to" style={{ width: 40, height: 40, borderRadius: 6 }} />
            ) : null}
            <IconButton
              label="Cancel"
              onPress={() => {
                if (editing) {
                  composer.current?.setText(stash.current);
                  stash.current = '';
                }
                setEditing(null);
                clearAnswer();
              }}>
              <Glyph name="close" color={c.muted} size={18} />
            </IconButton>
          </Row>
        )}
        {recording === 'tap' ? (
          <VoiceRecorder
            onSend={sendVoice}
            onClose={(note) => {
              setRecording(false);
              if (note) setError(note);
            }}
          />
        ) : (
          <>
            {drafts.length > 0 && !editing && (
              <View style={{ borderTopWidth: 1, borderTopColor: c.line, backgroundColor: c.surface2, paddingVertical: space.sm, gap: 6 }}>
                <Row gap={space.sm} style={{ paddingHorizontal: gutter }}>
                  <T variant="fine" style={{ flex: 1 }}>
                    {photoProgress
                      ? `Sending ${Math.min(photoProgress.done + 1, photoProgress.total)} of ${photoProgress.total}…`
                      : `${drafts.length === 1 ? '1 photo' : `${drafts.length} photos`} ready. Tap one to crop or rotate it.`}
                  </T>
                  {!sending && (
                    <Pressable
                      onPress={() => {
                        setSpicy((v) => (v ? null : { cover: 'steam', viewOnce: true, askBack: false, spots: {} }));
                        setSecretPhotos(false);
                      }}
                      accessibilityRole="switch"
                      accessibilityState={{ checked: !!spicy }}
                      accessibilityLabel="Send as spicy"
                      accessibilityHint={`Covered with steam or a sticker. Kept out of Memories, search and backups`}
                      hitSlop={6}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                        borderRadius: radius.pill,
                        borderWidth: 1,
                        borderColor: spicy ? c.accent : c.line,
                        backgroundColor: spicy ? c.accent : c.surface,
                      }}>
                      <T variant="fine" color={spicy ? c.onAccent : c.ink} style={{ fontWeight: '700' }}>
                        {spicy ? '🔥 Spicy ✓' : '🔥 Spicy'}
                      </T>
                    </Pressable>
                  )}
                  {!sending && !spicy && (
                    <Pressable
                      onPress={() => setSecretPhotos((v) => !v)}
                      accessibilityRole="switch"
                      accessibilityState={{ checked: secretPhotos }}
                      accessibilityLabel="Send as a secret"
                      accessibilityHint={`${partner.name} scratches it off to see it`}
                      hitSlop={6}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                        borderRadius: radius.pill,
                        borderWidth: 1,
                        borderColor: secretPhotos ? c.accent : c.line,
                        backgroundColor: secretPhotos ? c.accent : c.surface,
                      }}>
                      <T variant="fine" color={secretPhotos ? c.onAccent : c.ink} style={{ fontWeight: '700' }}>
                        {secretPhotos ? '🙈 Secret ✓' : '🙈 Secret'}
                      </T>
                    </Pressable>
                  )}
                </Row>
                {spicy && !sending ? <SpicyOptions pick={spicy} partnerName={partner.name} onChange={setSpicy} onPlace={() => setPlacing(true)} /> : null}
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: gutter, paddingTop: 6, gap: space.sm }} keyboardShouldPersistTaps="handled">
                  {drafts.map((d, i) => (
                    <View key={d.id}>
                      <Pressable
                        onPress={() => !sending && d.mimeType !== 'image/gif' && setEditingPhoto(d)}
                        accessibilityRole="button"
                        accessibilityLabel={`Photo ${i + 1} of ${drafts.length}`}
                        accessibilityHint={d.mimeType === 'image/gif' ? undefined : 'Crop or rotate it'}>
                        <Image source={{ uri: d.uri }} style={{ width: 72, height: 72, borderRadius: radius.sm }} contentFit="cover" />
                        {d.mimeType !== 'image/gif' && (
                          <View style={{ position: 'absolute', left: 4, bottom: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}>
                            <Glyph name="crop" color="#FFFFFF" size={13} />
                          </View>
                        )}
                      </Pressable>
                      {!sending && (
                        <Pressable
                          onPress={() => setDrafts((prev) => prev.filter((x) => x.id !== d.id))}
                          accessibilityRole="button"
                          accessibilityLabel={`Remove photo ${i + 1}`}
                          hitSlop={8}
                          style={{ position: 'absolute', right: -6, top: -6, width: 24, height: 24, borderRadius: 12, backgroundColor: c.ink, borderWidth: 2, borderColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
                          <Glyph name="close" color={c.page} size={13} />
                        </Pressable>
                      )}
                    </View>
                  ))}
                </ScrollView>
              </View>
            )}
            <Composer
              ref={composer}
              gutter={gutter}
              draftKey={userId ? `chat-draft:${userId}` : undefined}
              editing={!!editing}
              hasPhotos={drafts.length > 0}
              onSend={() => sendText()}
              onLater={() => setScheduling(true)}
              onSticker={() => setStickers(true)}
              onPhoto={addPhotos}
              onCamera={addCameraPhoto}
              onVoice={startVoice}
              onHoldVoice={holdVoice}
              onHoldVoiceEnd={endHold}
              held={
                recording === 'hold'
                  ? (slide) => (
                      <VoiceRecorder
                        ref={recorder}
                        slide={slide}
                        onSend={sendVoice}
                        onClose={(problem) => {
                          setRecording(false);
                          if (problem) showNote(problem);
                        }}
                      />
                    )
                  : null
              }
              onTyping={room.typing}
              onEffects={() => setEffectsOpen(true)}
            />
          </>
        )}
      </KeyboardPad>

      {beside && (
        <ChatSide
          name={partner.name}
          status={status}
          online={room.partnerOnline}
          days={togetherSince ? Math.max(0, daysBetween(parseISODate(togetherSince), today())) : null}
          myPins={myPins}
          theirPins={theirPins}
          photos={photos}
          say={say}
          onHug={sendHug}
          onProfile={() => setCardOpen(true)}
          onSong={() => router.push('/soundtrack')}
          onPin={reveal}
          onPhoto={(start) => setViewer({ photos, start })}
          onAllPhotos={() => go({ pathname: '/memories', params: { show: 'album' } })}
        />
      )}
      {dropping && (
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, padding: space.lg, backgroundColor: alpha(c.page, 0.86) }}>
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm, borderRadius: radius.xl, borderWidth: 3, borderStyle: 'dashed', borderColor: c.accent }}>
            <Glyph name="photo" color={c.accent} size={44} />
            <T variant="heading">Drop to send to {partner.name}</T>
            <T muted>You can crop them or add a caption first.</T>
          </View>
        </View>
      )}

      <MessageMenu anchor={menu ? (menuAt?.anchor ?? null) : null} preview={menuAt?.preview ?? null} onClose={() => setMenu(null)}>
        {menu && menuOut ? (
          <>
            <T variant="fine" style={{ paddingHorizontal: space.xs }}>
              {menuOut.state === 'failed' ? 'This message didn’t send.' : 'Sending…'}
            </T>
            {menu.body ? (
              <MenuRow
                icon="copy"
                label="Copy"
                onPress={() => {
                  Clipboard.setStringAsync(menu.body ?? '').catch(() => {});
                  setMenu(null);
                }}
              />
            ) : null}
            {menuOut.state === 'failed' ? (
              <>
                <MenuRow
                  icon="send"
                  label="Try again"
                  onPress={() => {
                    setMenu(null);
                    deliver(menuOut);
                  }}
                />
                <HoldToConfirm label="Hold to delete" onDone={() => dropOutgoing(menuOut.id)} />
              </>
            ) : null}
          </>
        ) : menu ? (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 2 }}>
              {REACTIONS.map((e) => (
                <Pressable
                  key={e}
                  onPress={() => react(menu, e)}
                  accessibilityRole="button"
                  accessibilityLabel={`React ${e}`}
                  accessibilityState={{ selected: myReaction === e }}
                  style={({ pressed }) => ({
                    width: '20%',
                    height: 42,
                    borderRadius: 20,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: myReaction === e ? c.accentSoft : 'transparent',
                    transform: [{ scale: pressed ? 1.25 : 1 }],
                  })}>
                  <T style={{ fontSize: 24, lineHeight: 30 }}>{e}</T>
                </Pressable>
              ))}
            </View>
            <View>
              <MenuRow icon="reply" label="Reply" onPress={() => startReply(menu)} />
              {!waiting(menu) ? (
                <MenuRow
                  icon="smile"
                  label="React with a sticker"
                  onPress={() => {
                    setStickerFor(menu);
                    setMenu(null);
                    setStickers(true);
                  }}
                />
              ) : null}
              {!waiting(menu) && !menu.spicy && !menu.secret && (menu.body || menu.image_path) ? (
                <MenuRow
                  icon="sparkles"
                  label="Keep as a memory"
                  onPress={() => {
                    setMenu(null);
                    router.push({ pathname: '/new-memory', params: { chat: menu.id } });
                  }}
                />
              ) : null}
              {!waiting(menu) ? <MenuRow icon="pin" label={pinnedAt(menu, userId) ? 'Unpin' : 'Pin to the top'} onPress={() => pin(menu, !pinnedAt(menu, userId))} /> : null}
              {!waiting(menu) ? (
                <MenuRow
                  icon="bell"
                  label={reminders.has(menu.id) ? 'Change the reminder' : 'Remind me about this'}
                  onPress={() => {
                    setRemindFor(menu);
                    setMenu(null);
                  }}
                />
              ) : null}
              {menu.body ? (
                <MenuRow
                  icon="copy"
                  label="Copy"
                  onPress={() => {
                    Clipboard.setStringAsync(menu.body ?? '').catch(() => {});
                    setMenu(null);
                  }}
                />
              ) : null}
              {menuEditable && menu.body && !menu.talk_card && !menu.daily_day ? <MenuRow icon="edit" label="Change message" onPress={() => startEdit(menu)} /> : null}
            </View>
            {/* Unsending can't be undone, so it sits apart and has to be held. */}
            {menuEditable ? (
              <View style={{ borderTopWidth: 1, borderTopColor: c.line, paddingTop: space.xs }}>
                <HoldToConfirm label={waiting(menu) ? 'Hold to cancel sending' : 'Hold to unsend'} doneLabel="Keep holding…" onDone={() => unsend(menu)} />
              </View>
            ) : null}
            {menuMine && !menuEditable ? <T variant="fine">You can change or unsend a message for 15 minutes after sending it.</T> : null}
          </>
        ) : null}
      </MessageMenu>

      <Sheet open={scheduling} onClose={() => setScheduling(false)}>
        <T variant="heading">Send later</T>
        <T variant="small" muted>
          {partner.name} gets it at the time you pick, with a notification. Until then only you can see it.
        </T>
        {scheduleOptions().map((o) => (
          <Button key={o.label} title={o.label} variant="outline" onPress={() => scheduleAt(o.at)} />
        ))}
        <Row style={{ alignItems: 'flex-start' }}>
          <DateField label="Another day" value={pickDay} onChange={setPickDay} minimumDate={today()} />
          <DateField label="Time" value={pickTime} onChange={setPickTime} mode="time" />
        </Row>
        {pickDay && pickTime && (
          <Button
            title={`Send ${dayLabel(pickDay)} at ${pickTime.slice(0, 5)}`}
            onPress={() => {
              const [h, mi] = pickTime.split(':').map(Number);
              const [y, mo, d] = pickDay.split('-').map(Number);
              scheduleAt(new Date(y, mo - 1, d, h, mi, 0, 0));
            }}
          />
        )}
      </Sheet>

      <Sheet open={effectsOpen} onClose={() => setEffectsOpen(false)}>
        <T variant="heading">Send it with something extra</T>
        <T variant="eyebrow">How it lands</T>
        <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
          {TONES.map((t) => (
            <ExtraTile
              key={t.key}
              emoji={t.emoji}
              label={t.label}
              says={t.key === 'loud' ? 'Send it loud' : 'Send it as a whisper'}
              hint={t.hint}
              wide={false}
              onPress={() => {
                setEffectsOpen(false);
                sendText(undefined, undefined, { tone: t.key });
              }}
            />
          ))}
          <ExtraTile
            emoji="🙈"
            label="Secret"
            says="Send it as a secret"
            hint={`Arrives covered, and ${partner.name} scratches it off to see it`}
            wide={false}
            onPress={() => {
              setEffectsOpen(false);
              sendText(undefined, undefined, { secret: true });
            }}
          />
        </Row>
        <T variant="eyebrow">Fill the screen</T>
        <T variant="small" muted>
          It fills the screen as your message lands, for you and for {partner.name}. Tap the message later to see it again.
        </T>
        <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
          {EFFECTS.map((e) => (
            <ExtraTile
              key={e.key}
              emoji={e.emoji}
              label={e.label}
              says={`Send it with ${e.label.toLowerCase()}`}
              hint={e.hint}
              wide
              onPress={() => {
                setEffectsOpen(false);
                sendText(undefined, e.key);
              }}
            />
          ))}
        </Row>
      </Sheet>

      <Sheet open={!!remindFor} onClose={() => setRemindFor(null)}>
        <T variant="heading">Remind me</T>
        <T variant="small" muted>
          You get a notification with this message at the time you pick, and tapping it brings you back here. Only you get it.
        </T>
        {remindFor && (
          <T variant="small" numberOfLines={2} style={{ fontStyle: 'italic' }}>
            “{say(remindFor)}”
          </T>
        )}
        {remindOptions().map((o) => (
          <Button key={o.label} title={o.label} variant="outline" onPress={() => remindFor && remind(remindFor, o.at)} />
        ))}
        {remindFor && reminders.has(remindFor.id) ? <Button title="Cancel the reminder" variant="outline" onPress={() => cancelRemind(remindFor)} /> : null}
      </Sheet>

      <StickerPicker
        open={stickers}
        onClose={() => {
          setStickers(false);
          setStickerFor(null);
        }}
        onPick={sendSticker}
        onHug={sendHug}
        onKiss={() => sendTouch('kiss')}
        onThinking={sendThinking}
        animal={profile.animal}
        replyingTo={stickerFor ? say(stickerFor) : null}
      />
      <StickerPlacer
        open={placing && !!spicy && spicy.cover !== 'steam' && drafts.length > 0}
        photos={drafts}
        emoji={spicy?.cover ?? '🍑'}
        spots={spicy?.spots ?? {}}
        onDone={(spots) => {
          setPlacing(false);
          setSpicy((v) => (v ? { ...v, spots } : v));
        }}
      />
      <PhotoViewer photos={viewer?.photos ?? []} start={viewer ? viewer.start : null} onClose={() => setViewer(null)} noSave={viewer?.noSave} />
      <PartnerCard open={cardOpen} onClose={() => setCardOpen(false)} />
      <PhotoEditor
        photo={editingPhoto}
        onClose={() => setEditingPhoto(null)}
        onDone={(edited) => {
          setDrafts((prev) => prev.map((d) => (d.id === edited.id ? edited : d)));
          setEditingPhoto(null);
        }}
      />
      <MessageEffect play={play} />
      <HugScene play={hugPlay} />
    </SafeAreaView>
  );
}
