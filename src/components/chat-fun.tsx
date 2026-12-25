import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, PanResponder, useWindowDimensions, View, type TextStyle } from 'react-native';

import { CritterArt, hasArt } from '@/components/animal-art';
import { HeartShape, useReducedMotion } from '@/components/hero';
import { T } from '@/components/ui';
import { animalEmoji } from '@/content/animals';
import type { Touch } from '@/content/stickers';
import { alpha, mix, radius, useColors } from '@/lib/theme';

/** Runs once when a message first shows, if it's new: 0 → 1. Shows straight away when it isn't, or the phone asks for less motion. */
function useEntrance(fresh: boolean, duration: number | 'spring', easing = Easing.linear) {
  const reduced = useReducedMotion();
  // Only whether it was new when it first showed counts, so it doesn't jump when it's marked read.
  const [wasFresh] = useState(fresh);
  const [t] = useState(() => new Animated.Value(wasFresh ? 0 : 1));
  useEffect(() => {
    if (!wasFresh || reduced) {
      t.setValue(1);
      return;
    }
    const anim =
      duration === 'spring'
        ? Animated.spring(t, { toValue: 1, friction: 3.2, tension: 110, useNativeDriver: true })
        : Animated.timing(t, { toValue: 1, duration, easing, useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [wasFresh, reduced, t, duration, easing]);
  return t;
}

/* Big emoji ---------------------------------------------------------------- */

/** A message of only one to three emoji: no bubble, just the emoji, big. It bounces in when it's new. */
export function BigEmoji({ text, count, fresh }: { text: string; count: number; fresh: boolean }) {
  const pop = useEntrance(fresh, 'spring');
  const size = count === 1 ? 64 : count === 2 ? 52 : 44;
  const scale = pop.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] });
  const rotate = pop.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['-18deg', '8deg', '0deg'] });
  return (
    <Animated.View style={{ paddingHorizontal: 2, transform: [{ scale }, { rotate }] }}>
      <T style={{ fontSize: size, lineHeight: Math.round(size * 1.22) }} allowFontScaling={false}>
        {text.trim()}
      </T>
    </Animated.View>
  );
}

/* Loud and whisper ---------------------------------------------------------- */

export const TONES = [
  { key: 'loud', label: 'Loud', emoji: '📣', hint: 'Big and bold, and it shakes as it lands' },
  { key: 'whisper', label: 'Whisper', emoji: '🤫', hint: 'Small and soft, and it fades in slowly' },
] as const;

export type Tone = (typeof TONES)[number]['key'];

export const isTone = (v: unknown): v is Tone => TONES.some((t) => t.key === v);

/** How the words of a loud or whispered message look. */
export function toneText(tone: Tone): TextStyle {
  return tone === 'loud'
    ? { fontSize: 25, lineHeight: 31, fontWeight: '900', letterSpacing: -0.3 }
    : { fontSize: 13.5, lineHeight: 19, fontStyle: 'italic', letterSpacing: 0.5, opacity: 0.85 };
}

/** A loud message shakes as it lands; a whispered one fades in slowly. */
export function ToneIn({ tone, fresh, children }: { tone: Tone; fresh: boolean; children: ReactNode }) {
  const loud = tone === 'loud';
  const t = useEntrance(fresh, loud ? 750 : 1800, loud ? Easing.linear : Easing.inOut(Easing.quad));
  const style = loud
    ? {
        transform: [
          { translateX: t.interpolate({ inputRange: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 1], outputRange: [0, -8, 8, -7, 7, -5, 5, -2, 2, 0] }) },
          { scale: t.interpolate({ inputRange: [0, 0.12, 1], outputRange: [1.3, 1.06, 1] }) },
        ],
      }
    : {
        opacity: t.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0.15, 1] }),
        transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [5, 0] }) }],
      };
  return <Animated.View style={style}>{children}</Animated.View>;
}

/* Secret: scratch to reveal ------------------------------------------------- */

const TILE = 18;
/** How much has to be scratched off before the rest falls away. */
const ENOUGH = 0.6;

/**
 * A secret message under a foil that your finger scratches away. Once most of it is gone the rest
 * falls away and `onReveal` runs. Screen readers get a Reveal action instead.
 */
