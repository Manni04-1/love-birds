import { router } from 'expo-router';
import { useContext, useState, type ReactNode } from 'react';
import { Animated, Pressable, Switch, View } from 'react-native';

import { AnimalPortrait } from '@/components/animal-art';
import { HeartBurst } from '@/components/daily';
import { Envelope } from '@/components/envelope';
import { HeartShape, usePulse, useReducedMotion } from '@/components/hero';
import type { HomeSafeState } from '@/components/home-safe';
import { Photo } from '@/components/photo';
import { PlanIconView } from '@/components/plan-icon';
import { Button, Card, Glyph, HoldContext, Row, Sheet, T, type GlyphName } from '@/components/ui';
import { moodTint, QUICK_MOODS } from '@/content/moods';
import { heartbeat, type Mood } from '@/lib/daily';
import { parseISODate, shortDate, timeLabel, toISODate, today } from '@/lib/dates';
import { switchKnob } from '@/lib/device';
import { ago, canDismiss, inDays, SECTIONS, type HomeLayout, type HomeSection, type LookBack, type Waiting } from '@/lib/home';
import { iconFor } from '@/lib/plan-icons';
import { dayOf, isRepeat, rangeLabel, repeatLabel, type Occurrence } from '@/lib/plans';
import type { SpecialDay } from '@/lib/special-days';
import { friendlyError } from '@/lib/supabase';
import { alpha, cardShadow, mix, radius, space, useColors, type Colors } from '@/lib/theme';

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/* Us, right now: moods, thinking of you, surprises, home safe ------------- */

/** One of you, in your mood's colour: your animal, how you feel, and when you said so. */
function MoodPanel({ who, name, animal, partner, mood, now, onPress, label }: { who: string; name: string; animal: string | null | undefined; partner?: boolean; mood: Mood | null; now: number; onPress: () => void; label: string }) {
  const c = useColors();
  const hold = useContext(HoldContext);
  const tint = moodTint(mood?.emoji) ?? (partner ? c.accent2 : c.accent);
  return (
    <Pressable
      onPress={onPress}
      onLongPress={hold}
      delayLongPress={hold ? 450 : undefined}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flex: 1,
        gap: space.sm,
        padding: space.md,
        borderRadius: radius.md,
        backgroundColor: mood ? alpha(tint, 0.13) : c.surface2,
        borderWidth: 1.5,
        borderColor: mood ? alpha(tint, 0.5) : 'transparent',
        opacity: pressed ? 0.8 : 1,
      })}>
      <Row gap={space.sm}>
        <AnimalPortrait name={name} animal={animal} partner={partner} size={38} />
        <T variant="small" numberOfLines={1} style={{ flex: 1, fontWeight: '700' }}>
          {who}
        </T>
        <T style={{ fontSize: 28, lineHeight: 36 }}>{mood?.emoji ?? (partner ? '💭' : '🤍')}</T>
      </Row>
      <View>
        <T variant="strong" numberOfLines={1} muted={!mood}>
          {mood ? mood.word || 'Feeling it' : partner ? 'Not shared yet' : 'How are you?'}
        </T>
        <Row gap={6}>
          {mood && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: tint }} />}
          <T variant="fine" numberOfLines={1} style={{ flex: 1 }}>
            {mood ? ago(mood.updated_at, now) : partner ? 'Nothing yet today' : 'Pick one below'}
          </T>
        </Row>
      </View>
    </Pressable>
  );
}

function Action({ emoji, label, onPress, busy, strong, children }: { emoji: string; label: string; onPress: () => void; busy?: boolean; strong?: boolean; children?: ReactNode }) {
  const c = useColors();
  const hold = useContext(HoldContext);
  return (
    <Pressable
      onPress={busy ? undefined : onPress}
      onLongPress={hold}
      delayLongPress={hold ? 450 : undefined}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 48,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingHorizontal: space.sm,
        borderRadius: radius.md,
        backgroundColor: strong ? c.accent2 : c.surface2,
        opacity: busy ? 0.6 : 1,
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}>
      {children ?? <T style={{ fontSize: 18, lineHeight: 24 }}>{emoji}</T>}
      <T variant="small" numberOfLines={1} color={strong ? c.onAccent2 : c.ink} style={{ flexShrink: 1, fontWeight: '700' }}>
        {label}
      </T>
    </Pressable>
  );
}

