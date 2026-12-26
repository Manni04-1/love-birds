import { useEffect, useId, useMemo, useState, useSyncExternalStore, type ComponentRef } from 'react';
import { Animated, Easing, PanResponder, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { useReducedMotion } from '@/components/hero';
import { daybreaks } from '@/lib/daybreak';
import { setSchemeChoice, useColorScheme, type Scheme } from '@/lib/scheme';

/* The sun and moon are the same in every theme: near-black glass, moonlight and gold. */
const NIGHT = '#1A1517';
const MOONLIGHT = '#FFF6EE';
const GOLD = '#FFD9A0';
const SUN = '#2B2422';

/** Everything in the switch is measured from its height. */
export function skySize(height: number) {
  const width = Math.round(height * 2.3);
  const pad = Math.max(2, height * 0.06);
  const lensW = height * 1.1;
  const lensH = height - pad * 2;
  return { width, pad, lensW, lensH, travel: width - lensW - pad * 2 };
}

const RAYS = [0, 45, 90, 135, 180, 225, 270, 315];

/**
 * The switch itself, drawn from one number: p is 0 at night and 1 by day. Half way, the moon is
 * covered and only a thin gold ring shows, then the rays come out and it's the sun.
 */
export function SkyArt({ p, height, icon = 0.3 }: { p: Animated.Value; height: number; icon?: number }) {
  const { width, pad, lensW, lensH, travel } = skySize(height);
  const d = height * icon;
  const hair = height > 60 ? 1.5 : 1;
  const at = (inputRange: number[], outputRange: number[]) => p.interpolate({ inputRange, outputRange, extrapolate: 'clamp' });

  const day = at([0.52, 0.8], [0, 1]);
  const lensX = p.interpolate({ inputRange: [0, 0.4, 0.6, 1], outputRange: [travel, travel * 0.55, travel * 0.45, 0], extrapolate: 'clamp' });
  // The dark disc slides over the moon from the upper right, and becomes the middle of the sun.
  const coverX = at([0, 0.42], [d * 0.4, 0]);
  const coverY = at([0, 0.42], [-d * 0.3, 0]);
  const ring = at([0.26, 0.42, 0.56, 0.7], [0, 1, 1, 0]);
  const flash = at([0.44, 0.5, 0.58], [0, 1, 0]);
  const flashSize = at([0.44, 0.5, 0.58], [0.3, 1, 0.5]);
  const centre = { position: 'absolute' as const, left: (lensW - d) / 2, top: (lensH - d) / 2, width: d, height: d, borderRadius: d / 2 };
  const ghost = d * 1.15;
  const ghostTop = (height - ghost) / 2;
  const ghostSide = pad + (lensW - ghost) / 2;

  return (
    <View style={{ width, height }}>
      {/* The glass it all sits in, at night and by day. */}
      <View style={[StyleSheet.absoluteFill, { borderRadius: height / 2, borderWidth: hair, borderColor: 'rgba(255,240,228,0.5)', backgroundColor: 'rgba(22,17,19,0.62)' }]} />
      <Animated.View
        style={[StyleSheet.absoluteFill, { opacity: day, borderRadius: height / 2, borderWidth: hair, borderColor: '#FFFFFF', backgroundColor: 'rgba(243,235,229,0.92)', boxShadow: `inset 0px ${hair}px ${height * 0.08}px rgba(96,72,60,0.28)` }]}
      />

      {/* What's on the other side: an outline of the sun at night, of the moon by day. */}
      <Animated.View style={{ position: 'absolute', left: ghostSide, top: ghostTop, opacity: at([0, 0.16], [0.75, 0]) }}>
        <Svg width={ghost} height={ghost} viewBox="0 0 24 24">
          <Circle cx={12} cy={12} r={4.6} stroke="#F4E9E1" strokeWidth={1.7} fill="none" />
          {RAYS.map((a) => (
            <Path key={a} d="M12 1.6 V4" stroke="#F4E9E1" strokeWidth={1.7} strokeLinecap="round" transform={`rotate(${a} 12 12)`} />
          ))}
        </Svg>
      </Animated.View>
      <Animated.View style={{ position: 'absolute', right: ghostSide, top: ghostTop, opacity: at([0.84, 1], [0, 0.75]) }}>
        <Svg width={ghost} height={ghost} viewBox="0 0 24 24">
          <Path d="M20.5 14.2 A9 9 0 1 1 10.2 3.6 A7.4 7.4 0 0 0 20.5 14.2 Z" stroke="#4A3D38" strokeWidth={1.7} strokeLinejoin="round" fill="none" />
        </Svg>
      </Animated.View>

      {/* The lens. */}
      <Animated.View style={{ position: 'absolute', left: pad, top: pad, width: lensW, height: lensH, transform: [{ translateX: lensX }] }}>
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: lensH / 2,
              backgroundColor: NIGHT,
              borderWidth: hair,
              borderColor: 'rgba(255,246,238,0.55)',
              boxShadow: `0px ${height * 0.04}px ${height * 0.14}px rgba(0,0,0,0.45), inset 0px ${height * 0.05}px ${height * 0.1}px rgba(255,255,255,0.2), inset 0px ${-height * 0.06}px ${height * 0.12}px rgba(255,222,194,0.26)`,
            },
          ]}
        />
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              opacity: day,
              borderRadius: lensH / 2,
              backgroundColor: '#E6DCD5',
              borderWidth: hair,
              borderColor: '#FFFFFF',
              boxShadow: `0px ${height * 0.03}px ${height * 0.1}px rgba(72,50,40,0.35), inset 0px ${height * 0.05}px ${height * 0.1}px rgba(110,88,78,0.3), inset 0px ${-height * 0.06}px ${height * 0.12}px rgba(255,255,255,0.95)`,
            },
          ]}
        />

        {/* Rays, pushing out from behind the ring. */}
        <Animated.View style={[centre, { opacity: at([0.52, 0.66], [0, 1]), transform: [{ scale: at([0.52, 0.8], [0.72, 1]) }, { rotate: p.interpolate({ inputRange: [0.5, 1], outputRange: ['-45deg', '0deg'], extrapolate: 'clamp' }) }] }]}>
          <Svg width={d} height={d} viewBox="0 0 24 24" style={{ overflow: 'visible' }}>
            {RAYS.map((a) => (
              <Path key={a} d="M12 1 V4.4" stroke={SUN} strokeWidth={2} strokeLinecap="round" transform={`rotate(${a} 12 12)`} />
            ))}
          </Svg>
        </Animated.View>

        {/* The gold ring of the eclipse, and the bead of light as it breaks. */}
        <Animated.View style={[centre, { opacity: ring, backgroundColor: GOLD, transform: [{ scale: 1.1 }], boxShadow: `0px 0px ${d * 0.5}px ${d * 0.08}px rgba(255,205,130,0.6)` }]} />
        {/* The dark side: hidden behind the moon until it's covered, then the middle of the sun. */}
        <Animated.View style={[centre, { opacity: at([0.3, 0.32], [0, 1]), backgroundColor: SUN, transform: [{ scale: at([0.54, 0.8], [1, 0.52]) }] }]} />
        {/* The moon, clipped to a disc so the shadow only covers what's lit. */}
        <Animated.View style={[centre, { overflow: 'hidden', opacity: at([0.4, 0.46], [1, 0]), backgroundColor: MOONLIGHT }]}>
          <Animated.View style={{ width: d, height: d, borderRadius: d / 2, backgroundColor: NIGHT, transform: [{ translateX: coverX }, { translateY: coverY }] }} />
        </Animated.View>
        <Animated.View
          style={{
            position: 'absolute',
            left: lensW / 2 + d * 0.36 - d * 0.14,
            top: lensH / 2 - d * 0.36 - d * 0.14,
            width: d * 0.28,
            height: d * 0.28,
            borderRadius: d * 0.14,
            backgroundColor: '#FFFFFF',
            opacity: flash,
            transform: [{ scale: flashSize }],
            boxShadow: `0px 0px ${d * 0.5}px ${d * 0.16}px rgba(255,224,170,0.9)`,
          }}
        />
      </Animated.View>
    </View>
  );
}

