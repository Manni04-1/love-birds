import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Modal, Pressable, useWindowDimensions, Vibration, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemeBackdrop } from '@/components/backdrop';
import { HeartShape, useReducedMotion } from '@/components/hero';
import { Button, Glyph, IconButton, T } from '@/components/ui';
import { animalEmoji } from '@/content/animals';
import { useRoom, type ThumbTouch } from '@/lib/room';
import { alpha, radius, space, useColors } from '@/lib/theme';

const RING = 96;
/** How often your phone says where your thumb is while it moves, and that you're still here while it doesn't. */
const MOVE_EVERY = 120;
const STILL_HERE_EVERY = 2000;
/** A heartbeat: two quick buzzes and a rest. Played over and over while your thumbs are together. */
const BEAT = [0, 70, 110, 70, 750];

/** Little hearts that keep rising from where your thumbs meet. */
function Fountain({ x, y, reduced }: { x: number; y: number; reduced: boolean }) {
  const c = useColors();
  const [values] = useState(() => [0, 1, 2, 3, 4, 5].map(() => new Animated.Value(0)));
  useEffect(() => {
    if (reduced) return;
    const loops = values.map((v, i) =>
      Animated.loop(Animated.sequence([Animated.delay(i * 260), Animated.timing(v, { toValue: 1, duration: 1500, easing: Easing.out(Easing.quad), useNativeDriver: true })])),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [values, reduced]);
  if (reduced) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: x, top: y }}>
      {values.map((v, i) => (
        <Animated.View
          key={i}
          style={{
            position: 'absolute',
            left: -9 + (i % 2 ? 1 : -1) * (8 + i * 6),
            top: -60,
            opacity: v.interpolate({ inputRange: [0, 0.15, 0.8, 1], outputRange: [0, 1, 0.7, 0] }),
            transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -150 - i * 12] }) }, { scale: v.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0.3, 1, 0.8] }) }],
          }}>
          <HeartShape size={14 + (i % 3) * 5} color={i % 2 ? c.accent : c.accent2} />
        </Animated.View>
      ))}
    </View>
  );
}

/** A big heart that beats in time with the buzzing. */
function BeatingHeart({ x, y, reduced }: { x: number; y: number; reduced: boolean }) {
  const c = useColors();
  const [beat] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced) return;
    const up = (ms: number) => Animated.timing(beat, { toValue: 1, duration: ms, useNativeDriver: true });
    const down = (ms: number) => Animated.timing(beat, { toValue: 0, duration: ms, useNativeDriver: true });
    const loop = Animated.loop(Animated.sequence([up(70), down(110), up(70), down(250), Animated.delay(500)]));
    loop.start();
    return () => loop.stop();
  }, [beat, reduced]);
  const scale = beat.interpolate({ inputRange: [0, 1], outputRange: [1, 1.25] });
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: x - 36, top: y - 36, transform: [{ scale }] }}>
      <HeartShape size={72} color={c.accent} />
    </Animated.View>
  );
}

/** A ring where a thumb is on the screen. */
function Ring({ x, y, color, children }: { x: number; y: number; color: string; children?: ReactNode }) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: x - RING / 2,
        top: y - RING / 2,
        width: RING,
        height: RING,
        borderRadius: RING / 2,
        borderWidth: 3,
        borderColor: color,
        backgroundColor: alpha(color, 0.22),
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      {children}
    </View>
  );
}

/**
 * Both of you hold a thumb on the screen. While you're both holding at the same time, both phones
 * buzz like a heartbeat and hearts rise between your thumbs. Nothing is saved.
 */
