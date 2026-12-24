import { useMemo, useRef, useEffect, useState, type ReactElement } from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';

import { Photo } from '@/components/photo';
import { Chip, Empty, Glyph, Row, T } from '@/components/ui';
import { parseISODate, shortDate, today } from '@/lib/dates';
import { useDesk } from '@/lib/desk';
import { specialDays, type SpecialDay } from '@/lib/special-days';
import { alpha, cardShadow, radius, space, tabBarInset, useColors, usePartnerColor } from '@/lib/theme';
import type { Memory, Milestone } from '@/lib/types';

export type TimelineFilter = 'all' | 'mine' | 'theirs' | 'moments';

type Item =
  | { kind: 'year'; key: string; day: string; year: number; count: number }
  | { kind: 'month'; key: string; day: string; label: string }
  | { kind: 'memory'; key: string; day: string; memory: Memory }
  | { kind: 'moment'; key: string; day: string; moment: SpecialDay };

type Props = {
  memories: Memory[];
  milestones: Milestone[];
  userId: string;
  partnerName: string;
  togetherSince: string | null | undefined;
  myBirthday: string | null | undefined;
  partnerBirthday: string | null | undefined;
  loaded: boolean;
  commentCount: (id: string) => number;
  /** A memory to bring into view, after "Open the memory" in the photos. */
  focusId: string | null;
  onOpen: (m: Memory) => void;
  onMoment: (m: SpecialDay) => void;
  header?: ReactElement;
};

/** Everything that happened, newest first: memories, with anniversaries, birthdays and your story's moments between them. */
function itemsOf(p: Props, filter: TimelineFilter): Item[] {
  const memories = p.memories.filter((m) => (filter === 'mine' ? m.created_by === p.userId : filter === 'theirs' ? m.created_by !== p.userId : filter !== 'moments'));
  const moments: SpecialDay[] = [];
  if (filter === 'all' || filter === 'moments') {
    // From your first day (or your first memory) up to today. Every hundredth day would be too many, so only the big ones.
    const days = [p.togetherSince, ...p.memories.map((m) => m.happened_on), ...p.milestones.map((m) => m.happened_on)].filter((d): d is string => !!d).sort();
    if (days.length) {
      const who = { togetherSince: p.togetherSince, myBirthday: p.myBirthday, partnerBirthday: p.partnerBirthday, partnerName: p.partnerName };
      for (const s of specialDays(parseISODate(days[0]), today(), who)) {
        if (s.kind === 'anniversary' || s.kind === 'birthday') moments.push(s);
        else if (s.kind === 'milestone' && /^(100|[\d,]*(500|000)) /.test(s.title)) moments.push(s);
      }
      if (p.togetherSince) moments.push({ day: p.togetherSince, kind: 'story', emoji: '💞', title: 'The day it all began' });
      const now = today();
      for (const m of p.milestones) if (parseISODate(m.happened_on) <= now) moments.push({ day: m.happened_on, kind: 'story', emoji: m.emoji || '⭐', title: m.title, note: m.note ?? undefined, link: '/our-story' });
    }
  }
  const all: Item[] = [
    ...memories.map((memory) => ({ kind: 'memory' as const, key: memory.id, day: memory.happened_on, memory })),
    ...moments.map((moment, i) => ({ kind: 'moment' as const, key: `${moment.kind}-${moment.day}-${i}`, day: moment.day, moment })),
  ].sort((a, b) => b.day.localeCompare(a.day));
  const perYear = new Map<number, number>();
  for (const i of all) if (i.kind === 'memory') perYear.set(+i.day.slice(0, 4), (perYear.get(+i.day.slice(0, 4)) ?? 0) + 1);
  const out: Item[] = [];
  let month = '';
  let year = 0;
  for (const i of all) {
    const y = +i.day.slice(0, 4);
    if (y !== year) {
      year = y;
      month = '';
      out.push({ kind: 'year', key: `y${y}`, day: i.day, year: y, count: perYear.get(y) ?? 0 });
    }
    if (i.day.slice(0, 7) !== month) {
      month = i.day.slice(0, 7);
      out.push({ kind: 'month', key: month, day: i.day, label: parseISODate(i.day).toLocaleDateString('en-GB', { month: 'long' }) });
    }
    out.push(i);
  }
  return out;
}

