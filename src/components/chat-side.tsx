import { Pressable, ScrollView, View } from 'react-native';

import { Photo } from '@/components/photo';
import type { ViewerPhoto } from '@/components/photo-viewer';
import { Avatar, Glyph, T, type GlyphName } from '@/components/ui';
import { alpha, radius, space, useColors, usePartnerColor } from '@/lib/theme';
import type { Message } from '@/lib/types';

/** How wide the panel is. The chat leaves this much room for it. */
export const SIDE_WIDTH = 312;
const PHOTOS = 9;

function Action({ icon, emoji, label, onPress }: { icon?: GlyphName; emoji?: string; label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: space.sm, borderRadius: radius.md, backgroundColor: c.surface }}>
      {icon ? <Glyph name={icon} color={c.accent} size={22} /> : <T style={{ fontSize: 18, lineHeight: 22 }}>{emoji}</T>}
      <T variant="fine" style={{ fontWeight: '700' }}>
        {label}
      </T>
    </Pressable>
  );
}

function Pins({ title, tint, pins, say, onPin }: { title: string; tint: string; pins: Message[]; say: (m: Message) => string; onPin: (m: Message) => void }) {
  if (!pins.length) return null;
  return (
    <View style={{ gap: space.sm }}>
      <T variant="strong">{title}</T>
      {pins.map((m) => (
        <Pressable
          key={m.id}
          onPress={() => onPin(m)}
          accessibilityRole="button"
          accessibilityHint="Shows it in the chat"
          style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center', padding: space.sm, borderRadius: radius.sm, backgroundColor: alpha(tint, 0.1), borderLeftWidth: 3, borderLeftColor: tint }}>
          <Glyph name="pin" color={tint} size={16} />
          <T variant="small" numberOfLines={2} style={{ flex: 1 }}>
            {say(m)}
          </T>
        </Pressable>
      ))}
    </View>
  );
}

/** Beside the chat on a wide computer window: your partner, what you've both pinned and the latest photos. */
export function ChatSide({
  name,
  status,
  online,
  days,
  myPins,
  theirPins,
  photos,
  say,
  onHug,
  onProfile,
  onSong,
  onPin,
  onPhoto,
  onAllPhotos,
}: {
  name: string;
  status: string;
  online: boolean;
  days: number | null;
  myPins: Message[];
  theirPins: Message[];
  photos: ViewerPhoto[];
  say: (m: Message) => string;
  onHug: () => void;
  onProfile: () => void;
  onSong: () => void;
  onPin: (m: Message) => void;
  onPhoto: (index: number) => void;
  onAllPhotos: () => void;
}) {
  const partnerColor = usePartnerColor();
  const c = useColors();
  return (
    <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: SIDE_WIDTH, borderLeftWidth: 1, borderLeftColor: c.line }}>
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.xl }}>
        <View style={{ alignItems: 'center', gap: 4, paddingTop: space.md }}>
          <Avatar name={name} partner size={92} />
          <T variant="heading">{name}</T>
          <T variant="small" color={online ? c.accent : c.muted}>
            {status}
          </T>
          {days !== null && (
            <T variant="small" muted>
              {days.toLocaleString('en-GB')} days together
            </T>
          )}
        </View>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Action emoji="🤗" label="Hug" onPress={onHug} />
          <Action icon="heart" label="Profile" onPress={onProfile} />
          <Action emoji="🎶" label="Our songs" onPress={onSong} />
        </View>
        <Pins title="Your pins" tint={c.accent} pins={myPins} say={say} onPin={onPin} />
        <Pins title={`${name}'s pins`} tint={partnerColor} pins={theirPins} say={say} onPin={onPin} />
        {photos.length > 0 && (
          <View style={{ gap: space.sm }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <T variant="strong">Photos</T>
              <Pressable onPress={onAllPhotos} accessibilityRole="link">
                <T variant="small" accent style={{ fontWeight: '700' }}>
                  See all
                </T>
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
              {photos.slice(0, PHOTOS).map((p, i) => (
                <Pressable key={p.path} onPress={() => onPhoto(i)} accessibilityRole="imagebutton" accessibilityLabel={p.caption ? `Open photo: ${p.caption}` : 'Open photo'}>
                  <Photo path={p.path} style={{ width: 90, height: 90, borderRadius: 8 }} />
                </Pressable>
              ))}
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}
