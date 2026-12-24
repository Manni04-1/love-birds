import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemeBackdrop } from '@/components/backdrop';
import { Photo } from '@/components/photo';
import { Button, DateField, ErrorText, Field, Glyph, Row, T } from '@/components/ui';
import { toISODate, today } from '@/lib/dates';
import { onComputer } from '@/lib/device';
import { pickPhoto, takePhoto, uploadPhoto, type PickedPhoto } from '@/lib/photos';
import { useCouple } from '@/lib/session';
import { friendlyError, supabase } from '@/lib/supabase';
import { radius, space, useColors } from '@/lib/theme';
import type { Memory } from '@/lib/types';

/** Adds a memory, or changes one you saved before when it's opened with `edit`, the memory's id. */
export default function NewMemory() {
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  return edit ? <EditMemory key={edit} id={edit} /> : <MemoryForm />;
}

/** Fetches the memory as it is now, then opens the form filled in with it. */
function EditMemory({ id }: { id: string }) {
  const c = useColors();
  const [memory, setMemory] = useState<Memory | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.from('memories').select('*').eq('id', id).maybeSingle();
    if (data) setMemory(data as Memory);
    else setError(err ? friendlyError(err) : GONE);
  }, [id]);

  useEffect(() => {
    // The state is set once the memory has arrived, not during the effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  if (memory) return <MemoryForm memory={memory} />;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.page }}>
      <ThemeBackdrop />
      <View style={{ flex: 1, padding: space.lg, gap: space.lg }}>
        <T variant="title">Edit memory</T>
        {error ? (
          <>
            <ErrorText>{error}</ErrorText>
            <Row>
              <Button style={{ flex: 1 }} title="Close" variant="outline" onPress={() => router.back()} />
              {error !== GONE && (
                <Button
                  style={{ flex: 1 }}
                  title="Try again"
                  onPress={() => {
                    setError('');
                    load();
                  }}
                />
              )}
            </Row>
          </>
        ) : (
          <ActivityIndicator color={c.accent} accessibilityLabel="Loading the memory" />
        )}
      </View>
    </SafeAreaView>
  );
}

const GONE = 'This memory has been deleted.';

function MemoryForm({ memory }: { memory?: Memory }) {
  const c = useColors();
  const ctx = useCouple();
  // caption, day and match come from a date you did: match marks it done.
  // bucket comes from a bucket list dream you ticked off: the memory is linked to it.
  const params = useLocalSearchParams<{ caption?: string; day?: string; match?: string; bucket?: string }>();
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  // The photo already saved with the memory, until it's swapped or taken off.
  const [savedPhoto, setSavedPhoto] = useState(memory?.photo_path ?? null);
  const [caption, setCaption] = useState(memory?.caption ?? params.caption ?? '');
  const [day, setDay] = useState<string | null>(memory?.happened_on ?? params.day ?? toISODate(today()));
  const [place, setPlace] = useState(memory?.place ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!ctx) return null;
  const { couple, partner } = ctx;
  const hasPhoto = !!photo || !!savedPhoto;

  async function save() {
    setError('');
    if (!caption.trim()) return setError('Add a few words about this memory.');
    setBusy(true);
    try {
      const photo_path = photo ? await uploadPhoto(couple.id, photo) : savedPhoto;
      const happened_on = day ?? toISODate(today());
      const details = { caption: caption.trim(), happened_on, place: place.trim() || null, photo_path };
      if (memory) {
        const { data, error: err } = await supabase.from('memories').update(details).eq('id', memory.id).select('id').maybeSingle();
        if (err) throw err;
        if (!data) return setError(GONE);
        // A date saved as this memory was done on the same day, so keep the two together. Best effort.
        if (happened_on !== memory.happened_on) await supabase.from('date_matches').update({ done_on: happened_on }).eq('memory_id', memory.id);
        router.back();
        return;
      }
      const { data, error: err } = await supabase
        .from('memories')
        .insert({ couple_id: couple.id, ...details })
        .select('id')
        .single();
      if (err) throw err;
      if (params.match && data) {
        // Best effort: the memory is saved either way.
        await supabase.from('date_matches').update({ done_on: happened_on, memory_id: data.id }).eq('couple_id', couple.id).eq('idea_id', params.match);
      }
      if (params.bucket && data) {
        await supabase.from('bucket_items').update({ memory_id: data.id }).eq('couple_id', couple.id).eq('id', params.bucket);
      }
      router.back();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  async function choose(from: 'camera' | 'gallery') {
    setError('');
    try {
      const p = from === 'camera' ? await takePhoto() : await pickPhoto();
      if (p) setPhoto(p);
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.page }}>
      <ThemeBackdrop />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg }} keyboardShouldPersistTaps="handled">
          <T variant="title">{memory ? 'Edit memory' : params.match ? 'How was your date?' : params.bucket ? 'You did it! 🎉' : 'New memory'}</T>
          <Pressable
            onPress={() => choose('gallery')}
            accessibilityRole="button"
            accessibilityLabel={hasPhoto ? 'Change photo' : 'Add a photo'}
            style={{ aspectRatio: 16 / 10, borderRadius: radius.md, borderWidth: 1.5, borderStyle: hasPhoto ? 'solid' : 'dashed', borderColor: c.line, backgroundColor: c.surface, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            {photo ? (
              <Image source={{ uri: photo.uri }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" />
            ) : savedPhoto ? (
              <Photo path={savedPhoto} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} label={caption} />
            ) : (
              <>
                <Glyph name="photo" color={c.muted} size={30} />
                <T muted style={{ fontWeight: '700' }}>
                  Add a photo
                </T>
              </>
            )}
          </Pressable>
          <Row gap={space.sm}>
            {!onComputer && <Button style={{ flex: 1 }} title="Camera" variant="outline" icon={<Glyph name="camera" color={c.ink} size={18} />} onPress={() => choose('camera')} />}
            <Button style={{ flex: 1 }} title={onComputer ? 'Choose a photo' : 'Gallery'} variant="outline" icon={<Glyph name="photo" color={c.ink} size={18} />} onPress={() => choose('gallery')} />
          </Row>
          {memory && hasPhoto && (
            <Button
              title="Remove photo"
              variant="ghost"
              onPress={() => {
                setPhoto(null);
                setSavedPhoto(null);
              }}
            />
          )}
          <Field label="What happened?" value={caption} onChangeText={setCaption} multiline placeholder="e.g. Dancing in the kitchen at midnight" maxLength={1000} />
          <Row style={{ alignItems: 'flex-start' }}>
            <DateField label="Date" value={day} onChange={setDay} maximumDate={today()} />
          </Row>
          <Field label="Place" value={place} onChangeText={setPlace} placeholder="Optional" maxLength={120} />
          <ErrorText>{error}</ErrorText>
          <Row>
            <Button style={{ flex: 1 }} title="Cancel" variant="outline" onPress={() => router.back()} />
            <Button style={{ flex: 1 }} title={memory ? 'Save changes' : 'Save memory'} onPress={save} loading={busy} />
          </Row>
          <T variant="fine" style={{ textAlign: 'center' }}>
            Only you and {partner.name} can see this.
          </T>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