type Person = { name: string; animal: string | null | undefined };

/** Both moods, Thinking of you, a little surprise, and Home safe, in one card. */
export function UsStrip({
  me,
  partner,
  myMood,
  theirMood,
  now,
  onPickMood,
  onQuickMood,
  onOpenPartner,
  onSurprise,
  nudges,
  hs,
}: {
  me: Person;
  partner: Person;
  myMood: Mood | null;
  theirMood: Mood | null;
  now: number;
  onPickMood: () => void;
  onQuickMood: (emoji: string, word: string) => Promise<void>;
  onOpenPartner: () => void;
  onSurprise: () => void;
  nudges: { mine: number; theirs: number; send: () => Promise<void> };
  hs: HomeSafeState;
}) {
  const c = useColors();
  const reduced = useReducedMotion();
  const beat = usePulse(1300, 0, reduced);
  const scale = beat.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] });
  const [burst, setBurst] = useState(0);
  const [note, setNote] = useState('');
  const [picking, setPicking] = useState<string | null>(null);
  const partnerName = partner.name;

  async function nudge() {
    heartbeat();
    setBurst((b) => b + 1);
    setNote('');
    try {
      await nudges.send();
      setNote(`Sent. ${partnerName}'s phone just buzzed 💓`);
    } catch (e) {
      setNote(friendlyError(e));
    }
  }

  async function quick(emoji: string, word: string) {
    if (picking) return;
    setPicking(emoji);
    setNote('');
    try {
      await onQuickMood(emoji, word);
    } catch (e) {
      setNote(friendlyError(e));
    }
    setPicking(null);
  }

  const lines = [
    note || hs.note || hs.error,
    !note && !hs.note && !hs.error && nudges.theirs ? `💭 ${partnerName} thought of you ${times(nudges.theirs)} today` : '',
    !note && !hs.note && !hs.error && !nudges.theirs && nudges.mine ? `💭 You've thought of ${partnerName} ${times(nudges.mine)} today` : '',
    !hs.note && !hs.error && hs.status ? `🏠 ${hs.status}` : '',
  ].filter(Boolean);

  return (
    <Card style={{ gap: space.sm, padding: space.md }}>
      <Row gap={space.sm} style={{ alignItems: 'stretch' }}>
        <MoodPanel who="You" {...me} mood={myMood} now={now} onPress={onPickMood} label={myMood ? `You feel ${myMood.word ?? myMood.emoji}. Tap to change.` : 'Share how you feel today'} />
        <MoodPanel
          who={partnerName}
          {...partner}
          partner
          mood={theirMood}
          now={now}
          onPress={onOpenPartner}
          label={`${theirMood ? `${partnerName} feels ${theirMood.word ?? theirMood.emoji}` : `${partnerName} hasn't shared a mood yet`}. Open ${partnerName}'s profile`}
        />
      </Row>
      {!myMood && (
        <Row gap={6}>
          {QUICK_MOODS.map((m) => (
            <Pressable
              key={m.emoji}
              onPress={() => quick(m.emoji, m.word)}
              accessibilityRole="button"
              accessibilityLabel={`I feel: ${m.word}`}
              style={({ pressed }) => ({
                flex: 1,
                height: 44,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: radius.sm,
                backgroundColor: alpha(m.tint, 0.16),
                opacity: picking && picking !== m.emoji ? 0.45 : 1,
                transform: [{ scale: pressed || picking === m.emoji ? 1.12 : 1 }],
              })}>
              <T style={{ fontSize: 24, lineHeight: 32 }}>{m.emoji}</T>
            </Pressable>
          ))}
          <Pressable
            onPress={onPickMood}
            accessibilityRole="button"
            accessibilityLabel="More moods"
            style={({ pressed }) => ({ flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.accent, opacity: pressed ? 0.7 : 1 })}>
            <T variant="fine" accent style={{ fontWeight: '700' }}>
              More
            </T>
          </Pressable>
        </Row>
      )}
      <Row gap={space.sm}>
        <Action emoji="💓" label="Thinking of you" onPress={nudge} strong>
          <Animated.View style={{ transform: [{ scale }] }}>
            <HeartShape size={18} color={c.onAccent2} />
          </Animated.View>
        </Action>
        <Action emoji="🎁" label="Surprise" onPress={onSurprise} />
      </Row>
      <Row gap={space.sm}>
        <Action emoji="🏠" label="I'm home" onPress={() => hs.send('safe')} busy={hs.busy === 'safe'} />
        <Action emoji="🙋" label="Home yet?" onPress={() => hs.send('ask')} busy={hs.busy === 'ask'} />
      </Row>
      {lines.map((l) => (
        <T key={l} variant="small" muted numberOfLines={2}>
          {l}
        </T>
      ))}
      <HeartBurst burst={burst} color={c.accent} />
    </Card>
  );
}

/* Our little world: the other four places ------------------------------- */

export type WorldItem = { key: string; icon: GlyphName; title: string; sub: string; count?: number; photo?: string | null; onPress: () => void };

/** A way into each part of the app, with what's new there. */
export function LittleWorld({ items }: { items: WorldItem[] }) {
  const c = useColors();
  const hold = useContext(HoldContext);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {items.map((x) => (
        <Pressable
          key={x.key}
          onPress={x.onPress}
          onLongPress={hold}
          delayLongPress={hold ? 450 : undefined}
          accessibilityRole="button"
          accessibilityLabel={`${x.title}. ${x.sub}`}
          style={({ pressed }) => ({
            flexBasis: '45%',
            flexGrow: 1,
            gap: 2,
            padding: space.md,
            borderRadius: radius.lg,
            backgroundColor: c.surface,
            borderWidth: 1,
            borderColor: x.count ? c.accent : c.line,
            boxShadow: cardShadow(c),
            opacity: pressed ? 0.85 : 1,
            transform: [{ scale: pressed ? 0.98 : 1 }],
          })}>
          <Row style={{ justifyContent: 'space-between', height: 40, marginBottom: 4 }}>
            <View style={{ width: 40, height: 40, borderRadius: radius.sm, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Glyph name={x.icon} color={c.accent} size={22} />
            </View>
            {x.photo ? <Photo path={x.photo} style={{ width: 40, height: 40, borderRadius: radius.sm }} /> : null}
            {x.count ? (
              <View style={{ position: x.photo ? 'absolute' : 'relative', right: x.photo ? -6 : 0, top: x.photo ? -6 : 0, minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
                <T variant="fine" color={c.onAccent} style={{ fontWeight: '800' }}>
                  {x.count > 99 ? '99+' : x.count}
                </T>
              </View>
            ) : null}
          </Row>
          <T variant="strong" numberOfLines={1}>
            {x.title}
          </T>
          <T variant="fine" numberOfLines={1}>
            {x.sub}
          </T>
        </Pressable>
      ))}
    </View>
  );
}

/* Today: what you've done, as small ticks ------------------------------- */

export type DoneItem = { key: string; emoji: string; title: string; status: string; fresh?: boolean; onPress: () => void };

/** The things you've done today, folded into ticks. A dot means there's something new of your partner's to see. */
export function DoneTicks({ items }: { items: DoneItem[] }) {
  const c = useColors();
  const hold = useContext(HoldContext);
  if (!items.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {items.map((x) => (
        <Pressable
          key={x.key}
          onPress={x.onPress}
          onLongPress={hold}
          delayLongPress={hold ? 450 : undefined}
          accessibilityRole="button"
          accessibilityLabel={`${x.title}, done. ${x.status}`}
          style={({ pressed }) => ({
            flexGrow: 1,
            flexBasis: '45%',
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.sm,
            paddingVertical: 10,
            paddingHorizontal: space.md,
            borderRadius: radius.md,
            backgroundColor: c.surface,
            borderWidth: 1,
            borderColor: x.fresh ? c.accent : c.line,
            opacity: pressed ? 0.8 : 1,
          })}>
          <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Glyph name="check" color={c.onAccent} size={14} />
          </View>
          <View style={{ flex: 1 }}>
            <T variant="small" numberOfLines={1} style={{ fontWeight: '700' }}>
              {x.emoji} {x.title}
            </T>
            <T variant="fine" numberOfLines={1} color={x.fresh ? c.accent : c.muted}>
              {x.status}
            </T>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

/* Something's waiting for you ------------------------------------------- */

/** The picture on a waiting card: an envelope still sealed, or what it is. */
function WaitingArt({ item }: { item: Waiting }) {
  const c = useColors();
  if (item.look === 'letter' || item.look === 'coupon')
    return (
      <View style={{ height: 66, justifyContent: 'center' }}>
        <Envelope width={96} sealed />
        {item.look === 'coupon' && <T style={{ position: 'absolute', left: 74, top: -4, fontSize: 26, lineHeight: 34 }}>🎟️</T>}
      </View>
    );
  return (
    <View style={{ width: 66, height: 66, borderRadius: radius.md, backgroundColor: c.surface2, alignItems: 'center', justifyContent: 'center' }}>
      <T style={{ fontSize: 34, lineHeight: 44 }}>{item.emoji}</T>
    </View>
  );
}

export function WaitingCard({ items, onOpen, onDismiss }: { items: Waiting[]; onOpen: (w: Waiting) => void; onDismiss: (w: Waiting) => void }) {
  const c = useColors();
  const hold = useContext(HoldContext);
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  const shown = all ? items : items.slice(0, 4);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {shown.map((w) => (
        <View key={w.key} style={{ flexBasis: '45%', flexGrow: 1 }}>
          <Pressable
            onPress={() => onOpen(w)}
            onLongPress={hold}
            delayLongPress={hold ? 450 : undefined}
            accessibilityRole="button"
            accessibilityLabel={`${w.title}. ${w.sub}. ${w.status}`}
            style={({ pressed }) => ({
              flexGrow: 1,
              gap: 4,
              padding: space.md,
              borderRadius: radius.lg,
              backgroundColor: w.look === 'letter' ? c.accentSoft : w.look === 'coupon' ? mix(c.surface, c.accent2, 0.2) : c.surface,
              borderWidth: 1,
              borderColor: w.look === 'plain' ? c.line : 'transparent',
              boxShadow: cardShadow(c),
              opacity: pressed ? 0.85 : 1,
              transform: [{ scale: pressed ? 0.98 : 1 }],
            })}>
            <WaitingArt item={w} />
            <T variant="strong" numberOfLines={2} style={{ marginTop: 4 }}>
              {w.title}
            </T>
            <T variant="small" muted numberOfLines={2}>
              {w.sub}
            </T>
            <View style={{ flexGrow: 1 }} />
            <View style={{ alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: c.accent }}>
              <T variant="fine" color={c.onAccent} style={{ fontWeight: '700' }}>
                {w.status}
              </T>
            </View>
          </Pressable>
          {canDismiss(w) && (
            <Pressable
              onPress={() => onDismiss(w)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Put away: ${w.title}`}
              style={({ pressed }) => ({ position: 'absolute', top: 6, right: 6, padding: 6, opacity: pressed ? 0.5 : 1 })}>
              <Glyph name="close" color={c.muted} size={16} />
            </Pressable>
          )}
        </View>
      ))}
      {items.length > 4 && (
        <Pressable onPress={() => setAll((v) => !v)} accessibilityRole="button" style={({ pressed }) => ({ width: '100%', alignItems: 'center', padding: space.sm, opacity: pressed ? 0.6 : 1 })}>
          <T variant="small" accent style={{ fontWeight: '700' }}>
            {all ? 'Show fewer' : `See all ${items.length}`}
          </T>
        </Pressable>
      )}
    </View>
  );
}

