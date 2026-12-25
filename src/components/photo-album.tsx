import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Animated, Pressable, ScrollView, SectionList, useWindowDimensions, View } from 'react-native';

import { buzz, ChatLoadFailed, HoldToConfirm, LiquidHeart, MessageMenu, type Anchor } from '@/components/chat-feel';
import { useReducedMotion } from '@/components/hero';
import { Photo } from '@/components/photo';
import type { ViewerPhoto } from '@/components/photo-viewer';
import { Chip, Empty, Glyph, Row, T } from '@/components/ui';
import { parseISODate, today } from '@/lib/dates';
import { useDesk } from '@/lib/desk';
import { deviceWord, rightClick } from '@/lib/device';
import { savePhoto } from '@/lib/photos';
import { alpha, radius, space, tabBarInset, useColors } from '@/lib/theme';

export type AlbumSource = 'memory' | 'daily' | 'chat';

/** One photo in the album, wherever it came from, with what it needs for hearts, the menu and "Show in chat". */
export type AlbumPhoto = ViewerPhoto & {
  day: string;
  source: AlbumSource;
  key: string;
  /** Hearted: a loved memory, a hearted chat photo, or a liked photo of the day. */
  hearted: boolean;
  /** The memory, chat message or photo-of-the-day owner it belongs to. */
  memoryId?: string;
  messageId?: string;
  ownerId?: string;
  /** Added or sent by you. */
  mine: boolean;
};

/** Which photos to show, on top of where they came from. */
export type AlbumFilter = { hearts: boolean; who: 'all' | 'mine' | 'theirs'; year: string | null };
export const NO_FILTER: AlbumFilter = { hearts: false, who: 'all', year: null };

const SOURCES: { key: AlbumSource | 'all'; label: string }[] = [
  { key: 'all', label: 'Everything' },
  { key: 'memory', label: 'Memories' },
  { key: 'daily', label: 'Photo of the day' },
  { key: 'chat', label: 'Chat' },
];

const GAP = 4;
const CORNER = 10;

/** The time now, for telling a double tap from two single ones. Only called from tap handlers. */
const clock = () => Date.now();

const monthOf = (iso: string) => parseISODate(iso).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

/** A tile you can see is being pressed: it sinks a little, like a real button. */
function Tile({
  photo,
  size,
  fresh,
  picked,
  tileRef,
  onTap,
  onHold,
}: {
  photo: AlbumPhoto;
  size: number;
  fresh: boolean;
  /** While choosing several photos: whether this one is chosen. */
  picked?: boolean;
  tileRef: (v: ComponentRef<typeof View> | null) => void;
  onTap: () => void;
  onHold: () => void;
}) {
  const c = useColors();
  const reduced = useReducedMotion();
  const [press] = useState(() => new Animated.Value(1));
  const to = (v: number) => !reduced && Animated.spring(press, { toValue: v, useNativeDriver: true, friction: 7, tension: 220 }).start();
  return (
    <Pressable
      onPress={onTap}
      onLongPress={onHold}
      {...rightClick(onHold)}
      delayLongPress={350}
      onPressIn={() => to(0.94)}
      onPressOut={() => to(1)}
      accessibilityRole="imagebutton"
      accessibilityLabel={photo.caption ? `Photo: ${photo.caption}` : 'Photo'}
      accessibilityState={picked === undefined ? undefined : { selected: picked }}
      accessibilityHint={picked === undefined ? 'Opens it. Tap twice quickly for a heart, hold for more.' : 'Chooses it'}>
      <Animated.View ref={tileRef} collapsable={false} style={{ width: size, height: size, transform: [{ scale: press }] }}>
        <Photo path={photo.path} style={{ flex: 1, borderRadius: CORNER, opacity: picked ? 0.65 : 1 }} label={photo.caption ?? undefined} />
        {picked === undefined ? null : (
          <View
            pointerEvents="none"
            style={{ position: 'absolute', right: 6, top: 6, width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: '#FFFFFF', backgroundColor: picked ? c.accent : 'rgba(0,0,0,0.3)', alignItems: 'center', justifyContent: 'center' }}>
            {picked ? <Glyph name="check" color={c.onAccent} size={14} /> : null}
          </View>
        )}
        {photo.hearted ? (
          <View
            pointerEvents="none"
            style={{ position: 'absolute', left: 5, bottom: 5, width: 22, height: 22, borderRadius: 11, backgroundColor: alpha(c.surface, 0.92), alignItems: 'center', justifyContent: 'center' }}>
            <LiquidHeart animate={fresh} size={13} />
          </View>
        ) : null}
      </Animated.View>
    </Pressable>
  );
}

