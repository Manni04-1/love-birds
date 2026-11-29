import { useEffect, useState } from 'react';
import { Animated, Easing, Text, useWindowDimensions, View } from 'react-native';

import { useReducedMotion } from '@/components/hero';
import { useColors } from '@/lib/theme';

/** What a message can be sent with. Hold Send to pick one. */
export const EFFECTS = [
  { key: 'hearts', label: 'Hearts', emoji: '💕', hint: 'Hearts float up the screen' },
  { key: 'confetti', label: 'Confetti', emoji: '🎉', hint: 'Confetti rains down' },
  { key: 'kisses', label: 'Kisses', emoji: '💋', hint: 'Kisses burst out' },
  { key: 'stars', label: 'Stars', emoji: '✨', hint: 'Stars twinkle down' },
] as const;

export type Effect = (typeof EFFECTS)[number]['key'];

export const isEffect = (v: unknown): v is Effect => EFFECTS.some((e) => e.key === v);
export const effectEmoji = (v: unknown) => EFFECTS.find((e) => e.key === v)?.emoji ?? '';

const COUNT = 30;
const PIECES: Record<Effect, string[]> = {
  hearts: ['💖', '💕', '❤️', '💗', '💞'],
  confetti: ['🎉', '🎊'],
  kisses: ['💋', '😘', '💋', '💕'],
  stars: ['✨', '🌟', '⭐', '💫'],
};

/** Spread-out but repeatable numbers from 0 to 1, so every piece moves its own way. */
const spread = (i: number, salt: number) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

type Piece = { x: number; size: number; delay: number; duration: number; drift: number; spin: number; angle: number; reach: number; i: number };

function makePieces(): Piece[] {
  return Array.from({ length: COUNT }, (_, i) => ({
    i,
    x: 0.04 + spread(i, 1) * 0.92,
    size: 20 + Math.round(spread(i, 2) * 18),
    delay: Math.round(spread(i, 3) * 700),
    duration: 1700 + Math.round(spread(i, 4) * 1100),
    drift: (spread(i, 5) - 0.5) * 120,
    spin: (spread(i, 6) - 0.5) * 900,
    angle: spread(i, 7) * Math.PI * 2,
    reach: 0.25 + spread(i, 8) * 0.35,
  }));
}

function PieceView({ p, t, effect, width, height, confettiColors }: { p: Piece; t: Animated.Value; effect: Effect; width: number; height: number; confettiColors: string[] }) {
  const pieces = PIECES[effect];
  // Every third piece of confetti is an emoji; the rest are paper strips in the theme's colours.
  const strip = effect === 'confetti' && p.i % 3 !== 0;
  const body = strip ? (
    <View style={{ width: 8, height: 14, borderRadius: 2, backgroundColor: confettiColors[p.i % confettiColors.length] }} />
  ) : (
    // The phone's own font, so the emoji draws in colour.
    <Text style={{ fontSize: p.size, lineHeight: p.size * 1.3 }}>{pieces[p.i % pieces.length]}</Text>
  );

  if (effect === 'hearts') {
    const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [0, -height * 0.95] });
    const translateX = t.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, p.drift / 3, 0, -p.drift / 3, 0] });
    const opacity = t.interpolate({ inputRange: [0, 0.08, 0.75, 1], outputRange: [0, 1, 0.9, 0] });
    const scale = t.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0.4, 1.1, 0.9] });
    return <Animated.View style={{ position: 'absolute', left: p.x * width - p.size / 2, bottom: 30, opacity, transform: [{ translateY }, { translateX }, { scale }] }}>{body}</Animated.View>;
  }
  if (effect === 'kisses') {
    const r = Math.min(width, height) * p.reach * 1.4;
    const translateX = t.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(p.angle) * r] });
    const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(p.angle) * r] });
    const scale = t.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.2, 1.3, 1] });
    const opacity = t.interpolate({ inputRange: [0, 0.1, 0.7, 1], outputRange: [0, 1, 1, 0] });
    return (
      <Animated.View style={{ position: 'absolute', left: width / 2 - p.size / 2, top: height * 0.45 - p.size / 2, opacity, transform: [{ translateX }, { translateY }, { scale }] }}>{body}</Animated.View>
    );
  }
  // Confetti and stars fall from the top, turning as they go.
  const translateY = t.interpolate({ inputRange: [0, 1], outputRange: [0, height + 80] });
  const translateX = t.interpolate({ inputRange: [0, 1], outputRange: [0, p.drift] });
  const rotate = t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${effect === 'stars' ? p.spin / 4 : p.spin}deg`] });
  const opacity =
    effect === 'stars'
      ? t.interpolate({ inputRange: [0, 0.1, 0.3, 0.5, 0.7, 0.9, 1], outputRange: [0, 1, 0.5, 1, 0.5, 1, 0] })
      : t.interpolate({ inputRange: [0, 0.05, 0.85, 1], outputRange: [0, 1, 1, 0] });
  return <Animated.View style={{ position: 'absolute', left: p.x * width - p.size / 2, top: -40, opacity, transform: [{ translateY }, { translateX }, { rotate }] }}>{body}</Animated.View>;
}

/**
 * Fills the screen with the message's effect each time `play` gets a new key. Nothing moves when
 * the phone asks for less motion.
 */
export function MessageEffect({ play }: { play: { effect: Effect; key: number } | null }) {
  const c = useColors();
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const [pieces] = useState(makePieces);
  const [values] = useState(() => pieces.map(() => new Animated.Value(0)));
  // The last effect that finished. Pieces show while a newer one plays.
  const [done, setDone] = useState<number | null>(null);
  const active = !!play && !reduced && play.key !== done;

  useEffect(() => {
    if (!play || reduced) return;
    values.forEach((v) => v.setValue(0));
    const anim = Animated.parallel(
      values.map((v, i) =>
        Animated.timing(v, {
          toValue: 1,
          duration: pieces[i].duration,
          delay: pieces[i].delay,
          easing: play.effect === 'kisses' ? Easing.out(Easing.cubic) : play.effect === 'hearts' ? Easing.out(Easing.quad) : Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
      ),
    );
    anim.start(({ finished }) => finished && setDone(play.key));
    return () => anim.stop();
  }, [play, reduced, values, pieces]);

  if (!active || !play) return null;
  const confettiColors = [c.accent, c.accent2, '#FFC94D', '#59C3C3', '#FF6FA5'];
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 60 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {pieces.map((p, i) => (
        <PieceView key={i} p={p} t={values[i]} effect={play.effect} width={width} height={height} confettiColors={confettiColors} />
      ))}
    </View>
  );
}
