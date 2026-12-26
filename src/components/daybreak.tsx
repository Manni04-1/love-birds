import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ComponentRef } from 'react';
import { Animated, Easing, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';

import { skySize, SkyArt } from '@/components/sky-switch';
import { daybreaks, type Daybreak } from '@/lib/daybreak';
import { setSchemeChoice, useColorScheme } from '@/lib/scheme';
import { mix, paletteFor, useThemeName } from '@/lib/theme';

/** The light is drawn this big and scaled up. It's all soft edges, so it doesn't show, and it stays light on memory. */
const DRAWN = 320;
/** How much of the light is solid before its edge starts to fade. */
const SOLID = 0.56;

const ease = Easing.inOut(Easing.quad);
const run = (v: Animated.Value, toValue: number, duration: number, delay = 0, easing = ease) =>
  Animated.timing(v, { toValue, duration, delay, easing, useNativeDriver: true });

function Play({ d, left, top }: { d: Daybreak; left: number; top: number }) {
  const theme = useThemeName();
  const scheme = useColorScheme();
  const { width, height } = useWindowDimensions();
  const [p] = useState(() => new Animated.Value(d.from));
  const [shade] = useState(() => new Animated.Value(0));
  const [glow] = useState(() => new Animated.Value(d.to === 'light' ? 1 : 0));
  const [spread] = useState(() => new Animated.Value(d.to === 'light' ? 0 : 1));
  const [flood] = useState(() => new Animated.Value(0));
  const [out] = useState(() => new Animated.Value(1));
  const [covered, setCovered] = useState(false);
  const { key, to, from } = d;

  useLayoutEffect(() => daybreaks.show(d), [d]);

  useEffect(() => {
    // From wherever you let go of the lens to the eclipse: less far takes less time.
    const first = Math.max(160, 540 * Math.min(1, Math.abs(0.5 - from) * 2));
    const anim =
      to === 'light'
        ? Animated.sequence([
            Animated.parallel([run(p, 0.5, first), run(shade, 0.6, first)]),
            Animated.delay(60),
            Animated.parallel([run(p, 1, 640), run(spread, 1, 640, 40, Easing.in(Easing.quad)), run(flood, 1, 160, 540)]),
          ])
        : Animated.parallel([run(p, 0.5, first + 60), run(glow, 1, 120), run(flood, 1, first * 0.7, 60), run(spread, 0, first, 60, Easing.out(Easing.quad))]);
    anim.start(({ finished }) => finished && setCovered(true));
    return () => anim.stop();
  }, [to, from, p, shade, glow, spread, flood]);

  // The app changes underneath while it can't be seen.
  useEffect(() => {
    if (covered) setSchemeChoice(to);
  }, [covered, to]);

  const changed = covered && scheme === to;
  useEffect(() => {
    if (!changed) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        Animated.parallel([run(p, to === 'light' ? 1 : 0, 520), run(out, 0, 460, to === 'light' ? 0 : 120)]).start(() => daybreaks.done(key));
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [changed, key, to, p, out]);

  const size = skySize(d.height);
  const cx = left + size.width / 2;
  const cy = top + d.height / 2;
  // Far enough that the solid part of the light reaches the furthest corner.
  const reach = Math.hypot(Math.max(cx, width - cx), Math.max(cy, height - cy)) / SOLID;
  const light = paletteFor(theme, false);
  const dark = paletteFor(theme, true);
  const warm = mix('#FFE2B8', light.accent2, 0.25);
  const scale = spread.interpolate({ inputRange: [0, 1], outputRange: [0.02, (reach * 2) / DRAWN] });

  return (
    // It takes the touches while it plays, so nothing underneath is pressed by mistake.
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: out, overflow: 'hidden' }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#060304', opacity: shade }]} />
      {to === 'dark' && <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: dark.page, opacity: flood }]} />}
      <Animated.View style={{ position: 'absolute', left: cx - DRAWN / 2, top: cy - DRAWN / 2, width: DRAWN, height: DRAWN, opacity: glow, transform: [{ scale }] }}>
        <Svg width={DRAWN} height={DRAWN} viewBox="0 0 100 100">
          <Defs>
            <RadialGradient id="daybreak" cx={50} cy={50} r={50} fx={50} fy={50} gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={light.page} stopOpacity={1} />
              <Stop offset={String(SOLID)} stopColor={light.page} stopOpacity={1} />
              <Stop offset="0.72" stopColor={warm} stopOpacity={0.62} />
              <Stop offset="0.86" stopColor={warm} stopOpacity={0.2} />
              <Stop offset="1" stopColor={warm} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={50} cy={50} r={50} fill="url(#daybreak)" />
        </Svg>
      </Animated.View>
      {to === 'light' && <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: light.page, opacity: flood }]} />}
      <View style={{ position: 'absolute', left, top }}>
        <SkyArt p={p} height={d.height} icon={d.icon} />
      </View>
    </Animated.View>
  );
}

/** Sits above every screen and plays the change between light and dark. See src/lib/daybreak.ts. */
export function DaybreakHost() {
  const d = useSyncExternalStore(daybreaks.subscribe, daybreaks.get, daybreaks.get);
  const box = useRef<ComponentRef<typeof View>>(null);
  const [place, setPlace] = useState<{ key: number; left: number; top: number } | null>(null);

  // Both are measured from the window, so the copy lands exactly on the switch even if the app starts below the status bar.
  useEffect(() => {
    if (!d) return;
    if (!box.current) {
      setSchemeChoice(d.to);
      return daybreaks.done(d.key);
    }
    box.current.measureInWindow((x: number, y: number) => setPlace({ key: d.key, left: d.x - x, top: d.y - y }));
  }, [d]);

  return (
    <View ref={box} collapsable={false} pointerEvents={d ? 'auto' : 'none'} style={StyleSheet.absoluteFill}>
      {d && place?.key === d.key ? <Play key={d.key} d={d} left={place.left} top={place.top} /> : null}
    </View>
  );
}
