import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from '@/lib/alert';
import { reportProblem } from '@/lib/crash-reports';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Component, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemeBackdrop } from '@/components/backdrop';
import { CoverEditor } from '@/components/cover-editor';
import { Photo } from '@/components/photo';
import { NO_FILTER, PhotoAlbum, type AlbumFilter, type AlbumPhoto, type AlbumSource } from '@/components/photo-album';
import { MemoryBook } from '@/components/memory-book';
import { MemoryDetail } from '@/components/memory-detail';
import { MemoryTimeline } from '@/components/memory-timeline';
import { PlacesJournal } from '@/components/places-journal';
import { PhotoViewer, type ViewerPhoto } from '@/components/photo-viewer';
import { Button, ErrorText, Field, Glyph, IconButton, Row, Sheet, T } from '@/components/ui';
import { parseISODate, shortDate, toISODate, today } from '@/lib/dates';
import { useBookCover, usePlaceBadges } from '@/lib/memory-extras';
import { seeMemories } from '@/lib/new-memories';
import { pageWidth, useDesk } from '@/lib/desk';
import { go } from '@/lib/go';
import { likeDailyPhoto } from '@/lib/daily';
import { useMemoryComments, type MemoryComment } from '@/lib/memory-comments';
import { useCouple } from '@/lib/session';
import type { SpecialDay } from '@/lib/special-days';
import { useMilestones } from '@/lib/story';
import { friendlyError, supabase } from '@/lib/supabase';
import { radius, space, tabBarInset, useColors } from '@/lib/theme';
import type { Memory } from '@/lib/types';

type Mode = 'book' | 'timeline' | 'album' | 'places';
const MODES: { key: Mode; label: string }[] = [
  { key: 'book', label: 'Book' },
  { key: 'timeline', label: 'Timeline' },
  { key: 'album', label: 'Photos' },
  { key: 'places', label: 'Places' },
];


/** Set while the memory book is on screen, so if Love Birds closes with it open, Memories starts on Timeline next time. */
const BOOK_OPEN = 'memory-book-open';
/** The last error that closed Love Birds while the book was open, shown once on Timeline so it can be fixed. */
const BOOK_CRASH = 'memory-book-crash';

type ErrorHandler = (error: unknown, isFatal?: boolean) => void;
let crashHook = false;
/** Notes down an error that would close the app while the book is open, then lets it carry on as before. */
function recordBookCrashes() {
  const eu = (globalThis as { ErrorUtils?: { getGlobalHandler: () => ErrorHandler; setGlobalHandler: (h: ErrorHandler) => void } }).ErrorUtils;
  if (crashHook || !eu) return;
  crashHook = true;
  const before = eu.getGlobalHandler();
  eu.setGlobalHandler((error, isFatal) => {
    let passed = false;
    const pass = () => {
      if (passed) return;
      passed = true;
      before(error, isFatal);
    };
    const message = (error instanceof Error ? `${error.name}: ${error.message}` : String(error)).slice(0, 240);
    setTimeout(pass, 500);
    AsyncStorage.getItem(BOOK_OPEN)
      .then((v) => (v === '1' ? AsyncStorage.setItem(BOOK_CRASH, message) : undefined))
      .catch(() => {})
      .finally(pass);
  });
}

