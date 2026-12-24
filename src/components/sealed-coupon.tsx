import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useEffectEvent, useMemo, useState } from 'react';
import { Animated, Easing, PanResponder, useWindowDimensions, View } from 'react-native';

import { Envelope } from '@/components/envelope';
import { useReducedMotion } from '@/components/hero';
import { Button, Glyph, Row, T } from '@/components/ui';
import type { Coupon } from '@/lib/types';
import { mix, radius, space, useColors } from '@/lib/theme';

const KEY = 'coupons-opened';
/** Coupons from before envelopes came in were already read, so they don't get sealed again. */
const SEALED_FROM = '2026-12-25';

/** Which new coupons you've opened on this device. Nothing counts as sealed until that's known. */
export function useOpenedCoupons() {
  const [opened, setOpened] = useState<Set<string> | null>(null);
  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => setOpened(new Set(v ? (JSON.parse(v) as string[]) : [])))
      .catch(() => setOpened(new Set()));
  }, []);
  const open = useCallback((id: string) => {
    setOpened((s) => {
      const next = new Set(s ?? []).add(id);
      AsyncStorage.setItem(KEY, JSON.stringify([...next].slice(-300))).catch(() => {});
      return next;
    });
  }, []);
  const sealed = (x: Coupon) => !!opened && !x.redeemed_at && x.created_at >= SEALED_FROM && !opened.has(x.id);
  return { sealed, open };
}

/** A coupon in its envelope. Swipe across (or press the button) and the flap lifts to show it. */
export function SealedCoupon({ from, surprise, onOpened }: { from: string; surprise?: boolean; onOpened: () => void }) {
  const c = useColors();
  const reduced = useReducedMotion();
  const [t] = useState(() => new Animated.Value(0));
  const [opening, setOpening] = useState(false);
  const { width: window } = useWindowDimensions();
  const width = Math.min(window, 600);

  // Once it's let go, the flap goes the rest of the way and the coupon comes out.
  const done = useEffectEvent(onOpened);
  useEffect(() => {
    if (!opening) return;
    const anim = Animated.timing(t, { toValue: 1, duration: reduced ? 0 : 520, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    anim.start(({ finished }) => finished && done());
    return () => anim.stop();
  }, [opening, t, reduced]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        // Only sideways swipes, so the list still scrolls.
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, g) => t.setValue(Math.min(0.85, Math.abs(g.dx) / (width * 0.6))),
        onPanResponderRelease: (_, g) => {
          if (Math.abs(g.dx) > width * 0.25 || Math.abs(g.vx) > 0.6) setOpening(true);
          else Animated.spring(t, { toValue: 0, useNativeDriver: true }).start();
        },
        onPanResponderTerminate: () => Animated.spring(t, { toValue: 0, useNativeDriver: true }).start(),
      }),
    [t, width],
  );

  const flap = t.interpolate({ inputRange: [0, 1], outputRange: [1, -1] });
  const ticketY = t.interpolate({ inputRange: [0, 0.45, 1], outputRange: [0, 0, -46] });
  const ticketFade = t.interpolate({ inputRange: [0, 0.45, 0.6], outputRange: [0, 0, 1], extrapolate: 'clamp' });
  return (
    <View
      {...pan.panHandlers}
      style={{ alignItems: 'center', gap: space.sm, padding: space.lg, paddingTop: space.xxl, borderRadius: radius.lg, backgroundColor: mix(c.surface, c.accent2, 0.2) }}>
      <View>
        <Envelope width={190} flap={flap} sealed={!opening} />
        <Animated.View style={{ position: 'absolute', alignSelf: 'center', top: 26, opacity: ticketFade, transform: [{ translateY: ticketY }] }}>
          <T style={{ fontSize: 54, lineHeight: 66 }}>🎟️</T>
        </Animated.View>
      </View>
      <T variant="strong" style={{ textAlign: 'center' }}>
        {surprise ? 'A surprise coupon, just for you' : `A coupon from ${from}`}
      </T>
      <Row gap={space.md}>
        <Row gap={2}>
          <Glyph name="prev" color={c.muted} size={18} />
          <T variant="small" muted>
            Swipe to open
          </T>
          <Glyph name="next" color={c.muted} size={18} />
        </Row>
        <Button title="Open" size="small" onPress={() => setOpening(true)} disabled={opening} />
      </Row>
    </View>
  );
}
