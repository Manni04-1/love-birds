import { Image } from 'expo-image';
import { Text, View } from 'react-native';

import { Avatar } from '@/components/ui';
import { animalEmoji } from '@/content/animals';

/* Illustrated stickers (made by Manni with GPT), used for the panda and the kangaroo ---------- */

const ART = {
  kangaroo: {
    portrait: require('@/assets/images/animals/kangaroo-portrait.png'),
    happy: require('@/assets/images/animals/kangaroo-happy.png'),
    sad: require('@/assets/images/animals/kangaroo-sad.png'),
    corner: require('@/assets/images/animals/kangaroo-corner.png'),
    // Mirrored (with the sign's writing kept the right way round) to face the left-hand corner.
    cornerLeft: require('@/assets/images/animals/kangaroo-corner-left.png'),
    ring: '#F7A23B',
    fill: '#FFB45C',
  },
  panda: {
    portrait: require('@/assets/images/animals/panda-portrait.png'),
    happy: require('@/assets/images/animals/panda-happy.png'),
    sad: require('@/assets/images/animals/panda-sad.png'),
    corner: require('@/assets/images/animals/panda-corner.png'),
    cornerLeft: require('@/assets/images/animals/panda-corner.png'),
    ring: '#E9A92E',
    fill: '#FFE7A3',
  },
} as const;

/** The two of you together, arm in arm. */
export const DUO = require('@/assets/images/animals/duo.png');

/** Animals that have illustrated stickers. The rest show their emoji. */
export const hasArt = (animal: string | null | undefined): animal is keyof typeof ART => animal === 'panda' || animal === 'kangaroo';

/** The big round picture of you (or your partner) at the top of Home. */
export function AnimalPortrait({ name, animal, partner, size }: { name: string; animal: string | null | undefined; partner?: boolean; size: number }) {
  if (!hasArt(animal)) return <Avatar name={name} partner={partner} size={size} animal={animal ?? null} />;
  const art = ART[animal];
  return (
    <View
      accessibilityLabel={name}
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: art.fill, borderWidth: 3, borderColor: art.ring, overflow: 'hidden', alignItems: 'center', justifyContent: 'flex-end' }}>
      <Image source={art.portrait} style={{ width: size * 0.98, height: size * 0.98, marginBottom: -size * 0.04 }} contentFit="contain" />
    </View>
  );
}

/** The little animal along the bottom of the hero: happy, or sad holding an IOU sign. */
/** corner: back to the screen with a dunce cap, for 5 or more owed. */
export function CritterArt({ animal, size, fallback, flip, sad, corner }: { animal: string | null | undefined; size: number; fallback: string; flip?: boolean; sad?: boolean; corner?: boolean }) {
  if (hasArt(animal)) {
    const art = ART[animal];
    // Only the kangaroo faces sideways, so only it turns to face the other animal.
    const turn = flip && animal === 'kangaroo' && !corner;
    return <Image source={corner ? (flip ? art.corner : art.cornerLeft) : sad ? art.sad : art.happy} style={{ width: size, height: size, transform: turn ? [{ scaleX: -1 }] : undefined }} contentFit="contain" />;
  }
  return (
    <View style={{ height: size, justifyContent: 'flex-end' }}>
      <Text style={{ fontSize: size * 0.8, lineHeight: size }} allowFontScaling={false}>
        {animalEmoji(animal) ?? fallback}
      </Text>
    </View>
  );
}

/** A drawn animal for a sticker, filling a circle: happy, waving from close up, or a sad face. */
export function StickerFace({ animal, mood, size }: { animal: 'panda' | 'kangaroo'; mood: 'happy' | 'sad' | 'close'; size: number }) {
  const art = ART[animal];
  if (mood === 'sad') {
    // The sad drawing holds an IOU sign, so only its face shows.
    const zoom = size * 1.75;
    return (
      <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', alignItems: 'center' }}>
        <Image source={art.sad} style={{ width: zoom, height: zoom, marginTop: -size * 0.02, marginLeft: animal === 'kangaroo' ? -size * 0.2 : 0 }} contentFit="contain" />
      </View>
    );
  }
  return <Image source={mood === 'close' ? art.portrait : art.happy} style={{ width: size, height: size }} contentFit="contain" />;
}
