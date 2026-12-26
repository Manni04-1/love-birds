import { Image } from 'expo-image';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { Animated, Easing, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { Fireflies, HEART_PATH, HeartShape, usePulse, useReducedMotion } from '@/components/hero';
import { useLockGlow } from '@/components/pin-pad';
import { T } from '@/components/ui';
import type { Line, Speaker } from '@/content/lock-lines';
import type { Festive } from '@/lib/lock-look';
import { isDark, mix, radius, space, useColors, type Colors } from '@/lib/theme';

/** The lock screen's own shades of your theme: deep at the top, lighter towards the hills. White reads well on all of them. */
export function lockShades(c: Colors) {
  return isDark(c)
    ? { top: mix(c.accentSoft, '#000000', 0.55), middle: mix(c.accentSoft, '#000000', 0.2), low: mix(c.accentSoft, c.accent, 0.08) }
    : { top: mix(c.accent, '#000000', 0.5), middle: mix(c.accent, '#000000', 0.26), low: mix(c.accent, '#000000', 0.08) };
}

/* The background ------------------------------------------------------------- */

/** Where the faint hearts sit, as fractions of the screen, with a size and a tilt. */
const HEARTS: [number, number, number, number][] = [
  [0.08, 0.1, 30, -18], [0.9, 0.16, 40, 14], [0.2, 0.3, 18, 10], [0.82, 0.38, 24, -12], [0.05, 0.48, 36, 16],
  [0.95, 0.6, 30, -16], [0.14, 0.7, 22, -8], [0.86, 0.8, 34, 12], [0.5, 0.06, 16, 8], [0.62, 0.24, 14, -14],
];
const LIGHTS: [number, number, number, number][] = [
  [0.12, 0.2, 0.32, 0.2], [0.92, 0.32, 0.38, 0.16], [0.5, 0.34, 0.5, 0.18], [0.06, 0.72, 0.3, 0.12], [0.9, 0.86, 0.34, 0.14],
];
const FLOWERS: [number, number][] = [[0.05, 26], [0.13, 44], [0.24, 22], [0.76, 24], [0.86, 48], [0.95, 28]];

function Bunting({ w, festive }: { w: number; festive: Exclude<Festive, null> }) {
  const n = Math.max(9, Math.round(w / 44));
  const colors = ['#FFD66B', '#FF8FB1', '#8FD9FF', '#FFFFFF', '#C9A7FF'];
  // The string dips in the middle.
  const at = (i: number) => {
    const t = (i + 0.5) / n;
    return { x: t * w, y: 8 + 26 * 4 * t * (1 - t) };
  };
  return (
    <G>
      <Path d={`M0 8 Q ${w / 2} ${8 + 52} ${w} 8`} stroke="#FFFFFF" strokeOpacity={0.7} strokeWidth={1.5} fill="none" />
      {Array.from({ length: n }, (_, i) => {
        const { x, y } = at(i);
        return festive === 'birthday' ? (
          <Path key={i} d={`M${x - 11} ${y} L${x + 11} ${y} L${x} ${y + 20} Z`} fill={colors[i % colors.length]} opacity={0.95} />
        ) : (
          <Path key={i} d={HEART_PATH} transform={`translate(${x - 10} ${y - 2}) scale(0.84)`} fill={i % 2 ? '#FFFFFF' : '#FF8FB1'} opacity={0.95} />
        );
      })}
    </G>
  );
}

/** Gradient, soft lights, faint hearts, low hills and fireflies. Bunting too, on a birthday or an anniversary. */
export function LockBackdrop({ festive }: { festive: Festive }) {
  const c = useColors();
  const { width: w, height: h } = useWindowDimensions();
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const s = lockShades(c);
  const glow = useLockGlow();
  const far = mix(s.low, '#000000', 0.16);
  const near = mix(s.low, '#000000', 0.34);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={w} height={h}>
        <Defs>
          <LinearGradient id={`sky${id}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={s.top} />
            <Stop offset="0.55" stopColor={s.middle} />
            <Stop offset="1" stopColor={s.low} />
          </LinearGradient>
          <RadialGradient id={`light${id}`} cx="0.5" cy="0.5" r="0.5">
            <Stop offset="0" stopColor={glow} stopOpacity={1} />
            <Stop offset="1" stopColor={glow} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={w} height={h} fill={`url(#sky${id})`} />
        {LIGHTS.map(([x, y, r, o], i) => (
          <Circle key={i} cx={x * w} cy={y * h} r={r * Math.min(w, 520)} fill={`url(#light${id})`} opacity={o} />
        ))}
        {HEARTS.map(([x, y, size, turn], i) => (
          <Path key={i} d={HEART_PATH} transform={`translate(${x * w} ${y * h}) rotate(${turn}) scale(${size / 24}) translate(-12 -12)`} fill="#FFFFFF" opacity={0.045} />
        ))}
        <Path d={`M0 ${h - 70} C ${w * 0.22} ${h - 128}, ${w * 0.42} ${h - 58}, ${w * 0.62} ${h - 88} S ${w * 0.9} ${h - 118}, ${w} ${h - 92} V${h} H0 Z`} fill={far} opacity={0.5} />
        <Path d={`M0 ${h - 34} C ${w * 0.3} ${h - 8}, ${w * 0.6} ${h - 74}, ${w} ${h - 40} V${h} H0 Z`} fill={near} opacity={0.55} />
        {FLOWERS.map(([x, up], i) => (
          <G key={i} opacity={0.5} transform={`translate(${x * w} ${h - up})`}>
            <Path d="M0 0 V14" stroke={glow} strokeWidth={1.4} />
            <Path d={HEART_PATH} transform="translate(-5 -8) scale(0.42)" fill={i % 2 ? glow : '#FFFFFF'} />
          </G>
        ))}
        {festive ? <Bunting w={w} festive={festive} /> : null}
      </Svg>
      <Fireflies height={h} />
    </View>
  );
}

/* Panda and Kangaroo ------------------------------------------------------- */

export type Mood = 'hello' | 'happy' | 'worried' | 'asleep';

/**
 * wide is how big the picture is, for a stage 1 tall. show is how much of it sits above the hill:
 * the worried drawings hold an IOU sign, so only their heads show. mask is where the sleep mask goes.
 */
const CAST = {
  kangaroo: {
    hello: require('@/assets/images/animals/kangaroo-portrait.png'),
    happy: require('@/assets/images/animals/kangaroo-happy.png'),
    worried: { source: require('@/assets/images/animals/kangaroo-sad.png'), wide: 1.5, show: 0.44 },
    mask: { x: 0.5, y: 0.435, w: 0.4, turn: 4 },
    name: 'Kangaroo',
  },
  panda: {
    hello: require('@/assets/images/animals/panda-portrait.png'),
    happy: require('@/assets/images/animals/panda-happy.png'),
    worried: { source: require('@/assets/images/animals/panda-sad.png'), wide: 1.3, show: 0.57 },
    mask: { x: 0.6, y: 0.48, w: 0.46, turn: -20 },
    name: 'Panda',
  },
} as const;

function SleepMask({ size, who }: { size: number; who: Speaker }) {
  const m = CAST[who].mask;
  const w = m.w * size;
  return (
    <View style={{ position: 'absolute', left: m.x * size - w / 2, top: m.y * size - w * 0.22, transform: [{ rotate: `${m.turn}deg` }] }}>
      <Svg width={w} height={w * 0.44} viewBox="0 0 100 44">
        <Path d="M6 14 C6 5 14 2 24 2 H76 C86 2 94 5 94 14 C94 30 86 42 72 42 C60 42 57 33 50 33 C43 33 40 42 28 42 C14 42 6 30 6 14 Z" fill={who === 'panda' ? '#FF8FB1' : '#5B7FD6'} stroke="#2B1A22" strokeWidth={3} />
        <Path d="M18 19 Q28 29 38 19 M62 19 Q72 29 82 19" stroke="#2B1A22" strokeWidth={3.4} strokeLinecap="round" fill="none" />
      </Svg>
    </View>
  );
}

function Zs({ delay, reduced }: { delay: number; reduced: boolean }) {
  const t = usePulse(3200, delay, reduced);
  return (
    <Animated.View style={{ position: 'absolute', right: 0, top: -6, opacity: t.interpolate({ inputRange: [0, 1], outputRange: [0.25, 1] }), transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [4, -8] }) }] }}>
      <T variant="strong" color="#FFFFFF" maxFontSizeMultiplier={1}>
        z z Z
      </T>
    </Animated.View>
  );
}