const FILTERS: { key: TimelineFilter; label: (partner: string) => string }[] = [
  { key: 'all', label: () => 'Everything' },
  { key: 'mine', label: () => 'Added by you' },
  { key: 'theirs', label: (p) => `Added by ${p}` },
  { key: 'moments', label: () => 'Milestones' },
];

/** The line down the left, with the day on it. */
function Rail({ day, color, big, children }: { day: string; color: string; big?: string; children: ReactElement }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: space.md }}>
      <View style={{ width: 38, alignItems: 'center' }}>
        <View style={{ position: 'absolute', top: 0, bottom: -space.md, width: 2, backgroundColor: c.line }} />
        <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: big ? alpha(color, 0.25) : c.surface, borderWidth: 2, borderColor: color, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          {/* The surface underneath hides the line behind a see-through circle. */}
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: c.surface, zIndex: -1 }} />
          {big ? <T style={{ fontSize: 17, lineHeight: 22 }}>{big}</T> : <T variant="small" style={{ fontWeight: '800' }}>{+day.slice(8)}</T>}
        </View>
      </View>
      <View style={{ flex: 1, paddingBottom: space.md }}>{children}</View>
    </View>
  );
}

export function MemoryTimeline(props: Props) {
  const { memories, userId, partnerName, loaded, commentCount, focusId, onOpen, onMoment, header } = props;
  const c = useColors();
  const partnerColor = usePartnerColor();
  const { wide } = useDesk();
  const [filter, setFilter] = useState<TimelineFilter>('all');
  const list = useRef<FlatList<Item>>(null);
  // Opening one memory shows everything, so it can always be found.
  const [seenFocus, setSeenFocus] = useState<string | null>(null);
  if (focusId !== seenFocus) {
    setSeenFocus(focusId);
    if (focusId) setFilter('all');
  }
  const items = useMemo(
    () => itemsOf(props, filter),
    // Only what the items are made from; the rest of the props are handlers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [props.memories, props.milestones, props.userId, props.togetherSince, props.myBirthday, props.partnerBirthday, props.partnerName, filter],
  );

  useEffect(() => {
    if (!focusId) return;
    const index = items.findIndex((i) => i.key === focusId);
    if (index < 0) return;
    const t = setTimeout(() => list.current?.scrollToIndex({ index, viewPosition: 0.2, animated: true }), 250);
    return () => clearTimeout(t);
  }, [focusId, items]);

  return (
    <FlatList
      ref={list}
      data={items}
      keyExtractor={(i) => i.key}
      onScrollToIndexFailed={({ index, averageItemLength }) => {
        // Rows haven't been measured that far down yet: jump near it, then try again.
        list.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
        setTimeout(() => list.current?.scrollToIndex({ index, viewPosition: 0.2, animated: true }), 120);
      }}
      contentContainerStyle={{ padding: space.lg, paddingTop: space.xs, paddingBottom: tabBarInset + space.xl, ...(wide && { width: '100%', maxWidth: 860, alignSelf: 'center' }) }}
      ListHeaderComponent={
        <View style={{ gap: space.md, paddingBottom: space.sm }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
            {FILTERS.map((f) => (
              <Chip key={f.key} label={f.label(partnerName)} selected={filter === f.key} onPress={() => setFilter(f.key)} />
            ))}
          </ScrollView>
          {filter === 'all' ? header : null}
        </View>
      }
      ListEmptyComponent={
        !loaded ? undefined : (
          <Empty>
            {!memories.length && filter !== 'moments'
              ? 'No memories yet. Tap + to save your first one together.'
              : filter === 'moments'
                ? 'No milestones yet. Add your firsts in Our story and they show up here.'
                : filter === 'theirs'
                  ? `${partnerName} hasn’t added a memory yet.`
                  : 'You haven’t added a memory yet. Tap + to save one.'}
          </Empty>
        )
      }
      renderItem={({ item: i }) => {
        if (i.kind === 'year')
          return (
            <Row gap={space.md} style={{ marginTop: space.sm, marginBottom: space.sm }}>
              <T variant="title">{i.year}</T>
              <View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
              {i.count ? (
                <T variant="small" muted>
                  {i.count} {i.count === 1 ? 'memory' : 'memories'}
                </T>
              ) : null}
            </Row>
          );
        if (i.kind === 'month')
          return (
            <T variant="strong" accent style={{ marginBottom: space.sm, marginLeft: 38 + space.md }}>
              {i.label}
            </T>
          );
        if (i.kind === 'moment') {
          const color = i.moment.kind === 'birthday' ? '#F2BE4B' : partnerColor;
          return (
            <Rail day={i.day} color={color} big={i.moment.emoji}>
              <Pressable
                onPress={() => onMoment(i.moment)}
                accessibilityRole="button"
                style={({ pressed }) => ({ minHeight: 38, justifyContent: 'center', paddingHorizontal: space.md, paddingVertical: 7, borderRadius: radius.md, backgroundColor: alpha(color, 0.13), opacity: pressed ? 0.8 : 1 })}>
                <T variant="strong">{i.moment.title}</T>
                <T variant="fine" numberOfLines={2}>
                  {[shortDate(i.day), i.moment.note].filter(Boolean).join(' · ')}
                </T>
              </Pressable>
            </Rail>
          );
        }
        const m = i.memory;
        const mine = m.created_by === userId;
        const loves = m.memory_loves?.length ?? 0;
        const notes = commentCount(m.id);
        return (
          <Rail day={i.day} color={mine ? c.accent : partnerColor}>
            <Pressable
              onPress={() => onOpen(m)}
              accessibilityRole="button"
              accessibilityLabel={`${m.caption}. ${shortDate(m.happened_on)}. Added by ${mine ? 'you' : partnerName}`}
              accessibilityHint="Opens the memory"
              style={({ pressed }) => ({
                flexDirection: wide ? 'row' : 'column',
                backgroundColor: c.surface,
                borderRadius: radius.lg,
                borderWidth: focusId === m.id ? 2 : 1,
                borderColor: focusId === m.id ? c.accent : c.line,
                overflow: 'hidden',
                boxShadow: cardShadow(c),
                transform: [{ scale: pressed ? 0.985 : 1 }],
              })}>
              {m.photo_path ? <Photo path={m.photo_path} style={wide ? { width: 240, aspectRatio: 4 / 3 } : { width: '100%', aspectRatio: 16 / 10 }} label={m.caption} /> : null}
              <View style={{ padding: space.md, gap: 4, ...(wide && { flex: 1, justifyContent: 'center', padding: space.lg }) }}>
                <T numberOfLines={3} style={{ fontWeight: '600' }}>
                  {m.caption}
                </T>
                <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
                  <T variant="fine" style={{ flexGrow: 1 }}>
                    {[m.place, mine ? 'by you' : `by ${partnerName}`].filter(Boolean).join(' · ')}
                  </T>
                  {m.chat?.length ? <Glyph name="chat" color={c.muted} size={14} /> : null}
                  {notes ? (
                    <Row gap={3}>
                      <Glyph name="edit" color={c.muted} size={13} />
                      <T variant="fine">{notes}</T>
                    </Row>
                  ) : null}
                  {loves ? (
                    <Row gap={3}>
                      <Glyph name="heart" color={partnerColor} size={13} />
                      <T variant="fine">{loves}</T>
                    </Row>
                  ) : null}
                </Row>
              </View>
            </Pressable>
          </Rail>
        );
      }}
    />
  );
}
