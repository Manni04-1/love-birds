import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemeBackdrop } from '@/components/backdrop';
import { ChatExcerpt } from '@/components/chat-excerpt';
import { Photo } from '@/components/photo';
import { Button, DateField, ErrorText, Field, Glyph, Row, T } from '@/components/ui';
import { clockLabel, toISODate, today } from '@/lib/dates';
import { onComputer } from '@/lib/device';
import { showMoment } from '@/lib/moments';
import { pickPhoto, takePhoto, uploadPhoto, type PickedPhoto } from '@/lib/photos';
import { useCouple } from '@/lib/session';
import { friendlyError, supabase } from '@/lib/supabase';
import { radius, space, useColors, usePartnerColor } from '@/lib/theme';
import type { ChatLine, Memory, Message } from '@/lib/types';

/** Adds a memory, or changes one you saved before when it's opened with `edit`, the memory's id. With `chat`, a message's id, it keeps that bit of your chat. */
export default function NewMemory() {
  const { edit, chat } = useLocalSearchParams<{ edit?: string; chat?: string }>();
  if (chat && !edit) return <ChatMemory key={chat} id={chat} />;
  return edit ? <EditMemory key={edit} id={edit} /> : <MemoryForm />;
}

/** Lines that can be kept: real words or photos, never a secret, a spicy photo, something taken back or something still waiting to be sent. */
const keepable = (m: Message) => !m.unsent_at && !m.secret && !m.spicy && !(m.deliver_at && !m.delivered_at) && !!(m.body?.trim() || m.image_path);

/** Fetches the message and the ones around it, so you can choose which to keep. */
function ChatMemory({ id }: { id: string }) {
  const c = useColors();
  const ctx = useCouple();
  const coupleId = ctx?.couple.id;
  const [talk, setTalk] = useState<{ lines: Message[]; start: string } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!coupleId) return;
    let live = true;
    (async () => {
      const { data: one, error: err } = await supabase.from('messages').select('*').eq('id', id).maybeSingle();
      if (!live) return;
      if (!one) return setError(err ? friendlyError(err) : 'That message is gone.');
      const at = (one as Message).created_at;
      const around = () => supabase.from('messages').select('*').eq('couple_id', coupleId);
      const [before, after] = await Promise.all([
        around().lt('created_at', at).order('created_at', { ascending: false }).limit(12),
        around().gt('created_at', at).order('created_at', { ascending: true }).limit(24),
      ]);
      if (!live) return;
      const lines = [...((before.data ?? []) as Message[]).filter(keepable).slice(0, 6).reverse(), one as Message, ...((after.data ?? []) as Message[]).filter(keepable).slice(0, 14)];
      setTalk({ lines, start: id });
    })();
    return () => {
      live = false;
    };
  }, [id, coupleId]);

  if (talk) return <MemoryForm talk={talk} />;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.page }}>
      <ThemeBackdrop />
      <View style={{ flex: 1, padding: space.lg, gap: space.lg }}>
        <T variant="title">Keep this moment</T>
        {error ? (
          <>
            <ErrorText>{error}</ErrorText>
            <Button title="Close" variant="outline" onPress={() => router.back()} />
          </>
        ) : (
          <ActivityIndicator color={c.accent} accessibilityLabel="Loading the messages" />
        )}
      </View>
    </SafeAreaView>
  );
}