// A browser counts letting go of a drag as a click too, so a tap straight after one is ignored.
let lastDrag = 0;
const noteDrag = () => {
  lastDrag = Date.now();
};
const justDragged = () => Date.now() - lastDrag < 300;

/** Switches the whole app between light and dark. Tap it, or drag the lens across. */
export function SkySwitch({ height = 34, icon }: { height?: number; icon?: number }) {
  const scheme = useColorScheme();
  const reduced = useReducedMotion();
  const [box, setBox] = useState<ComponentRef<typeof View> | null>(null);
  const id = useId();
  // While the change plays, a copy of this switch rides above the light, so this one steps aside.
  const away = useSyncExternalStore(daybreaks.subscribe, () => daybreaks.shownFor(id), () => false);
  const [p] = useState(() => new Animated.Value(scheme === 'dark' ? 0 : 1));
  const { travel, width } = skySize(height);
  const iconSize = icon ?? (height > 60 ? 0.3 : 0.4);

  // Once the light has changed (from here, another switch or the phone), rest at the right end.
  useEffect(() => {
    p.setValue(scheme === 'dark' ? 0 : 1);
  }, [p, scheme]);

  const drag = useMemo(() => {
    const rest = scheme === 'dark' ? 0 : 1;
    const to: Scheme = scheme === 'dark' ? 'light' : 'dark';
    const change = (from: number) => {
      if (reduced || !box) return setSchemeChoice(to);
      box.measureInWindow((x: number, y: number) => daybreaks.start({ to, by: id, x, y, height, icon: iconSize, from }));
    };
    const where = (dx: number) => Math.max(0, Math.min(1, rest - dx / travel));
    const letGo = (dx: number) => {
      const now = where(dx);
      if (Math.abs(now - rest) > 0.4) change(now);
      else Animated.timing(p, { toValue: rest, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    };
    const pan = PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 4 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_e, g) => p.setValue(where(g.dx)),
      onPanResponderRelease: (_e, g) => {
        noteDrag();
        letGo(g.dx);
      },
      onPanResponderTerminate: () => letGo(0),
    });
    return { handlers: pan.panHandlers, tap: () => !justDragged() && change(rest) };
  }, [p, scheme, reduced, height, iconSize, travel, box, id]);

  return (
    <View ref={setBox} collapsable={false} style={{ width, height, opacity: away ? 0 : 1 }} {...drag.handlers}>
      <Pressable onPress={drag.tap} hitSlop={8} accessibilityRole="switch" accessibilityState={{ checked: scheme === 'dark' }} aria-checked={scheme === 'dark'} accessibilityLabel="Dark mode">
        <SkyArt p={p} height={height} icon={iconSize} />
      </Pressable>
    </View>
  );
}
