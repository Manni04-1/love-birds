import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { Animated, Modal, PanResponder, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Scratch } from '@/components/chat-fun';
import { useReducedMotion } from '@/components/hero';
import { Photo } from '@/components/photo';
import { Button, Row, T } from '@/components/ui';
import { onComputer } from '@/lib/device';
import type { DraftPhoto } from '@/lib/photos';
import { radius, space, useColors } from '@/lib/theme';
import type { Message } from '@/lib/types';

/** How big a spicy photo is in the chat. */
export const SPICY_SIZE = 220;
/** How long a view-once photo stays after it's opened. */
export const VIEW_ONCE_SECONDS = 10;

/** Stickers that can cover the spicy part of a photo. */
export const SPICY_STICKERS = ['🍑', '🍒', '💋', '🔥', '🌸', '🦘', '🐼'] as const;

/** Where a sticker sits on a photo: its middle (0 to 1 across and down) and its width (part of the photo's). */
export type Spot = { x: number; y: number; s: number };
export const DEFAULT_SPOT: Spot = { x: 0.5, y: 0.5, s: 0.4 };

/** How a spicy photo is covered: steam to wipe, or a sticker to peel. */
export type Cover = { kind: 'steam' } | { kind: 'sticker'; emoji: string; spot: Spot };

/** What you're about to send as spicy, picked in the photo tray. */
export type SpicyPick = {
  /** 'steam', or a sticker emoji. */
  cover: string;
  viewOnce: boolean;
  askBack: boolean;
  /** The spicy photo these photos go back to unlock. */
  pairOf?: string;
  /** Where the sticker sits on each photo in the tray. */
  spots: Record<string, Spot>;
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** The cover as it's saved on the message. */
export function encodeCover(cover: string, spot?: Spot): string {
  if (cover === 'steam') return 'steam';
  const p = spot ?? DEFAULT_SPOT;
  return `sticker:${cover}:${r3(p.x)}:${r3(p.y)}:${r3(p.s)}`;
}

export function parseCover(spicy: string | null | undefined): Cover {
  if (spicy?.startsWith('sticker:')) {
    const [, emoji, x, y, s] = spicy.split(':');
    const n = (v: string | undefined, d: number) => (Number.isFinite(Number(v)) && v !== '' && v !== undefined ? Number(v) : d);
    if (emoji) return { kind: 'sticker', emoji, spot: { x: clamp(n(x, 0.5), 0, 1), y: clamp(n(y, 0.5), 0, 1), s: clamp(n(s, 0.4), 0.15, 0.9) } };
  }
  return { kind: 'steam' };
}

/** What the sender sees under their own spicy photo. */
export function spicyStatus(m: Message, partnerName: string): string {
  if (m.burned_at) return '🔥 Burned after one look';
  if (m.revealed_at) return m.view_once ? '🔥 Opened · burning' : '🔥 Opened';
  if (m.pair_ask && !m.paired_at) return `🔥 Waiting for ${partnerName} to send one back`;
  return '🔥 Not opened yet';
}

/** A view-once photo's seconds left, counting from when it was opened. Calls `onDone` once at zero. */
function useBurnClock(openedAt: string | null | undefined, active: boolean, after: number, onDone: () => void) {
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  const left = () => (openedAt ? Math.ceil(after - (Date.now() - new Date(openedAt).getTime()) / 1000) : after);
  const [seconds, setSeconds] = useState(left);
  useEffect(() => {
    if (!active || !openedAt) return;
    let fired = false;
    const tick = () => {
      const s = Math.ceil(after - (Date.now() - new Date(openedAt).getTime()) / 1000);
      setSeconds(Math.max(0, s));
      if (s <= 0 && !fired) {
        fired = true;
        done.current();
      }
    };
    tick();
    const t = setInterval(tick, 250);
    return () => clearInterval(t);
  }, [active, openedAt, after]);
  return seconds;
}

/** A sticker that sits on a photo, at its spot. */
function StickerOn({ emoji, spot, size, faint }: { emoji: string; spot: Spot; size: number; faint?: boolean }) {
  const w = spot.s * size;
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left: spot.x * size - w / 2, top: spot.y * size - w / 2, width: w, height: w, alignItems: 'center', justifyContent: 'center', opacity: faint ? 0.55 : 1 }}>
      <T style={{ fontSize: w * 0.82, lineHeight: w }} allowFontScaling={false}>
        {emoji}
      </T>
    </View>
  );
}