/** Different ways to be happy, taking turns. */
const JUMPS = [
  { y: [0, -26, 0, -16, 0, -6, 0], turn: ['0deg', '-6deg', '0deg', '6deg', '0deg', '0deg', '0deg'] },
  { y: [0, -30, -12, -20, 0, -8, 0], turn: ['0deg', '120deg', '240deg', '360deg', '360deg', '360deg', '360deg'] },
  { y: [0, -10, 0, -10, 0, -10, 0], turn: ['0deg', '14deg', '-14deg', '14deg', '-14deg', '8deg', '0deg'] },
];
const BEATS = [0, 0.17, 0.33, 0.5, 0.67, 0.83, 1];

function Character({ who, size, mood, cheer, variant, small, onPress, onLongPress }: { who: Speaker; size: number; mood: Mood; cheer: number; variant: number; small: number; onPress: () => void; onLongPress: () => void }) {
  const reduced = useReducedMotion();
  const cast = CAST[who];
  const [enter] = useState(() => new Animated.Value(0));
  const [jump] = useState(() => new Animated.Value(0));
  const [nod] = useState(() => new Animated.Value(0));
  const breathe = usePulse(mood === 'asleep' ? 4200 : 2800, who === 'panda' ? 500 : 0, reduced);

  // Pops up from behind the hill, then rocks from side to side: a wave.
  useEffect(() => {
    if (reduced) {
      enter.setValue(1);
      return;
    }
    const anim = Animated.sequence([
      Animated.delay(who === 'panda' ? 180 : 320),
      Animated.spring(enter, { toValue: 1, friction: 6, tension: 60, useNativeDriver: true }),
    ]);
    const wave = Animated.sequence([
      Animated.delay(700),
      ...[1, -1, 1, -1, 0].map((x) => Animated.timing(nod, { toValue: x, duration: 170, easing: Easing.inOut(Easing.quad), useNativeDriver: true })),
    ]);
    anim.start();
    wave.start();
    return () => {
      anim.stop();
      wave.stop();
    };
  }, [enter, nod, reduced, who]);

  useEffect(() => {
    if (!cheer || reduced) return;
    jump.setValue(0);
    const anim = Animated.timing(jump, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [cheer, jump, reduced]);

  // Holding one makes it nod.
  useEffect(() => {
    if (!small || reduced) return;
    const anim = Animated.sequence([1.6, -0.6, 0].map((x) => Animated.timing(nod, { toValue: x, duration: 190, easing: Easing.inOut(Easing.quad), useNativeDriver: true })));
    anim.start();
    return () => anim.stop();
  }, [small, nod, reduced]);

  const { y, turn } = JUMPS[variant % JUMPS.length];
  const worried = cast.worried;
  const wide = worried.wide * size;
  const asleep = mood === 'asleep';
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={350} accessibilityRole="image" accessibilityLabel={cast.name} style={{ width: size, height: size, marginHorizontal: -size * 0.04, zIndex: mood === 'happy' ? 3 : 1 }}>
      {/* While they jump, nothing is cut off. Otherwise the hill hides whatever is below it. */}
      <View style={{ width: size, height: size, overflow: mood === 'happy' ? 'visible' : 'hidden' }}>
        <Animated.View
          style={{
            width: size,
            height: size,
            transformOrigin: '50% 100%',
            transform: [
              { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [size, 0] }) },
              { translateY: asleep ? size * 0.1 : 0 },
              { rotate: asleep ? (who === 'panda' ? '-9deg' : '9deg') : '0deg' },
              { rotate: nod.interpolate({ inputRange: [-2, 2], outputRange: ['-9deg', '9deg'] }) },
              { scaleY: breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.025] }) },
            ],
          }}>
          <Animated.View style={{ width: size, height: size, transform: [{ translateY: jump.interpolate({ inputRange: BEATS, outputRange: y }) }, { rotate: jump.interpolate({ inputRange: BEATS, outputRange: turn }) }] }}>
            {/* All three stay loaded, so changing mood never flashes. */}
            <Image source={cast.hello} style={{ position: 'absolute', width: size, height: size, opacity: mood === 'hello' || asleep ? 1 : 0 }} contentFit="contain" />
            <Image source={cast.happy} style={{ position: 'absolute', width: size, height: size, opacity: mood === 'happy' ? 1 : 0 }} contentFit="contain" />
            <Image source={worried.source} style={{ position: 'absolute', width: wide, height: wide, left: (size - wide) / 2, top: size - wide * worried.show, opacity: mood === 'worried' ? 1 : 0 }} contentFit="contain" />
            {asleep ? <SleepMask size={size} who={who} /> : null}
          </Animated.View>
        </Animated.View>
      </View>
      {asleep ? <Zs delay={who === 'panda' ? 900 : 0} reduced={reduced} /> : null}
      {mood === 'worried' ? (
        <T maxFontSizeMultiplier={1} color="#FFFFFF" style={{ position: 'absolute', right: size * 0.04, top: 0, fontSize: 26, lineHeight: 30, fontWeight: '800', transform: [{ rotate: '14deg' }] }}>
          ?
        </T>
      ) : null}
    </Pressable>
  );
}

