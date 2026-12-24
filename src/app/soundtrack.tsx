import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemeBackdrop } from '@/components/backdrop';
import { BackHeader } from '@/components/game-ui';
import { Cover } from '@/components/listen-together';
import { openLink, splitLinks } from '@/components/links';
import { Button, Chip, Empty, ErrorText, Field, Glyph, Row, Sheet, T } from '@/components/ui';
import { Alert } from '@/lib/alert';
import { dayLabel, toISODate } from '@/lib/dates';
import { go } from '@/lib/go';
import {
  clearNowPlaying,
  lookUpSong,
  serviceOf,
  SERVICES,
  setNowPlaying,
  setVibe,
  songLine,
  useNowPlaying,
  useSongInfo,
  useSongs,
  type NowPlaying,
  type Song,
} from '@/lib/music';
import { useCouple } from '@/lib/session';
import { friendlyError, supabase } from '@/lib/supabase';
import { alpha, radius, space, useColors } from '@/lib/theme';

type Filter = 'all' | 'me' | 'them' | 'repeat';

const ago = (iso: string) => {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  return `${Math.round(min / 60)} h ago`;
};

/** One song in the list. Reads its name and cover from the link the first time it's seen. */
function SongRow({ song, who, ours, onPress }: { song: Song; who: string; ours: boolean; onPress: () => void }) {
  const c = useColors();
  const info = useSongInfo(song.url, song);
  const service = serviceOf(song.url);
  const title = info?.title ?? (service ? `A song on ${SERVICES[service].label}` : 'A song');
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}${info?.artist ? ` by ${info.artist}` : ''}. ${who}. ${ours ? 'Our song. ' : ''}Tap for more`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: space.md,
        padding: space.sm,
        borderRadius: radius.md,
        backgroundColor: ours ? alpha(c.accent, 0.1) : c.surface,
        borderWidth: 1,
        borderColor: ours ? c.accent : c.line,
        opacity: pressed ? 0.8 : 1,
      })}>
      <Cover uri={info?.cover} size={58} round={8} />
      <View style={{ flex: 1, gap: 2 }}>
        <T variant="strong" numberOfLines={1}>
          {ours ? '💞 ' : ''}
          {title}
        </T>
        {info?.artist ? (
          <T variant="small" muted numberOfLines={1}>
            {info.artist}
          </T>
        ) : null}
        {song.note ? (
          <T variant="small" style={{ fontStyle: 'italic' }} numberOfLines={2}>
            “{song.note}”
          </T>
        ) : null}
        <T variant="fine" numberOfLines={1}>
          {who}
          {song.vibe === 'repeat' ? ' · 🔁 on repeat' : song.vibe === 'skip' ? ' · 🙈 not their vibe' : ''}
        </T>
      </View>
    </Pressable>
  );
}

/** What one of you is listening to right now. */
function NowLine({ np, label, onClear }: { np: NowPlaying; label: string; onClear?: () => void }) {
  const c = useColors();
  return (
    <Row gap={space.md}>
      <Cover uri={np.cover} size={44} round={6} />
      <Pressable onPress={() => np.url && openLink(np.url)} disabled={!np.url} accessibilityRole={np.url ? 'link' : undefined} style={{ flex: 1 }}>
        <T variant="fine" style={{ fontWeight: '800' }} color={c.accent}>
          {`🎧 ${label} · ${ago(np.updated_at)}`}
        </T>
        <T variant="small" numberOfLines={2} style={{ fontWeight: '700' }}>
          {songLine(np)}
        </T>
      </Pressable>
      {onClear ? (
        <Pressable onPress={onClear} accessibilityRole="button" accessibilityLabel="Stop showing what you're listening to" hitSlop={8}>
          <Glyph name="close" color={c.muted} size={18} />
        </Pressable>
      ) : null}
    </Row>
  );
}

/**
 * Our soundtrack: every song you've sent each other in the chat, with why you sent it. Pin one as
 * "our song", listen together, and show each other what you're listening to right now.
 */
export default function Soundtrack() {
  const c = useColors();
  const ctx = useCouple();
  const coupleId = ctx?.couple.id;
  const userId = ctx?.userId;
  const music = useSongs(coupleId, userId);
  const now = useNowPlaying(coupleId, userId);
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<Song | null>(null);
  const [editingNote, setEditingNote] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [shareUrl, setShareUrl] = useState('');
  const [shareWhy, setShareWhy] = useState('');
  const [setting, setSetting] = useState(false);
  const [listening, setListening] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!ctx || !coupleId || !userId) return null;
  const { partner } = ctx;
  const who = (s: Song) => `${s.added_by === userId ? 'You' : partner.name} sent it · ${dayLabel(toISODate(new Date(s.created_at)))}`;
  const shown = music.songs.filter((s) =>
    filter === 'me' ? s.added_by === userId : filter === 'them' ? s.added_by !== userId : filter === 'repeat' ? s.vibe === 'repeat' : true,
  );
  const ours = music.ours;
  const repeats = music.songs.filter((s) => s.vibe === 'repeat').length;

  function close() {
    setOpen(null);
    setEditingNote(null);
    setError('');
  }

  async function pinOurs(s: Song, on: boolean) {
    const at = on ? new Date().toISOString() : null;
    music.patch(s.id, { ours_at: at });
    // Only one song is "our song": unpin the last one.
    const old = on && ours && ours.id !== s.id ? ours : null;
    if (old) music.patch(old.id, { ours_at: null });
    const [a, b] = await Promise.all([
      supabase.from('songs').update({ ours_at: at }).eq('id', s.id),
      old ? supabase.from('songs').update({ ours_at: null }).eq('id', old.id) : Promise.resolve({ error: null }),
    ]);
    if (a.error || b.error) {
      setError(friendlyError((a.error ?? b.error)!));
      music.reload();
      return;
    }
    close();
  }

  async function saveNote(s: Song) {
    const note = (editingNote ?? '').trim().slice(0, 500) || null;
    music.patch(s.id, { note });
    const { error: err } = await supabase.from('songs').update({ note }).eq('id', s.id);
    if (err) return setError(friendlyError(err));
    setEditingNote(null);
    setOpen({ ...s, note });
  }

  function remove(s: Song) {
    Alert.alert('Take it off the soundtrack?', 'The message stays in the chat.', [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Take it off',
        style: 'destructive',
        onPress: async () => {
          music.drop(s.id);
          close();
          const { error: err } = await supabase.from('songs').delete().eq('id', s.id);
          if (err) {
            setError(friendlyError(err));
            music.reload();
          }
        },
      },
    ]);
  }

  async function vibe(s: Song, v: 'repeat' | 'skip' | null) {
    music.patch(s.id, { vibe: v });
    setOpen({ ...s, vibe: v });
    const err = await setVibe(s.id, v);
    if (err) {
      setError(friendlyError(err));
      music.reload();
    }
  }

  async function nowPlayingFrom(s: Song) {
    if (!userId || !coupleId) return;
    const err = await setNowPlaying(coupleId, userId, { title: s.title ?? 'A song', artist: s.artist, url: s.url, cover: s.cover });
    if (err) return setError(friendlyError(err));
    now.reload();
    close();
  }

  async function share() {
    const url = splitLinks(shareUrl).find((p) => p.url)?.url ?? null;
    if (!url || !serviceOf(url)) return setError('Paste a link from Spotify, YouTube, Apple Music, Boomplay, Audiomack, SoundCloud or Deezer.');
    setBusy(true);
    setError('');
    const why = shareWhy.trim();
    const { error: err } = await supabase.from('messages').insert({ couple_id: coupleId, body: why ? `${why}\n${url}` : url });
    setBusy(false);
    if (err) return setError(friendlyError(err));
    setSharing(false);
    setShareUrl('');
    setShareWhy('');
    // The song lands here as soon as the message is saved.
    setTimeout(() => music.reload(), 800);
  }

  async function saveListening() {
    if (!userId || !coupleId) return;
    const text = listening.trim();
    if (!text) return;
    setBusy(true);
    setError('');
    const url = splitLinks(text).find((p) => p.url)?.url ?? null;
    let song: { title: string; artist: string | null; url: string | null; cover: string | null };
    if (url) {
      const info = serviceOf(url) ? await lookUpSong(url) : null;
      song = { title: info?.title ?? 'A song', artist: info?.artist ?? null, url, cover: info?.cover ?? null };
    } else {
      // "Song - Artist" or "Song by Artist", or just the song.
      const m = /^(.+?)\s+(?:-|–|by)\s+(.+)$/i.exec(text);
      song = { title: m ? m[1] : text, artist: m ? m[2] : null, url: null, cover: null };
    }
    const err = await setNowPlaying(coupleId, userId, song);
    setBusy(false);
    if (err) return setError(friendlyError(err));
    now.reload();
    setSetting(false);
    setListening('');
  }

  async function stopListening() {
    if (!userId) return;
    const err = await clearNowPlaying(userId);
    if (err) return setError(friendlyError(err));
    now.reload();
  }

  function shuffle() {
    if (!shown.length) return;
    openLink(shown[Math.floor(Math.random() * shown.length)].url);
  }

  const mineOpen = open?.added_by === userId;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.page }}>
      <ThemeBackdrop />
      <BackHeader title="Our soundtrack" home="/together" />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xxl }}>
        {ours ? (
          <Pressable
            onPress={() => setOpen(ours)}
            accessibilityRole="button"
            accessibilityLabel={`Our song: ${ours.title ?? 'a song'}. Tap for more`}
            style={({ pressed }) => ({ alignItems: 'center', gap: space.sm, padding: space.lg, borderRadius: radius.lg, backgroundColor: c.accentSoft, opacity: pressed ? 0.85 : 1 })}>
            <T variant="eyebrow">💞 Our song</T>
            <Cover uri={ours.cover} size={140} round={radius.md} />
            <T variant="heading" style={{ textAlign: 'center' }} numberOfLines={2}>
              {ours.title ?? 'Our song'}
            </T>
            {ours.artist ? <T muted>{ours.artist}</T> : null}
            <Row gap={space.sm}>
              <Button title="▶ Play" style={{ paddingHorizontal: space.lg }} onPress={() => openLink(ours.url)} />
              <Button title="🎧 Together" variant="outline" style={{ paddingHorizontal: space.lg }} onPress={() => go(`/chat?listen=${ours.id}`)} />
            </Row>
          </Pressable>
        ) : null}

        <View style={{ gap: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }}>
          {now.theirs ? (
            <NowLine np={now.theirs} label={`${partner.name} is listening`} />
          ) : (
            <T variant="small" muted>{`${partner.name} isn't showing a song right now.`}</T>
          )}
          <View style={{ height: 1, backgroundColor: c.line }} />
          {now.mine ? (
            <NowLine np={now.mine} label="You're listening" onClear={stopListening} />
          ) : (
            <Button title="What are you listening to?" variant="ghost" icon={<T style={{ fontSize: 16 }}>🎧</T>} onPress={() => setSetting(true)} />
          )}
        </View>

        <Row gap={space.sm}>
          <Button title="Share a song" style={{ flex: 1, paddingHorizontal: space.md }} icon={<T style={{ fontSize: 16 }}>🎶</T>} onPress={() => setSharing(true)} />
          <Button title="Shuffle" variant="outline" style={{ paddingHorizontal: space.lg }} icon={<Glyph name="shuffle" color={c.ink} size={18} />} onPress={shuffle} disabled={!shown.length} />
        </Row>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
          <Chip label={`All · ${music.songs.length}`} selected={filter === 'all'} onPress={() => setFilter('all')} />
          <Chip label="From you" selected={filter === 'me'} onPress={() => setFilter('me')} />
          <Chip label={`From ${partner.name}`} selected={filter === 'them'} onPress={() => setFilter('them')} />
          <Chip label={`🔁 On repeat${repeats ? ` · ${repeats}` : ''}`} selected={filter === 'repeat'} onPress={() => setFilter('repeat')} />
        </ScrollView>

        <ErrorText>{open || sharing || setting ? '' : error}</ErrorText>
        {music.missing ? (
          <Empty>Our soundtrack needs a quick database update before it can fill up. Ask whoever set up Love Birds to run music.sql.</Empty>
        ) : music.loaded && !shown.length ? (
          <Empty>
            {filter === 'all'
              ? `Send ${partner.name} a song in the chat (a Spotify, YouTube, Apple Music or Boomplay link) and it lands here, with what you said about it.`
              : 'No songs here yet.'}
          </Empty>
        ) : (
          shown.map((s) => <SongRow key={s.id} song={s} who={who(s)} ours={ours?.id === s.id} onPress={() => setOpen(s)} />)
        )}
        <T variant="fine" style={{ textAlign: 'center', marginTop: space.sm }}>
          Every song link you send in the chat is saved here. Tap one to pin it as your song, listen together or say why you picked it.
        </T>
      </ScrollView>

      <Sheet open={!!open} onClose={close}>
        {open ? (
          <>
            <Row gap={space.md}>
              <Cover uri={open.cover} size={64} round={8} />
              <View style={{ flex: 1 }}>
                <T variant="strong" numberOfLines={2}>
                  {open.title ?? 'A song'}
                </T>
                {open.artist ? (
                  <T variant="small" muted numberOfLines={1}>
                    {open.artist}
                  </T>
                ) : null}
                <T variant="fine">{who(open)}</T>
              </View>
            </Row>
            {editingNote !== null ? (
              <>
                <Field label="Why this song?" value={editingNote} onChangeText={setEditingNote} multiline maxLength={500} placeholder="It reminds me of…" autoFocus />
                <Row gap={space.sm}>
                  <Button title="Cancel" variant="outline" style={{ flex: 1 }} onPress={() => setEditingNote(null)} />
                  <Button title="Save" style={{ flex: 1 }} onPress={() => saveNote(open)} />
                </Row>
              </>
            ) : (
              <>
                {open.note ? (
                  <View style={{ borderLeftWidth: 3, borderLeftColor: c.accent, paddingLeft: space.md }}>
                    <T style={{ fontStyle: 'italic' }}>“{open.note}”</T>
                  </View>
                ) : null}
                <Row gap={space.sm}>
                  <Button title="▶ Play" style={{ flex: 1, paddingHorizontal: space.md }} onPress={() => openLink(open.url)} />
                  <Button
                    title="🎧 Together"
                    variant="outline"
                    style={{ flex: 1, paddingHorizontal: space.md }}
                    onPress={() => {
                      close();
                      go(`/chat?listen=${open.id}`);
                    }}
                  />
                </Row>
                {!mineOpen && (
                  <Row gap={space.sm}>
                    <Chip label="🔁 On repeat" selected={open.vibe === 'repeat'} onPress={() => vibe(open, open.vibe === 'repeat' ? null : 'repeat')} />
                    <Chip label="🙈 Not my vibe" selected={open.vibe === 'skip'} onPress={() => vibe(open, open.vibe === 'skip' ? null : 'skip')} />
                  </Row>
                )}
                <Button
                  title={ours?.id === open.id ? 'Unpin as our song' : 'Make it our song 💞'}
                  variant="outline"
                  onPress={() => pinOurs(open, ours?.id !== open.id)}
                />
                <Button title="Show it as what I'm listening to" variant="outline" onPress={() => nowPlayingFrom(open)} />
                {mineOpen && <Button title={open.note ? 'Change why I sent it' : 'Say why I sent it'} variant="outline" onPress={() => setEditingNote(open.note ?? '')} />}
                <Button title="Take it off the soundtrack" variant="ghost" onPress={() => remove(open)} />
              </>
            )}
            <ErrorText>{error}</ErrorText>
          </>
        ) : null}
      </Sheet>

      <Sheet open={sharing} onClose={() => setSharing(false)}>
        <T variant="heading">Share a song</T>
        <T variant="small" muted>
          {`It goes to ${partner.name} in the chat as a song card, and onto your soundtrack.`}
        </T>
        <Field label="Link to the song" value={shareUrl} onChangeText={setShareUrl} placeholder="https://open.spotify.com/track/…" autoCapitalize="none" autoCorrect={false} keyboardType="url" />
        <Field label="Why this song? (optional)" value={shareWhy} onChangeText={setShareWhy} multiline maxLength={400} placeholder="This one made me think of you because…" />
        <ErrorText>{error}</ErrorText>
        <Button title={`Send to ${partner.name}`} loading={busy} onPress={share} />
      </Sheet>

      <Sheet open={setting} onClose={() => setSetting(false)}>
        <T variant="heading">What are you listening to?</T>
        <T variant="small" muted>
          {`Paste a link or type the song. ${partner.name} sees it on Home and your profile for the next 3 hours.`}
        </T>
        <Field label="Song or link" value={listening} onChangeText={setListening} placeholder="Song - Artist, or a link" autoCapitalize="sentences" maxLength={600} autoFocus />
        <ErrorText>{error}</ErrorText>
        <Button title="Show it" loading={busy} onPress={saveListening} />
      </Sheet>
    </SafeAreaView>
  );
}
