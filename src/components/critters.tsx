import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, View } from 'react-native';

import { CritterArt, hasArt } from '@/components/animal-art';
import { HeartShape, usePulse, useReducedMotion } from '@/components/hero';
import { T } from '@/components/ui';

const RISERS = [
  { x: -12, size: 12, delay: 0 },
  { x: 8, size: 16, delay: 0.12 },
  { x: -2, size: 11, delay: 0.24 },
];

/** A little heart that floats up from your partner's animal when they nudge you. */
function Riser({ t, x, size, delay, color }: { t: Animated.Value; x: number; size: number; delay: number; color: string }) {
  const start = delay;
  const translateY = t.interpolate({ inputRange: [0, start, 1], outputRange: [0, 0, -62], extrapolate: 'clamp' });
  const opacity = t.interpolate({ inputRange: [0, start, start + 0.08, 0.85, 1], outputRange: [0, 0, 1, 0.8, 0], extrapolate: 'clamp' });
  return (
    <Animated.View style={{ position: 'absolute', bottom: 34, left: 18 + x, opacity, transform: [{ translateY }] }}>
      <HeartShape size={size} color={color} />
    </Animated.View>
  );
}

/** A dunce cap: a cream cone with a pom-pom, perched on a guilty animal's head. */
function DunceCap({ at }: { at: { top: number; left: number } }) {
  return (
    <View style={{ position: 'absolute', top: at.top, left: at.left, alignItems: 'center', transform: [{ rotate: '-12deg' }] }}>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: '#E2574C', marginBottom: -2, zIndex: 1 }} />
      <View
        style={{
          width: 0,
          height: 0,
          borderLeftWidth: 9,
          borderRightWidth: 9,
          borderBottomWidth: 20,
          borderLeftColor: 'transparent',
          borderRightColor: 'transparent',
          borderBottomColor: '#F6E7B4',
        }}
      />
    </View>
  );
}

/** The little "I owe you" sign a guilty animal holds up. */
function IouSign({ side }: { side: 'left' | 'right' }) {
  return (
    <View
      style={{
        position: 'absolute',
        bottom: 2,
        [side]: -18,
        paddingHorizontal: 3,
        paddingVertical: 1,
        borderRadius: 3,
        backgroundColor: '#FFFDF5',
        borderWidth: 1,
        borderColor: '#C9B79C',
        transform: [{ rotate: side === 'left' ? '-10deg' : '10deg' }],
      }}>
      <T style={{ fontSize: 8, lineHeight: 10, fontWeight: '800', color: '#7A5A3A' }}>IOU</T>
    </View>
  );
}

/** A guilty animal: sheepish with a sweat drop and a sign (1), a dunce cap too (2), sent to the corner facing away (3). */
function Guilty({ level, side, animal, children }: { level: number; side: 'left' | 'right'; animal: string | null | undefined; children: ReactNode }) {
  // Where the head is, so the cap sits on it.
  // The stickers are 60 wide and already hold their own IOU sign when sad.
  const art = hasArt(animal);
  const cap = art ? { top: -14, left: 22 } : { top: -20, left: 11 };
  return (
    <View>
      {/* The corner stickers wear their own cap. */}
      {level >= 2 && !(art && level >= 3) ? <DunceCap at={cap} /> : null}
      {/* Facing away in the corner. The stickers stay put, or their IOU sign would read backwards. */}
      <View style={level >= 3 && !art ? { transform: [{ scaleX: -1 }] } : undefined}>{children}</View>
      {level >= 1 && !art ? <IouSign side={side === 'left' ? 'right' : 'left'} /> : null}
      {level === 1 && !art ? <T style={{ position: 'absolute', top: -4, [side === 'left' ? 'right' : 'left']: -4, fontSize: 12, lineHeight: 14 }}>💧</T> : null}
    </View>
  );
}