/* On this day ----------------------------------------------------------- */

export function LookBackCard({ item }: { item: LookBack }) {
  return (
    <Card onPress={() => router.push(item.kind === 'memory' ? '/memories' : '/photo-of-the-day')} accessibilityLabel={`${item.label}: ${item.caption}`}>
      <Row gap={space.lg}>
        {item.path ? (
          <Photo path={item.path} style={{ width: 76, height: 76, borderRadius: radius.sm }} />
        ) : (
          <View style={{ width: 76, height: 76, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' }}>
            <T style={{ fontSize: 36, lineHeight: 42 }}>🕰️</T>
          </View>
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="eyebrow">🕰️ {item.label}</T>
          <T variant="strong" numberOfLines={2}>
            {item.caption}
          </T>
          <T variant="small" muted numberOfLines={1}>
            {shortDate(item.day)}
            {item.memory?.place ? ` · ${item.memory.place}` : item.kind === 'photo' ? ' · Photo of the day' : ''}
          </T>
        </View>
      </Row>
    </Card>
  );
}

/* Coming up ------------------------------------------------------------- */

const daysTo = (iso: string) => Math.round((parseISODate(iso).getTime() - today().getTime()) / 86400000);

type Kind = 'birthday' | 'anniversary' | 'trip' | 'special' | 'plan';

const KIND_LABEL: Record<Kind, string> = { birthday: 'Birthday', anniversary: 'Anniversary', trip: 'Trip', special: 'Special day', plan: 'Plan' };

/** What sort of plan it is, from its name, its icon and how long it lasts. */
function planKind(o: Occurrence): Kind {
  const { title, emoji } = o.plan;
  if (/\b(birthday|bday)\b/i.test(title) || emoji === '🎂') return 'birthday';
  if (/\banniversary\b/i.test(title)) return 'anniversary';
  if (o.end !== o.start || /\b(trip|safari|holiday|flight|getaway|road ?trip)\b/i.test(title)) return 'trip';
  return 'plan';
}

const specialKind = (d: SpecialDay): Kind => (d.kind === 'birthday' ? 'birthday' : d.kind === 'anniversary' ? 'anniversary' : 'special');

/** Each sort has its own colour, so a birthday never looks like a dentist's appointment. */
function kindTint(kind: Kind, c: Colors): string {
  return kind === 'birthday' ? c.accent2 : kind === 'trip' ? c.accent3 : kind === 'plan' ? c.muted : c.accent;
}

const openDay = (o: Occurrence) => router.push({ pathname: '/calendar', params: { day: o.start < toISODate(today()) ? toISODate(today()) : o.start } });

/** "8:00 PM", or for a trip "Sat 21 Nov to Mon 23 Nov", or "Day 2 of 3" once it's begun. The date itself is beside it. */
function whenLabel(o: Occurrence): string {
  if (o.end === o.start) return [parseISODate(o.start).toLocaleDateString('en-GB', { weekday: 'long' }), o.plan.time && timeLabel(o.plan.time)].filter(Boolean).join(', ');
  const now = toISODate(today());
  if (o.start < now) return `${dayOf(o, now)}, ${rangeLabel(o)}`;
  return o.plan.time ? `${rangeLabel(o)}, ${timeLabel(o.plan.time)}` : rangeLabel(o);
}

type Coming = { key: string; day: string; kind: Kind; icon: ReactNode; title: string; sub: string; onPress: () => void };

function ComingRow({ item, first }: { item: Coming; first: boolean }) {
  const c = useColors();
  const hold = useContext(HoldContext);
  const now = toISODate(today());
  const d = parseISODate(item.day < now ? now : item.day);
  const n = daysTo(item.day);
  const tint = kindTint(item.kind, c);
  const ink = mix(tint, c.ink, 0.3);
  const count = n < 0 ? 'On now' : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `${n} days`;
  return (
    <Pressable
      onPress={item.onPress}
      onLongPress={hold}
      delayLongPress={hold ? 450 : undefined}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${KIND_LABEL[item.kind]}, ${n < 0 ? 'on now' : inDays(item.day)}. ${item.sub}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, borderTopWidth: first ? 0 : 1, borderTopColor: c.line, opacity: pressed ? 0.7 : 1 })}>
      <View style={{ width: 54, height: 60, borderRadius: radius.sm, backgroundColor: alpha(tint, 0.2), alignItems: 'center', justifyContent: 'center' }}>
        <T variant="title" color={ink} style={{ fontSize: 26, lineHeight: 31 }}>
          {d.getDate()}
        </T>
        <T variant="fine" color={ink} style={{ fontWeight: '700' }}>
          {d.toLocaleDateString('en-GB', { month: 'short' })}
        </T>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Row gap={6}>
          {item.icon}
          <T variant="strong" numberOfLines={2} style={{ flex: 1 }}>
            {item.title}
          </T>
        </Row>
        <T variant="small" muted numberOfLines={1}>
          {item.sub}
        </T>
      </View>
      <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: n <= 1 ? tint : alpha(tint, 0.16) }}>
        <T variant="fine" color={n <= 1 ? c.page : ink} style={{ fontWeight: '800' }}>
          {count}
        </T>
      </View>
    </Pressable>
  );
}

