import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Animated, Pressable, ScrollView, SectionList, useWindowDimensions, View } from 'react-native';

import { buzz, ChatLoadFailed, HoldToConfirm, LiquidHeart, MessageMenu, type Anchor } from '@/components/chat-feel';
import { useReducedMotion } from '@/components/hero';
import { Photo } from '@/components/photo';
import type { ViewerPhoto } from '@/components/photo-viewer';
import { Chip, Empty, Glyph, T } from '@/components/ui';
import { parseISODate } from '@/lib/dates';
import { useDesk } from '@/lib/desk';
import { rightClick } from '@/lib/device';
import { alpha, space, tabBarInset, useColors } from '@/lib/theme';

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

const SOURCES: { key: AlbumSource | 'all'; label: string }[] = [
  { key: 'all', label: 'Everything' },
  { key: 'memory', label: 'Memories' },
  { key: 'daily', label: 'Photo of the day' },
  { key: 'chat', label: 'Chat' },
];

const GAP = 3;

/** The time now, for telling a double tap from two single ones. Only called from tap handlers. */
const clock = () => Date.now();

const monthOf = (iso: string) => parseISODate(iso).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

/** A tile you can see is being pressed: it sinks a little, like a real button. */
function Tile({
  photo,
  size,
  fresh,
  tileRef,
  onTap,
  onHold,
}: {
  photo: AlbumPhoto;
  size: number;
  fresh: boolean;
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
      accessibilityHint="Opens it. Tap twice quickly for a heart, hold for more.">
      <Animated.View ref={tileRef} collapsable={false} style={{ width: size, height: size, transform: [{ scale: press }] }}>
        <Photo path={photo.path} style={{ flex: 1, borderRadius: 6 }} label={photo.caption ?? undefined} />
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
          <View key={i} style={{ width: size, height: size, borderRadius: 6, backgroundColor: c.surface2 }} />
        ))}
      </View>
    </Animated.View>
  );
}

function MenuRow({ icon, label, onPress }: { icon: 'photo' | 'heart' | 'heartOutline' | 'chat' | 'sparkles' | 'edit'; label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 12, opacity: pressed ? 0.6 : 1 })}>
      <Glyph name={icon} color={c.ink} />
      <T variant="strong">{label}</T>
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
}: {
  /** The photos shown, newest first. */
  photos: AlbumPhoto[];
  /** Every photo, for the counts on the filters. */
  all: AlbumPhoto[];
  source: AlbumSource | 'all';
  onSource: (s: AlbumSource | 'all') => void;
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

  /** One tap opens a photo; two quick taps give it a heart. */
  function tap(photo: AlbumPhoto, index: number) {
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
    const node = tiles.current.get(photo.key);
    const lit = (
      <View style={{ margin: -3, padding: 3, borderRadius: 9, backgroundColor: c.surface }}>
        <Photo path={photo.path} style={{ width: size, height: size, borderRadius: 6 }} />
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
            {!loaded ? <GridSkeleton size={size} /> : null}
          </View>
        }
        ListEmptyComponent={loaded ? <Empty>No photos here yet. Photos from memories, your photo of the day and your chat all collect here.</Empty> : undefined}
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

