import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { CritterArt } from '@/components/animal-art';
import { Button, ErrorText, Field, Glyph, Row, Sheet, T } from '@/components/ui';
import { dayLabel } from '@/lib/dates';
import { friendlyError } from '@/lib/supabase';
import { radius, space, useColors } from '@/lib/theme';

/** Your partner's rose, thorn and bud from a day you missed: their animal guards it until you add yours. */
export function GuardedCheckin({ name, animal, day, onPay }: { name: string; animal: string | null | undefined; day: string; onPay: () => void }) {
  const c = useColors();
  return (
    <Row gap={space.md} style={{ padding: space.md, borderRadius: radius.md, backgroundColor: c.surface2 }}>
      <CritterArt animal={animal} size={68} fallback="🔒" />
      <View style={{ flex: 1, gap: space.sm, alignItems: 'flex-start' }}>
        <T variant="small">Guarded, because you missed this day. The guard only takes roses 🌹</T>
        <Pressable
          onPress={onPay}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`Add yours late for ${dayLabel(day)} to read ${name}'s`}
          style={({ pressed }) => ({ backgroundColor: c.accent, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 7, opacity: pressed ? 0.7 : 1 })}>
          <T variant="small" color={c.onAccent} style={{ fontWeight: '800' }}>
            Add yours late
          </T>
        </Pressable>
      </View>
    </Row>
  );
}

/** Your rose, thorn and bud for a day you missed. The rose is what the guard is after. */
export function LateCheckinSheet({
  day,
  name,
  animal,
  onClose,
  onShare,
}: {
  /** The day you're filling in, or null while the sheet is closed. */
  day: string | null;
  name: string;
  animal: string | null | undefined;
  onClose: () => void;
  onShare: (day: string, rose: string, thorn: string, bud: string) => Promise<void>;
}) {
  const c = useColors();
  const [draftDay, setDraftDay] = useState<string | null>(null);
  const [rose, setRose] = useState('');
  const [thorn, setThorn] = useState('');
  const [bud, setBud] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Start afresh for a different day. Closing and reopening the same day keeps what you wrote.
  if (day && day !== draftDay) {
    setDraftDay(day);
    setRose('');
    setThorn('');
    setBud('');
    setError('');
  }

  if (!day) return null;

  async function share() {
    if (!day) return;
    setError('');
    if (!rose.trim()) return setError('The guard wants a rose: the best bit of that day.');
    setBusy(true);
    try {
      await onShare(day, rose, thorn, bud);
    } catch (e) {
      setError(friendlyError(e));
    }
    setBusy(false);
  }

  const close = () => {
    if (!busy) onClose();
  };

  return (
    <Sheet open onClose={close}>
      <Row gap={space.md}>
        <CritterArt animal={animal} size={72} fallback="🔒" />
        <View style={{ flex: 1 }}>
          <T variant="eyebrow">{dayLabel(day)}</T>
          <T variant="heading">Bring the guard a rose</T>
        </View>
        <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10}>
          <Glyph name="close" color={c.muted} />
        </Pressable>
      </Row>
      <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ gap: space.md }} keyboardShouldPersistTaps="handled">
        <T variant="small" muted>
          Think back to that day. Share yours and {name}&apos;s is yours to scratch open.
        </T>
        <Field label="🌹 Rose" placeholder="The best bit of that day" value={rose} onChangeText={setRose} multiline maxLength={500} style={{ minHeight: 60 }} />
        <Field label="🌵 Thorn (optional)" placeholder="Something hard or annoying" value={thorn} onChangeText={setThorn} multiline maxLength={500} style={{ minHeight: 60 }} />
        <Field label="🌱 Bud (optional)" placeholder="Something you were looking forward to" value={bud} onChangeText={setBud} multiline maxLength={500} style={{ minHeight: 60 }} />
      </ScrollView>
      <ErrorText>{error}</ErrorText>
      <Button title="Hand it over" onPress={share} loading={busy} />
    </Sheet>
  );
}
