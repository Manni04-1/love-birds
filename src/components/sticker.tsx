import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { DUO, hasArt, StickerFace } from '@/components/animal-art';
import { Sheet, T } from '@/components/ui';
import { ANIMALS } from '@/content/animals';
import { DUO_KEY, parseSticker, STICKER_CAPTIONS } from '@/content/stickers';
import { radius, space, useColors } from '@/lib/theme';

/** An animal sticker: the animal in a soft circle, a little extra emoji, and a caption. */
export function StickerArt({ sticker, size = 92 }: { sticker: string; size?: number }) {
  const c = useColors();
  const s = parseSticker(sticker);
  if (!s) return null;
  return (
    <View style={{ alignItems: 'center', paddingTop: size * 0.08 }} accessible accessibilityLabel={`Sticker: ${s.text}`}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: c.accentSoft,
          borderWidth: 3,
          borderColor: c.surface,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        {s.animal === DUO_KEY ? (
          <Image source={DUO} style={{ width: size * 0.92, height: size * 0.92 }} contentFit="contain" />
        ) : hasArt(s.animal) ? (
          <StickerFace animal={s.animal} mood={s.mood} size={size * 0.94} />
        ) : (
          <T style={{ fontSize: size * 0.56, lineHeight: size * 0.7 }} allowFontScaling={false}>
            {s.emoji}
          </T>
        )}
        <T style={{ position: 'absolute', right: -size * 0.1, top: -size * 0.08, fontSize: size * 0.3, lineHeight: size * 0.38 }} allowFontScaling={false}>
          {s.extra}
        </T>
      </View>
      <View style={{ marginTop: -size * 0.14, paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: c.accent, transform: [{ rotate: '-4deg' }] }}>
        <T variant={size >= 80 ? 'small' : 'fine'} color={c.onAccent} style={{ fontWeight: '800' }} allowFontScaling={false}>
          {s.text}
        </T>
      </View>
    </View>
  );
}

/** One of the big buttons at the top of the picker: a hug, a kiss, or thinking of you. */
function LoveButton({ emoji, label, hint, onPress }: { emoji: string; label: string; hint: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: 2, paddingVertical: space.md, paddingHorizontal: 4, borderRadius: radius.md, backgroundColor: c.accentSoft, transform: [{ scale: pressed ? 0.96 : 1 }] })}>
      <T style={{ fontSize: 28, lineHeight: 36 }} allowFontScaling={false}>
        {emoji}
      </T>
      <T variant="small" style={{ fontWeight: '700', textAlign: 'center' }}>
        {label}
      </T>
    </Pressable>
  );
}

/** The two of you first, when you're drawn, then the drawn animals, then everyone else. */
const PICKS = [{ key: DUO_KEY, emoji: '💑', label: 'Kangaroo and panda together' }, ...ANIMALS.filter((a) => hasArt(a.key)), ...ANIMALS.filter((a) => !hasArt(a.key))];

/** Send a hug, a kiss or a thinking of you, or pick an animal and a caption. Everything sends straight away. */
export function StickerPicker({
  open,
  onClose,
  onPick,
  onHug,
  onKiss,
  onThinking,
  animal,
  replyingTo,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (sticker: string) => void;
  onHug: () => void;
  onKiss: () => void;
  onThinking: () => void;
  animal?: string | null;
  /** The message this sticker answers, in a few words. */
  replyingTo?: string | null;
}) {
  const c = useColors();
  const [chosen, setChosen] = useState<string | null>(null);
  const current = chosen ?? (ANIMALS.some((a) => a.key === animal) ? animal! : 'love-bird');
  return (
    <Sheet open={open} onClose={onClose}>
      {replyingTo ? (
        <>
          <T variant="heading">React with a sticker</T>
          <T variant="small" muted numberOfLines={1}>
            To “{replyingTo}”
          </T>
        </>
      ) : (
        <>
          <T variant="heading">Send some love</T>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <LoveButton emoji="🤗" label="Hug" hint="Your animals hug on both phones" onPress={onHug} />
            <LoveButton emoji="💋" label="Kiss" hint="Your animals kiss on both phones" onPress={onKiss} />
            <LoveButton emoji="💭" label="Thinking of you" hint="Sends a notification that you're thinking of them" onPress={onThinking} />
          </View>
        </>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6 }}>
        {PICKS.map((a) => {
          const on = a.key === current;
          return (
            <Pressable
              key={a.key}
              onPress={() => setChosen(a.key)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={a.label}
              style={{
                width: 50,
                height: 50,
                borderRadius: 25,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 2,
                borderColor: on ? c.accent : 'transparent',
                backgroundColor: on ? c.accentSoft : c.surface,
              }}>
              {a.key === DUO_KEY ? (
                <Image source={DUO} style={{ width: 40, height: 40 }} contentFit="contain" />
              ) : hasArt(a.key) ? (
                <StickerFace animal={a.key} mood="close" size={42} />
              ) : (
                <T style={{ fontSize: 24, lineHeight: 30 }}>{a.emoji}</T>
              )}
            </Pressable>
          );
        })}
      </ScrollView>
      <ScrollView style={{ maxHeight: 340 }} contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: space.lg, paddingTop: space.xs }}>
        {STICKER_CAPTIONS.map((cap) => (
          <Pressable
            key={cap.key}
            onPress={() => onPick(`${current}:${cap.key}`)}
            accessibilityRole="button"
            accessibilityLabel={`Send ${cap.text}`}
            style={({ pressed }) => ({ width: '32%', alignItems: 'center', opacity: pressed ? 0.6 : 1, transform: [{ scale: pressed ? 0.94 : 1 }] })}>
            <StickerArt sticker={`${current}:${cap.key}`} size={74} />
          </Pressable>
        ))}
      </ScrollView>
    </Sheet>
  );
}
