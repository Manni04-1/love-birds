import { useEffect, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

import { HEART_PATH, HeartShape, usePulse, useReducedMotion } from '@/components/hero';
import { T } from '@/components/ui';
import type { Speaker } from '@/content/lock-lines';
import type { Prop } from '@/content/lock-scenes';
import { mix } from '@/lib/theme';

/** The outline the animals are drawn with, so what they hold looks like it belongs to them. */
const INK = '#2B1A22';

/** Where things go: the middle, as a fraction of the drawing, how wide, and how far it's turned. */
type Spot = { x: number; y: number; w: number; turn: number };
/** In front of the raised thumb, or in front of the sign the waiting drawings hold. */
const SPOTS: Record<Speaker, Partial<Record<Prop, Spot>>> = {
  kangaroo: {
    mug: { x: 0.73, y: 0.66, w: 0.34, turn: 4 },
    heart: { x: 0.74, y: 0.58, w: 0.27, turn: 10 },
    sign: { x: 0.71, y: 0.555, w: 0.42, turn: -8 },
  },
  panda: {
    phone: { x: 0.695, y: 0.715, w: 0.37, turn: -8 },
    pillow: { x: 0.7, y: 0.715, w: 0.46, turn: -8 },
  },
};

function Steam({ size }: { size: number }) {
  const t = usePulse(2400, 0, useReducedMotion());
  return (
    <Animated.View style={{ position: 'absolute', left: size * 0.16, top: -size * 0.42, opacity: t.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.95] }), transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [3, -3] }) }] }}>
      <Svg width={size * 0.5} height={size * 0.42} viewBox="0 0 50 42">
        <Path d="M12 40 C2 28 22 20 12 4 M34 40 C24 28 44 20 34 4" stroke="#FFFFFF" strokeWidth={5} strokeLinecap="round" fill="none" />
      </Svg>
    </Animated.View>
  );
}

/** Something to hold. size is how big the animal is. */
export function Held({ who, prop, size }: { who: Speaker; prop: Prop; size: number }) {
  const spot = SPOTS[who][prop];
  if (!spot) return null;
  const w = spot.w * size;
  const at = (h: number) => ({ position: 'absolute' as const, left: spot.x * size - w / 2, top: spot.y * size - h / 2, width: w, height: h, transform: [{ rotate: `${spot.turn}deg` }] });
  if (prop === 'mug')
    return (
      <View style={at(w * 0.9)}>
        <Steam size={w} />
        <Svg width={w} height={w * 0.9} viewBox="0 0 100 90">
          <Path d="M72 24 C102 16 102 66 70 62" stroke={INK} strokeWidth={17} fill="none" />
          <Path d="M72 24 C102 16 102 66 70 62" stroke="#FFF7F0" strokeWidth={8} fill="none" />
          <Path d="M8 10 H76 V66 C76 80 66 86 54 86 H30 C18 86 8 80 8 66 Z" fill="#FFF7F0" stroke={INK} strokeWidth={5} strokeLinejoin="round" />
          <Ellipse cx={42} cy={12} rx={33} ry={8} fill="#6B3F2A" stroke={INK} strokeWidth={4} />
          <Path d={HEART_PATH} transform="translate(24 32) scale(1.5)" fill="#FF5C8A" />
        </Svg>
      </View>
    );
  if (prop === 'heart')
    return (
      <View style={at(w)}>
        <Svg width={w} height={w} viewBox="0 0 24 24">
          <Path d={HEART_PATH} fill="#FF5C8A" stroke={INK} strokeWidth={1.4} strokeLinejoin="round" />
          <Path d="M6.4 9.6 C6.4 7.8 7.4 6.8 8.8 6.6" stroke="#FFFFFF" strokeOpacity={0.85} strokeWidth={1.6} strokeLinecap="round" fill="none" />
        </Svg>
      </View>
    );
  if (prop === 'phone')
    return (
      <View style={at(w * 0.66)}>
        <Svg width={w} height={w * 0.66} viewBox="0 0 100 66">
          <Rect x={2.5} y={2.5} width={95} height={61} rx={11} fill="#FF8FB1" stroke={INK} strokeWidth={5} />
          <Circle cx={18} cy={17} r={5.5} fill={INK} />
          <Path d={HEART_PATH} transform="translate(33 16) scale(1.45)" fill="#FFFFFF" />
        </Svg>
      </View>
    );
  if (prop === 'pillow')
    return (
      <View style={at(w * 0.74)}>
        <Svg width={w} height={w * 0.74} viewBox="0 0 100 74">
          <Path d="M6 6 Q50 14 94 6 Q88 37 94 68 Q50 60 6 68 Q12 37 6 6 Z" fill="#C9B6FF" stroke={INK} strokeWidth={5} strokeLinejoin="round" />
          <G fill="#FFFFFF" opacity={0.9}>
            <Path d={HEART_PATH} transform="translate(37 23) scale(1.1)" />
            <Path d={HEART_PATH} transform="translate(18 18) scale(0.55)" />
            <Path d={HEART_PATH} transform="translate(70 42) scale(0.55)" />
          </G>
        </Svg>
      </View>
    );
  return (
    <View style={[at(w * 0.62), { alignItems: 'center', justifyContent: 'center' }]}>
      <Svg width={w} height={w * 0.62} viewBox="0 0 100 62" style={{ position: 'absolute' }}>
        <Path d="M4 5 L95 3 L97 58 L3 59 Z" fill="#F6CF94" stroke={INK} strokeWidth={5} strokeLinejoin="round" />
        <Path d="M10 18 H34 M64 14 H90 M10 50 H26 M70 50 H90" stroke="#D9A868" strokeWidth={2} strokeLinecap="round" />
      </Svg>
      <T maxFontSizeMultiplier={1} color="#4A2213" style={{ fontSize: w * 0.215, lineHeight: w * 0.24, fontWeight: '900', textAlign: 'center' }}>
        {'MISSED\nYOU'}
      </T>
    </View>
  );
}

