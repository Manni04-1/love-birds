import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from '@/lib/alert';
import { reportProblem } from '@/lib/crash-reports';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Component, useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { AppState, FlatList, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemeBackdrop } from '@/components/backdrop';
import { LiquidHeart } from '@/components/chat-feel';
import { Photo } from '@/components/photo';
import { PhotoAlbum, type AlbumPhoto, type AlbumSource } from '@/components/photo-album';
import { MemoryBook } from '@/components/memory-book';
import { PhotoViewer, type ViewerPhoto } from '@/components/photo-viewer';
import { Button, Empty, ErrorText, Field, Glyph, IconButton, Row, Sheet, T } from '@/components/ui';
import { parseISODate, shortDate, toISODate, today } from '@/lib/dates';
import { seeMemories } from '@/lib/new-memories';
import { pageWidth, useDesk } from '@/lib/desk';
import { go } from '@/lib/go';
import { likeDailyPhoto } from '@/lib/daily';
import { useMemoryComments, type MemoryComment } from '@/lib/memory-comments';
import { useCouple } from '@/lib/session';
import { friendlyError, supabase } from '@/lib/supabase';
import { radius, space, tabBarInset, useColors } from '@/lib/theme';
import type { Memory } from '@/lib/types';

const monthOf = (iso: string) => parseISODate(iso).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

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
  const timelineRef = useRef<FlatList<Memory>>(null);
  // The same on a computer, where the timeline goes month by month.
  const { wide } = useDesk();
  const wideRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const monthTops = useRef(new Map<string, number>());
  const [viewer, setViewer] = useState<{ photos: ViewerPhoto[]; start: number; slideshow?: boolean } | null>(null);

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

  useFocusEffect(
    useCallback(() => {
      load();
      loadExtra();
      seeMemories();
    }, [load, loadExtra]),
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
  const album = useMemo(() => allPhotos.filter((p) => source === 'all' || p.source === source), [allPhotos, source]);
  const onThisDay = useMemo(() => {
    const t = today();
    return memories.filter((m) => {
      const d = parseISODate(m.happened_on);
      return d.getMonth() === t.getMonth() && d.getDate() === t.getDate() && d.getFullYear() < t.getFullYear();
    });
  }, [memories]);
  const months = useMemo(() => {
    const groups = new Map<string, Memory[]>();
    for (const m of memories) {
      const key = monthOf(m.happened_on);
      groups.set(key, [...(groups.get(key) ?? []), m]);
    }
    return [...groups.entries()];
  }, [memories]);
  const places = useMemo(() => {
    const groups = new Map<string, Memory[]>();
    for (const m of memories) {
      const key = m.place?.trim() || 'Somewhere special';
      groups.set(key, [...(groups.get(key) ?? []), m]);
    }
    return [...groups.entries()].sort((a, b) => (a[0] === 'Somewhere special' ? 1 : b[0] === 'Somewhere special' ? -1 : b[1].length - a[1].length || a[0].localeCompare(b[0])));
  }, [memories]);

  // A note above the photos goes away by itself after a few seconds.
  useEffect(() => {
    if (!albumNote) return;
    const t = setTimeout(() => setAlbumNote(''), 5000);
    return () => clearTimeout(t);
  }, [albumNote]);

  // After "Open the memory" in the photos, bring that memory into view on Timeline.
  useEffect(() => {
    if (mode !== 'timeline' || !focusId) return;
    const index = memories.findIndex((m) => m.id === focusId);
    if (index < 0) return;
    const t = setTimeout(() => {
      if (wide) wideRef.current?.scrollTo({ y: monthTops.current.get(monthOf(memories[index].happened_on)) ?? 0, animated: true });
      else timelineRef.current?.scrollToIndex({ index, viewPosition: 0.1, animated: true });
    }, 250);
    const clear = setTimeout(() => setFocusId(null), 2600);
    return () => {
      clearTimeout(t);
      clearTimeout(clear);
    };
  }, [mode, focusId, memories, wide]);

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

  const memoryCard = (m: Memory) => {
    const loved = !!m.memory_loves?.some((l) => l.user_id === userId);
    const partnerLoved = !!m.memory_loves?.some((l) => l.user_id !== userId);
    return (
      <Pressable
        onLongPress={() => confirmDelete(m)}
        style={{ backgroundColor: c.surface, borderColor: focusId === m.id ? c.accent : c.line, borderWidth: focusId === m.id ? 2 : 1, borderRadius: radius.xl, overflow: 'hidden' }}>
        {m.photo_path && (
          <Pressable onPress={() => openMemoryPhoto(m)} onLongPress={() => confirmDelete(m)} accessibilityRole="imagebutton" accessibilityLabel={`Open photo: ${m.caption}`}>
            <Photo path={m.photo_path} style={{ width: '100%', aspectRatio: 4 / 3 }} label={m.caption} />
          </Pressable>
        )}
        <View style={{ padding: space.lg, gap: 6 }}>
          <T variant="strong" style={{ fontWeight: '600' }}>
            {m.caption}
          </T>
          <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
            <T variant="fine" style={{ flex: 1 }}>
              {shortDate(m.happened_on)}
              {m.place ? ` · ${m.place}` : ''} · {m.created_by === userId ? 'by you' : `by ${partner.name}`}
            </T>
            {m.created_by === userId && (
              <Pressable
                onPress={() => editMemory(m.id)}
                accessibilityRole="button"
                accessibilityLabel={`Edit memory: ${m.caption}`}
                hitSlop={6}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: c.surface2, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 }}>
                <Glyph name="edit" color={c.muted} size={15} />
                <T variant="small" muted style={{ fontWeight: '700' }}>
                  Edit
                </T>
              </Pressable>
            )}
            <Pressable
              onPress={() => toggleLove(m)}
              accessibilityRole="button"
              accessibilityState={{ selected: loved }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: loved ? c.accentSoft : c.surface2, borderRadius: radius.pill, paddingHorizontal: 12, paddingVertical: 6 }}>
              {loved ? <LiquidHeart animate={newHearts.has(`m-${m.id}`)} size={15} /> : <Glyph name="heartOutline" color={c.muted} size={15} />}
              <T variant="small" color={loved ? c.accent : c.muted} style={{ fontWeight: '700' }}>
                {loved ? 'Loved' : 'Love'}
              </T>
            </Pressable>
          </Row>
          {partnerLoved && <T variant="fine">{partner.name} loved this</T>}
        </View>
      </Pressable>
    );
  };

  const onThisDayCard = onThisDay.length ? (
    <View style={{ backgroundColor: c.accentSoft, borderRadius: radius.xl, padding: space.lg, gap: space.sm, marginBottom: space.sm }}>
      <T variant="eyebrow">On this day</T>
      {onThisDay.map((m) => {
        const years = today().getFullYear() - parseISODate(m.happened_on).getFullYear();
        return (
          <Pressable key={m.id} onPress={() => (m.photo_path ? openMemoryPhoto(m) : undefined)} accessibilityRole={m.photo_path ? 'button' : undefined}>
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

  const timeline = (
    <FlatList
      ref={timelineRef}
      data={memories}
      onScrollToIndexFailed={({ index, averageItemLength }) => {
        // Rows haven't been measured that far down yet: jump near it, then try again.
        timelineRef.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
        setTimeout(() => timelineRef.current?.scrollToIndex({ index, viewPosition: 0.1, animated: true }), 120);
      }}
      keyExtractor={(m) => m.id}
      contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, paddingBottom: tabBarInset + space.xl, gap: space.md }}
      ListEmptyComponent={loaded ? <Empty>No memories yet. Tap + to save your first one together.</Empty> : undefined}
      ListHeaderComponent={onThisDayCard}
      renderItem={({ item: m, index }) => {
        const showMonth = index === 0 || monthOf(memories[index - 1].happened_on) !== monthOf(m.happened_on);
        return (
          <View style={{ gap: space.sm }}>
            {showMonth && (
              <T variant="strong" muted style={{ marginTop: index ? space.sm : 0 }}>
                {monthOf(m.happened_on)}
              </T>
            )}
            {memoryCard(m)}
          </View>
        );
      }}
    />
  );

  // On a computer, each month is a row of cards instead of one long column.
  const wideTimeline = (
    <ScrollView ref={wideRef} contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, gap: space.lg }}>
      {onThisDayCard}
      {loaded && !memories.length && <Empty>No memories yet. Click + to save your first one together.</Empty>}
      {months.map(([month, list]) => (
        <View key={month} style={{ gap: space.sm }} onLayout={(e) => monthTops.current.set(month, e.nativeEvent.layout.y)}>
          <T variant="strong" muted>
            {month}
          </T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, alignItems: 'flex-start' }}>
            {list.map((m) => (
              <View key={m.id} style={{ width: `calc((100% - ${space.md * 2}px) / 3)` as never }}>
                {memoryCard(m)}
              </View>
            ))}
          </View>
        </View>
      ))}
    </ScrollView>
  );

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
        loaded={loaded && extraState !== 'loading'}
        failed={loadFailed && extraState === 'failed'}
        onRetry={() => {
          setExtraState('loading');
          load();
          loadExtra();
        }}
        newHearts={newHearts}
        partnerName={partner.name}
        onOpen={(index) => setViewer({ photos: album, start: index })}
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

  const placesView = (
    <ScrollView contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, paddingBottom: tabBarInset + space.xl, gap: space.md, ...(wide && { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' }) }}>
      {loaded && !memories.length && <Empty>No memories yet. Add a place when you save one and it will gather here.</Empty>}
      {places.map(([place, list]) => {
        const photos: ViewerPhoto[] = list.filter((m) => m.photo_path).map((m) => ({ path: m.photo_path!, caption: m.caption, note: [shortDate(m.happened_on), place].join(' · ') }));
        return (
          <View key={place} style={{ ...(wide && { width: `calc((100% - ${space.md}px) / 2)` as never }), backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: radius.xl, padding: space.lg, gap: space.sm }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Row gap={space.sm} style={{ flex: 1 }}>
                <T style={{ fontSize: 20, lineHeight: 26 }}>📍</T>
                <T variant="strong" style={{ flex: 1 }} numberOfLines={1}>
                  {place}
                </T>
              </Row>
              <T variant="fine">
                {list.length} {list.length === 1 ? 'memory' : 'memories'}
              </T>
            </Row>
            {photos.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
                {photos.map((p, i) => (
                  <Pressable key={`${p.path}-${i}`} onPress={() => setViewer({ photos, start: i })} accessibilityRole="imagebutton" accessibilityLabel={`Open photo: ${p.caption}`}>
                    <Photo path={p.path} style={{ width: 96, height: 96, borderRadius: radius.md }} label={p.caption ?? undefined} />
                  </Pressable>
                ))}
              </ScrollView>
            )}
            {list.map((m) => (
              <T key={m.id} variant="small" muted numberOfLines={1}>
                {shortDate(m.happened_on)} · {m.caption}
              </T>
            ))}
          </View>
        );
      })}
    </ScrollView>
  );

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
                bottomInset={tabBarInset + space.sm}
              />
            </BookBoundary>
          ) : null
        ) : mode === 'timeline' ? (
          wide ? (
            wideTimeline
          ) : (
            timeline
          )
        ) : mode === 'album' ? (
          albumView
        ) : (
          placesView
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
      <PhotoViewer photos={viewer?.photos ?? []} start={viewer ? viewer.start : null} slideshow={viewer?.slideshow} onClose={() => setViewer(null)} />
    </SafeAreaView>
  );
}