/** Soft square shapes while the album loads. */
function GridSkeleton({ size }: { size: number }) {
  const c = useColors();
  const reduced = useReducedMotion();
  const [pulse] = useState(() => new Animated.Value(0.55));
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.55, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduced]);
  return (
    <Animated.View accessible accessibilityLabel="Loading your photos" style={{ gap: space.sm, opacity: pulse }}>
      <View style={{ width: 120, height: 18, borderRadius: 9, backgroundColor: c.surface2 }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}>
        {Array.from({ length: 12 }, (_, i) => (
          <View key={i} style={{ width: size, height: size, borderRadius: CORNER, backgroundColor: c.surface2 }} />
        ))}
      </View>
    </Animated.View>
  );
}

function MenuRow({ icon, label, onPress }: { icon: 'photo' | 'heart' | 'heartOutline' | 'chat' | 'sparkles' | 'edit' | 'check'; label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12, opacity: pressed ? 0.6 : 1 })}>
      <Glyph name={icon} color={c.ink} />
      <T variant="strong">{label}</T>
    </Pressable>
  );
}

function BarButton({ icon, label, disabled, onPress }: { icon: 'heart' | 'download'; label: string; disabled: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 42, paddingHorizontal: 14, borderRadius: radius.md, backgroundColor: c.surface2, opacity: disabled ? 0.45 : pressed ? 0.75 : 1 })}>
      <Glyph name={icon} color={c.accent} size={17} />
      <T variant="small" style={{ fontWeight: '700' }}>
        {label}
      </T>
    </Pressable>
  );
}

/**
 * Every photo, a month at a time, three to a row that always fits the screen. Tap one to open it,
 * double tap for a heart that fills up, hold it for a menu that opens right beside it.
 */