/** The two of them, side by side behind a little hill. */
export function Characters({ size, mood, cheer, variant, nudged, onTap, onHold }: { size: number; mood: Mood; cheer: number; variant: number; nudged: Record<Speaker, number>; onTap: (who: Speaker) => void; onHold: (who: Speaker) => void }) {
  const c = useColors();
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const s = lockShades(c);
  const w = size * 2.5;
  const grass = mix(s.low, useLockGlow(), 0.45);
  return (
    <View style={{ width: w, alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'center' }}>
        {(['kangaroo', 'panda'] as const).map((who) => (
          <Character key={who} who={who} size={size} mood={mood} cheer={cheer} variant={variant} small={nudged[who]} onPress={() => onTap(who)} onLongPress={() => onHold(who)} />
        ))}
      </View>
      <View pointerEvents="none" style={{ marginTop: -9, zIndex: 2 }}>
        <Svg width={w} height={18} viewBox="0 0 250 18" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={grass} stopOpacity={0} />
              <Stop offset="0.18" stopColor={grass} />
              <Stop offset="0.82" stopColor={grass} />
              <Stop offset="1" stopColor={grass} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Path d="M0 11 C60 -1, 190 -1, 250 11 C190 20, 60 20, 0 11 Z" fill={`url(#g${id})`} />
        </Svg>
      </View>
    </View>
  );
}

