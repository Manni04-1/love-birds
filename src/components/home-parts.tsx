import { router } from 'expo-router';
import { useContext, useState } from 'react';
import { Animated, Pressable, Switch, View } from 'react-native';

import { HeartBurst } from '@/components/daily';
import { HeartShape, usePulse, useReducedMotion } from '@/components/hero';
import type { HomeSafeState } from '@/components/home-safe';
import { Photo } from '@/components/photo';
import { PlanIconView } from '@/components/plan-icon';
import { Button, Card, Glyph, HoldContext, Row, Sheet, T } from '@/components/ui';
import { heartbeat, type Mood } from '@/lib/daily';
import { dayLabel, parseISODate, shortDate, timeLabel, toISODate, today } from '@/lib/dates';
import { switchKnob } from '@/lib/device';
import { canDismiss, inDays, SECTIONS, type HomeLayout, type HomeSection, type LookBack, type Waiting } from '@/lib/home';
import { iconFor } from '@/lib/plan-icons';
import { dayOf, isRepeat, rangeLabel, repeatLabel, type Occurrence } from '@/lib/plans';
import type { SpecialDay } from '@/lib/special-days';
import { friendlyError } from '@/lib/supabase';
import { radius, space, useColors } from '@/lib/theme';

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

/* Us, right now: moods, thinking of you, home safe ---------------------- */

