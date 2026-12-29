import { Image } from 'expo-image';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { Animated, Easing, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { Fireflies, HEART_PATH, HeartShape, usePulse, useReducedMotion } from '@/components/hero';
import { Blush, Facepalm, Held, LittleHearts, Sofa } from '@/components/lock-props';
import { useLockGlow } from '@/components/pin-pad';
import { T } from '@/components/ui';
import type { Line, Speaker } from '@/content/lock-lines';
import type { Act, Part } from '@/content/lock-scenes';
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

/** hello is whatever the opening scene has them doing. */
export type Mood = 'hello' | 'typing' | 'happy' | 'worried' | 'asleep';

/**
 * wide is how big the picture is, for a stage 1 tall. show is how much of it sits above the hill:
 * the worried drawings hold a sign, so only their heads show when a PIN is wrong. mask is where the sleep mask goes.
 */
const CAST = {
  kangaroo: {
    hello: require('@/assets/images/animals/kangaroo-portrait.png'),
    happy: require('@/assets/images/animals/kangaroo-happy.png'),
    worried: { source: require('@/assets/images/animals/kangaroo-waiting.png'), wide: 1.5, show: 0.44 },
    mask: { x: 0.5, y: 0.435, w: 0.4, turn: 4 },
    name: 'Kangaroo',
  },
  panda: {
    hello: require('@/assets/images/animals/panda-portrait.png'),
    happy: require('@/assets/images/animals/panda-happy.png'),
    worried: { source: require('@/assets/images/animals/panda-waiting.png'), wide: 1.3, show: 0.57 },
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

/** Turns of the head, played one after the other. */
const NODS: Record<Exclude<Act, 'hop'>, { to: number[]; each: number }> = {
  lean: { to: [1.8, 1.4, 1.8, 0], each: 260 },
  giggle: { to: [0.7, -0.7, 0.7, -0.7, 0.7, -0.7, 0], each: 105 },
  yawn: { to: [-1.6, -1.8, 0], each: 480 },
};

function Character({ who, size, mood, part, beat, run, hug, cheer, variant, small, onPress, onLongPress }: { who: Speaker; size: number; mood: Mood; part: Part; beat: number; run: boolean; hug: boolean; cheer: number; variant: number; small: number; onPress: () => void; onLongPress: () => void }) {
  const reduced = useReducedMotion();
  const cast = CAST[who];
  const [enter] = useState(() => new Animated.Value(0));
  const [jump] = useState(() => new Animated.Value(0));
  const [hop] = useState(() => new Animated.Value(0));
  const [nod] = useState(() => new Animated.Value(0));
  const [close] = useState(() => new Animated.Value(0));
  const breathe = usePulse(mood === 'asleep' ? 4200 : 2800, who === 'panda' ? 500 : 0, reduced);
  const inward = who === 'kangaroo' ? 1 : -1;

  // Pops up from behind the hill, or comes running in from the side.
  useEffect(() => {
    if (reduced) {
      enter.setValue(1);
      return;
    }
    const anim = run
      ? Animated.timing(enter, { toValue: 1, duration: 620, easing: Easing.out(Easing.cubic), useNativeDriver: true })
      : Animated.sequence([Animated.delay(who === 'panda' ? 60 : 160), Animated.spring(enter, { toValue: 1, friction: 6, tension: 70, useNativeDriver: true })]);
    anim.start();
    return () => anim.stop();
  }, [enter, reduced, run, who]);

  // What it does as each line of the scene is said.
  const act = part.act;
  useEffect(() => {
    if (!act || reduced) return;
    const ease = Easing.inOut(Easing.quad);
    const wait = beat ? 0 : 420;
    const anim =
      act === 'hop'
        ? Animated.sequence([Animated.delay(wait), Animated.timing(hop, { toValue: 1, duration: 760, easing: Easing.linear, useNativeDriver: true }), Animated.timing(hop, { toValue: 0, duration: 0, useNativeDriver: true })])
        : Animated.sequence([Animated.delay(wait), ...NODS[act].to.map((x) => Animated.timing(nod, { toValue: x * (act === 'lean' ? inward : 1), duration: NODS[act].each, easing: ease, useNativeDriver: true }))]);
    anim.start();
    return () => {
      anim.stop();
      // Ended early by a tap: back to standing straight.
      Animated.timing(act === 'hop' ? hop : nod, { toValue: 0, duration: 120, useNativeDriver: true }).start();
    };
  }, [act, beat, hop, inward, nod, reduced]);

  useEffect(() => {
    if (!cheer || reduced) return;
    jump.setValue(0);
    const anim = Animated.timing(jump, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [cheer, jump, reduced]);

  // Into each other's arms, once you're in.
  useEffect(() => {
    if (!hug || reduced) return;
    const anim = Animated.spring(close, { toValue: 1, friction: 6, tension: 90, useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [hug, close, reduced]);

  // Holding one makes it nod.
  useEffect(() => {
    if (!small || reduced) return;
    const anim = Animated.sequence([1.6, -0.6, 0].map((x) => Animated.timing(nod, { toValue: x, duration: 190, easing: Easing.inOut(Easing.quad), useNativeDriver: true })));
    anim.start();
    return () => anim.stop();
  }, [small, nod, reduced]);

  // Hugging, they both just bounce: a spin would let go.
  const { y, turn } = JUMPS[hug ? 0 : variant % JUMPS.length];
  const waiting = cast.worried;
  const wide = waiting.wide * size;
  const asleep = mood === 'asleep';
  const worried = mood === 'worried';
  const scene = mood === 'hello';
  const pose = scene ? part.pose : mood === 'happy' || (mood === 'typing' && who === 'panda') ? 'joy' : 'wave';
  const free = mood === 'happy' || (scene && (act === 'hop' || (run && beat === 0)));
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={350} accessibilityRole="image" accessibilityLabel={cast.name} style={{ width: size, height: size, marginHorizontal: -size * 0.04, zIndex: mood === 'happy' ? (hug && who === 'kangaroo' ? 4 : 3) : 1 }}>
      {/* While they jump, nothing is cut off. Otherwise the hill hides whatever is below it. */}
      <View style={{ width: size, height: size, overflow: free ? 'visible' : 'hidden' }}>
        <Animated.View
          style={{
            width: size,
            height: size,
            transformOrigin: '50% 100%',
            transform: [
              run ? { translateX: enter.interpolate({ inputRange: [0, 1], outputRange: [-size * 3, 0] }) } : { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [size, 0] }) },
              { translateX: close.interpolate({ inputRange: [0, 1], outputRange: [0, inward * size * 0.12] }) },
              { rotate: close.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${inward * 7}deg`] }) },
              { translateY: asleep ? size * 0.1 : 0 },
              { rotate: asleep ? (who === 'panda' ? '-9deg' : '9deg') : '0deg' },
              { rotate: nod.interpolate({ inputRange: [-2, 2], outputRange: ['-9deg', '9deg'] }) },
              { scaleY: breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.025] }) },
              { translateY: hop.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, -size * 0.16, 0, -size * 0.08, 0] }) },
            ],
          }}>
          <Animated.View style={{ width: size, height: size, transform: [{ translateY: jump.interpolate({ inputRange: BEATS, outputRange: y }) }, { rotate: jump.interpolate({ inputRange: BEATS, outputRange: turn }) }] }}>
            {/* All of them stay loaded, so changing mood never flashes. */}
            <Image source={cast.hello} style={{ position: 'absolute', width: size, height: size, opacity: !worried && pose === 'wave' ? 1 : 0 }} contentFit="contain" />
            <Image source={cast.happy} style={{ position: 'absolute', width: size, height: size, opacity: !worried && pose === 'joy' ? 1 : 0 }} contentFit="contain" />
            <Image source={waiting.source} style={{ position: 'absolute', width: size, height: size, opacity: !worried && pose === 'wait' ? 1 : 0 }} contentFit="contain" />
            <View style={{ position: 'absolute', width: wide, height: wide, left: (size - wide) / 2, top: size - wide * waiting.show, opacity: worried ? 1 : 0 }}>
              <Image source={waiting.source} style={{ width: wide, height: wide }} contentFit="contain" />
              {worried && who === 'panda' ? <Facepalm size={wide} /> : null}
            </View>
            {scene && part.prop ? <Held who={who} prop={part.prop} size={size} /> : null}
            {mood === 'typing' && who === 'panda' ? <Blush size={size} /> : null}
            {asleep ? <SleepMask size={size} who={who} /> : null}
          </Animated.View>
        </Animated.View>
      </View>
      {asleep ? <Zs delay={who === 'panda' ? 900 : 0} reduced={reduced} /> : null}
      {worried && who === 'kangaroo' ? (
        <T maxFontSizeMultiplier={1} color="#FFFFFF" style={{ position: 'absolute', right: size * 0.04, top: 0, fontSize: 26, lineHeight: 30, fontWeight: '800', transform: [{ rotate: '14deg' }] }}>
          ?
        </T>
      ) : null}
    </Pressable>
  );
}

/** What the opening scene has them doing right now. */
export type Stage = { parts: Record<Speaker, Part>; beat: number; run: boolean; sofa: boolean; hearts: boolean };

/** The two of them, side by side behind a little hill. Until the stage is known, only the hill is there. */
export function Characters({ size, mood, stage, hug, cheer, variant, nudged, onTap, onHold }: { size: number; mood: Mood; stage: Stage | null; hug: boolean; cheer: number; variant: number; nudged: Record<Speaker, number>; onTap: (who: Speaker) => void; onHold: (who: Speaker) => void }) {
  const c = useColors();
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const s = lockShades(c);
  const w = size * 2.5;
  const glow = useLockGlow();
  const grass = mix(s.low, glow, 0.45);
  const tint = mix(s.middle, glow, 0.38);
  return (
    <View style={{ width: w, alignItems: 'center' }}>
      <View style={{ width: w, height: size, flexDirection: 'row', justifyContent: 'center' }}>
        {stage?.sofa ? <Sofa size={size} tint={tint} /> : null}
        {stage
          ? (['kangaroo', 'panda'] as const).map((who) => (
              <Character key={who} who={who} size={size} mood={mood} part={stage.parts[who]} beat={stage.beat} run={stage.run && who === 'kangaroo'} hug={hug} cheer={cheer} variant={variant} small={nudged[who]} onPress={() => onTap(who)} onLongPress={() => onHold(who)} />
            ))
          : null}
        {stage?.sofa ? (
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: size * 0.16, zIndex: 2 }}>
            <Sofa size={size} tint={tint} front />
          </View>
        ) : null}
        {stage?.hearts && mood === 'hello' ? <LittleHearts key={stage.beat ? 'later' : 'first'} size={size} /> : null}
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
