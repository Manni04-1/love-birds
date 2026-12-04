import { useEffect, useState } from 'react';
import { Animated, Easing, View } from 'react-native';

import { CritterArt, hasArt } from '@/components/animal-art';
import { useReducedMotion } from '@/components/hero';
import { T } from '@/components/ui';
import { animalEmoji } from '@/content/animals';
import { radius, space, useColors } from '@/lib/theme';

/** How far the animal sinks behind the message box when it's hidden. */
const HIDDEN = 110;

/** Three dots that hop one after another, like someone thinking out loud. */
function Dots({ reduced }: { reduced: boolean }) {
  const c = useColors();
  const [hops] = useState(() => [0, 1, 2].map(() => new Animated.Value(0)));
  useEffect(() => {
    if (reduced) return;
    const loops = hops.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 140),
          Animated.timing(v, { toValue: 1, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.timing(v, { toValue: 0, duration: 260, easing: Easing.in(Easing.quad), useNativeDriver: true }),
          Animated.delay((2 - i) * 140 + 220),
        ]),
      ),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [hops, reduced]);
  return (
    <View style={{ flexDirection: 'row', gap: 5, paddingHorizontal: 14, paddingVertical: 12 }}>
      {hops.map((v, i) => (
        <Animated.View
          key={i}
          style={{
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: c.accent,
            opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }),
            transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -5] }) }],
          }}
        />
      ))}
    </View>
  );
}

/**
 * While your partner types, their animal pops up from behind the message box with a thought bubble of
 * hopping dots, and sinks back down when they stop.
 */
export function TypingCritter({ typing, animal, name }: { typing: boolean; animal: string | null | undefined; name: string }) {
  const c = useColors();
  const reduced = useReducedMotion();
  const [rise] = useState(() => new Animated.Value(0));
  const [bob] = useState(() => new Animated.Value(0));
  // Stays drawn while it sinks away, then goes.
  const [shown, setShown] = useState(typing);

  if (typing && !shown) setShown(true);
  // With reduced motion there's no sinking away, so it goes as soon as they stop.
  if (!typing && shown && reduced) setShown(false);

  useEffect(() => {
    if (typing) {
      if (reduced) rise.setValue(1);
      else Animated.spring(rise, { toValue: 1, friction: 6, tension: 70, useNativeDriver: true }).start();
      return;
    }
    if (reduced) {
      rise.setValue(0);
      return;
    }
    const sink = Animated.timing(rise, { toValue: 0, duration: 260, easing: Easing.in(Easing.quad), useNativeDriver: true });
    sink.start(({ finished }) => {
      if (finished) setShown(false);
    });
    return () => sink.stop();
  }, [typing, reduced, rise]);

  useEffect(() => {
    if (!shown || reduced) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(bob, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [shown, reduced, bob]);

  if (!shown) return null;

  const art =
    hasArt(animal) ? (
      <CritterArt animal={animal} size={76} fallback="🕊️" />
    ) : (
      <T style={{ fontSize: 54, lineHeight: 66 }}>{animalEmoji(animal) ?? '🕊️'}</T>
    );

  return (
    // No height of its own: it rises from the top edge of the message box over the bottom of the chat.
    <View pointerEvents="none" style={{ height: 0 }} accessibilityLiveRegion="polite" accessibilityLabel={`${name} is typing`}>
      <Animated.View
        style={{
          position: 'absolute',
          left: space.lg,
          bottom: -26,
          flexDirection: 'row',
          alignItems: 'flex-start',
          transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [HIDDEN, 0] }) }],
        }}>
        <Animated.View
          style={{
            transform: [
              { translateY: bob.interpolate({ inputRange: [0, 1], outputRange: [0, -3] }) },
              { rotate: bob.interpolate({ inputRange: [0, 1], outputRange: ['-3deg', '3deg'] }) },
            ],
          }}>
          {art}
        </Animated.View>
        <View style={{ marginLeft: -4, marginTop: 2 }}>
          <View style={{ backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: radius.lg, borderBottomLeftRadius: 6 }}>
            <Dots reduced={reduced} />
          </View>
          <T variant="fine" style={{ marginTop: 3, marginLeft: 6 }}>
            {name} is typing
          </T>
        </View>
      </Animated.View>
    </View>
  );
}
