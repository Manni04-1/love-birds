import { Image } from 'expo-image';
import { useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { useSignedUrl } from '@/lib/photos';
import { radius, useColors } from '@/lib/theme';
import { Glyph, T } from './ui';

/** Shows a photo from the couple's private storage, or a soft placeholder. */
export function Photo({ path, style, label }: { path: string | null | undefined; style?: StyleProp<ViewStyle>; label?: string }) {
  const c = useColors();
  const url = useSignedUrl(path);
  return (
    <View style={[{ backgroundColor: c.accentSoft, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }, style]}>
      {url ? (
        <Image
          source={{ uri: url, cacheKey: path ?? undefined }}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
          contentFit="cover"
          transition={200}
          accessibilityLabel={label ?? 'Photo'}
        />
      ) : (
        <Glyph name={path ? 'photo' : 'heart'} color={c.accent} size={28} />
      )}
    </View>
  );
}

/** How tall each chat photo is for its width, once it has loaded, so it keeps its shape when it scrolls back in. */
const shapes = new Map<string, number>();

/**
 * A photo in a chat bubble, shown whole at its own shape (tall stays tall, wide stays wide) instead of
 * cut to a square. Very tall or very wide ones are trimmed a little so one photo never fills the screen.
 * `stamp` is a time to show in its corner, for a photo with no caption under it.
 */
export function ChatPhoto({ path, width, label, stamp }: { path: string; width: number; label?: string; stamp?: string }) {
  const c = useColors();
  const url = useSignedUrl(path);
  const [ratio, setRatio] = useState(() => shapes.get(path) ?? 1.25);
  const height = Math.round(width * Math.min(1.45, Math.max(0.6, ratio)));
  return (
    <View style={{ width, height, borderRadius: radius.md, backgroundColor: c.accentSoft, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
      {url ? (
        <Image
          source={{ uri: url, cacheKey: path }}
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
          contentFit="cover"
          transition={200}
          accessibilityLabel={label ?? 'Photo'}
          onLoad={(e) => {
            const { width: w, height: h } = e.source;
            if (!w || !h) return;
            shapes.set(path, h / w);
            setRatio(h / w);
          }}
        />
      ) : (
        <Glyph name="photo" color={c.accent} size={28} />
      )}
      {stamp ? (
        <View style={{ position: 'absolute', right: 6, bottom: 6, backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: radius.pill, paddingHorizontal: 7, paddingVertical: 2 }}>
          <T variant="fine" color="#fff">
            {stamp}
          </T>
        </View>
      ) : null}
    </View>
  );
}