/** A sticker your partner put over the spicy part. Drag it off and it flies away. */
function PeelSticker({ emoji, spot, onPeel }: { emoji: string; spot: Spot; onPeel: () => void }) {
  const reduced = useReducedMotion();
  const [pan] = useState(() => new Animated.ValueXY());
  const [fade] = useState(() => new Animated.Value(1));
  const [gone, setGone] = useState(false);
  const peel = useRef(onPeel);
  useEffect(() => {
    peel.current = onPeel;
  });
  const w = spot.s * SPICY_SIZE;

  const flyAway = (dx: number, dy: number) => {
    setGone(true);
    const d = Math.max(1, Math.hypot(dx, dy));
    Animated.parallel([
      Animated.timing(pan, { toValue: { x: (dx / d) * 400, y: (dy / d) * 400 }, duration: reduced ? 0 : 420, useNativeDriver: true }),
      Animated.timing(fade, { toValue: 0, duration: reduced ? 0 : 420, useNativeDriver: true }),
    ]).start(() => peel.current());
  };
  const latest = useRef({ flyAway, w });
  useEffect(() => {
    latest.current = { flyAway, w };
  });

  // The gesture handlers read `latest` only while a finger is moving, never during render.
  // eslint-disable-next-line react-hooks/refs
  const [responder] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // Keeps the finger peeling instead of scrolling the chat or swiping to reply.
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_e, g) => pan.setValue({ x: g.dx, y: g.dy }),
      onPanResponderRelease: (_e, g) => {
        if (Math.hypot(g.dx, g.dy) > Math.max(50, latest.current.w * 0.6)) latest.current.flyAway(g.dx, g.dy);
        else Animated.spring(pan, { toValue: { x: 0, y: 0 }, friction: 5, useNativeDriver: true }).start();
      },
    }),
  );

  const rotate = pan.x.interpolate({ inputRange: [-200, 0, 200], outputRange: ['-40deg', '0deg', '40deg'] });
  return (
    <>
      <Animated.View
        {...responder.panHandlers}
        accessible
        accessibilityRole="button"
        accessibilityLabel="A sticker covering part of the photo"
        accessibilityHint="Drag it off to see what's underneath"
        accessibilityActions={[{ name: 'activate', label: 'Peel it off' }]}
        onAccessibilityAction={() => flyAway(0, -1)}
        style={{
          position: 'absolute',
          left: spot.x * SPICY_SIZE - w / 2 - 12,
          top: spot.y * SPICY_SIZE - w / 2 - 12,
          width: w + 24,
          height: w + 24,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: fade,
          transform: [{ translateX: pan.x }, { translateY: pan.y }, { rotate }],
        }}>
        <T style={{ fontSize: w * 0.82, lineHeight: w, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 6 }} allowFontScaling={false}>
          {emoji}
        </T>
      </Animated.View>
      {!gone && (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 8, alignItems: 'center' }}>
          <View style={{ backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
            <T variant="fine" color="#FFFFFF" style={{ fontWeight: '800' }}>
              👆 Peel the sticker off
            </T>
          </View>
        </View>
      )}
    </>
  );
}

/** A small dark label on a corner of the photo. */
function Badge({ text, right }: { text: string; right?: boolean }) {
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', top: 8, [right ? 'right' : 'left']: 8, backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 }}>
      <T variant="fine" color="#FFFFFF" style={{ fontWeight: '800' }}>
        {text}
      </T>
    </View>
  );
}

/**
 * A spicy photo in the chat. Your partner's arrives under steam to wipe or a sticker to peel, and may
 * be locked until you send one back. A view-once photo counts down from 10 once it's open, then burns.
 */