function ThumbPad({
  onClose,
  name,
  animal,
  myAnimal,
  onCall,
}: {
  onClose: () => void;
  name: string;
  animal: string | null | undefined;
  myAnimal: string | null | undefined;
  onCall: () => Promise<boolean>;
}) {
  const c = useColors();
  const room = useRoom();
  const { sendThumb, listenThumb } = room;
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const [me, setMe] = useState<{ x: number; y: number } | null>(null);
  const [them, setThem] = useState<ThumbTouch | null>(null);
  const [call, setCall] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  // What your phone last said, so it can say it again every couple of seconds.
  const mine = useRef<ThumbTouch>({ open: true, down: false, x: 0.5, y: 0.5 });
  const lastSent = useRef(0);
  const seen = useRef(false);

  // Says you're here when you open it, keeps saying so, and says goodbye when you leave.
  useEffect(() => {
    sendThumb(mine.current);
    const timer = setInterval(() => sendThumb(mine.current), STILL_HERE_EVERY);
    const stop = listenThumb((t) => {
      setThem(t.open ? t : null);
      // When your partner turns up, tell them straight away that you're here too.
      if (t.open && !seen.current) sendThumb(mine.current);
      seen.current = t.open;
    });
    return () => {
      clearInterval(timer);
      stop();
      sendThumb({ open: false, down: false, x: 0.5, y: 0.5 });
    };
  }, [sendThumb, listenThumb]);

  // Your partner counts as gone if their phone goes quiet.
  useEffect(() => {
    if (!them) return;
    const timer = setTimeout(() => setThem(null), STILL_HERE_EVERY * 3.5);
    return () => clearTimeout(timer);
  }, [them]);

  const together = !!me && !!them?.down;
  useEffect(() => {
    if (!together) return;
    try {
      Vibration.vibrate(BEAT, true);
    } catch {
      // Some phones can't buzz. The hearts still show.
    }
    return () => Vibration.cancel();
  }, [together]);

  function touch(x: number, y: number) {
    const was = mine.current.down;
    mine.current = { open: true, down: true, x: Math.max(0, Math.min(1, x / width)), y: Math.max(0, Math.min(1, y / height)) };
    setMe({ x, y });
    const now = Date.now();
    if (!was || now - lastSent.current > MOVE_EVERY) {
      lastSent.current = now;
      sendThumb(mine.current);
    }
  }

  function lift() {
    mine.current = { ...mine.current, down: false };
    setMe(null);
    lastSent.current = Date.now();
    sendThumb(mine.current);
  }

  async function callOver() {
    setCall('sending');
    setCall((await onCall()) ? 'sent' : 'failed');
  }

  const theirs = them?.down ? { x: them.x * width, y: them.y * height } : null;
  const mid = together && theirs && me ? { x: (me.x + theirs.x) / 2, y: (me.y + theirs.y) / 2 } : null;
  const status = together
    ? `Thumbs together with ${name} 💞`
    : them?.down
      ? `${name} is holding on. Put your thumb down!`
      : them
        ? me
          ? `Keep holding. Waiting for ${name}'s thumb…`
          : `${name} is here. Hold your thumb anywhere on the screen.`
        : `Waiting for ${name}…`;

  return (
    <View
      style={{ flex: 1 }}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => touch(e.nativeEvent.pageX, e.nativeEvent.pageY)}
      onResponderMove={(e) => touch(e.nativeEvent.pageX, e.nativeEvent.pageY)}
      onResponderRelease={lift}
      onResponderTerminate={lift}>
      <ThemeBackdrop />
      {!me && !theirs && (
        <View pointerEvents="none" style={{ position: 'absolute', left: width / 2 - RING / 2, top: height / 2 - RING / 2, width: RING, height: RING, borderRadius: RING / 2, borderWidth: 2, borderStyle: 'dashed', borderColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <T style={{ fontSize: 34, lineHeight: 42 }}>👍</T>
        </View>
      )}
      {theirs && (
        <Ring x={theirs.x} y={theirs.y} color={c.accent2}>
          <T style={{ fontSize: 40, lineHeight: 50 }} allowFontScaling={false}>
            {animalEmoji(animal) ?? '🦜'}
          </T>
        </Ring>
      )}
      {me && (
        <Ring x={me.x} y={me.y} color={c.accent}>
          <T style={{ fontSize: 40, lineHeight: 50 }} allowFontScaling={false}>
            {animalEmoji(myAnimal) ?? '🦜'}
          </T>
        </Ring>
      )}
      {mid && <Fountain x={mid.x} y={mid.y} reduced={reduced} />}
      {mid && <BeatingHeart x={mid.x} y={mid.y} reduced={reduced} />}
      <SafeAreaView pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: 0 }} edges={['top']}>
        <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md, paddingTop: space.sm }}>
          <IconButton label="Close thumb kiss" onPress={onClose}>
            <Glyph name="close" color={c.ink} />
          </IconButton>
          <T variant="heading" style={{ flex: 1, textAlign: 'center', marginRight: 44 }}>
            Thumb kiss
          </T>
        </View>
        <View pointerEvents="box-none" style={{ alignItems: 'center', paddingHorizontal: space.xl, gap: space.sm, marginTop: space.sm }}>
          <T variant="strong" accent={together} style={{ textAlign: 'center' }} accessibilityLiveRegion="polite">
            {status}
          </T>
          {!them && (
            <>
              <T variant="small" muted style={{ textAlign: 'center' }}>
                When you both hold a thumb on the screen at the same time, your phones beat together.
              </T>
              {call === 'sent' ? (
                <T variant="small" accent style={{ textAlign: 'center' }}>
                  {name} got a notification.
                </T>
              ) : (
                <Button title={call === 'failed' ? 'Couldn’t send it. Try again' : `Let ${name} know`} variant="outline" loading={call === 'sending'} onPress={callOver} />
              )}
            </>
          )}
        </View>
      </SafeAreaView>
    </View>
  );
}

