import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Modal, Platform, Pressable, useWindowDimensions, Vibration, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useReducedMotion } from '@/components/hero';
import { Glyph, T } from '@/components/ui';
import { alpha, radius, space, useColors } from '@/lib/theme';

/** A short buzz, so a gesture can be felt. Nothing on the web. */
export function buzz(ms = 12) {
  if (Platform.OS !== 'web') Vibration.vibrate(ms);
}

/** Where a message sits on the screen, so its menu can open right beside it. */
export type Anchor = { x: number; y: number; w: number; h: number; mine: boolean };

const MARGIN = 16;
const GAP = 8;

/**
 * The menu that holding a message opens. The rest of the chat dims, the message stays lit where it
 * was, and the menu grows out of it: below it when there's room, above it otherwise. A message too
 * tall for either slides up so the menu fits under it.
 */
export function MessageMenu({ anchor, preview, onClose, children }: { anchor: Anchor | null; preview: ReactNode; onClose: () => void; children: ReactNode }) {
  const c = useColors();
  const reduced = useReducedMotion();
  const { width: W, height: H } = useWindowDimensions();
  const [shown, setShown] = useState(false);
  const [menuH, setMenuH] = useState(0);
  const [grow] = useState(() => new Animated.Value(0));
  const open = !!anchor;
  // The menu and the lit message, kept while the menu closes.
  const [keep, setKeep] = useState<{ anchor: Anchor; preview: ReactNode; children: ReactNode } | null>(null);
  if (anchor && (keep?.anchor !== anchor || keep.children !== children)) setKeep({ anchor, preview, children });

  if (open && !shown) setShown(true);
  useEffect(() => {
    if (open) {
      grow.setValue(0);
      Animated.spring(grow, { toValue: 1, useNativeDriver: true, friction: 8, tension: 140 }).start();
    } else if (shown) {
      Animated.timing(grow, { toValue: 0, duration: reduced ? 0 : 140, useNativeDriver: true }).start(() => setShown(false));
    }
    // Only opening and closing start the animation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!shown || !keep) return null;
  const a = keep.anchor;
  const width = Math.min(W - MARGIN * 2, 330);
  const height = menuH || 420;
  const left = a.mine ? Math.max(MARGIN, Math.min(a.x + a.w - width, W - MARGIN - width)) : Math.max(MARGIN, Math.min(a.x, W - MARGIN - width));
  const top0 = Math.max(a.y, 48);
  let previewTop = top0;
  let menuTop: number;
  let below: boolean;
  if (top0 + a.h + GAP + height <= H - MARGIN) {
    below = true;
    menuTop = top0 + a.h + GAP;
  } else if (top0 - GAP - height >= 48) {
    below = false;
    menuTop = top0 - GAP - height;
  } else {
    // Neither fits: the menu sits at the bottom and the message moves up above it.
    below = true;
    menuTop = H - MARGIN - height;
    previewTop = Math.max(48, menuTop - GAP - a.h);
  }
  const scale = grow.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 1 : 0.5, 1] });
  const lift = grow.interpolate({ inputRange: [0, 1], outputRange: [1, reduced ? 1 : 1.03] });
  const shift = grow.interpolate({ inputRange: [0, 1], outputRange: [0, previewTop - a.y] });

  return (
    <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={onClose}>
      <Animated.View style={{ flex: 1, opacity: grow.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] }) }}>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close the menu"
          style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(20,8,14,0.5)' }}
        />
        <Animated.View
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          style={{ position: 'absolute', left: a.x, top: a.y, width: a.w, transform: [{ translateY: shift }, { scale: lift }] }}>
          {keep.preview}
        </Animated.View>
        <Animated.View
          onLayout={(e: LayoutChangeEvent) => {
            const h = Math.round(e.nativeEvent.layout.height);
            if (Math.abs(h - menuH) > 1) setMenuH(h);
          }}
          style={{
            position: 'absolute',
            left,
            top: menuTop,
            width,
            maxHeight: H - 96,
            padding: space.md,
            gap: space.xs,
            borderRadius: 22,
            backgroundColor: c.surface,
            borderWidth: 1,
            borderColor: c.line,
            elevation: 8,
            shadowColor: '#000',
            shadowOpacity: 0.2,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 6 },
            // Grows out of the corner nearest the message.
            transformOrigin: `${a.mine ? '100%' : '0%'} ${below ? '0%' : '100%'}`,
            transform: [{ scale }],
            opacity: menuH ? 1 : 0,
          }}>
          {keep.children}
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}