export function SpicyPhoto({
  m,
  mine,
  partnerName,
  onOpen,
  onBurn,
  onSendBack,
}: {
  m: Message;
  mine: boolean;
  partnerName: string;
  onOpen: () => void;
  onBurn: () => void;
  onSendBack: (from: 'camera' | 'gallery') => void;
}) {
  const c = useColors();
  const cover = parseCover(m.spicy);
  const burned = !!m.burned_at || !m.image_path;
  const opened = !!m.revealed_at;
  const locked = !mine && !opened && !!m.pair_ask && !m.paired_at;
  // Your partner burns it when the 10 seconds are up. If they closed the chat first, you can.
  const ticking = !!m.view_once && opened && !burned;
  const seconds = useBurnClock(m.revealed_at, ticking, mine ? VIEW_ONCE_SECONDS + 5 : VIEW_ONCE_SECONDS, onBurn);
  const box = { width: SPICY_SIZE, height: SPICY_SIZE, borderRadius: radius.md, overflow: 'hidden' as const };

  if (burned) {
    return (
      <View style={{ ...box, height: 120, backgroundColor: '#2A1A1F', alignItems: 'center', justifyContent: 'center', gap: 4, padding: space.md }}>
        <T style={{ fontSize: 30, lineHeight: 36 }} allowFontScaling={false}>
          🔥
        </T>
        <T variant="small" color="#FFFFFF" style={{ fontWeight: '800', textAlign: 'center' }}>
          {m.burned_at ? 'Burned after one look' : 'This photo is gone'}
        </T>
        {m.burned_at ? (
          <T variant="fine" color="#E9C9D1" style={{ textAlign: 'center' }}>
            {mine ? `${partnerName} saw it once` : 'Only you saw it'}
          </T>
        ) : null}
      </View>
    );
  }

  if (locked) {
    return (
      <View style={{ ...box, backgroundColor: '#E6ECF1', alignItems: 'center', justifyContent: 'center', gap: 6, padding: space.md }}>
        <T style={{ fontSize: 34, lineHeight: 40 }} allowFontScaling={false}>
          🔒🔥
        </T>
        <T variant="small" color="#2C3440" style={{ fontWeight: '800', textAlign: 'center' }}>
          Something spicy from {partnerName}
        </T>
        <T variant="fine" color="#5B6670" style={{ textAlign: 'center' }}>
          Send one back and it opens
        </T>
        <Row gap={6} style={{ marginTop: 4 }}>
          {!onComputer && (
            <Pressable
              onPress={() => onSendBack('camera')}
              accessibilityRole="button"
              accessibilityLabel="Take a spicy photo to send back"
              style={({ pressed }) => ({ backgroundColor: c.accent, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6, opacity: pressed ? 0.7 : 1 })}>
              <T variant="fine" color={c.onAccent} style={{ fontWeight: '800' }}>
                📷 Camera
              </T>
            </Pressable>
          )}
          <Pressable
            onPress={() => onSendBack('gallery')}
            accessibilityRole="button"
            accessibilityLabel="Pick a spicy photo to send back"
            style={({ pressed }) => ({ backgroundColor: c.accent, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6, opacity: pressed ? 0.7 : 1 })}>
            <T variant="fine" color={c.onAccent} style={{ fontWeight: '800' }}>
              🖼️ Gallery
            </T>
          </Pressable>
        </Row>
      </View>
    );
  }

  const photo = <Photo path={m.image_path} label={mine ? 'Your spicy photo' : `A spicy photo from ${partnerName}`} style={{ width: SPICY_SIZE, height: SPICY_SIZE }} />;

  if (!mine && !opened) {
    return cover.kind === 'steam' ? (
      <View style={box}>
        <Scratch look="steam" label={`A spicy photo from ${partnerName}`} onReveal={onOpen}>
          {photo}
        </Scratch>
      </View>
    ) : (
      <View style={box}>
        {photo}
        <PeelSticker emoji={cover.emoji} spot={cover.spot} onPeel={onOpen} />
      </View>
    );
  }

  return (
    <View style={box}>
      {photo}
      {mine && cover.kind === 'sticker' && !opened ? <StickerOn emoji={cover.emoji} spot={cover.spot} size={SPICY_SIZE} faint /> : null}
      <Badge text={m.view_once ? '🔥 View once' : '🔥'} />
      {ticking ? <Badge right text={`⏱ ${seconds}s`} /> : null}
    </View>
  );
}

/* Sending ----------------------------------------------------------------------- */

function Chip({ label, on, onPress, hint }: { label: string; on: boolean; onPress: () => void; hint?: string }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      accessibilityHint={hint}
      hitSlop={4}
      style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, borderWidth: 1, borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accent : c.surface }}>
      <T variant="fine" color={on ? c.onAccent : c.ink} style={{ fontWeight: '700' }}>
        {label}
      </T>
    </Pressable>
  );
}

/** The spicy choices under the photo tray: steam or a sticker, view once, and asking for one back. */
export function SpicyOptions({ pick, partnerName, onChange, onPlace }: { pick: SpicyPick; partnerName: string; onChange: (p: SpicyPick) => void; onPlace: () => void }) {
  const sticker = pick.cover !== 'steam';
  return (
    <View style={{ gap: 6 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.lg, gap: 6, alignItems: 'center' }} keyboardShouldPersistTaps="handled">
        <Chip label="💨 Steam" on={!sticker} onPress={() => onChange({ ...pick, cover: 'steam' })} hint={`${partnerName} wipes it off to see`} />
        {SPICY_STICKERS.map((e) => (
          <Chip
            key={e}
            label={e}
            on={pick.cover === e}
            hint={`Cover the spicy part with ${e}. ${partnerName} peels it off`}
            onPress={() => {
              onChange({ ...pick, cover: e });
              onPlace();
            }}
          />
        ))}
      </ScrollView>
      <Row gap={6} style={{ paddingHorizontal: space.lg, flexWrap: 'wrap' }}>
        {sticker ? <Chip label="✋ Move sticker" on={false} onPress={onPlace} /> : null}
        <Chip label={pick.viewOnce ? '⏱ View once ✓' : '⏱ View once'} on={pick.viewOnce} onPress={() => onChange({ ...pick, viewOnce: !pick.viewOnce })} hint="It burns 10 seconds after it's opened" />
        {pick.pairOf ? (
          <T variant="fine" style={{ alignSelf: 'center' }}>
            🔓 Sending this unlocks {partnerName}&apos;s
          </T>
        ) : (
          <Chip
            label={pick.askBack ? '🔁 Ask for one back ✓' : '🔁 Ask for one back'}
            on={pick.askBack}
            onPress={() => onChange({ ...pick, askBack: !pick.askBack })}
            hint={`It stays locked until ${partnerName} sends one back`}
          />
        )}
      </Row>
    </View>
  );
}

