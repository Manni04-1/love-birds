import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';

import { Photo } from '@/components/photo';
import { Button, Empty, ErrorText, Row, Sheet, T } from '@/components/ui';
import { shortDate } from '@/lib/dates';
import { useDesk } from '@/lib/desk';
import { BADGES, placesOf, type Badge, type Stop } from '@/lib/memory-extras';
import { showMoment } from '@/lib/moments';
import { friendlyError } from '@/lib/supabase';
import { alpha, cardShadow, radius, space, tabBarInset, useColors, usePartnerColor } from '@/lib/theme';
import type { Memory } from '@/lib/types';

/** Counted from your places by themselves, so nobody has to give them. */
const COUNTS = [
  { at: 1, emoji: '📍', title: 'First pin on the map' },
  { at: 5, emoji: '🧭', title: '5 places explored' },
  { at: 10, emoji: '🗺️', title: '10 places explored' },
  { at: 25, emoji: '🏆', title: '25 places explored' },
];

const ROW = 118;
const PIN = 52;

/** Where stop number `i` sits: left to right on one row, right to left on the next, like a path winding down a page. */
function spot(i: number, cols: number, width: number) {
  const row = Math.floor(i / cols);
  const along = i % cols;
  const col = row % 2 ? cols - 1 - along : along;
  const step = width / cols;
  return { x: step * (col + 0.5), y: ROW * row + 44 + (col % 2 ? 12 : 0), row };
}

/** Your journey as a drawn trail: every place in the order you first went. It isn't a real map, so no place name ever leaves the app. */
function Trail({ stops, onPick }: { stops: Stop[]; onPick: (s: Stop) => void }) {
  const c = useColors();
  const pink = usePartnerColor();
  const { wide } = useDesk();
  const [width, setWidth] = useState(0);
  const cols = wide ? 6 : 3;
  const points = stops.map((_, i) => spot(i, cols, width));
  const height = ROW * Math.ceil(stops.length / cols) + 6;
  let path = '';
  points.forEach((p, i) => {
    const before = points[i - 1];
    if (!before) path = `M${p.x},${p.y}`;
    else if (before.row === p.row) {
      const mid = (before.x + p.x) / 2;
      path += ` C${mid},${before.y + 16} ${mid},${p.y - 16} ${p.x},${p.y}`;
    } else {
      // Round the bend at the end of a row.
      const out = before.x > width / 2 ? 34 : -34;
      path += ` C${before.x + out},${before.y + 38} ${p.x + out},${p.y - 38} ${p.x},${p.y}`;
    }
  });
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: alpha(c.accent, 0.1) }}>
      {width ? (
        <>
          <Svg width={width} height={height} style={{ position: 'absolute' }} pointerEvents="none">
            {/* A few hills and a river, so it feels like somewhere. */}
            {Array.from({ length: Math.ceil(height / 150) }, (_, i) => (
              <G key={i} opacity={0.5}>
                <Path d={`M${i % 2 ? width * 0.45 : -20},${i * 150 + 118} q${width * 0.16},-46 ${width * 0.32},0 q${width * 0.13},-30 ${width * 0.26},0`} stroke={alpha(c.accent, 0.35)} strokeWidth={2} fill={alpha(c.accent, 0.08)} />
                <Circle cx={i % 2 ? width * 0.08 : width * 0.93} cy={i * 150 + 96} r={8} fill={alpha(c.accent, 0.22)} />
                <Path d={`M${i % 2 ? width * 0.08 : width * 0.93},${i * 150 + 100} v13`} stroke={alpha(c.accent, 0.35)} strokeWidth={2.4} strokeLinecap="round" />
              </G>
            ))}
            <Path d={path} stroke={alpha(pink, 0.8)} strokeWidth={3} strokeDasharray="2 9" strokeLinecap="round" fill="none" />
          </Svg>
          {stops.map((s, i) => {
            const p = points[i];
            const photo = [...s.memories].reverse().find((m) => m.photo_path)?.photo_path;
            const newest = i === stops.length - 1;
            const w = width / cols - 6;
            return (
              <Pressable
                key={s.place}
                onPress={() => onPick(s)}
                accessibilityRole="button"
                accessibilityLabel={`Stop ${i + 1}: ${s.place}, first visited ${shortDate(s.first)}`}
                style={({ pressed }) => ({ position: 'absolute', left: p.x - w / 2, top: p.y - PIN / 2, width: w, alignItems: 'center', gap: 3, transform: [{ scale: pressed ? 0.95 : 1 }] })}>
                <View style={{ width: PIN, height: PIN, borderRadius: PIN / 2, borderWidth: 3, borderColor: newest ? pink : c.accent, backgroundColor: c.surface, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
                  {photo ? <Photo path={photo} style={{ width: PIN - 6, height: PIN - 6 }} /> : <T variant="strong">{i + 1}</T>}
                </View>
                {/* On its own little label, so the trail doesn't run through the name. */}
                <View style={{ maxWidth: w, paddingHorizontal: 6, borderRadius: 8, backgroundColor: alpha(c.surface, 0.9) }}>
                  <T variant="fine" numberOfLines={1} color={c.ink} style={{ fontWeight: '700', textAlign: 'center' }}>
                    {s.place}
                  </T>
                </View>
              </Pressable>
            );
          })}
        </>
      ) : null}
    </View>
  );
}