const HOLD_MS = 900;

/**
 * Unsending can't be undone, so it sits apart from the other options and has to be held: a red fill
 * runs across while you hold, and letting go early stops it. Screen readers can still activate it.
 */
export function HoldToConfirm({ label, doneLabel, onDone }: { label: string; doneLabel?: string; onDone: () => void }) {
  const c = useColors();
  const [fill] = useState(() => new Animated.Value(0));
  const [width, setWidth] = useState(0);
  const [holding, setHolding] = useState(false);
  const done = useRef(false);
  const start = () => {
    done.current = false;
    setHolding(true);
    buzz(8);
    Animated.timing(fill, { toValue: 1, duration: HOLD_MS, easing: Easing.linear, useNativeDriver: false }).start(({ finished }) => {
      if (!finished) return;
      done.current = true;
      buzz(30);
      onDone();
    });
  };
  const stop = () => {
    setHolding(false);
    if (done.current) return;
    fill.stopAnimation();
    Animated.timing(fill, { toValue: 0, duration: 200, useNativeDriver: false }).start();
  };
  return (
    <Pressable
      onPressIn={start}
      onPressOut={stop}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Hold to confirm"
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === 'activate' && onDone()}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ marginTop: space.xs, borderRadius: radius.md, overflow: 'hidden', backgroundColor: alpha(c.danger, 0.1) }}>
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          width: fill.interpolate({ inputRange: [0, 1], outputRange: [0, width] }),
          backgroundColor: alpha(c.danger, 0.28),
        }}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12, paddingHorizontal: space.md }}>
        <Glyph name="trash" color={c.danger} />
        <T variant="strong" color={c.danger}>
          {holding && doneLabel ? doneLabel : label}
        </T>
      </View>
    </Pressable>
  );
}

const HEART = 'M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.7 4.5c2.1 0 3.6 1.1 4.3 2.4h2c.7-1.3 2.2-2.4 4.3-2.4 3.7 0 5.8 3.9 4.3 7.3C19.5 16.4 12 21 12 21z';

/** A heart drawn here rather than from the icon font, so its outline and its fill always differ. */
function HeartShape({ color, size, filled }: { color: string; size: number; filled: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={HEART} fill={filled ? color : 'none'} stroke={color} strokeWidth={2.2} strokeLinejoin="round" />
    </Svg>
  );
}

/** The heart under a message. A new one fills up from the bottom like liquid, then gives a little bounce. */
export function LiquidHeart({ animate, size = 12 }: { animate: boolean; size?: number }) {
  const c = useColors();
  const reduced = useReducedMotion();
  const [level] = useState(() => new Animated.Value(animate && !reduced ? 0 : 1));
  const [pop] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (!animate || reduced) return;
    level.setValue(0);
    Animated.sequence([
      Animated.timing(level, { toValue: 1, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      Animated.timing(pop, { toValue: 1.35, duration: 110, useNativeDriver: false }),
      Animated.spring(pop, { toValue: 1, friction: 4, useNativeDriver: false }),
    ]).start();
  }, [animate, reduced, level, pop]);
  // The surface wobbles while it rises.
  const tilt = level.interpolate({ inputRange: [0, 0.3, 0.6, 1], outputRange: ['-12deg', '9deg', '-5deg', '0deg'] });
  return (
    <Animated.View style={{ width: size, height: size, transform: [{ scale: pop }] }}>
      <HeartShape color={c.accent} size={size} filled={false} />
      {/* The fill: the bottom part of a solid heart, as tall as the liquid has risen. */}
      <Animated.View
        style={{ position: 'absolute', left: 0, bottom: 0, width: size, height: level.interpolate({ inputRange: [0, 1], outputRange: [0, size] }), overflow: 'hidden', justifyContent: 'flex-end' }}>
        <View style={{ width: size, height: size, flexShrink: 0 }}>
          <HeartShape color={c.accent} size={size} filled />
        </View>
      </Animated.View>
      {/* Its surface, wobbling as it rises and gone once it's full. */}
      <Animated.View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 2,
          right: 2,
          height: 1.5,
          bottom: level.interpolate({ inputRange: [0, 1], outputRange: [0, size - 1] }),
          backgroundColor: alpha(c.accent, 0.6),
          opacity: level.interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 1, 0] }),
          transform: [{ rotate: tilt }],
        }}
      />
    </Animated.View>
  );
}