/** What one of them is saying, with a tail that points down at whoever said it. */
export function Speech({ line, width }: { line: Line; width: number }) {
  const reduced = useReducedMotion();
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const anim = Animated.timing(t, { toValue: 1, duration: reduced ? 0 : 240, easing: Easing.out(Easing.back(1.6)), useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [t, reduced]);
  const left = line.who === 'kangaroo';
  return (
    <Animated.View style={{ maxWidth: width, opacity: t, transform: [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }] }}>
      <Bubble tail={left ? '30%' : '66%'}>
        <T variant="small" maxFontSizeMultiplier={1.2} color="#2B1A22" style={{ fontWeight: '700', textAlign: 'center' }} accessibilityLabel={`${CAST[line.who].name} says: ${line.text}`} accessibilityLiveRegion="polite">
          {line.text}
        </T>
      </Bubble>
    </Animated.View>
  );
}

export function Bubble({ children, tail }: { children: ReactNode; tail: `${number}%` }) {
  return (
    <View style={{ paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: radius.lg, backgroundColor: 'rgba(255,255,255,0.95)', minWidth: 150 }}>
      {children}
      <View style={{ position: 'absolute', bottom: -5, left: tail, width: 12, height: 12, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.95)', transform: [{ rotate: '45deg' }], zIndex: -1 }} />
    </View>
  );
}

/** The small heart beside the name, beating slowly. */
export function BeatingHeart({ size }: { size: number }) {
  const glow = useLockGlow();
  const beat = usePulse(1900, 0, useReducedMotion());
  return (
    <Animated.View style={{ transform: [{ scale: beat.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1.16] }) }] }}>
      <HeartShape size={size} color={mix(glow, '#FF6FA5', 0.6)} />
    </Animated.View>
  );
}
