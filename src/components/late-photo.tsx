import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { CritterArt } from '@/components/animal-art';
import { Button, Card, ErrorText, Field, Glyph, Row, Sheet, T } from '@/components/ui';
import { LATE_TOLLS } from '@/content/late-tolls';
import { dayLabel } from '@/lib/dates';
import { onComputer } from '@/lib/device';
import { pickPhoto, takePhoto, type PickedPhoto } from '@/lib/photos';
import { friendlyError } from '@/lib/supabase';
import { radius, space, useColors } from '@/lib/theme';

/** Your partner's photo from a day you missed: their animal guards it until you add yours. */
export function GuardedPhoto({ name, animal, day, onPay }: { name: string; animal: string | null | undefined; day: string; onPay: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPay}
      accessibilityRole="button"
      accessibilityLabel={`${name}'s photo from ${dayLabel(day)} is guarded. Add yours late to see it.`}
      style={({ pressed }) => ({
        aspectRatio: 1,
        borderRadius: radius.md,
        backgroundColor: c.surface2,
        alignItems: 'center',
        justifyContent: 'center',
        padding: space.sm,
        gap: 6,
        opacity: pressed ? 0.7 : 1,
      })}>
      <CritterArt animal={animal} size={62} fallback="🔒" />
      <T variant="fine" style={{ textAlign: 'center' }}>
        Guarded, because you missed this day
      </T>
      <View style={{ backgroundColor: c.accent, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 5 }}>
        <T variant="fine" color={c.onAccent} style={{ fontWeight: '800' }}>
          Add yours late
        </T>
      </View>
    </Pressable>
  );
}

/** Pays the toll for a day you missed: a photo, with a silly idea for what to snap. */
export function LatePhotoSheet({
  day,
  name,
  animal,
  onClose,
  onShare,
}: {
  /** The day being paid for, or null while the sheet is closed. */
  day: string | null;
  name: string;
  animal: string | null | undefined;
  onClose: () => void;
  onShare: (day: string, photo: PickedPhoto, caption: string) => Promise<void>;
}) {
  const c = useColors();
  const [shown, setShown] = useState<string | null>(null);
  const [toll, setToll] = useState(0);
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Start afresh each time it opens, with the day deciding which toll is asked for first.
  if (day !== shown) {
    setShown(day);
    setPhoto(null);
    setCaption('');
    setError('');
    if (day) setToll(Number(day.replace(/-/g, '')) % LATE_TOLLS.length);
  }

  if (!day) return null;
  const ask = LATE_TOLLS[toll];

  async function choose(from: 'camera' | 'gallery') {
    setError('');
    try {
      const p = from === 'camera' ? await takePhoto() : await pickPhoto();
      if (p) setPhoto(p);
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  async function share() {
    if (!day || !photo) return;
    setError('');
    setBusy(true);
    try {
      await onShare(day, photo, caption);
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
          <T variant="heading">Pay the toll</T>
        </View>
        <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10}>
          <Glyph name="close" color={c.muted} />
        </Pressable>
      </Row>
      <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ gap: space.md }} keyboardShouldPersistTaps="handled">
        <T variant="small" muted>
          One late photo from you and {name}&apos;s is yours to scratch open.
        </T>
        <Card tone="soft">
          <Row gap={space.md}>
            <T style={{ fontSize: 28, lineHeight: 36 }}>{ask.emoji}</T>
            <T variant="strong" style={{ flex: 1 }}>
              {ask.text}
            </T>
            <Button title="Another" variant="ghost" size="small" onPress={() => setToll((n) => (n + 1) % LATE_TOLLS.length)} />
          </Row>
        </Card>
        {photo ? (
          <View style={{ height: 200, borderRadius: radius.md, overflow: 'hidden', backgroundColor: c.surface2 }}>
            <Image source={{ uri: photo.uri }} style={{ flex: 1 }} contentFit="cover" accessibilityLabel="Your late photo" />
          </View>
        ) : null}
        <Row gap={space.sm}>
          {!onComputer && <Button style={{ flex: 1 }} title="Camera" variant="outline" icon={<Glyph name="camera" color={c.ink} size={18} />} onPress={() => choose('camera')} disabled={busy} />}
          <Button style={{ flex: 1 }} title={onComputer ? 'Choose a photo' : 'Gallery'} variant="outline" icon={<Glyph name="photo" color={c.ink} size={18} />} onPress={() => choose('gallery')} disabled={busy} />
        </Row>
        {photo ? (
          <Field label="Caption (optional)" value={caption} onChangeText={setCaption} maxLength={140} placeholder="Better late than never" />
        ) : (
          <T variant="fine" style={{ textAlign: 'center' }}>
            Just an idea. Any photo pays the toll.
          </T>
        )}
      </ScrollView>
      <ErrorText>{error}</ErrorText>
      <Button title="Pay the toll" onPress={share} loading={busy} disabled={!photo} />
    </Sheet>
  );
}
