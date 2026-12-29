import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { buzz } from '@/components/chat-feel';
import { HEART_PATH, useReducedMotion } from '@/components/hero';
import { Glyph, T, type GlyphName } from '@/components/ui';
import { onComputer } from '@/lib/device';
import { PIN_LENGTH } from '@/lib/lock';
import { alpha, paletteFor, space, useColors, useThemeName } from '@/lib/theme';

/** The colour of the PIN hearts and of the light around a pressed key: your theme's bright one, day or night. */
export function useLockGlow(): string {
  return paletteFor(useThemeName(), true).accent;
}

function useCountdown(until: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until <= Date.now()) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [until]);
  return Math.max(0, Math.ceil((until - now) / 1000));
}

/** One digit's heart: an outline that fills, swells and sends out a ring of light when its number goes in. */
function PinHeart({ filled, ink, glow }: { filled: boolean; ink: string; glow: string }) {
  const reduced = useReducedMotion();
  const [fill] = useState(() => new Animated.Value(0));
  const [ring] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (reduced) {
      fill.setValue(filled ? 1 : 0);
      return;
    }
    if (!filled) ring.setValue(1);
    const anim = filled
      ? Animated.parallel([
          Animated.spring(fill, { toValue: 1, friction: 4, tension: 190, useNativeDriver: true }),
          Animated.sequence([
            Animated.timing(ring, { toValue: 0, duration: 0, useNativeDriver: true }),
            Animated.timing(ring, { toValue: 1, duration: 420, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          ]),
        ])
      : Animated.timing(fill, { toValue: 0, duration: 140, useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [filled, fill, ring, reduced]);

  return (
    <View style={{ width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={[styles.ring, { borderColor: glow, opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }), transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1.5] }) }] }]}
      />
      {/* The light: faint while it's empty, bright once it's filled. */}
      <View style={[styles.light, { opacity: 0.35, boxShadow: `0px 0px 10px 2px ${alpha(glow, 0.5)}` }]} />
      <Animated.View style={[styles.light, { opacity: fill, boxShadow: `0px 0px 16px 7px ${alpha(glow, 0.6)}` }]} />
      <Svg width={26} height={26} viewBox="0 0 24 24">
        <Path d={HEART_PATH} fill="none" stroke={ink} strokeOpacity={0.85} strokeWidth={1.7} />
      </Svg>
      <Animated.View style={{ position: 'absolute', opacity: fill, transform: [{ scale: fill.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1.08] }) }] }}>
        <Svg width={26} height={26} viewBox="0 0 24 24">
          <Path d={HEART_PATH} fill={glow} />
          <Path d="M6.2 9.4 C6.2 7.5 7.2 6.4 8.8 6.2" stroke="#FFFFFF" strokeOpacity={0.8} strokeWidth={1.5} strokeLinecap="round" fill="none" />
        </Svg>
      </Animated.View>
    </View>
  );
}

/** A round key: a soft gradient that sinks a little and lights up around the edge while you press it. */
export function PadKey({ label, digit, icon, onPress, disabled, size, light, special }: { label: string; digit?: string; icon?: GlyphName; onPress: () => void; disabled?: boolean; size: number; light?: boolean; special?: boolean }) {
  const c = useColors();
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [press] = useState(() => new Animated.Value(0));
  const bright = useLockGlow();
  const glow = light ? bright : c.accent;
  const ink = light ? '#FFFFFF' : special ? c.accent : c.ink;
  const [top, bottom] = light ? (special ? [0.5, 0.24] : [0.3, 0.1]) : special ? [0.34, 0.16] : [0.2, 0.08];
  const face = light ? (special ? glow : '#FFFFFF') : c.accent;
  const move = (to: number) => Animated.timing(press, { toValue: to, duration: to ? 70 : 260, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();

  return (
    <Pressable onPress={onPress} onPressIn={() => move(1)} onPressOut={() => move(0)} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} style={{ width: size, height: size, opacity: disabled ? 0.4 : 1 }}>
      <Animated.View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', transform: [{ scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.92] }) }] }}>
        <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: size / 2, opacity: press, backgroundColor: alpha(glow, 0.28), boxShadow: `0px 0px 20px 5px ${alpha(glow, 0.65)}` }]} />
        <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id={`f${id}`} x1="0.2" y1="0" x2="0.8" y2="1">
              <Stop offset="0" stopColor={face} stopOpacity={top} />
              <Stop offset="1" stopColor={face} stopOpacity={bottom} />
            </LinearGradient>
            <LinearGradient id={`e${id}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={special ? glow : light ? '#FFFFFF' : c.accent} stopOpacity={special ? 1 : 0.6} />
              <Stop offset="1" stopColor={special ? glow : light ? '#FFFFFF' : c.accent} stopOpacity={special ? 0.55 : 0.1} />
            </LinearGradient>
          </Defs>
          <Circle cx={size / 2} cy={size / 2} r={size / 2 - 1} fill={`url(#f${id})`} stroke={`url(#e${id})`} strokeWidth={special ? 1.8 : 1.2} />
        </Svg>
        {icon ? (
          <Glyph name={icon} color={ink} size={special ? size * 0.46 : size * 0.34} />
        ) : (
          <T maxFontSizeMultiplier={1.15} style={{ fontSize: size * 0.4, lineHeight: size * 0.5, fontWeight: '600' }} color={ink}>
            {digit}
          </T>
        )}
      </Animated.View>
    </Pressable>
  );
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'extra', '0', 'del'];