/** Both cheeks going pink. Fits the laughing panda. */
export function Blush({ size }: { size: number }) {
  const t = usePulse(1100, 0, useReducedMotion());
  return (
    <Animated.View style={{ position: 'absolute', width: size, height: size, opacity: t.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0.85] }) }}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Ellipse cx={41} cy={50.5} rx={7} ry={5} fill="#FF4F7E" opacity={0.55} transform="rotate(-14 41 50.5)" />
        <Ellipse cx={77} cy={40} rx={6} ry={4.6} fill="#FF4F7E" opacity={0.55} transform="rotate(-14 77 40)" />
      </Svg>
    </Animated.View>
  );
}

/** The panda's paw, coming up over her eyes: a gentle facepalm. Drawn over the waiting panda. */
export function Facepalm({ size }: { size: number }) {
  const reduced = useReducedMotion();
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const anim = Animated.timing(t, { toValue: 1, duration: reduced ? 0 : 320, easing: Easing.out(Easing.back(1.5)), useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [t, reduced]);
  return (
    <Animated.View style={{ position: 'absolute', width: size, height: size, transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [size * 0.4, 0] }) }] }}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Path d="M36 78 C35 62 39 54 43 47 C39 39 42 32 47 34 C48 28 55 28 56 33 C61 30 66 34 63 41 C66 49 60 55 55 57 C53 66 54 72 54 80 Z" fill="#3A3036" stroke="#150E12" strokeWidth={1.6} strokeLinejoin="round" />
        <Path d="M47.5 35 L49.5 41 M56 34 L56 40.5" stroke="#150E12" strokeWidth={1.4} strokeLinecap="round" />
        <Path d="M45 50 C44 54 42 58 41.5 64" stroke="#6A5A63" strokeWidth={1.3} strokeLinecap="round" fill="none" />
      </Svg>
    </Animated.View>
  );
}

/** Where the two of them sit. The front goes over their feet. */
export function Sofa({ size, tint, front }: { size: number; tint: string; front?: boolean }) {
  const w = size * 2.36;
  const body = mix(tint, '#FFFFFF', 0.12);
  const edge = mix(tint, '#000000', 0.5);
  if (front)
    return (
      <Svg width={w} height={size * 0.16} viewBox="0 0 236 16" style={{ position: 'absolute', bottom: 0, left: size * 0.07 }}>
        <Rect x={16} y={1.5} width={204} height={20} rx={7} fill={mix(tint, '#FFFFFF', 0.26)} stroke={edge} strokeWidth={2} />
        <Path d="M118 2 V16" stroke={edge} strokeWidth={2} />
      </Svg>
    );
  return (
    <Svg width={w} height={size * 0.8} viewBox="0 0 236 80" style={{ position: 'absolute', bottom: 0, left: size * 0.07 }}>
      <Path d="M22 90 V26 C22 10 34 2 50 2 H104 C112 2 118 6 118 12 C118 6 124 2 132 2 H186 C202 2 214 10 214 26 V90 Z" fill={body} stroke={edge} strokeWidth={2} />
      <Path d="M118 12 V80" stroke={edge} strokeWidth={2} />
      <Path d="M2 90 V48 C2 28 32 28 32 48 V90 Z M234 90 V48 C234 28 204 28 204 48 V90 Z" fill={mix(tint, '#FFFFFF', 0.22)} stroke={edge} strokeWidth={2} />
    </Svg>
  );
}

function LittleHeart({ x, w, delay, height }: { x: number; w: number; delay: number; height: number }) {
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const anim = Animated.sequence([Animated.delay(delay), Animated.timing(t, { toValue: 1, duration: 1500, easing: Easing.out(Easing.quad), useNativeDriver: true })]);
    anim.start();
    return () => anim.stop();
  }, [t, delay]);
  return (
    <Animated.View
      style={{
        position: 'absolute',
        left: x,
        bottom: height * 0.7,
        opacity: t.interpolate({ inputRange: [0, 0.2, 0.7, 1], outputRange: [0, 1, 0.9, 0] }),
        transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, -height * 0.75] }) }, { scale: t.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.4, 1.1, 0.9] }) }],
      }}>
      <HeartShape size={w} color="#FF8FB1" />
    </Animated.View>
  );
}

/** Three small hearts, once. */
export function LittleHearts({ size }: { size: number }) {
  if (useReducedMotion()) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: size, zIndex: 4 }}>
      <LittleHeart x={size * 1.18} w={20} delay={0} height={size} />
      <LittleHeart x={size * 0.24} w={14} delay={240} height={size} />
      <LittleHeart x={size * 2.12} w={16} delay={420} height={size} />
    </View>
  );
}