export function PhotoAlbum({
  photos,
  all,
  source,
  onSource,
  filter,
  onFilter,
  onOpenOne,
  loaded,
  failed,
  onRetry,
  newHearts,
  partnerName,
  onOpen,
  onHeart,
  onShowInChat,
  onOpenMemory,
  onEditMemory,
  onDelete,
  onNote,
}: {
  /** The photos shown, newest first. */
  photos: AlbumPhoto[];
  /** Every photo, for the counts on the filters. */
  all: AlbumPhoto[];
  source: AlbumSource | 'all';
  onSource: (s: AlbumSource | 'all') => void;
  filter: AlbumFilter;
  onFilter: (f: AlbumFilter) => void;
  /** Opens a photo from "On this day", which may not be in the filtered list. */
  onOpenOne: (list: AlbumPhoto[], index: number) => void;
  loaded: boolean;
  failed: boolean;
  onRetry: () => void;
  newHearts: Set<string>;
  partnerName: string;
  onOpen: (index: number) => void;
  onHeart: (p: AlbumPhoto) => void;
  onShowInChat: (p: AlbumPhoto) => void;
  onOpenMemory: (p: AlbumPhoto) => void;
  onEditMemory: (p: AlbumPhoto) => void;
  onDelete: (p: AlbumPhoto) => void;
  /** Says something above the photos for a few seconds. */
  onNote: (text: string) => void;
}) {
  const c = useColors();
  const window = useWindowDimensions();
  // The album's own width: on a computer it's only part of the window.
  const [measured, setMeasured] = useState(0);
  const width = measured || window.width;
  const { wide } = useDesk();
  // Three to a row on a phone, and as many as fit comfortably on a computer.
  const cols = wide ? Math.max(5, Math.round(width / 210)) : 3;
  // The tiles and the gaps between them fill the width exactly, so a row never spills onto the next line.
  const size = Math.floor((width - space.lg * 2 - GAP * (cols - 1)) / cols);
  const tiles = useRef(new Map<string, ComponentRef<typeof View>>());
  const lastTap = useRef<{ key: string; at: number; timer: ReturnType<typeof setTimeout> | null }>({ key: '', at: 0, timer: null });
  const [menu, setMenu] = useState<{ photo: AlbumPhoto; index: number; anchor: Anchor; preview: ReactNode } | null>(null);
  const [open, setOpen] = useState(false);
  // Choosing several at once: the keys chosen, or null when you aren't.
  const [chosen, setChosen] = useState<Set<string> | null>(null);
  const [working, setWorking] = useState('');
  const years = useMemo(() => [...new Set(all.map((p) => p.day.slice(0, 4)))].sort().reverse(), [all]);
  const plain = source === 'all' && !filter.hearts && filter.who === 'all' && !filter.year;
  const onThisDay = useMemo(() => {
    const now = today();
    return all.filter((p) => {
      const d = parseISODate(p.day);
      return d.getMonth() === now.getMonth() && d.getDate() === now.getDate() && d.getFullYear() < now.getFullYear();
    });
  }, [all]);

  const counts = useMemo(() => {
    const n: Record<string, number> = { all: all.length, memory: 0, daily: 0, chat: 0 };
    for (const p of all) n[p.source]++;
    return n;
  }, [all]);

  const sections = useMemo(() => {
    const out: { title: string; data: { key: string; items: { photo: AlbumPhoto; index: number }[] }[] }[] = [];
    photos.forEach((photo, index) => {
      const title = monthOf(photo.day);
      let s = out[out.length - 1];
      if (s?.title !== title) {
        s = { title, data: [] };
        out.push(s);
      }
      const row = s.data[s.data.length - 1];
      if (row && row.items.length < cols) row.items.push({ photo, index });
      else s.data.push({ key: photo.key, items: [{ photo, index }] });
    });
    return out;
  }, [photos, cols]);

  function toggle(photo: AlbumPhoto) {
    if (working) return;
    const next = new Set(chosen);
    if (!next.delete(photo.key)) next.add(photo.key);
    setChosen(next);
  }

  const picks = chosen ? all.filter((p) => chosen.has(p.key)) : [];
  const canLove = picks.filter((p) => !p.hearted && (p.source !== 'daily' || !p.mine));

  function heartAll() {
    for (const p of canLove) onHeart(p);
    buzz(10);
    setChosen(null);
  }

  /** One at a time, so a slow connection isn't asked for twenty photos at once. */
  async function saveAll() {
    let done = 0;
    let problem = '';
    for (const p of picks) {
      setWorking(`Saving ${done + 1} of ${picks.length}…`);
      try {
        await savePhoto(p.path);
        done++;
      } catch (e) {
        problem = e instanceof Error && e.message ? e.message : 'Couldn’t save the rest. Try again.';
        break;
      }
    }
    setWorking('');
    setChosen(null);
    onNote(problem ? (done ? `Saved ${done} of ${picks.length}. ${problem}` : problem) : `Saved ${done} ${done === 1 ? 'photo' : 'photos'} to your ${deviceWord}.`);
  }

  /** One tap opens a photo; two quick taps give it a heart. */
  function tap(photo: AlbumPhoto, index: number) {
    if (chosen) return toggle(photo);
    const now = clock();
    const last = lastTap.current;
    if (last.key === photo.key && now - last.at < 300) {
      if (last.timer) clearTimeout(last.timer);
      lastTap.current = { key: '', at: 0, timer: null };
      buzz(10);
      // Like a double tap on a photo anywhere else: it only ever gives a heart. Taking one off is in the hold menu.
      if (!photo.hearted && (photo.source !== 'daily' || !photo.mine)) onHeart(photo);
      return;
    }
    if (last.timer) clearTimeout(last.timer);
    lastTap.current = { key: photo.key, at: now, timer: setTimeout(() => onOpen(index), 300) };
  }

  function hold(photo: AlbumPhoto, index: number) {
    buzz(10);
    if (chosen) return toggle(photo);
    const node = tiles.current.get(photo.key);
    const lit = (
      <View style={{ margin: -3, padding: 3, borderRadius: CORNER + 3, backgroundColor: c.surface }}>
        <Photo path={photo.path} style={{ width: size, height: size, borderRadius: CORNER }} />
      </View>
    );
    const show = (anchor: Anchor, preview: ReactNode) => {
      setMenu({ photo, index, anchor, preview });
      setOpen(true);
    };
    // The menu grows from whichever side of the screen the photo is on.
    if (!node) return show({ x: 16, y: 160, w: 0, h: 0, mine: false }, null);
    node.measureInWindow((x, y, w, h) => {
      if (!(w > 0 && h > 0)) return show({ x: 16, y: 160, w: 0, h: 0, mine: false }, null);
      // The tile is still pressed in (a little smaller), so centre the full-size copy on it.
      const cx = x + w / 2;
      const cy = y + h / 2;
      show({ x: cx - size / 2, y: cy - size / 2, w: size, h: size, mine: cx > window.width / 2 }, lit);
    });
  }

  const close = () => setOpen(false);
  const m = menu?.photo;
  const canHeart = !!m && (m.source !== 'daily' || !m.mine);

  const filters = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingBottom: space.sm }}>
      {SOURCES.map((s) => (
        <Chip key={s.key} label={counts[s.key] ? `${s.label} · ${counts[s.key]}` : s.label} selected={source === s.key} onPress={() => onSource(s.key)} />
      ))}
    </ScrollView>
  );
  const moreFilters = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingBottom: space.sm }}>
      {all.length ? <Chip label={chosen ? 'Stop choosing' : 'Select'} selected={!!chosen} onPress={() => setChosen(chosen ? null : new Set())} /> : null}
      <Chip label="♥ Favourites" selected={filter.hearts} onPress={() => onFilter({ ...filter, hearts: !filter.hearts })} />
      <Chip label="From you" selected={filter.who === 'mine'} onPress={() => onFilter({ ...filter, who: filter.who === 'mine' ? 'all' : 'mine' })} />
      <Chip label={`From ${partnerName}`} selected={filter.who === 'theirs'} onPress={() => onFilter({ ...filter, who: filter.who === 'theirs' ? 'all' : 'theirs' })} />
      {years.length > 1 ? years.map((y) => <Chip key={y} label={y} selected={filter.year === y} onPress={() => onFilter({ ...filter, year: filter.year === y ? null : y })} />) : null}
    </ScrollView>
  );
  const dayStrip =
    plain && !chosen && onThisDay.length ? (
      <View style={{ gap: space.sm, padding: space.md, marginBottom: space.sm, borderRadius: radius.lg, backgroundColor: c.accentSoft }}>
        <T variant="strong">On this day</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
          {onThisDay.map((p, i) => {
            const ago = today().getFullYear() - +p.day.slice(0, 4);
            return (
              <Pressable key={p.key} onPress={() => onOpenOne(onThisDay, i)} accessibilityRole="imagebutton" accessibilityLabel={`${p.caption ?? 'Photo'}, ${ago} ${ago === 1 ? 'year' : 'years'} ago today`} style={{ gap: 4, width: 128 }}>
                <Photo path={p.path} style={{ width: 128, height: 96, borderRadius: CORNER }} label={p.caption ?? undefined} />
                <T variant="fine" color={c.ink}>
                  {ago} {ago === 1 ? 'year' : 'years'} ago
                </T>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    ) : null;

  if (failed && !all.length) return <ChatLoadFailed onRetry={onRetry} title="Couldn’t load your photos" body="Check the internet connection, then try again." />;

  return (
    <>
      <SectionList
        sections={sections}
        keyExtractor={(row) => row.key}
        stickySectionHeadersEnabled
        initialNumToRender={8}
        windowSize={7}
        onLayout={(e) => setMeasured(e.nativeEvent.layout.width)}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: tabBarInset + space.xl }}
        ListHeaderComponent={
          <View>
            {filters}
            {moreFilters}
            {dayStrip}
            {!loaded ? <GridSkeleton size={size} /> : null}
          </View>
        }
        ListEmptyComponent={loaded ? <Empty>{all.length ? 'No photos match. Tap a filter again to take it off.' : 'No photos here yet. Photos from memories, your photo of the day and your chat all collect here.'}</Empty> : undefined}
        renderSectionHeader={({ section }) => (
          // Sticks to the top while you scroll its month, so you always know where you are.
          <View style={{ backgroundColor: alpha(c.page, 0.94), paddingVertical: space.sm, marginBottom: 2 }}>
            <T variant="strong" muted>
              {section.title}
            </T>
          </View>
        )}
        renderItem={({ item: row }) => (
          <View style={{ flexDirection: 'row', gap: GAP, marginBottom: GAP }}>
            {row.items.map(({ photo, index }) => (
              <Tile
                key={photo.key}
                photo={photo}
                size={size}
                fresh={newHearts.has(photo.key)}
                picked={chosen ? chosen.has(photo.key) : undefined}
                tileRef={(v) => {
                  if (v) tiles.current.set(photo.key, v);
                  else tiles.current.delete(photo.key);
                }}
                onTap={() => tap(photo, index)}
                onHold={() => hold(photo, index)}
              />
            ))}
          </View>
        )}
      />
      {chosen ? (
        <View style={{ position: 'absolute', left: space.lg, right: space.lg, bottom: tabBarInset + space.sm, alignItems: 'center' }}>
          <Row gap={space.sm} style={{ backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: c.line, paddingVertical: 8, paddingLeft: space.lg, paddingRight: 8, boxShadow: '0 6px 20px rgba(0,0,0,0.25)', maxWidth: 480, width: '100%' }}>
            <T variant="small" style={{ flex: 1, fontWeight: '700' }} accessibilityLiveRegion="polite">
              {working || (picks.length ? `${picks.length} chosen` : 'Tap the photos you want')}
            </T>
            <BarButton icon="heart" label="Heart" disabled={!canLove.length || !!working} onPress={heartAll} />
            <BarButton icon="download" label="Save" disabled={!picks.length || !!working} onPress={saveAll} />
          </Row>
        </View>
      ) : null}
      <MessageMenu anchor={open && menu ? menu.anchor : null} preview={menu?.preview ?? null} onClose={close}>
        {m && menu ? (
          <>
            <T variant="fine" numberOfLines={2} style={{ paddingHorizontal: space.xs }}>
              {m.note}
            </T>
            <MenuRow
              icon="photo"
              label="Open"
              onPress={() => {
                close();
                onOpen(menu.index);
              }}
            />
            {canHeart ? (
              <MenuRow
                icon={m.hearted ? 'heartOutline' : 'heart'}
                label={m.hearted ? 'Take the heart off' : m.source === 'daily' ? `Love ${partnerName}’s photo` : 'Give it a heart'}
                onPress={() => {
                  close();
                  onHeart(m);
                }}
              />
            ) : null}
            <MenuRow
              icon="check"
              label="Select more"
              onPress={() => {
                close();
                setChosen(new Set([m.key]));
              }}
            />
            {m.source === 'chat' ? (
              <MenuRow
                icon="chat"
                label="Show in chat"
                onPress={() => {
                  close();
                  onShowInChat(m);
                }}
              />
            ) : null}
            {m.source === 'memory' ? (
              <MenuRow
                icon="sparkles"
                label="Open the memory"
                onPress={() => {
                  close();
                  onOpenMemory(m);
                }}
              />
            ) : null}
            {m.source === 'memory' && m.mine ? (
              <MenuRow
                icon="edit"
                label="Edit the memory"
                onPress={() => {
                  close();
                  onEditMemory(m);
                }}
              />
            ) : null}
            {m.source === 'memory' && m.mine ? (
              <View style={{ borderTopWidth: 1, borderTopColor: c.line, paddingTop: space.xs }}>
                <HoldToConfirm
                  label="Hold to delete the memory"
                  doneLabel="Keep holding…"
                  onDone={() => {
                    close();
                    onDelete(m);
                  }}
                />
              </View>
            ) : null}
          </>
        ) : null}
      </MessageMenu>
    </>
  );
}