export function Scratch({ label, onReveal, children, look = 'foil' }: { label: string; onReveal: () => void; children: ReactNode; look?: 'foil' | 'steam' }) {
  const c = useColors();
  const reduced = useReducedMotion();
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [gone, setGone] = useState<Set<number>>(() => new Set());
  const [forced, setForced] = useState(false);
  const [fade] = useState(() => new Animated.Value(1));
  const cols = size ? Math.max(1, Math.ceil(size.w / TILE)) : 0;
  const rows = size ? Math.max(1, Math.ceil(size.h / TILE)) : 0;
  const total = cols * rows;
  const open = forced || (total > 0 && gone.size >= total * ENOUGH);

  const reveal = useRef(onReveal);
  useEffect(() => {
    reveal.current = onReveal;
  });

  // Once enough is scratched, the rest of the foil fades away and the message counts as seen.
  useEffect(() => {
    if (!open) return;
    const anim = Animated.timing(fade, { toValue: 0, duration: reduced ? 0 : 380, useNativeDriver: true });
    anim.start(({ finished }) => finished && reveal.current());
    return () => anim.stop();
  }, [open, fade, reduced]);

  /** Scratches off the tiles under a fingertip at x, y. */
  const scratch = (x: number, y: number) => {
    if (!cols || open) return;
    const r = TILE * 0.95;
    const hits: number[] = [];
    const c0 = Math.max(0, Math.floor((x - r) / TILE));
    const c1 = Math.min(cols - 1, Math.floor((x + r) / TILE));
    const r0 = Math.max(0, Math.floor((y - r) / TILE));
    const r1 = Math.min(rows - 1, Math.floor((y + r) / TILE));
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        const dx = (col + 0.5) * TILE - x;
        const dy = (row + 0.5) * TILE - y;
        if (dx * dx + dy * dy <= r * r) hits.push(row * cols + col);
      }
    }
    if (!hits.length) return;
    setGone((prev) => {
      if (hits.every((h) => prev.has(h))) return prev;
      const next = new Set(prev);
      hits.forEach((h) => next.add(h));
      return next;
    });
  };
  const latest = useRef(scratch);
  useEffect(() => {
    latest.current = scratch;
  });

  const from = useRef({ x: 0, y: 0 });
  const last = useRef({ x: 0, y: 0 });
  const responder = useMemo(
    () =>
      // The gesture handlers read the refs only while a finger is moving, never during render.
      // eslint-disable-next-line react-hooks/refs
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        // Keeps the finger scratching instead of scrolling the chat or swiping to reply.
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          from.current = { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY };
          last.current = from.current;
          latest.current(from.current.x, from.current.y);
        },
        onPanResponderMove: (_e, g) => {
          const to = { x: from.current.x + g.dx, y: from.current.y + g.dy };
          const at = last.current;
          // A quick stroke jumps between points, so scratch along the line between them too.
          const steps = Math.max(1, Math.ceil(Math.hypot(to.x - at.x, to.y - at.y) / (TILE / 2)));
          for (let i = 1; i <= steps; i++) latest.current(at.x + ((to.x - at.x) * i) / steps, at.y + ((to.y - at.y) * i) / steps);
          last.current = to;
        },
      }),
    [],
  );

  const steam = look === 'steam';
  // Foil is a checker of the accent colour. Steam is a soft grey-white mist, like a fogged-up mirror.
  const light = steam ? '#E6ECF1' : mix(c.accent, '#FFFFFF', 0.07);
  const dark = steam ? '#E0E6EB' : c.accent;
  const tiles: ReactNode[] = [];
  for (let i = 0; i < total; i++) {
    if (gone.has(i)) continue;
    const col = i % cols;
    const row = Math.floor(i / cols);
    tiles.push(
      <View
        key={i}
        style={{ position: 'absolute', left: col * TILE, top: row * TILE, width: TILE + 0.5, height: TILE + 0.5, backgroundColor: (col * 7 + row * 3) % (steam ? 5 : 2) ? light : dark }}
      />,
    );
  }

  return (
    <View
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (!size || Math.abs(size.w - width) > 1 || Math.abs(size.h - height) > 1) setSize({ w: width, h: height });
      }}>
      <View accessibilityElementsHidden={!open} importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}>
        {children}
      </View>
      <Animated.View
        {...responder.panHandlers}
        accessible
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={steam ? 'Wipe the steam off with your finger to see it' : 'Scratch it with your finger to see it'}
        accessibilityActions={[{ name: 'activate', label: 'Reveal it' }]}
        onAccessibilityAction={() => setForced(true)}
        style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, overflow: 'hidden', opacity: fade, backgroundColor: size ? undefined : dark }}>
        <View pointerEvents="none" style={{ flex: 1 }}>
          {tiles}
          {gone.size < total * 0.08 && (
            <View style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
              <T style={{ fontSize: 26, lineHeight: 32 }} allowFontScaling={false}>
                {steam ? '🔥' : '🙈'}
              </T>
              <T variant="fine" color={steam ? '#5B6670' : c.onAccent} style={{ fontWeight: '800' }}>
                {steam ? '💨 Wipe off the steam 💨' : '✨ Scratch to see ✨'}
              </T>
            </View>
          )}
        </View>
      </Animated.View>
    </View>
  );
}