/** The messages around the one you held, each with a tick. */
function ChatPicker({ lines, start, picked, onToggle, userId, partnerName }: { lines: Message[]; start: string; picked: Set<string>; onToggle: (m: Message) => void; userId: string; partnerName: string }) {
  const c = useColors();
  const theirs = usePartnerColor();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  return (
    <View style={{ gap: space.sm }}>
      <T variant="strong">Which messages?</T>
      <View style={{ borderRadius: radius.lg, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, overflow: 'hidden' }}>
        <ScrollView ref={scroll} nestedScrollEnabled style={{ maxHeight: 300 }}>
          {lines.map((m, i) => {
            const on = picked.has(m.id);
            return (
              <Pressable
                key={m.id}
                onPress={() => onToggle(m)}
                // Opens on the message you held, with the one before it in view.
                onLayout={m.id === start ? (e) => scroll.current?.scrollTo({ y: Math.max(0, e.nativeEvent.layout.y - 60), animated: false }) : undefined}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: c.line, backgroundColor: on ? c.accentSoft : undefined }}>
                <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: on ? c.accent : c.muted, backgroundColor: on ? c.accent : undefined, alignItems: 'center', justifyContent: 'center' }}>
                  {on ? <Glyph name="check" color={c.onAccent} size={14} /> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <T variant="fine" color={m.sender_id === userId ? c.accent : theirs} style={{ fontWeight: '700' }}>
                    {m.sender_id === userId ? 'You' : partnerName} · {clockLabel(m.created_at)}
                  </T>
                  <T variant="small" numberOfLines={3}>
                    {m.body?.trim() || 'Photo'}
                  </T>
                </View>
                {m.image_path ? <Photo path={m.image_path} style={{ width: 42, height: 42, borderRadius: radius.sm }} /> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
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

function MemoryForm({ memory, talk }: { memory?: Memory; talk?: { lines: Message[]; start: string } }) {
  const c = useColors();
  const ctx = useCouple();
  // caption, day and match come from a date you did: match marks it done.
  // bucket comes from a bucket list dream you ticked off: the memory is linked to it.
  const params = useLocalSearchParams<{ caption?: string; day?: string; match?: string; bucket?: string }>();
  const first = talk?.lines.find((m) => m.id === talk.start);
  const [picked, setPicked] = useState(() => new Set(talk ? [talk.start] : []));
  // The chat already kept with this memory, until it's taken off.
  const [savedChat, setSavedChat] = useState<ChatLine[] | null>(memory?.chat?.length ? memory.chat : null);
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  // The photo already saved with the memory, until it's swapped or taken off.
  const [savedPhoto, setSavedPhoto] = useState(memory?.photo_path ?? first?.image_path ?? null);
  const [caption, setCaption] = useState(memory?.caption ?? params.caption ?? '');
  const [day, setDay] = useState<string | null>(memory?.happened_on ?? params.day ?? toISODate(first ? new Date(first.created_at) : today()));
  const [place, setPlace] = useState(memory?.place ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!ctx) return null;
  const { couple, partner, profile, userId } = ctx;
  const hasPhoto = !!photo || !!savedPhoto;

  function toggleLine(m: Message) {
    const next = new Set(picked);
    const on = !next.delete(m.id);
    if (on) next.add(m.id);
    setPicked(next);
    // A photo you tick becomes the memory's photo, unless it has one.
    if (m.image_path && on && !photo && !savedPhoto) setSavedPhoto(m.image_path);
    if (m.image_path && !on && savedPhoto === m.image_path) setSavedPhoto(null);
  }

  async function save() {
    setError('');
    if (!caption.trim()) return setError('Add a few words about this memory.');
    setBusy(true);
    try {
      const photo_path = photo ? await uploadPhoto(couple.id, photo) : savedPhoto;
      const happened_on = day ?? toISODate(today());
      const details = { caption: caption.trim(), happened_on, place: place.trim() || null, photo_path };
      if (memory) {
        const changes = memory.chat?.length && !savedChat ? { ...details, chat: null } : details;
        const { data, error: err } = await supabase.from('memories').update(changes).eq('id', memory.id).select('id').maybeSingle();
        if (err) throw err;
        if (!data) return setError(GONE);
        // A date saved as this memory was done on the same day, so keep the two together. Best effort.
        if (happened_on !== memory.happened_on) await supabase.from('date_matches').update({ done_on: happened_on }).eq('memory_id', memory.id);
        router.back();
        return;
      }
      const chat: ChatLine[] = (talk?.lines ?? [])
        .filter((m) => picked.has(m.id) && m.body?.trim())
        .map((m) => ({ by: m.sender_id, text: m.body!.trim(), at: m.created_at }));
      const insert = (extra: object) =>
        supabase
          .from('memories')
          .insert({ couple_id: couple.id, ...details, ...extra })
          .select('id')
          .single();
      let { data, error: err } = await insert(chat.length ? { chat } : {});
      // Before love-notes.sql has run there's nowhere for the chat, so its words go under yours instead.
      if (err && chat.length && (err.code === 'PGRST204' || err.code === '42703')) {
        const words = chat.map((l) => `${l.by === userId ? profile.name : partner.name}: ${l.text}`).join('\n');
        ({ data, error: err } = await insert({ caption: `${details.caption}\n\n${words}`.slice(0, 1000) }));
      }
      if (err) throw err;
      if (params.match && data) {
        // Best effort: the memory is saved either way.
        await supabase.from('date_matches').update({ done_on: happened_on, memory_id: data.id }).eq('couple_id', couple.id).eq('idea_id', params.match);
      }
      if (params.bucket && data) {
        await supabase.from('bucket_items').update({ memory_id: data.id }).eq('couple_id', couple.id).eq('id', params.bucket);
      }
      router.back();
      showMoment({ kind: 'memory', text: 'Saved! One more page for your book.', to: '/memories' });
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
          <T variant="title">{memory ? 'Edit memory' : talk ? 'Keep this moment' : params.match ? 'How was your date?' : params.bucket ? 'You did it! 🎉' : 'New memory'}</T>
          {talk ? <ChatPicker lines={talk.lines} start={talk.start} picked={picked} onToggle={toggleLine} userId={userId} partnerName={partner.name} /> : null}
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
          {(memory || talk) && hasPhoto && (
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
          {savedChat ? (
            <View style={{ gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: c.surface }}>
              <ChatExcerpt lines={savedChat} userId={userId} partnerName={partner.name} />
              <Button title="Take the chat off this memory" variant="ghost" onPress={() => setSavedChat(null)} />
            </View>
          ) : null}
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