/** Soft message shapes while the chat opens, so it doesn't sit blank. */
export function ChatSkeleton() {
  const c = useColors();
  const reduced = useReducedMotion();
  const [pulse] = useState(() => new Animated.Value(0.55));
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.55, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduced]);
  const shapes: { mine: boolean; w: number; h: number }[] = [
    { mine: false, w: 62, h: 44 },
    { mine: true, w: 48, h: 44 },
    { mine: true, w: 70, h: 66 },
    { mine: false, w: 40, h: 44 },
    { mine: false, w: 66, h: 66 },
    { mine: true, w: 54, h: 44 },
  ];
  return (
    <Animated.View accessible accessibilityLabel="Opening the chat" style={{ flex: 1, justifyContent: 'flex-end', padding: space.lg, gap: 10, opacity: pulse }}>
      {shapes.map((s, i) => (
        <View
          key={i}
          style={{
            alignSelf: s.mine ? 'flex-end' : 'flex-start',
            width: `${s.w}%`,
            height: s.h,
            borderRadius: radius.lg,
            borderBottomRightRadius: s.mine ? 6 : radius.lg,
            borderBottomLeftRadius: s.mine ? radius.lg : 6,
            backgroundColor: s.mine ? alpha(c.accent, 0.22) : c.surface2,
          }}
        />
      ))}
    </Animated.View>
  );
}

/** When the chat couldn't open: says so plainly, with a way to try again. */
export function ChatLoadFailed({
  onRetry,
  title = 'Couldn’t open the chat',
  body = 'Check the internet connection. Anything you send is kept and goes once you’re back online.',
}: {
  onRetry: () => void;
  title?: string;
  body?: string;
}) {
  const c = useColors();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.md }}>
      <T style={{ fontSize: 36, lineHeight: 44 }}>📡</T>
      <T variant="strong" style={{ textAlign: 'center' }}>
        {title}
      </T>
      <T variant="small" muted style={{ textAlign: 'center' }}>
        {body}
      </T>
      <Pressable
        onPress={onRetry}
        accessibilityRole="button"
        style={({ pressed }) => ({ paddingHorizontal: space.xl, paddingVertical: 12, borderRadius: radius.pill, backgroundColor: c.accent, opacity: pressed ? 0.8 : 1 })}>
        <T variant="strong" color={c.onAccent}>
          Try again
        </T>
      </Pressable>
    </View>
  );
}

/** The icon on the composer's main button. When it changes (mic, send, tick) the new one turns and grows in. */
export function MorphIcon({ name, color }: { name: 'mic' | 'send' | 'check'; color: string }) {
  const reduced = useReducedMotion();
  const [turn] = useState(() => new Animated.Value(1));
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reduced) return;
    turn.setValue(0);
    Animated.spring(turn, { toValue: 1, friction: 6, tension: 160, useNativeDriver: true }).start();
  }, [name, reduced, turn]);
  return (
    <Animated.View
      style={{
        opacity: turn.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }),
        transform: [
          { scale: turn.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) },
          { rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['-90deg', '0deg'] }) },
        ],
      }}>
      <Glyph name={name} color={color} />
    </Animated.View>
  );
}