export function ThumbKiss({
  open,
  onClose,
  name,
  animal,
  myAnimal,
  onCall,
}: {
  open: boolean;
  onClose: () => void;
  name: string;
  animal: string | null | undefined;
  myAnimal: string | null | undefined;
  onCall: () => Promise<boolean>;
}) {
  const c = useColors();
  return (
    <Modal visible={open} animationType="fade" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={{ flex: 1, backgroundColor: c.page }}>{open && <ThumbPad onClose={onClose} name={name} animal={animal} myAnimal={myAnimal} onCall={onCall} />}</View>
    </Modal>
  );
}

/** A note at the top of any tab when your partner has thumb kiss open, waiting for you. */
export function ThumbCall({ name, onJoin }: { name: string; onJoin: () => void }) {
  const c = useColors();
  const { partnerThumb } = useRoom();
  const insets = useSafeAreaInsets();
  const [hidden, setHidden] = useState(false);
  // Shows again the next time they wait for you.
  if (!partnerThumb && hidden) setHidden(false);
  if (!partnerThumb || hidden) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: space.lg, right: space.lg, top: insets.top + space.sm, zIndex: 70 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          borderRadius: radius.lg,
          backgroundColor: c.accent,
          elevation: 6,
          shadowColor: '#000',
          shadowOpacity: 0.2,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 3 },
        }}>
        <Pressable
          onPress={() => {
            setHidden(true);
            onJoin();
          }}
          accessibilityRole="button"
          accessibilityLabel={`${name} is holding a thumb to the screen for you. Join the thumb kiss`}
          style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: space.md, paddingVertical: space.md, opacity: pressed ? 0.8 : 1 })}>
          <T style={{ fontSize: 24, lineHeight: 30 }}>👍</T>
          <View style={{ flex: 1 }}>
            <T variant="strong" color={c.onAccent}>
              {name} is holding a thumb to the screen
            </T>
            <T variant="small" color={c.onAccent}>
              Tap to put yours there too
            </T>
          </View>
        </Pressable>
        <Pressable onPress={() => setHidden(true)} accessibilityRole="button" accessibilityLabel="Not now" hitSlop={8} style={{ padding: space.md }}>
          <Glyph name="close" color={c.onAccent} size={18} />
        </Pressable>
      </View>
    </View>
  );
}
