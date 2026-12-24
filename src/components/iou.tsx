import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Switch, View } from 'react-native';

import { CritterArt } from '@/components/animal-art';
import { Card, Chip, Row, T } from '@/components/ui';
import { animalEmoji } from '@/content/animals';
import { Alert } from '@/lib/alert';
import { switchKnob } from '@/lib/device';
import { daysLeft, guiltLevel, IOU_KINDS, kindInfo, setIou, setIouKinds, useIous, type IouKind, type Ious, type Slip } from '@/lib/iou';
import { useCouple } from '@/lib/session';
import { friendlyError } from '@/lib/supabase';
import { radius, space, useColors } from '@/lib/theme';

const PAPER = ['#FFF3B0', '#FFD6E0', '#CDEBFF', '#D7F5D0', '#EBDDFF'];

/** A glass jar with a folded paper slip inside for every daily someone owes. */
export function IouJar({ slips, size = 64 }: { slips: Slip[]; size?: number }) {
  const c = useColors();
  const w = size;
  const h = size * 1.15;
  const slipW = Math.max(12, size * 0.28);
  const slipH = slipW * 0.62;
  const perRow = Math.max(2, Math.floor((w - 10) / (slipW * 0.82)));
  const shown = slips.slice(0, perRow * Math.floor((h * 0.8) / (slipH * 0.85)));
  const big = size >= 96;
  return (
    <View style={{ width: w, height: h + 10, alignItems: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {/* Lid */}
      <View style={{ width: w * 0.66, height: 9, borderRadius: 4, backgroundColor: c.accent2 }} />
      <View style={{ width: w * 0.58, height: 5, backgroundColor: c.line }} />
      {/* Glass */}
      <View
        style={{
          width: w,
          height: h - 4,
          borderWidth: 2,
          borderColor: c.line,
          borderTopLeftRadius: radius.sm,
          borderTopRightRadius: radius.sm,
          borderBottomLeftRadius: radius.lg,
          borderBottomRightRadius: radius.lg,
          backgroundColor: c.surface,
          overflow: 'hidden',
          flexDirection: 'row',
          flexWrap: 'wrap-reverse',
          alignContent: 'flex-start',
          justifyContent: 'center',
          padding: 4,
        }}>
        {shown.map((s, i) => (
          <View
            key={`${s.day}:${s.kind}`}
            style={{
              width: slipW,
              height: slipH,
              margin: -slipW * 0.04,
              borderRadius: 3,
              backgroundColor: s.forfeit ? '#E7E7E7' : PAPER[i % PAPER.length],
              borderWidth: 1,
              borderColor: 'rgba(0,0,0,0.08)',
              alignItems: 'center',
              justifyContent: 'center',
              transform: [{ rotate: `${((i * 37) % 50) - 25}deg` }],
            }}>
            {big ? <T style={{ fontSize: slipH * 0.55, lineHeight: slipH * 0.8 }}>{kindInfo(s.kind).emoji}</T> : null}
          </View>
        ))}
        {/* Shine */}
        <View style={{ position: 'absolute', left: 6, top: 8, width: 4, height: h * 0.45, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.55)' }} />
      </View>
    </View>
  );
}

/** "3 dailies", "1 daily". */
export const dailies = (n: number) => `${n} ${n === 1 ? 'daily' : 'dailies'}`;

/** The soonest a slip in the list runs out, for "2 days left". */
function soonest(slips: Slip[]): number | null {
  if (!slips.length) return null;
  return Math.min(...slips.map((s) => daysLeft(s.day)));
}

/** On Home, under Today: who owes what. Only while one of you owes something. */
export function IouHomeCard({ ious, partnerName, myAnimal, partnerAnimal }: { ious: Ious; partnerName: string; myAnimal?: string | null; partnerAnimal?: string | null }) {
  const c = useColors();
  if (!ious.active) return null;
  const mine = ious.me?.owed ?? [];
  const theirs = ious.partner?.owed ?? [];
  if (!mine.length && !theirs.length) return null;
  const left = soonest(mine);
  const theirFree = theirs.filter((s) => !s.forfeit).length;
  return (
    <Card onPress={() => router.push('/iou')} accessibilityLabel={`IOU jar. You owe ${dailies(mine.length)}. ${partnerName} owes ${dailies(theirs.length)}.`}>
      <Row gap={space.md}>
        <IouJar slips={[...mine, ...theirs]} size={52} />
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="eyebrow">🫣 IOU jar</T>
          {mine.length ? (
            <>
              <T variant="strong">You owe {dailies(mine.length)}</T>
              <T variant="small" muted>
                {left === 1 ? 'The oldest runs out today. Tap to pay back.' : `Pay back within ${left} days. Tap to catch up.`}
              </T>
            </>
          ) : (
            <T variant="strong">You&apos;re all square 🫶</T>
          )}
          {theirs.length ? (
            <T variant="small" color={c.accent} style={{ fontWeight: '700' }}>
              {animalEmoji(partnerAnimal) ?? '🐦'} {partnerName} owes you {dailies(theirs.length)}
              {theirFree >= 3 ? ' · pick a forfeit?' : ''}
            </T>
          ) : null}
        </View>
        {mine.length ? <CritterArt animal={myAnimal} size={34} fallback="🐦" /> : null}
      </Row>
    </Card>
  );
}

/** The chat's IOU strip, loading the jars itself each time the chat shows. */
export function ChatIou() {
  const ctx = useCouple();
  const { ious, reload } = useIous(ctx?.couple.id);
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );
  if (!ctx) return null;
  return <IouChatStrip ious={ious} partnerName={ctx.partner.name} myAnimal={ctx.profile.animal} partnerAnimal={ctx.partner.animal} />;
}

/** A slim strip at the top of the chat while one of you owes dailies. */
export function IouChatStrip({ ious, partnerName, myAnimal, partnerAnimal }: { ious: Ious; partnerName: string; myAnimal?: string | null; partnerAnimal?: string | null }) {
  const c = useColors();
  if (!ious.active) return null;
  const mine = ious.me?.owed.length ?? 0;
  const theirs = ious.partner?.owed.length ?? 0;
  if (!mine && !theirs) return null;
  const sign = (n: number) => ['', '🫣', '😬', '🙈'][guiltLevel(n)];
  const text = mine
    ? `${animalEmoji(myAnimal) ?? '🐦'}${sign(mine)} You owe ${dailies(mine)}${theirs ? ` · ${partnerName} owes ${theirs}` : ''}`
    : `${animalEmoji(partnerAnimal) ?? '🐦'}${sign(theirs)} ${partnerName} owes you ${dailies(theirs)}`;
  return (
    <Pressable
      onPress={() => router.push('/iou')}
      accessibilityRole="button"
      accessibilityLabel={`${text}. Open the IOU jar`}
      style={({ pressed }) => ({
        alignSelf: 'center',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        marginVertical: 4,
        paddingVertical: 4,
        paddingHorizontal: space.md,
        borderRadius: radius.pill,
        backgroundColor: c.accentSoft,
        opacity: pressed ? 0.7 : 1,
      })}>
      <T variant="fine" color={c.ink} style={{ fontWeight: '700' }} numberOfLines={1}>
        {text}
      </T>
      <T variant="fine" color={c.accent} style={{ fontWeight: '700' }}>
        {mine ? 'Pay back' : 'See jar'}
      </T>
    </Pressable>
  );
}

/** Settings: your IOU switch, whether your partner's is on, and which dailies count. */
export function IouSettings() {
  const c = useColors();
  const ctx = useCouple();
  const { ious, loaded, reload } = useIous(ctx?.couple.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );
  if (!ctx) return null;
  const name = ctx.partner.name;

  async function run(job: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await job();
      await reload();
    } catch (e) {
      setError(friendlyError(e));
    }
    setBusy(false);
  }

  function toggle(on: boolean) {
    if (on) return run(() => setIou(true));
    Alert.alert('Switch IOUs off?', `Both jars empty, and nobody owes anything until you both switch them on again.`, [
      { text: 'Keep them', style: 'cancel' },
      { text: 'Switch off', style: 'destructive', onPress: () => run(() => setIou(false)) },
    ]);
  }

  function flip(kind: IouKind) {
    const has = ious.kinds.includes(kind);
    const next = has ? ious.kinds.filter((k) => k !== kind) : [...ious.kinds, kind];
    if (!next.length) return setError('Keep at least one daily.');
    run(() => setIouKinds(next));
  }

  return (
    <>
      <T variant="small" muted>
        Miss a daily and it becomes an IOU slip in your jar, with a guilty-looking animal, until you do it late. You each get 2 free passes a month, and {name} can
        forgive you with a kiss or, at 3 slips, pick a forfeit. It only starts when you&apos;ve both switched it on.
      </T>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <T variant="strong">IOUs for me</T>
          <T variant="small" muted>
            {!loaded ? 'Checking…' : ious.active ? `On for you both since ${new Date(`${ious.since}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : ious.me_on ? `Waiting for ${name} to switch on` : ious.partner_on ? `${name} has switched on. Your turn?` : `Off for you both`}
          </T>
        </View>
        <Switch value={ious.me_on} onValueChange={toggle} disabled={busy || !loaded} trackColor={{ true: c.accent, false: c.line }} thumbColor={c.surface} {...switchKnob(c.surface)} />
      </Row>
      {ious.me_on || ious.partner_on ? (
        <>
          <T variant="small" muted>
            What counts, for you both:
          </T>
          <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
            {IOU_KINDS.map((k) => (
              <Chip key={k.kind} label={`${k.emoji} ${k.label}`} selected={ious.kinds.includes(k.kind)} onPress={() => flip(k.kind)} disabled={busy} />
            ))}
          </Row>
        </>
      ) : null}
      {error ? (
        <T variant="small" color={c.danger}>
          {error}
        </T>
      ) : null}
    </>
  );
}