function BadgeTile({ emoji, title, note, earned, onPress }: { emoji: string; title: string; note: string; earned: boolean; onPress?: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={`${title}. ${note}`}
      style={({ pressed }) => ({
        width: 132,
        padding: space.md,
        gap: 5,
        alignItems: 'center',
        borderRadius: radius.lg,
        backgroundColor: earned ? c.accentSoft : c.surface,
        borderWidth: 1.5,
        borderStyle: earned ? 'solid' : 'dashed',
        borderColor: earned ? alpha(c.accent, 0.5) : c.line,
        opacity: pressed ? 0.8 : 1,
      })}>
      <T style={{ fontSize: 30, lineHeight: 38, opacity: earned ? 1 : 0.4 }}>{emoji}</T>
      <T variant="small" numberOfLines={2} style={{ fontWeight: '700', textAlign: 'center', minHeight: 38 }}>
        {title}
      </T>
      <T variant="fine" numberOfLines={1} color={earned ? c.accent : undefined}>
        {note}
      </T>
    </Pressable>
  );
}

/** Pick the memory that earned a first. The likely ones come first. */
function BadgeSheet({
  badge,
  memories,
  given,
  onGive,
  onTake,
  onOpen,
  onClose,
}: {
  badge: (typeof BADGES)[number];
  memories: Memory[];
  given: Memory | undefined;
  onGive: (memoryId: string) => Promise<void>;
  onTake: () => Promise<void>;
  onOpen: (m: Memory) => void;
  onClose: () => void;
}) {
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(!given);
  const sorted = useMemo(() => {
    const likely = (m: Memory) => badge.guess.test(`${m.place ?? ''} ${m.caption}`);
    // Firsts are usually early ones, so oldest first.
    const old = [...memories].sort((a, b) => a.happened_on.localeCompare(b.happened_on));
    return [...old.filter(likely), ...old.filter((m) => !likely(m) && m.place), ...old.filter((m) => !likely(m) && !m.place)];
  }, [memories, badge]);
  async function run(job: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await job();
      onClose();
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }
  return (
    <>
      <Row gap={space.md}>
        <T style={{ fontSize: 34, lineHeight: 42 }}>{badge.emoji}</T>
        <View style={{ flex: 1 }}>
          <T variant="heading">{badge.title}</T>
          <T variant="small" muted>
            {picking ? 'Which memory earned it?' : given ? shortDate(given.happened_on) : ''}
          </T>
        </View>
      </Row>
      {picking ? (
        <ScrollView style={{ maxHeight: 380, flexShrink: 1 }} contentContainerStyle={{ gap: space.sm }}>
          {!sorted.length ? <Empty>Save a memory first, then give it this badge.</Empty> : null}
          {sorted.map((m) => (
            <Pressable
              key={m.id}
              disabled={busy}
              onPress={() => run(() => onGive(m.id))}
              accessibilityRole="button"
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.sm, borderRadius: radius.md, backgroundColor: c.surface, opacity: busy || pressed ? 0.7 : 1 })}>
              {m.photo_path ? (
                <Photo path={m.photo_path} style={{ width: 48, height: 48, borderRadius: radius.sm }} />
              ) : (
                <View style={{ width: 48, height: 48, borderRadius: radius.sm, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
                  <T>📍</T>
                </View>
              )}
              <View style={{ flex: 1 }}>
                <T variant="small" numberOfLines={1} style={{ fontWeight: '700' }}>
                  {m.caption}
                </T>
                <T variant="fine" numberOfLines={1}>
                  {[m.place, shortDate(m.happened_on)].filter(Boolean).join(' · ')}
                </T>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      ) : given ? (
        <>
          <T>{given.caption}</T>
          <Button title="Open the memory" onPress={() => onOpen(given)} />
          <Row>
            <Button style={{ flex: 1 }} variant="outline" title="Choose another" onPress={() => setPicking(true)} />
            <Button style={{ flex: 1 }} variant="outline" title="Take it off" loading={busy} onPress={() => run(onTake)} />
          </Row>
        </>
      ) : null}
      <ErrorText>{error}</ErrorText>
    </>
  );
}

/** Memories > Places: where you've been together, as a travel journal. */
export function PlacesJournal({
  memories,
  loaded,
  badges,
  onOpen,
  onOpenPhoto,
}: {
  memories: Memory[];
  loaded: boolean;
  badges: { badges: Badge[]; ready: boolean; give: (badge: string, memoryId: string) => Promise<void>; take: (badge: string) => Promise<void> };
  onOpen: (m: Memory) => void;
  onOpenPhoto: (list: Memory[], m: Memory) => void;
}) {
  const c = useColors();
  const pink = usePartnerColor();
  const { wide } = useDesk();
  const window = useWindowDimensions();
  const stops = useMemo(() => placesOf(memories), [memories]);
  const loose = memories.filter((m) => !m.place?.trim());
  const visits = stops.reduce((n, s) => n + s.days.length, 0);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const cardTops = useRef(new Map<string, number>());
  const listTop = useRef(0);
  const [lit, setLit] = useState<string | null>(null);
  const [badge, setBadge] = useState<(typeof BADGES)[number] | null>(null);
  const memoryOf = (key: string) => memories.find((m) => m.id === badges.badges.find((b) => b.badge === key)?.memory_id);
  const firsts = badges.ready ? BADGES.map((b) => ({ ...b, given: memoryOf(b.key) })) : [];
  const next = COUNTS.find((k) => stops.length < k.at);

  if (loaded && !stops.length)
    return (
      <ScrollView contentContainerStyle={{ padding: space.lg }}>
        <Empty>Add a place when you save a memory, and your travel journal starts here.</Empty>
      </ScrollView>
    );

  return (
    <>
      <ScrollView ref={scroll} contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, paddingBottom: tabBarInset + space.xl, gap: space.lg }}>
        <View style={{ gap: space.md }}>
          <Row gap={space.md} style={{ alignItems: 'flex-end' }}>
            <T style={{ fontSize: 44, lineHeight: 50, fontWeight: '800' }} accent>
              {stops.length}
            </T>
            <View style={{ flex: 1, paddingBottom: 6 }}>
              <T variant="strong">{stops.length === 1 ? 'place explored together' : 'places explored together'}</T>
              <T variant="fine">
                {visits} {visits === 1 ? 'visit' : 'visits'}
                {next ? ` · ${next.at - stops.length} more for ${next.emoji}` : ''}
              </T>
            </View>
          </Row>
          <Trail
            stops={stops}
            onPick={(s) => {
              setLit(s.place);
              scroll.current?.scrollTo({ y: listTop.current + (cardTops.current.get(s.place) ?? 0) - space.md, animated: true });
            }}
          />
        </View>

        <View style={{ gap: space.sm }}>
          <T variant="heading">Badges</T>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space.lg }} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.lg }}>
            {[...firsts].sort((a, b) => +!!b.given - +!!a.given).map((b) => (
              <BadgeTile key={b.key} emoji={b.emoji} title={b.title} note={b.given ? shortDate(b.given.happened_on) : 'Tap to give it'} earned={!!b.given} onPress={() => setBadge(b)} />
            ))}
            {COUNTS.map((k) => (
              <BadgeTile key={k.at} emoji={k.emoji} title={k.title} note={stops.length >= k.at ? shortDate(stops[k.at - 1].first) : `${stops.length} of ${k.at}`} earned={stops.length >= k.at} />
            ))}
          </ScrollView>
        </View>

        <View
          onLayout={(e) => {
            listTop.current = e.nativeEvent.layout.y;
          }}
          style={{ gap: space.md, ...(wide && { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' }) }}>
          {/* The place you went to last comes first. */}
          {[...stops].sort((a, b) => b.last.localeCompare(a.last)).map((s) => {
            const photos = s.memories.filter((m) => m.photo_path);
            const number = stops.indexOf(s) + 1;
            return (
              <View
                key={s.place}
                onLayout={(e) => cardTops.current.set(s.place, e.nativeEvent.layout.y)}
                style={{
                  ...(wide && { width: `calc((100% - ${space.md}px) / 2)` as never }),
                  backgroundColor: c.surface,
                  borderColor: lit === s.place ? pink : c.line,
                  borderWidth: lit === s.place ? 2 : 1,
                  borderRadius: radius.lg,
                  padding: space.lg,
                  gap: space.md,
                  boxShadow: cardShadow(c),
                }}>
                <Row gap={space.md}>
                  <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                    <T variant="small" accent style={{ fontWeight: '800' }}>
                      {number}
                    </T>
                  </View>
                  <View style={{ flex: 1 }}>
                    <T variant="strong" numberOfLines={2}>
                      {s.place}
                    </T>
                    <T variant="fine">{s.days.length === 1 ? shortDate(s.first) : `${s.days.length} visits, first on ${shortDate(s.first)}`}</T>
                  </View>
                </Row>
                {photos.length ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
                    {photos.map((m) => (
                      <Pressable key={m.id} onPress={() => onOpenPhoto(photos, m)} accessibilityRole="imagebutton" accessibilityLabel={`Open photo: ${m.caption}`}>
                        <Photo path={m.photo_path!} style={{ width: photos.length === 1 && !wide ? window.width - space.lg * 4 - 2 : 132, height: photos.length === 1 && !wide ? 160 : 104, borderRadius: radius.md }} label={m.caption} />
                      </Pressable>
                    ))}
                  </ScrollView>
                ) : null}
                <View style={{ gap: 2 }}>
                  {[...s.memories].reverse().map((m) => (
                    <Pressable key={m.id} onPress={() => onOpen(m)} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', gap: space.md, paddingVertical: 7, opacity: pressed ? 0.6 : 1 })}>
                      <T variant="small" accent style={{ fontWeight: '700', width: 92 }}>
                        {shortDate(m.happened_on)}
                      </T>
                      <T variant="small" numberOfLines={2} style={{ flex: 1 }}>
                        {m.caption}
                      </T>
                    </Pressable>
                  ))}
                </View>
              </View>
            );
          })}
        </View>

        {loose.length ? (
          <View style={{ gap: space.sm }}>
            <T variant="heading">No place yet</T>
            <T variant="small" muted>
              Open one you added and tap Edit to say where it was.
            </T>
            {loose.slice(0, 8).map((m) => (
              <Pressable key={m.id} onPress={() => onOpen(m)} accessibilityRole="button" style={({ pressed }) => ({ paddingVertical: 8, opacity: pressed ? 0.6 : 1 })}>
                <T variant="small" numberOfLines={1}>
                  {shortDate(m.happened_on)} · {m.caption}
                </T>
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>
      <Sheet open={!!badge} onClose={() => setBadge(null)}>
        {badge ? (
          <BadgeSheet
            key={badge.key}
            badge={badge}
            memories={memories}
            given={memoryOf(badge.key)}
            onGive={async (id) => {
              await badges.give(badge.key, id);
              showMoment({ kind: 'milestone', text: `${badge.title}! ${badge.emoji}` });
            }}
            onTake={() => badges.take(badge.key)}
            onOpen={(m) => {
              setBadge(null);
              onOpen(m);
            }}
            onClose={() => setBadge(null)}
          />
        ) : null}
      </Sheet>
    </>
  );
}