/** If the book throws, show Timeline instead of the error. */
class BookBoundary extends Component<{ children: ReactNode; onError: (message: string) => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    this.props.onError(error instanceof Error ? error.message : String(error));
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function Segments({ value, onChange }: { value: Mode; onChange: (m: Mode) => void }) {
  const c = useColors();
  const { wide } = useDesk();
  return (
    <Row gap={0} style={{ backgroundColor: c.surface2, borderRadius: radius.pill, padding: 3, marginHorizontal: space.lg, marginBottom: space.sm, ...(wide && { width: 520 }) }}>
      {MODES.map((m) => {
        const on = value === m.key;
        return (
          <Pressable
            key={m.key}
            onPress={() => onChange(m.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={{ flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.pill, backgroundColor: on ? c.surface : 'transparent' }}>
            <T variant="small" style={{ fontWeight: '700' }} color={on ? c.accent : c.muted}>
              {m.label}
            </T>
          </Pressable>
        );
      })}
    </Row>
  );
}

export default function Memories() {
  const c = useColors();
  const ctx = useCouple();
  const coupleId = ctx?.couple.id;
  const [memories, setMemories] = useState<Memory[]>([]);
  const [loaded, setLoaded] = useState(false);
  // Decided once the crash check below has run, so a book that crashed isn't opened again straight away.
  const [mode, setMode] = useState<Mode | null>(null);
  const [bookNote, setBookNote] = useState('');
  const notes = useMemoryComments(coupleId);
  const [commenting, setCommenting] = useState<Memory | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [commentError, setCommentError] = useState('');
  const [source, setSource] = useState<AlbumSource | 'all'>('all');
  const [extra, setExtra] = useState<AlbumPhoto[]>([]);
  const [extraState, setExtraState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [loadFailed, setLoadFailed] = useState(false);
  // Hearts given just now, so only those fill up; the ones already there just show.
  const [newHearts, setNewHearts] = useState<Set<string>>(() => new Set());
  const [albumNote, setAlbumNote] = useState('');
  // The memory to scroll to on Timeline after "Open the memory" in the photos.
  const [focusId, setFocusId] = useState<string | null>(null);
  const { wide } = useDesk();
  const { milestones } = useMilestones(coupleId, 'memories');
  const book = useBookCover(coupleId);
  const badges = usePlaceBadges(coupleId);
  const [editingCover, setEditingCover] = useState(false);
  const [filter, setFilter] = useState<AlbumFilter>(NO_FILTER);
  // The memory opened up, and the one to come back to after looking at its photo.
  const [detailId, setDetailId] = useState<string | null>(null);
  const [backTo, setBackTo] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{ photos: ViewerPhoto[]; start: number; slideshow?: boolean; album?: boolean } | null>(null);

  const load = useCallback(async () => {
    if (!coupleId) return;
    const { data, error } = await supabase
      .from('memories')
      .select('*, memory_loves(user_id)')
      .eq('couple_id', coupleId)
      .order('happened_on', { ascending: false })
      .order('created_at', { ascending: false });
    // On a bad connection keep what's on screen rather than emptying it.
    if (error) setLoadFailed(true);
    else {
      setLoadFailed(false);
      setMemories((data ?? []) as Memory[]);
    }
    setLoaded(true);
  }, [coupleId]);

  // Photos of the day and chat photos, for the album.
  const userId0 = ctx?.userId;
  const loadExtra = useCallback(async () => {
    if (!coupleId || !userId0) return;
    const [daily, chat] = await Promise.all([
      supabase.rpc('get_daily_photos', { p_from: '2000-01-01', p_to: toISODate(today()) }),
      supabase.from('messages').select('*').eq('couple_id', coupleId).not('image_path', 'is', null).is('unsent_at', null).order('created_at', { ascending: false }).limit(300),
    ]);
    if (daily.error && chat.error) {
      setExtraState((s) => (s === 'ready' ? s : 'failed'));
      return;
    }
    const out: AlbumPhoto[] = [];
    for (const p of (daily.data ?? []) as { day: string; user_id: string; photo_path: string | null; caption: string | null; liked_at?: string | null }[]) {
      if (p.photo_path)
        out.push({
          key: `d-${p.day}-${p.user_id}`,
          path: p.photo_path,
          caption: p.caption,
          day: p.day,
          source: 'daily',
          note: `Photo of the day · ${shortDate(p.day)}`,
          hearted: !!p.liked_at,
          ownerId: p.user_id,
          mine: p.user_id === userId0,
        });
    }
    for (const m of (chat.data ?? []) as {
      id: string;
      image_path: string;
      created_at: string;
      sender_id: string;
      hearted?: boolean | null;
      secret?: boolean | null;
      revealed_at?: string | null;
      spicy?: string | null;
    }[]) {
      // Spicy photos stay in the chat, never in Memories.
      if (m.spicy) continue;
      // A secret photo your partner sent stays out of the album until you've scratched it off in the chat.
      if (m.secret && !m.revealed_at && m.sender_id !== userId0) continue;
      const day = toISODate(new Date(m.created_at));
      out.push({ key: `c-${m.id}`, path: m.image_path, caption: null, day, source: 'chat', note: `From your chat · ${shortDate(day)}`, hearted: !!m.hearted, messageId: m.id, mine: m.sender_id === userId0 });
    }
    setExtra(out);
    setExtraState('ready');
  }, [coupleId, userId0]);

  useEffect(() => {
    let active = true;
    recordBookCrashes();
    AsyncStorage.multiGet([BOOK_OPEN, BOOK_CRASH])
      .then(([[, v], [, crash]]) => {
        if (!active) return;
        if (v === '1') {
          const why = crash ? ` (${crash})` : '';
          setBookNote(`Love Birds closed while the memory book was open, so Memories opened on Timeline. Tap Book to try it again.${why}`);
          setMode('timeline');
          AsyncStorage.multiRemove([BOOK_OPEN, BOOK_CRASH]).catch(() => {});
        } else setMode('book');
      })
      .catch(() => active && setMode('book'));
    return () => {
      active = false;
    };
  }, []);

  // "See all" beside the chat opens the photos.
  const { show } = useLocalSearchParams<{ show?: string }>();
  useEffect(() => {
    if (show !== 'album' || mode === null) return;
    const t = setTimeout(() => {
      setMode('album');
      router.setParams({ show: undefined });
    }, 0);
    return () => clearTimeout(t);
  }, [show, mode]);

  // While the book is on screen and the app is in front, remember that it's open.
  useEffect(() => {
    if (mode !== 'book') return;
    const mark = (on: boolean) => (on ? AsyncStorage.setItem(BOOK_OPEN, '1') : AsyncStorage.removeItem(BOOK_OPEN)).catch(() => {});
    mark(true);
    const sub = AppState.addEventListener('change', (state) => mark(state === 'active'));
    return () => {
      sub.remove();
      mark(false);
    };
  }, [mode]);

  const loadCover = book.load;
  const loadBadges = badges.load;
  useFocusEffect(
    useCallback(() => {
      load();
      loadExtra();
      loadCover();
      loadBadges();
      seeMemories();
    }, [load, loadExtra, loadCover, loadBadges]),
  );

  const memoryPhotos = useMemo<ViewerPhoto[]>(
    () => memories.filter((m) => m.photo_path).map((m) => ({ path: m.photo_path!, caption: m.caption, note: [shortDate(m.happened_on), m.place].filter(Boolean).join(' · ') })),
    [memories],
  );
  const allPhotos = useMemo<AlbumPhoto[]>(() => {
    const own: AlbumPhoto[] = memories
      .filter((m) => m.photo_path)
      .map((m) => ({
        key: `m-${m.id}`,
        path: m.photo_path!,
        caption: m.caption,
        day: m.happened_on,
        source: 'memory',
        note: [shortDate(m.happened_on), m.place].filter(Boolean).join(' · '),
        hearted: !!m.memory_loves?.some((l) => l.user_id === userId0),
        memoryId: m.id,
        mine: m.created_by === userId0,
      }));
    return [...own, ...extra].sort((a, b) => b.day.localeCompare(a.day));
  }, [memories, extra, userId0]);
  const album = useMemo(() => 
    allPhotos.filter(
      (p) =>
        (source === 'all' || p.source === source) &&
        (!filter.hearts || p.hearted) &&
        (filter.who === 'all' || p.mine === (filter.who === 'mine')) &&
        (!filter.year || p.day.startsWith(filter.year)),
    ), [allPhotos, source, filter]);
  const onThisDay = useMemo(() => {
    const t = today();
    return memories.filter((m) => {
      const d = parseISODate(m.happened_on);
      return d.getMonth() === t.getMonth() && d.getDate() === t.getDate() && d.getFullYear() < t.getFullYear();
    });
  }, [memories]);
  // A note above the photos goes away by itself after a few seconds.
  useEffect(() => {
    if (!albumNote) return;
    const t = setTimeout(() => setAlbumNote(''), 5000);
    return () => clearTimeout(t);
  }, [albumNote]);

  // The ring around a memory opened from the photos fades after a moment.
  useEffect(() => {
    if (mode !== 'timeline' || !focusId) return;
    const t = setTimeout(() => setFocusId(null), 3200);
    return () => clearTimeout(t);
  }, [mode, focusId]);

  useEffect(() => {
    if (!coupleId) return;
    const channel = supabase
      .channel(`memories:${coupleId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'memories', filter: `couple_id=eq.${coupleId}` }, () => load())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [coupleId, load]);

  if (!ctx) return null;
  const { userId, partner, profile, couple } = ctx;

  async function sendComment() {
    if (!commenting || !draft.trim()) return;
    setSending(true);
    setCommentError('');
    try {
      await notes.add(commenting.id, draft);
      setDraft('');
      setCommenting(null);
    } catch (e) {
      setCommentError(friendlyError(e));
    }
    setSending(false);
  }

  function confirmDeleteComment(cm: MemoryComment) {
    Alert.alert('Delete your comment?', 'It will disappear for both of you.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => notes.remove(cm.id).catch(() => {}) },
    ]);
  }

  const openMemoryPhoto = (m: Memory) => {
    const start = memoryPhotos.findIndex((p) => p.path === m.photo_path);
    if (start >= 0) setViewer({ photos: memoryPhotos, start });
  };

  async function toggleLove(m: Memory) {
    const loved = !!m.memory_loves?.some((l) => l.user_id === userId);
    if (!loved) setNewHearts((prev) => new Set([...prev, `m-${m.id}`]));
    setMemories((prev) =>
      prev.map((x) =>
        x.id === m.id
          ? { ...x, memory_loves: loved ? (x.memory_loves ?? []).filter((l) => l.user_id !== userId) : [...(x.memory_loves ?? []), { user_id: userId }] }
          : x,
      ),
    );
    if (loved) await supabase.from('memory_loves').delete().eq('memory_id', m.id).eq('user_id', userId);
    else await supabase.from('memory_loves').insert({ memory_id: m.id });
  }

  /** A heart from the photos: loves a memory, hearts a chat photo or loves your partner's photo of the day. */
  async function heartPhoto(p: AlbumPhoto) {
    setAlbumNote('');
    if (p.source === 'memory') {
      const m = memories.find((x) => x.id === p.memoryId);
      if (m) await toggleLove(m);
      return;
    }
    if (p.source === 'daily' && p.mine) {
      setAlbumNote('That’s your own photo of the day, so only your partner can love it.');
      return;
    }
    const on = !p.hearted;
    if (on) setNewHearts((prev) => new Set([...prev, p.key]));
    const flip = (v: boolean) => setExtra((prev) => prev.map((x) => (x.key === p.key ? { ...x, hearted: v } : x)));
    flip(on);
    try {
      if (p.source === 'chat') {
        const { error } = await supabase.from('messages').update({ hearted: on }).eq('id', p.messageId!);
        if (error) throw error;
      } else await likeDailyPhoto(p.day, on);
    } catch (e) {
      flip(!on);
      setAlbumNote(friendlyError(e));
    }
  }

  async function deleteMemoryNow(id: string) {
    const { error } = await supabase.from('memories').delete().eq('id', id);
    if (error) setAlbumNote(friendlyError(error));
    load();
  }

  const editMemory = (id: string) => router.push({ pathname: '/new-memory', params: { edit: id } });

  function confirmDelete(m: Memory) {
    if (m.created_by !== userId) return;
    Alert.alert('Delete this memory?', 'It will disappear for both of you.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await supabase.from('memories').delete().eq('id', m.id);
          load();
        },
      },
    ]);
  }

  const onThisDayCard = onThisDay.length ? (
    <View style={{ backgroundColor: c.accentSoft, borderRadius: radius.lg, padding: space.lg, gap: space.sm }}>
      <T variant="strong">On this day</T>
      {onThisDay.map((m) => {
        const years = today().getFullYear() - parseISODate(m.happened_on).getFullYear();
        return (
          <Pressable key={m.id} onPress={() => setDetailId(m.id)} accessibilityRole="button">
            <Row gap={space.md}>
              {m.photo_path ? <Photo path={m.photo_path} style={{ width: 64, height: 64, borderRadius: radius.md }} label={m.caption} /> : <T style={{ fontSize: 30, lineHeight: 36 }}>💞</T>}
              <View style={{ flex: 1, gap: 2 }}>
                <T variant="small" accent style={{ fontWeight: '700' }}>
                  {years} {years === 1 ? 'year' : 'years'} ago today
                </T>
                <T numberOfLines={2}>{m.caption}</T>
              </View>
            </Row>
          </Pressable>
        );
      })}
    </View>
  ) : undefined;

  const detail = memories.find((m) => m.id === detailId) ?? null;

  /** An anniversary, birthday or moment from your story, tapped on the timeline. */
  function openMoment(m: SpecialDay) {
    if (m.link) router.push(m.link as never);
    else if (m.kind !== 'birthday') router.push('/our-story');
  }

  const albumView = (
    <View style={{ flex: 1 }}>
      {albumNote ? (
        <T variant="small" muted style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
          {albumNote}
        </T>
      ) : null}
      <PhotoAlbum
        photos={album}
        all={allPhotos}
        source={source}
        onSource={setSource}
        filter={filter}
        onFilter={setFilter}
        onOpenOne={(photos, start) => setViewer({ photos, start, album: true })}
        onNote={setAlbumNote}
        loaded={loaded && extraState !== 'loading'}
        failed={loadFailed && extraState === 'failed'}
        onRetry={() => {
          setExtraState('loading');
          load();
          loadExtra();
        }}
        newHearts={newHearts}
        partnerName={partner.name}
        onOpen={(index) => setViewer({ photos: album, start: index, album: true })}
        onHeart={heartPhoto}
        onShowInChat={(p) => p.messageId && go({ pathname: '/chat', params: { msg: p.messageId } })}
        onOpenMemory={(p) => {
          setFocusId(p.memoryId ?? null);
          setMode('timeline');
        }}
        onEditMemory={(p) => p.memoryId && editMemory(p.memoryId)}
        onDelete={(p) => p.memoryId && deleteMemoryNow(p.memoryId)}
      />
    </View>
  );

  /** Under a photo opened from the album: its heart, and the memory it belongs to with its comments. */
  function photoFooter(shown: ViewerPhoto) {
    const p = allPhotos.find((x) => x.key === (shown as AlbumPhoto).key);
    if (!p) return null;
    const canHeart = p.source !== 'daily' || !p.mine;
    const count = p.memoryId ? (notes.comments.get(p.memoryId)?.length ?? 0) : 0;
    const pill = { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.18)' } as const;
    if (!canHeart && !p.memoryId) return null;
    return (
      <Row gap={space.sm} style={{ marginTop: 8, flexWrap: 'wrap' }}>
        {canHeart ? (
          <Pressable onPress={() => heartPhoto(p)} accessibilityRole="button" accessibilityState={{ selected: p.hearted }} accessibilityLabel={p.hearted ? 'Take the heart off' : 'Give it a heart'} style={pill}>
            <Glyph name={p.hearted ? 'heart' : 'heartOutline'} color={p.hearted ? '#FF6FAE' : '#FFFFFF'} size={18} />
            <T variant="small" color="#FFFFFF" style={{ fontWeight: '700' }}>
              {p.hearted ? 'Loved' : 'Love'}
            </T>
          </Pressable>
        ) : null}
        {p.memoryId ? (
          <Pressable
            onPress={() => {
              setViewer(null);
              setDetailId(p.memoryId!);
            }}
            accessibilityRole="button"
            style={pill}>
            <Glyph name="chat" color="#FFFFFF" size={18} />
            <T variant="small" color="#FFFFFF" style={{ fontWeight: '700' }}>
              {count ? `${count} ${count === 1 ? 'comment' : 'comments'}` : 'Comment'}
            </T>
          </Pressable>
        ) : null}
      </Row>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.page }}>
      <ThemeBackdrop />
      <View style={wide ? { flex: 1, ...pageWidth, paddingHorizontal: space.md } : { flex: 1 }}>
        <Row style={{ paddingHorizontal: space.lg, paddingVertical: space.sm, justifyContent: 'space-between' }}>
          <T variant="title">Memories</T>
          <Row gap={space.sm}>
            {memoryPhotos.length > 1 && (
              <IconButton label="Play a slideshow of your memories" onPress={() => setViewer({ photos: memoryPhotos, start: 0, slideshow: true })}>
                <Glyph name="play" color={c.ink} />
              </IconButton>
            )}
            <IconButton label="Add a memory" accent onPress={() => router.push('/new-memory')}>
              <Glyph name="plus" color={c.onAccent} />
            </IconButton>
          </Row>
        </Row>
        <Segments
          value={mode ?? 'book'}
          onChange={(m) => {
            setBookNote('');
            setMode(m);
          }}
        />
        {bookNote ? (
          <T variant="small" muted style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
            {bookNote}
          </T>
        ) : null}
        {mode === null ? null : mode === 'book' ? (
          loaded ? (
            <BookBoundary
              onError={(message) => {
                reportProblem('Memory book', new Error(message), 'Memories > Book fell back to Timeline');
                setBookNote(`The memory book ran into a problem, so here's Timeline. (${message})`);
                setMode('timeline');
              }}>
              <MemoryBook
                memories={memories}
                userId={userId}
                myName={profile.name}
                partnerName={partner.name}
                togetherSince={couple.together_since}
                comments={notes.comments}
                commentsReady={notes.ready}
                onOpenPhoto={openMemoryPhoto}
                onToggleLove={toggleLove}
                onLongPressPage={confirmDelete}
                onEdit={(m) => editMemory(m.id)}
                onComment={(m) => {
                  setCommentError('');
                  setCommenting(m);
                }}
                onDeleteComment={confirmDeleteComment}
                onAdd={() => router.push('/new-memory')}
                cover={book.cover}
                onEditCover={book.ready ? () => setEditingCover(true) : undefined}
                bottomInset={tabBarInset + space.sm}
              />
            </BookBoundary>
          ) : null
        ) : mode === 'timeline' ? (
          <MemoryTimeline
            memories={memories}
            milestones={milestones}
            userId={userId}
            partnerName={partner.name}
            togetherSince={couple.together_since}
            myBirthday={profile.birthday}
            partnerBirthday={partner.birthday}
            loaded={loaded}
            commentCount={(id) => notes.comments.get(id)?.length ?? 0}
            focusId={focusId}
            onOpen={(m) => setDetailId(m.id)}
            onMoment={openMoment}
            header={onThisDayCard}
          />
        ) : mode === 'album' ? (
          albumView
        ) : (
          <PlacesJournal
            memories={memories}
            loaded={loaded}
            badges={badges}
            onOpen={(m) => setDetailId(m.id)}
            onOpenPhoto={(list, m) =>
              setViewer({ photos: list.map((x) => ({ path: x.photo_path!, caption: x.caption, note: [shortDate(x.happened_on), x.place].filter(Boolean).join(' · ') })), start: list.indexOf(m) })
            }
          />
        )}
      </View>
      <Sheet open={commenting !== null} onClose={() => setCommenting(null)}>
        <T variant="heading">Write a comment</T>
        {commenting ? (
          <T variant="small" muted numberOfLines={2}>
            {`On "${commenting.caption}"`}
          </T>
        ) : null}
        <Field label="Your comment" value={draft} onChangeText={setDraft} maxLength={500} multiline autoFocus placeholder="Remember how we laughed..." />
        <ErrorText>{commentError}</ErrorText>
        <Button title="Add to the page" onPress={sendComment} loading={sending} disabled={!draft.trim()} />
      </Sheet>
      <MemoryDetail
        memory={detail}
        userId={userId}
        partnerName={partner.name}
        comments={detail ? (notes.comments.get(detail.id) ?? []) : []}
        commentsReady={notes.ready}
        newHeart={!!detail && newHearts.has(`m-${detail.id}`)}
        onClose={() => setDetailId(null)}
        onOpenPhoto={(m) => {
          setDetailId(null);
          setBackTo(m.id);
          openMemoryPhoto(m);
        }}
        onToggleLove={toggleLove}
        onEdit={(m) => {
          setDetailId(null);
          editMemory(m.id);
        }}
        onDelete={confirmDelete}
        onAddComment={(m, body) => notes.add(m.id, body)}
        onDeleteComment={confirmDeleteComment}
      />
      <CoverEditor open={editingCover} cover={book.cover} photos={memoryPhotos.map((p) => p.path)} onSave={book.save} onClose={() => setEditingCover(false)} />
      <PhotoViewer photos={viewer?.photos ?? []} start={viewer ? viewer.start : null} slideshow={viewer?.slideshow}
        footer={viewer?.album ? photoFooter : undefined}
        onClose={() => {
          setViewer(null);
          if (backTo) setDetailId(backTo);
          setBackTo(null);
        }} />
    </SafeAreaView>
  );
}