/** The next special day and the next three plans, soonest first. */
export function ComingUp({ plans, special }: { plans: Occurrence[]; special: SpecialDay | null }) {
  const items: Coming[] = plans.map((o) => ({
    key: `${o.plan.id}:${o.start}`,
    day: o.start,
    kind: planKind(o),
    icon: <PlanIconView icon={iconFor(o.plan)} size={20} />,
    title: o.plan.title,
    sub: `${whenLabel(o)}${isRepeat(o.plan.repeats) ? ` 🔁 ${repeatLabel(o.plan)}` : ''}`,
    onPress: () => openDay(o),
  }));
  if (special)
    items.push({
      key: `special:${special.day}`,
      day: special.day,
      kind: specialKind(special),
      icon: <T style={{ fontSize: 18, lineHeight: 24 }}>{special.emoji}</T>,
      title: special.title,
      sub: KIND_LABEL[specialKind(special)],
      onPress: () => router.push(special.link ? (special.link as never) : { pathname: '/calendar', params: { day: special.day } }),
    });
  items.sort((a, b) => a.day.localeCompare(b.day));
  if (!items.length)
    return (
      <Card onPress={() => router.push('/new-plan')}>
        <T variant="strong">Nothing planned yet</T>
        <T variant="small" muted>
          Tap to plan something, or swipe some date ideas in Together.
        </T>
      </Card>
    );
  return (
    <Card style={{ paddingVertical: 4, gap: 0 }}>
      {items.map((x, i) => (
        <ComingRow key={x.key} item={x} first={i === 0} />
      ))}
    </Card>
  );
}

