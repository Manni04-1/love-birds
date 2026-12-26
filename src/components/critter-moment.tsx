import { useEffect, useState, useSyncExternalStore } from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CritterArt, StickerFace } from '@/components/animal-art';
import { useAppLock } from '@/components/app-lock';
import { useReducedMotion } from '@/components/hero';
import { T } from '@/components/ui';
import { go } from '@/lib/go';
import { moments, type Moment, type MomentKind } from '@/lib/moments';
import { useCouple } from '@/lib/session';
import { cardShadow, radius, space, useColors } from '@/lib/theme';

/** Who reacts to what: the panda to love notes and memories, the kangaroo to wins and skipped cards, both to milestones. */
const STAR: Record<Exclude<MomentKind, 'milestone'>, 'panda' | 'kangaroo'> = { note: 'panda', memory: 'panda', win: 'kangaroo', skip: 'kangaroo' };
const SHOWN_FOR = 2600;
const SIZE = 96;

function Pop({ moment, onDone }: { moment: Moment; onDone: () => void }) {
  const c = useColors();
  const ctx = useCouple();
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const [rise] = useState(() => new Animated.Value(0));
  const [hop] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const stay = moment.kind === 'milestone' ? SHOWN_FOR + 1400 : SHOWN_FOR;
    const show = Animated.sequence([
      Animated.timing(rise, { toValue: 1, duration: reduced ? 0 : 260, easing: Easing.out(Easing.back(1.4)), useNativeDriver: true }),
      Animated.delay(stay),
      Animated.timing(rise, { toValue: 0, duration: reduced ? 0 : 200, easing: Easing.in(Easing.quad), useNativeDriver: true }),
    ]);
    show.start(({ finished }) => finished && onDone());
    // A skipped card gets a slow, sulky sway. Everything else is worth a jump.
    const bounce = Animated.loop(
      Animated.sequence([
        Animated.timing(hop, { toValue: 1, duration: moment.kind === 'skip' ? 520 : 200, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(hop, { toValue: 0, duration: moment.kind === 'skip' ? 520 : 200, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]),
      { iterations: moment.kind === 'skip' ? 2 : 4 },
    );
    if (!reduced) bounce.start();
    return () => {
      show.stop();
      bounce.stop();
    };
  }, [moment, onDone, reduced, rise, hop]);

  const mine = ctx?.profile.animal;
  const theirs = ctx?.partner.animal;
  const sulk = moment.kind === 'skip';
  // The animal that's right for the moment when one of you is it, otherwise your partner's.
  const star = moment.by ? moment.by : moment.kind === 'milestone' ? null : mine === STAR[moment.kind] || theirs === STAR[moment.kind] ? STAR[moment.kind] : theirs;
  const jump = sulk
    ? { transform: [{ rotate: hop.interpolate({ inputRange: [0, 1], outputRange: ['-4deg', '5deg'] }) }] }
    : { transform: [{ translateY: hop.interpolate({ inputRange: [0, 1], outputRange: [0, -16] }) }] };

  return (
    <Animated.View
      // One that leads nowhere lets taps through to what's underneath.
      pointerEvents={moment.to ? 'box-none' : 'none'}
      style={{
        position: 'absolute',
        left: space.md,
        right: space.md,
        // Above the tab bar, or clear of the buttons under a talk card.
        bottom: insets.bottom + (sulk ? 212 : 72),
        zIndex: 70,
        elevation: 12,
        alignItems: 'center',
        opacity: rise,
        transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [120, 0] }) }],
      }}>
      <Pressable
        onPress={() => {
          onDone();
          if (moment.to) go(moment.to);
        }}
        accessibilityRole="button"
        accessibilityLabel={moment.text}
        accessibilityHint={moment.to ? 'Opens it' : 'Hides this'}
        accessibilityLiveRegion="polite"
        style={{ flexDirection: 'row', alignItems: 'flex-end', maxWidth: 420 }}>
        <Animated.View style={[{ flexDirection: 'row', marginRight: -space.sm, zIndex: 1 }, jump]}>
          {star === null ? (
            <>
              <CritterArt animal={mine} size={SIZE} fallback="🦜" />
              <CritterArt animal={theirs} size={SIZE} fallback="🦜" flip />
            </>
          ) : sulk && (star === 'panda' || star === 'kangaroo') ? (
            <StickerFace animal={star} mood="sad" size={SIZE * 0.86} />
          ) : (
            <CritterArt animal={star} size={SIZE} fallback="🦜" />
          )}
        </Animated.View>
        {moment.by ? (
          <View style={{ position: 'absolute', right: -space.sm, bottom: -space.sm, zIndex: 2, transform: [{ rotate: '8deg' }] }}>
            <StickerFace animal={moment.by === 'panda' ? 'kangaroo' : 'panda'} mood="sad" size={44} />
          </View>
        ) : null}
        <View
          style={{
            flexShrink: 1,
            marginBottom: SIZE * 0.32,
            paddingHorizontal: space.lg,
            paddingVertical: space.md,
            borderRadius: radius.lg,
            borderBottomLeftRadius: 6,
            backgroundColor: c.surface,
            borderWidth: 1,
            borderColor: c.line,
            boxShadow: cardShadow(c),
          }}>
          <T variant="strong">{moment.text}</T>
        </View>
      </Pressable>
    </Animated.View>
  );
}

/** Sits above every screen and lets an animal pop up when something nice (or something skipped) happens. */
export function CritterMoments() {
  const ctx = useCouple();
  const { unlocked } = useAppLock();
  const moment = useSyncExternalStore(moments.subscribe, moments.get, () => null);
  const [done, setDone] = useState(0);
  if (!ctx || !unlocked || !moment || moment.key <= done) return null;
  return <Pop key={moment.key} moment={moment} onDone={() => setDone(moment.key)} />;
}