/**
 * Four hearts and a number pad. onDone gets the PIN once all four digits are in, and returns an
 * error to show (the hearts shake and empty) or nothing if it's fine. The hearts stay full until
 * onDone is finished, so the lock screen can celebrate first.
 */
export function PinPad({
  title,
  note,
  onDone,
  extra,
  waitUntil = 0,
  light,
  keySize = 76,
  onTouch,
}: {
  title: string;
  note?: string;
  onDone: (pin: string) => Promise<string | null | void>;
  extra?: ReactNode;
  waitUntil?: number;
  /** White text and keys, for the lock screen's coloured background. */
  light?: boolean;
  keySize?: number;
  /** Called with every key and how many digits are in, so the animals know you're there. */
  onTouch?: (digits: number) => void;
}) {
  const c = useColors();
  const bright = useLockGlow();
  const reduced = useReducedMotion();
  const ink = light ? '#FFFFFF' : c.ink;
  const [digits, setDigits] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [shake] = useState(() => new Animated.Value(0));
  const wait = useCountdown(waitUntil);
  const gap = Math.round(keySize * 0.15);

  async function press(key: string) {
    if (busy || wait > 0) return;
    buzz(8);
    const next = key === 'del' ? digits.slice(0, -1) : digits + key;
    onTouch?.(next.length);
    if (key === 'del') return setDigits(next);
    setError('');
    setDigits(next);
    if (next.length < PIN_LENGTH) return;
    setBusy(true);
    const problem = await onDone(next);
    setBusy(false);
    setDigits('');
    if (problem) {
      setError(problem);
      buzz(60);
      if (!reduced) Animated.sequence([10, -10, 7, -7, 0].map((x) => Animated.timing(shake, { toValue: x, duration: 60, useNativeDriver: true }))).start();
    }
  }

  // On a computer you can type the PIN too.
  const typed = useRef(press);
  useEffect(() => {
    typed.current = press;
  });
  useEffect(() => {
    if (!onComputer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[0-9]$/.test(e.key)) typed.current(e.key);
      else if (e.key === 'Backspace') typed.current('del');
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const message = wait > 0 ? `Too many tries. Try again in ${Math.floor(wait / 60)}:${String(wait % 60).padStart(2, '0')}` : error || note || '';

  return (
    <View style={{ alignItems: 'center', gap: space.md, width: '100%' }}>
      {/* What went wrong takes the title's place, so nothing moves. */}
      <T
        variant="strong"
        maxFontSizeMultiplier={1.2}
        color={light ? '#FFFFFF' : error || wait ? c.danger : c.ink}
        style={{ textAlign: 'center', ...(light ? null : { fontSize: 21, lineHeight: 27 }) }}
        accessibilityLiveRegion="polite">
        {light && message ? message : title}
      </T>
      <Animated.View style={{ flexDirection: 'row', gap: space.lg, transform: [{ translateX: shake }] }} accessible accessibilityLabel={`${digits.length} of ${PIN_LENGTH} digits entered`}>
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <PinHeart key={i} filled={i < digits.length} ink={ink} glow={light ? bright : c.accent} />
        ))}
      </Animated.View>
      {light ? null : (
        <T variant="small" color={error || wait ? c.danger : c.muted} style={{ textAlign: 'center', minHeight: 20, fontWeight: '600' }} accessibilityLiveRegion="polite">
          {message || ' '}
        </T>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', width: keySize * 3 + gap * 4, justifyContent: 'space-between', rowGap: gap }}>
        {KEYS.map((key) => {
          if (key === 'extra')
            return (
              <View key={key} style={{ width: keySize, height: keySize }}>
                {extra}
              </View>
            );
          const del = key === 'del';
          return <PadKey key={key} label={del ? 'Delete' : key} digit={del ? undefined : key} icon={del ? 'backspace' : undefined} size={keySize} light={light} disabled={wait > 0} onPress={() => press(key)} />;
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ring: { position: 'absolute', width: 30, height: 30, borderRadius: 15, borderWidth: 2 },
  light: { position: 'absolute', width: 8, height: 8, borderRadius: 4 },
});