/** A happy spin and hop, once, when an animal's IOUs are all paid back. */
function useDance(level: number, reduced: boolean) {
  const [t] = useState(() => new Animated.Value(0));
  const prev = useRef(level);
  useEffect(() => {
    const was = prev.current;
    prev.current = level;
    if (reduced || !(was > 0 && level === 0)) return;
    t.setValue(0);
    const anim = Animated.timing(t, { toValue: 1, duration: 1400, easing: Easing.out(Easing.quad), useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [level, reduced, t]);
  return {
    y: t.interpolate({ inputRange: [0, 0.15, 0.3, 0.45, 0.6, 1], outputRange: [0, -16, 0, -12, 0, 0] }),
    spin: t.interpolate({ inputRange: [0, 0.6, 1], outputRange: ['0deg', '360deg', '360deg'] }),
  };
}

/**
 * Your two animals along the bottom of the hero. They bob about on their own, snuggle up with a
 * heart between them once you've both done something today, and your partner's hops when they nudge you.
 * guilt (0-3, from IOUs for missed dailies) makes an animal look sheepish, then wear a dunce cap, then
 * sit in the corner. Once it's all paid back, the animal does a little dance.
 */
export function Critters({
  mine,
  theirs,
  close: together,
  ping,
  heart,
  guilt = { mine: 0, theirs: 0 },
}: {
  mine: string | null | undefined;
  theirs: string | null | undefined;
  close: boolean;
  ping: number;
  heart: string;
  guilt?: { mine: number; theirs: number };
}) {
  const reduced = useReducedMotion();
  // Nobody snuggles up to someone who's been sent to the corner.
  const close = together && guilt.mine < 3 && guilt.theirs < 3;
  const danceA = useDance(guilt.mine, reduced);
  const danceB = useDance(guilt.theirs, reduced);
  const bobA = usePulse(2600, 0, reduced);
  const bobB = usePulse(2600, 900, reduced);
  const beat = usePulse(1000, 0, reduced || !close);
  const [near] = useState(() => new Animated.Value(close ? 1 : 0));
  const [hop] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const to = close ? 1 : 0;
    const anim = reduced
      ? Animated.timing(near, { toValue: to, duration: 0, useNativeDriver: true })
      : Animated.spring(near, { toValue: to, friction: 7, tension: 30, useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [close, near, reduced]);

  useEffect(() => {
    if (!ping || reduced) return;
    hop.setValue(0);
    const anim = Animated.timing(hop, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [ping, hop, reduced]);

  // An animal in the corner sits further out.
  const cornerA = guilt.mine >= 3 ? 44 : 0;
  const cornerB = guilt.theirs >= 3 ? 44 : 0;
  const leftX = near.interpolate({ inputRange: [0, 1], outputRange: [-74 - cornerA, -28 - cornerA] });
  const rightX = near.interpolate({ inputRange: [0, 1], outputRange: [74 + cornerB, 28 + cornerB] });
  const tiltA = near.interpolate({ inputRange: [0, 1], outputRange: ['-4deg', '10deg'] });
  const tiltB = near.interpolate({ inputRange: [0, 1], outputRange: ['4deg', '-10deg'] });
  const yA = Animated.add(bobA.interpolate({ inputRange: [0, 1], outputRange: [0, -5] }), danceA.y);
  const yB = Animated.add(
    bobB.interpolate({ inputRange: [0, 1], outputRange: [0, -5] }),
    Animated.add(hop.interpolate({ inputRange: [0, 0.1, 0.2, 0.3, 0.4, 1], outputRange: [0, -18, 0, -9, 0, 0] }), danceB.y),
  );
  const heartScale = beat.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.2] });

  return (
    <View pointerEvents="none" style={{ height: 64, alignItems: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={{ position: 'absolute', bottom: 0, transform: [{ translateX: leftX }] }}>
        <Animated.View style={{ transform: [{ translateY: yA }, { rotate: tiltA }, { rotate: danceA.spin }] }}>
          <Guilty level={guilt.mine} side="left" animal={mine}>
            <CritterArt animal={mine} size={60} fallback="🦜" sad={guilt.mine > 0} corner={guilt.mine >= 3} />
          </Guilty>
        </Animated.View>
      </Animated.View>
      <Animated.View style={{ position: 'absolute', bottom: 22, opacity: near, transform: [{ scale: heartScale }] }}>
        <HeartShape size={18} color={heart} />
      </Animated.View>
      <Animated.View style={{ position: 'absolute', bottom: 0, transform: [{ translateX: rightX }] }}>
        {!!ping && !reduced && RISERS.map((r, i) => <Riser key={i} t={hop} x={r.x} size={r.size} delay={r.delay} color={heart} />)}
        <Animated.View style={{ transform: [{ translateY: yB }, { rotate: tiltB }, { rotate: danceB.spin }] }}>
          <Guilty level={guilt.theirs} side="right" animal={theirs}>
            <CritterArt animal={theirs} size={60} fallback="🦜" flip sad={guilt.theirs > 0} corner={guilt.theirs >= 3} />
          </Guilty>
        </Animated.View>
      </Animated.View>
    </View>
  );
}