function MoodHalf({ who, mood, onPress }: { who: string; mood: Mood | null; onPress?: () => void }) {
  const c = useColors();
  const hold = useContext(HoldContext);
  const body = (
    <Row gap={space.sm}>
      {mood || !onPress ? (
        <T style={{ fontSize: 26, lineHeight: 32 }}>{mood?.emoji ?? '🤍'}</T>
      ) : (
        <View style={{ width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Glyph name="plus" color={c.accent} size={16} />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <T variant="fine" numberOfLines={1}>
          {who}
        </T>
        <T variant="small" numberOfLines={1} muted={!mood} style={{ fontWeight: '700' }}>
          {mood ? mood.word || 'Feeling it' : onPress ? 'How are you?' : 'Not shared yet'}
        </T>
      </View>
    </Row>
  );
  const style = { flex: 1, padding: space.sm, borderRadius: radius.md, backgroundColor: c.surface2 } as const;
  if (!onPress) return <View style={style}>{body}</View>;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={hold}
      delayLongPress={hold ? 450 : undefined}
      accessibilityRole="button"
      accessibilityLabel={mood ? `You feel ${mood.word ?? mood.emoji}. Tap to change.` : 'Share how you feel today'}
      style={({ pressed }) => [style, pressed && { opacity: 0.8 }]}>
      {body}
    </Pressable>
  );
}

function Action({ emoji, label, onPress, busy, strong, children }: { emoji: string; label: string; onPress: () => void; busy?: boolean; strong?: boolean; children?: React.ReactNode }) {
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
        flex: strong ? 1.3 : 1,
        minHeight: 64,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
        paddingVertical: space.sm,
        paddingHorizontal: 4,
        borderRadius: radius.md,
        backgroundColor: strong ? c.accent2 : c.surface2,
        opacity: busy ? 0.6 : 1,
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}>
      {children ?? <T style={{ fontSize: 22, lineHeight: 28 }}>{emoji}</T>}
      <T variant="fine" numberOfLines={1} color={strong ? c.onAccent2 : c.ink} style={{ fontWeight: '700' }}>
        {label}
      </T>
    </Pressable>
  );
}

/** Both moods, Thinking of you, and Home safe, in one small card. */
export function UsStrip({
  partnerName,
  myMood,
  theirMood,
  onPickMood,
  nudges,
  hs,
}: {
  partnerName: string;
  myMood: Mood | null;
  theirMood: Mood | null;
  onPickMood: () => void;
  nudges: { mine: number; theirs: number; send: () => Promise<void> };
  hs: HomeSafeState;
}) {
  const c = useColors();
  const reduced = useReducedMotion();
  const beat = usePulse(1300, 0, reduced);
  const scale = beat.interpolate({ inputRange: [0, 1], outputRange: [1, 1.18] });
  const [burst, setBurst] = useState(0);
  const [note, setNote] = useState('');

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

  const lines = [
    note || hs.note || hs.error,
    !note && !hs.note && !hs.error && nudges.theirs ? `💭 ${partnerName} thought of you ${times(nudges.theirs)} today` : '',
    !note && !hs.note && !hs.error && !nudges.theirs && nudges.mine ? `💭 You've thought of ${partnerName} ${times(nudges.mine)} today` : '',
    !hs.note && !hs.error && hs.status ? `🏠 ${hs.status}` : '',
  ].filter(Boolean);

  return (
    <Card style={{ gap: space.sm, padding: space.md }}>
      <Row gap={space.sm} style={{ alignItems: 'stretch' }}>
        <MoodHalf who="You feel" mood={myMood} onPress={onPickMood} />
        <MoodHalf who={`${partnerName} feels`} mood={theirMood} />
      </Row>
      <Row gap={space.sm} style={{ alignItems: 'stretch' }}>
        <Action emoji="💓" label="Thinking of you" onPress={nudge} strong>
          <Animated.View style={{ transform: [{ scale }], height: 28, justifyContent: 'center' }}>
            <HeartShape size={22} color={c.onAccent2} />
          </Animated.View>
        </Action>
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

export function WaitingCard({ items, onOpen, onDismiss }: { items: Waiting[]; onOpen: (w: Waiting) => void; onDismiss: (w: Waiting) => void }) {
  const c = useColors();
  if (!items.length) return null;
  return (
    <Card tone="soft" style={{ gap: space.sm }}>
      <T variant="eyebrow">✨ Something&apos;s waiting for you</T>
      {items.slice(0, 4).map((w) => (
        <Row key={w.key} gap={space.sm}>
          <Pressable
            onPress={() => onOpen(w)}
            accessibilityRole="button"
            accessibilityLabel={`${w.title}. ${w.sub}`}
            style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 4, opacity: pressed ? 0.7 : 1 })}>
            <T style={{ fontSize: 26, lineHeight: 32 }}>{w.emoji}</T>
            <View style={{ flex: 1 }}>
              <T variant="strong" numberOfLines={2}>
                {w.title}
              </T>
              <T variant="small" muted numberOfLines={1}>
                {w.sub}
              </T>
            </View>
            <Glyph name="next" color={c.muted} size={18} />
          </Pressable>
          {canDismiss(w) && (
            <Pressable onPress={() => onDismiss(w)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Put away: ${w.title}`} style={({ pressed }) => ({ padding: 4, opacity: pressed ? 0.5 : 1 })}>
              <Glyph name="close" color={c.muted} size={16} />
            </Pressable>
          )}
        </Row>
      ))}
      {items.length > 4 ? (
        <T variant="fine" style={{ textAlign: 'center' }}>
          And {items.length - 4} more
        </T>
      ) : null}
    </Card>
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

function countdown(o: Occurrence): string {
  const n = Math.round((parseISODate(o.start).getTime() - today().getTime()) / 86400000);
  if (n < 0) return 'On now';
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  return `In ${n} days`;
}

function DateBox({ iso, small }: { iso: string; small?: boolean }) {
  const c = useColors();
  const d = parseISODate(iso < toISODate(today()) ? toISODate(today()) : iso);
  const size = small ? 46 : 62;
  return (
    <View style={{ width: size, height: size, borderRadius: radius.sm, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
      <T variant="title" style={{ fontSize: small ? 18 : 24, color: c.accent, lineHeight: small ? 22 : 28 }}>
        {d.getDate()}
      </T>
      <T variant="eyebrow" style={small ? { fontSize: 10 } : undefined}>
        {d.toLocaleDateString('en-GB', { month: 'short' })}
      </T>
    </View>
  );
}

const openDay = (o: Occurrence) => router.push({ pathname: '/calendar', params: { day: o.start < toISODate(today()) ? toISODate(today()) : o.start } });

/** "Tomorrow · 8:00 PM", or for a trip "Sat 21 Nov to Mon 23 Nov", or "Day 2 of 3 · …" once it's begun. */
function whenLabel(o: Occurrence): string {
  if (o.end === o.start) return `${dayLabel(o.start)} · ${timeLabel(o.plan.time)}`;
  const now = toISODate(today());
  if (o.start < now) return `${dayOf(o, now)} · ${rangeLabel(o)}`;
  return o.plan.time ? `${rangeLabel(o)} · ${timeLabel(o.plan.time)}` : rangeLabel(o);
}

/** The next special day, then the next three plans. */
export function ComingUp({ plans, special }: { plans: Occurrence[]; special: SpecialDay | null }) {
  const c = useColors();
  const [first, ...rest] = plans;
  return (
    <View style={{ gap: space.sm }}>
      {special && (
        <Card
          tone="soft"
          onPress={() => router.push(special.link ? (special.link as never) : { pathname: '/calendar', params: { day: special.day } })}
          accessibilityLabel={`${special.title}, ${inDays(special.day)}`}
          style={{ paddingVertical: space.md }}>
          <Row gap={space.md}>
            <T style={{ fontSize: 28, lineHeight: 34 }}>{special.emoji}</T>
            <View style={{ flex: 1 }}>
              <T variant="strong" numberOfLines={1}>
                {special.title}
              </T>
              <T variant="small" muted>
                {shortDate(special.day)} · {inDays(special.day)}
              </T>
            </View>
            <View style={{ alignItems: 'center', minWidth: 48 }}>
              <T variant="title" style={{ fontSize: 22, lineHeight: 26, color: c.accent }}>
                {Math.max(0, Math.round((parseISODate(special.day).getTime() - today().getTime()) / 86400000))}
              </T>
              <T variant="fine">days</T>
            </View>
          </Row>
        </Card>
      )}
      {first ? (
        <Card onPress={() => openDay(first)} accessibilityLabel={`Next up: ${first.plan.title}, ${countdown(first)}`}>
          <Row gap={space.lg}>
            <DateBox iso={first.start} />
            <View style={{ flex: 1, gap: 2 }}>
              <T variant="eyebrow">{countdown(first)}</T>
              <Row gap={6} style={{ alignItems: 'flex-start' }}>
                <PlanIconView icon={iconFor(first.plan)} size={21} />
                <T variant="strong" style={{ flex: 1 }}>
                  {first.plan.title}
                </T>
              </Row>
              <T variant="small" muted>
                {whenLabel(first)}
              </T>
              {isRepeat(first.plan.repeats) && (
                <T variant="small" muted>
                  🔁 {repeatLabel(first.plan)}
                </T>
              )}
            </View>
          </Row>
          {rest.map((o) => (
            <Pressable
              key={`${o.plan.id}:${o.start}`}
              onPress={() => openDay(o)}
              accessibilityRole="button"
              accessibilityLabel={`${o.plan.title}, ${countdown(o)}`}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingTop: space.sm, marginTop: space.sm, borderTopWidth: 1, borderTopColor: c.line, opacity: pressed ? 0.7 : 1 })}>
              <DateBox iso={o.start} small />
              <View style={{ flex: 1 }}>
                <Row gap={6}>
                  <PlanIconView icon={iconFor(o.plan)} size={17} />
                  <T variant="small" numberOfLines={1} style={{ flex: 1, fontWeight: '700' }}>
                    {o.plan.title}
                  </T>
                </Row>
                <T variant="fine" numberOfLines={1}>
                  {countdown(o)} · {whenLabel(o)}
                </T>
              </View>
            </Pressable>
          ))}
        </Card>
      ) : (
        <Card onPress={() => router.push('/new-plan')}>
          <T variant="eyebrow">Next up</T>
          <T variant="strong">Nothing planned yet</T>
          <T variant="small" muted>
            Tap to plan something, or swipe some date ideas in Together.
          </T>
        </Card>
      )}
    </View>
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