/* Hugs ------------------------------------------------------------------------ */

/** An animal as big art: the drawn panda and kangaroo, or the animal's emoji. */
function AnimalArt({ animal, size, flip }: { animal: string | null | undefined; size: number; flip?: boolean }) {
  if (hasArt(animal)) return <CritterArt animal={animal} size={size * 1.2} fallback="🦜" flip={flip} />;
  return (
    <T style={{ fontSize: size * 0.78, lineHeight: size, textAlign: 'center' }} allowFontScaling={false}>
      {animalEmoji(animal) ?? '🦜'}
    </T>
  );
}

/** A hug in the chat: your two animals leaning in with a heart between them. */
export function HugBadge({ from, to, label, kind = 'hug' }: { from: string | null | undefined; to: string | null | undefined; label: string; kind?: Touch }) {
  const c = useColors();
  return (
    <View accessible accessibilityLabel={label} style={{ alignItems: 'center', paddingHorizontal: 6, paddingTop: 4, paddingBottom: 4 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          paddingHorizontal: 14,
          paddingTop: 6,
          paddingBottom: 10,
          borderRadius: radius.pill,
          backgroundColor: c.accentSoft,
          borderWidth: 3,
          borderColor: c.surface,
        }}>
        <View style={{ marginRight: -10, transform: [{ rotate: '10deg' }] }}>
          <AnimalArt animal={from} size={52} />
        </View>
        <View style={{ marginBottom: 40, zIndex: 1 }}>
          {kind === 'kiss' ? (
            <T style={{ fontSize: 20, lineHeight: 26 }} allowFontScaling={false}>
              💋
            </T>
          ) : (
            <HeartShape size={18} color={c.accent} />
          )}
        </View>
        <View style={{ marginLeft: -10, transform: [{ rotate: '-10deg' }] }}>
          <AnimalArt animal={to} size={52} flip />
        </View>
      </View>
      <View style={{ marginTop: -10, paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: c.accent, transform: [{ rotate: '-3deg' }] }}>
        <T variant="fine" color={c.onAccent} style={{ fontWeight: '800' }} allowFontScaling={false}>
          {label} {kind === 'kiss' ? '💋' : '🤗'}
        </T>
      </View>
    </View>
  );
}

export type HugPlay = { from: string | null | undefined; to: string | null | undefined; caption: string; key: number; kind?: Touch };

const HEARTS = [
  { x: -46, rise: 150, size: 18, delay: 0 },
  { x: 30, rise: 175, size: 24, delay: 0.03 },
  { x: -10, rise: 205, size: 16, delay: 0.06 },
  { x: 52, rise: 140, size: 14, delay: 0.09 },
  { x: -32, rise: 190, size: 22, delay: 0.12 },
  { x: 12, rise: 160, size: 18, delay: 0.15 },
];

/**
 * A hug across the screen: whoever sent it runs in from the left, the other from the right, they meet
 * in the middle, lean in and squeeze, and hearts pop up. Plays each time `play` gets a new key.
 */