/* Arrange Home ---------------------------------------------------------- */

export function ArrangeSheet({
  open,
  onClose,
  layout,
  onMove,
  onToggle,
  onReset,
}: {
  open: boolean;
  onClose: () => void;
  layout: HomeLayout;
  onMove: (k: HomeSection, by: -1 | 1) => void;
  onToggle: (k: HomeSection) => void;
  onReset: () => void;
}) {
  const c = useColors();
  return (
    <Sheet open={open} onClose={onClose}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="heading">Arrange Home</T>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10}>
          <Glyph name="close" color={c.muted} />
        </Pressable>
      </Row>
      <T variant="small" muted>
        Move cards up or down, or switch off the ones you don&apos;t need. Only changes this phone.
      </T>
      <View style={{ gap: 6 }}>
        {layout.order.map((key, i) => {
          const s = SECTIONS.find((x) => x.key === key)!;
          const shown = !layout.hidden.includes(key);
          return (
            <Row key={key} gap={space.sm} style={{ backgroundColor: c.surface, borderRadius: radius.md, borderWidth: 1, borderColor: c.line, paddingVertical: 6, paddingHorizontal: space.sm }}>
              <T style={{ fontSize: 20, width: 28, textAlign: 'center', opacity: shown ? 1 : 0.4 }}>{s.emoji}</T>
              <T variant="small" numberOfLines={2} muted={!shown} style={{ flex: 1, fontWeight: '700' }}>
                {s.label}
              </T>
              <Pressable onPress={() => onMove(key, -1)} disabled={i === 0} hitSlop={4} accessibilityRole="button" accessibilityLabel={`Move ${s.label} up`} style={{ padding: 6, opacity: i === 0 ? 0.25 : 1 }}>
                <Glyph name="up" color={c.ink} size={20} />
              </Pressable>
              <Pressable
                onPress={() => onMove(key, 1)}
                disabled={i === layout.order.length - 1}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={`Move ${s.label} down`}
                style={{ padding: 6, opacity: i === layout.order.length - 1 ? 0.25 : 1 }}>
                <Glyph name="down" color={c.ink} size={20} />
              </Pressable>
              <Switch value={shown} onValueChange={() => onToggle(key)} trackColor={{ true: c.accent, false: c.line }} thumbColor="#FFFFFF" {...switchKnob('#FFFFFF')} accessibilityLabel={`Show ${s.label}`} />
            </Row>
          );
        })}
      </View>
      <Row gap={space.sm}>
        <Button title="Reset" variant="outline" onPress={onReset} style={{ flex: 1 }} />
        <Button title="Done" onPress={onClose} style={{ flex: 1 }} />
      </Row>
    </Sheet>
  );
}