/** Put the sticker over the spicy part of each photo: drag it, and make it bigger or smaller. */
export function StickerPlacer({
  open,
  photos,
  emoji,
  spots,
  onDone,
}: {
  open: boolean;
  photos: DraftPhoto[];
  emoji: string;
  spots: Record<string, Spot>;
  onDone: (spots: Record<string, Spot>) => void;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const size = Math.min(width - space.lg * 2, 360);
  const [index, setIndex] = useState(0);
  const [placed, setPlaced] = useState<Record<string, Spot>>(spots);
  const [wasOpen, setWasOpen] = useState(open);
  // Starts from the first photo, with the spots so far, each time it opens.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setIndex(0);
      setPlaced(spots);
    }
  }
  const photo = photos[Math.min(index, photos.length - 1)];
  const spot = (photo && placed[photo.id]) ?? DEFAULT_SPOT;

  const latest = useRef({ photo, spot, size });
  useEffect(() => {
    latest.current = { photo, spot, size };
  });
  const start = useRef<Spot>(DEFAULT_SPOT);
  // The gesture handlers read the refs only while a finger is moving, never during render.
  // eslint-disable-next-line react-hooks/refs
  const [responder] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        start.current = latest.current.spot;
      },
      onPanResponderMove: (_e, g) => {
        const { photo: p, size: s } = latest.current;
        if (!p) return;
        const next = { ...start.current, x: clamp(start.current.x + g.dx / s, 0, 1), y: clamp(start.current.y + g.dy / s, 0, 1) };
        setPlaced((prev) => ({ ...prev, [p.id]: next }));
      },
    }),
  );

  const resize = (by: number) => photo && setPlaced((prev) => ({ ...prev, [photo.id]: { ...spot, s: clamp(spot.s + by, 0.15, 0.9) } }));
  const last = index >= photos.length - 1;
  const w = spot.s * size;

  return (
    <Modal visible={open && !!photo} animationType="fade" onRequestClose={() => onDone(placed)} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, backgroundColor: '#111', paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.lg, alignItems: 'center', gap: space.lg }}>
        <T variant="strong" color="#FFFFFF" style={{ textAlign: 'center' }}>
          Cover the spicy part {emoji}
        </T>
        <T variant="fine" color="#BBBBBB" style={{ textAlign: 'center', paddingHorizontal: space.lg }}>
          Drag the sticker where you want it. Your partner peels it off to see.
          {photos.length > 1 ? ` Photo ${index + 1} of ${photos.length}.` : ''}
        </T>
        {photo ? (
          <View style={{ width: size, height: size, borderRadius: radius.md, overflow: 'hidden' }}>
            <Image source={{ uri: photo.uri }} style={{ width: size, height: size }} contentFit="cover" />
            <View
              {...responder.panHandlers}
              accessibilityLabel="The sticker. Drag it to move it"
              style={{ position: 'absolute', left: spot.x * size - w / 2, top: spot.y * size - w / 2, width: w, height: w, alignItems: 'center', justifyContent: 'center' }}>
              <T style={{ fontSize: w * 0.82, lineHeight: w }} allowFontScaling={false}>
                {emoji}
              </T>
            </View>
          </View>
        ) : null}
        <Row gap={space.md}>
          <Button title="Smaller" variant="outline" onPress={() => resize(-0.08)} />
          <Button title="Bigger" variant="outline" onPress={() => resize(0.08)} />
        </Row>
        <View style={{ flex: 1 }} />
        <Row gap={space.md}>
          {!last ? <Button title="Next photo" variant="outline" onPress={() => setIndex((i) => i + 1)} /> : null}
          <Button title="Done" onPress={() => onDone(placed)} style={{ minWidth: 140 }} />
        </Row>
      </View>
    </Modal>
  );
}
