import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';

import { useReducedMotion } from '@/components/hero';
import { alpha, isDark, useColors } from '@/lib/theme';

const W = 54;
const H = 32;
const LENS_W = 29;
const LENS_H = 26;
const PAD = (H - LENS_H) / 2;

/** An on and off switch: a glass lens that slides along a track, and the track fills with your theme's colour. */
export function GlassSwitch({ value, onValueChange, disabled, accessibilityLabel }: { value: boolean; onValueChange: (on: boolean) => void; disabled?: boolean; accessibilityLabel: string }) {
  const c = useColors();
  const dark = isDark(c);
  const reduced = useReducedMotion();
  const [t] = useState(() => new Animated.Value(value ? 1 : 0));

  useEffect(() => {
    Animated.timing(t, { toValue: value ? 1 : 0, duration: reduced ? 0 : 260, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }).start();
  }, [t, value, reduced]);

  const translateX = t.interpolate({ inputRange: [0, 1], outputRange: [0, W - LENS_W - PAD * 2] });
  // It stretches a little on the way across, like a drop of water.
  const scaleX = t.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.18, 1] });
  return (
    <Pressable
      onPress={disabled ? undefined : () => onValueChange(!value)}
      hitSlop={8}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled: !!disabled }}
      aria-checked={value}
      accessibilityLabel={accessibilityLabel}
      style={{ width: W, height: H, opacity: disabled ? 0.5 : 1 }}>
      <View style={[StyleSheet.absoluteFill, { borderRadius: H / 2, backgroundColor: c.surface2, borderWidth: 1.5, borderColor: alpha(c.muted, 0.55), boxShadow: `inset 0px 1px 3px ${alpha('#000000', dark ? 0.35 : 0.1)}` }]} />
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: t, borderRadius: H / 2, backgroundColor: c.accent, boxShadow: `inset 0px 1px 3px ${alpha('#000000', 0.2)}` }]} />
      <Animated.View
        style={{
          position: 'absolute',
          left: PAD,
          top: PAD,
          width: LENS_W,
          height: LENS_H,
          borderRadius: LENS_H / 2,
          backgroundColor: dark ? '#F6EEE8' : '#FFFFFF',
          boxShadow: '0px 1px 4px rgba(0,0,0,0.3), inset 0px -2px 4px rgba(90,60,50,0.16)',
          transform: [{ translateX }, { scaleX }],
        }}
      />
    </Pressable>
  );
}
