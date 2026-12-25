import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { Photo } from '@/components/photo';
import { Glyph, Row, T, type GlyphName } from '@/components/ui';
import { alpha, radius, space, useColors, usePartnerColor } from '@/lib/theme';
import type { Message } from '@/lib/types';

type Whose = 'mine' | 'theirs';

function Act({ icon, label, onPress, disabled, tint }: { icon: GlyphName; label: string; onPress: () => void; disabled?: boolean; tint: string }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => ({ width: 40, height: 36, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface2, opacity: disabled ? 0.35 : pressed ? 0.7 : 1 })}>
      <Glyph name={icon} color={tint} size={18} />
    </Pressable>
  );
}

/**
 * What you've both pinned, in one slim row under the header. Opening it lists the pins, yours and your
 * partner's each in their own colour. Tapping a pin opens it up to read all of it, show it in the chat,
 * and for your own pins, move or unpin it.
 */
export function PinBoard({
  mine,
  theirs,
  partnerName,
  say,
  photoOf,
  onShow,
  onMove,
  onUnpin,
}: {
  mine: Message[];
  theirs: Message[];
  partnerName: string;
  say: (m: Message) => string;
  /** The photo to show beside a pin, or null when it has none or it's still covered. */
  photoOf: (m: Message) => string | null;
  onShow: (m: Message) => void;
  onMove: (m: Message, by: -1 | 1) => void;
  onUnpin: (m: Message) => void;
}) {
  const c = useColors();
  const partnerColor = usePartnerColor();
  const [open, setOpen] = useState(false);
  const [reading, setReading] = useState<string | null>(null);
  const tint = (w: Whose) => (w === 'mine' ? c.accent : partnerColor);
  const top: { m: Message; whose: Whose } | null = mine[0] ? { m: mine[0], whose: 'mine' } : theirs[0] ? { m: theirs[0], whose: 'theirs' } : null;
  if (!top) return null;
  const total = mine.length + theirs.length;

  const list = (whose: Whose, title: string, pins: Message[]) =>
    pins.length ? (
      <View style={{ gap: 6 }}>
        <T variant="fine" color={tint(whose)} style={{ fontWeight: '800' }}>
          {title}
        </T>
        {pins.map((m, i) => {
          const key = `${whose}:${m.id}`;
          const on = reading === key;
          const photo = photoOf(m);
          return (
            <View key={key} style={{ borderRadius: radius.sm, backgroundColor: alpha(tint(whose), 0.1), borderLeftWidth: 3, borderLeftColor: tint(whose), overflow: 'hidden' }}>
              <Pressable
                onPress={() => setReading(on ? null : key)}
                accessibilityRole="button"
                accessibilityState={{ expanded: on }}
                accessibilityLabel={`${title}: ${say(m)}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: 9 }}>
                <T variant="small" numberOfLines={on ? undefined : 1} style={{ flex: 1 }}>
                  {say(m)}
                </T>
                {photo ? <Photo path={photo} label="The pinned photo" style={{ width: on ? 64 : 30, height: on ? 64 : 30, borderRadius: 6 }} /> : null}
              </Pressable>
              {on ? (
                <Row gap={6} style={{ paddingHorizontal: space.md, paddingBottom: 9 }}>
                  <Pressable
                    onPress={() => {
                      setOpen(false);
                      onShow(m);
                    }}
                    accessibilityRole="button"
                    style={({ pressed }) => ({ height: 36, paddingHorizontal: 14, borderRadius: radius.sm, justifyContent: 'center', backgroundColor: c.surface2, opacity: pressed ? 0.7 : 1 })}>
                    <T variant="small" style={{ fontWeight: '700' }}>
                      Show in chat
                    </T>
                  </Pressable>
                  <View style={{ flex: 1 }} />
                  {whose === 'mine' ? (
                    <>
                      {pins.length > 1 ? (
                        <>
                          <Act icon="up" label="Move this pin up" tint={c.ink} disabled={i === 0} onPress={() => onMove(m, -1)} />
                          <Act icon="down" label="Move this pin down" tint={c.ink} disabled={i === pins.length - 1} onPress={() => onMove(m, 1)} />
                        </>
                      ) : null}
                      <Act icon="close" label="Unpin" tint={c.danger} onPress={() => onUnpin(m)} />
                    </>
                  ) : null}
                </Row>
              ) : null}
            </View>
          );
        })}
      </View>
    ) : null;

  return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: c.line, backgroundColor: c.surface }}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${total} pinned ${total === 1 ? 'message' : 'messages'}`}
        accessibilityHint={open ? 'Closes the list' : 'Opens the list'}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, minHeight: 38, opacity: pressed ? 0.75 : 1 })}>
        <Glyph name="pin" color={open ? c.muted : tint(top.whose)} size={15} />
        <T variant="small" numberOfLines={1} muted={open} style={{ flex: 1 }}>
          {open ? 'Pinned' : say(top.m)}
        </T>
        {/* How many each of you has pinned, in your own colours. */}
        {(['mine', 'theirs'] as const).map((w) => {
          const n = (w === 'mine' ? mine : theirs).length;
          return n ? (
            <View key={w} style={{ minWidth: 22, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha(tint(w), 0.18) }}>
              <T variant="fine" color={tint(w)} style={{ fontWeight: '800' }}>
                {n}
              </T>
            </View>
          ) : null;
        })}
        <Glyph name={open ? 'up' : 'down'} color={c.muted} size={18} />
      </Pressable>
      {open ? (
        <ScrollView style={{ maxHeight: 300, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.md, gap: space.md }}>
          {list('mine', 'Your pins', mine)}
          {list('theirs', `${partnerName}’s pins`, theirs)}
        </ScrollView>
      ) : null}
    </View>
  );
}