export function HugScene({ play }: { play: HugPlay | null }) {
  const c = useColors();
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const [t] = useState(() => new Animated.Value(0));
  // The last hug that finished. The scene shows while a newer one plays.
  const [done, setDone] = useState<number | null>(null);
  const active = !!play && play.key !== done;

  useEffect(() => {
    if (!play) return;
    t.setValue(0);
    const anim = Animated.timing(t, { toValue: 1, duration: reduced ? 2200 : 3200, easing: Easing.linear, useNativeDriver: true });
    anim.start(({ finished }) => finished && setDone(play.key));
    return () => anim.stop();
  }, [play, reduced, t]);

  if (!active || !play) return null;

  const S = Math.min(112, width * 0.28);
  const meet = S * 0.4;
  const clamp = 'clamp' as const;
  const run = (side: -1 | 1) =>
    reduced
      ? side * (meet - 8)
      : t.interpolate({
          inputRange: [0, 0.34, 0.42, 0.5, 0.58, 1],
          outputRange: [side * (width / 2 + S), side * meet, side * (meet - 12), side * (meet - 4), side * (meet - 10), side * (meet - 10)],
          extrapolate: clamp,
        });
  // A little bounce as they run, as if hopping.
  const hop = reduced ? 0 : t.interpolate({ inputRange: [0, 0.06, 0.12, 0.18, 0.24, 0.3, 0.34, 1], outputRange: [0, -24, 0, -24, 0, -16, 0, 0], extrapolate: clamp });
  const lean = (side: -1 | 1) =>
    reduced ? `${-side * 12}deg` : t.interpolate({ inputRange: [0, 0.34, 0.42, 1], outputRange: ['0deg', '0deg', `${-side * 14}deg`, `${-side * 12}deg`], extrapolate: clamp });
  const squeeze = reduced ? 1 : t.interpolate({ inputRange: [0, 0.4, 0.47, 0.54, 0.6, 1], outputRange: [1, 1, 1.1, 1, 1.06, 1], extrapolate: clamp });
  const fade = t.interpolate({ inputRange: [0, 0.05, 0.86, 1], outputRange: [0, 1, 1, 0], extrapolate: clamp });
  const pop = reduced ? 1 : t.interpolate({ inputRange: [0, 0.4, 0.5, 0.58, 1], outputRange: [0, 0, 1.35, 1, 1], extrapolate: clamp });
  const words = reduced ? 1 : t.interpolate({ inputRange: [0, 0.42, 0.52, 1], outputRange: [0, 0, 1, 1], extrapolate: clamp });
  const cy = height * 0.4;

  const animal = (who: string | null | undefined, side: -1 | 1) => (
    <Animated.View
      style={{
        position: 'absolute',
        left: width / 2 - S / 2,
        top: cy - S / 2,
        width: S,
        height: S,
        alignItems: 'center',
        justifyContent: 'center',
        transform: [{ translateX: run(side) }, { translateY: hop }, { rotate: lean(side) }, { scale: squeeze }],
      }}>
      <AnimalArt animal={who} size={S} flip={side === 1} />
    </Animated.View>
  );

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      accessibilityLabel={play.caption}
      style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 60, opacity: fade, backgroundColor: alpha(c.page, 0.8) }}>
      {animal(play.from, -1)}
      {animal(play.to, 1)}
      <Animated.View style={{ position: 'absolute', left: width / 2 - 22, top: cy - S / 2 - 30, transform: [{ scale: pop }] }}>
        {play.kind === 'kiss' ? (
          <T style={{ fontSize: 44, lineHeight: 54 }} allowFontScaling={false}>
            💋
          </T>
        ) : (
          <HeartShape size={44} color={c.accent} />
        )}
      </Animated.View>
      {!reduced &&
        HEARTS.map((h, i) => {
          const start = 0.44 + h.delay;
          return (
            <Animated.View
              key={i}
              style={{
                position: 'absolute',
                left: width / 2 + h.x - h.size / 2,
                top: cy - S / 2,
                opacity: t.interpolate({ inputRange: [0, start, start + 0.06, 0.9, 1], outputRange: [0, 0, 1, 0.6, 0], extrapolate: clamp }),
                transform: [
                  { translateY: t.interpolate({ inputRange: [0, start, 1], outputRange: [0, 0, -h.rise], extrapolate: clamp }) },
                  { scale: t.interpolate({ inputRange: [0, start, start + 0.08, 1], outputRange: [0.3, 0.3, 1.1, 0.9], extrapolate: clamp }) },
                ],
              }}>
              {play.kind === 'kiss' && i % 2 === 0 ? (
                <T style={{ fontSize: h.size, lineHeight: h.size * 1.3 }} allowFontScaling={false}>
                  💋
                </T>
              ) : (
                <HeartShape size={h.size} color={i % 2 ? c.accent : c.accent2} />
              )}
            </Animated.View>
          );
        })}
      <Animated.View style={{ position: 'absolute', left: 24, right: 24, top: cy + S / 2 + 18, alignItems: 'center', opacity: words }}>
        <View style={{ paddingHorizontal: 16, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: c.accent }}>
          <T variant="strong" color={c.onAccent}>
            {play.caption} {play.kind === 'kiss' ? '💋' : '🤗'}
          </T>
        </View>
      </Animated.View>
    </Animated.View>
  );
}
