import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { ThemeBackdrop } from '@/components/backdrop';
import { FloatingHearts } from '@/components/floating-hearts';
import { BackHeader } from '@/components/game-ui';
import { HEART_PATH, useReducedMotion } from '@/components/hero';
import { Button, Card, Chip, Empty, ErrorText, Field, Glyph, Hand, Row, Sheet, T } from '@/components/ui';
import { Alert } from '@/lib/alert';
import { dayLabel, toISODate } from '@/lib/dates';
import { useCouple } from '@/lib/session';
import { friendlyError, supabase } from '@/lib/supabase';
import { alpha, radius, space, useColors } from '@/lib/theme';
import type { JarKind, JarNote } from '@/lib/types';

const KINDS: { key: JarKind; emoji: string; label: string; hint: string }[] = [
  { key: 'reason', emoji: '❤️', label: 'A reason I love you', hint: 'You always save me the last bite' },
  { key: 'compliment', emoji: '🌟', label: 'A compliment', hint: 'You looked amazing on Friday' },
  { key: 'memory', emoji: '📷', label: 'A memory', hint: 'The time we got lost and found that café' },
  { key: 'message', emoji: '💬', label: 'A little message', hint: 'You can do this. I am right behind you' },
];
const kindOf = (k: JarKind | null) => KINDS.find((x) => x.key === k) ?? KINDS[3];
/** "yesterday" or "Mon 21 Dec", for the middle of a sentence. */
const when = (iso: string) => dayLabel(toISODate(new Date(iso))).replace(/^(Today|Yesterday)$/, (w) => w.toLowerCase());

/** Where each folded heart rests in the jar, filling it from the bottom up. */
const PLACES = Array.from({ length: 24 }, (_, i) => {
  const row = Math.floor(i / 5);
  return { x: 38 + (i % 5) * 21 + (row % 2 ? 9 : 0) + ((i * 7) % 5), y: 150 - row * 19 - ((i * 5) % 6), turn: ((i * 47) % 70) - 35, shade: i % 3 };
});

/** A glass jar with a folded heart for every note still waiting inside. */
function Jar({ notes }: { notes: number }) {
  const c = useColors();
  const shades = [c.accent, c.accent2, c.accent3];
  return (
    <Svg width={210} height={236} viewBox="0 0 180 202">
      <Defs>
        <LinearGradient id="jar-glass" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={c.ink} stopOpacity={0.14} />
          <Stop offset="0.25" stopColor={c.ink} stopOpacity={0.04} />
          <Stop offset="1" stopColor={c.ink} stopOpacity={0.12} />
        </LinearGradient>
      </Defs>
      <Ellipse cx={90} cy={192} rx={66} ry={7} fill="#000" opacity={0.14} />
      <Path d="M40 38 H140 Q142 50 152 58 Q160 66 160 80 V168 Q160 190 138 190 H42 Q20 190 20 168 V80 Q20 66 28 58 Q38 50 40 38 Z" fill={c.surface} opacity={0.75} />
      {PLACES.slice(0, Math.min(notes, PLACES.length)).map((p, i) => (
        <G key={i} transform={`translate(${p.x - 13} ${p.y}) rotate(${p.turn} 13 13) scale(1.12)`}>
          <Path d={HEART_PATH} fill={shades[p.shade]} />
          <Path d="M12 5 L12 20" stroke="#000" strokeOpacity={0.13} strokeWidth={1} />
        </G>
      ))}
      <Path d="M40 38 H140 Q142 50 152 58 Q160 66 160 80 V168 Q160 190 138 190 H42 Q20 190 20 168 V80 Q20 66 28 58 Q38 50 40 38 Z" fill="url(#jar-glass)" stroke={c.muted} strokeOpacity={0.55} strokeWidth={2.5} />
      <Path d="M32 82 V150" stroke="#FFFFFF" strokeOpacity={0.5} strokeWidth={6} strokeLinecap="round" />
      <Rect x={34} y={14} width={112} height={26} rx={7} fill={c.accent} />
      <Path d="M36 23 H144 M36 31 H144" stroke="#000" strokeOpacity={0.14} strokeWidth={2} />
    </Svg>
  );
}

/** The note you've just pulled out, unfolding. */
function Unfolded({ note, from, open }: { note: JarNote; from: string; open: Animated.Value }) {
  const c = useColors();
  const k = kindOf(note.kind);
  return (
    <Animated.View
      style={{
        opacity: open,
        transform: [{ scaleY: open.interpolate({ inputRange: [0, 1], outputRange: [0.1, 1] }) }, { rotate: open.interpolate({ inputRange: [0, 1], outputRange: ['-7deg', '-1.2deg'] }) }],
        backgroundColor: '#FFF8E7',
        borderRadius: radius.sm,
        padding: space.xl,
        gap: space.sm,
        boxShadow: `0px 10px 26px ${alpha('#000000', 0.22)}`,
      }}>
      <T variant="small" color="#8A5A2B" style={{ fontWeight: '700' }}>
        {k.emoji} {k.label}
      </T>
      <Hand size={23} color="#3A2416" accessibilityLiveRegion="polite">
        {note.body}
      </Hand>
      <Hand size={17} color="#8A5A2B" style={{ textAlign: 'right' }}>
        {from}
      </Hand>
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: '50%', height: 1, backgroundColor: c.line, opacity: 0.6 }} />
    </Animated.View>
  );
}

/** The Love Jar: drop in little notes for each other, and pull one out whenever you need it. */
export default function LoveJar() {
  const c = useColors();
  const ctx = useCouple();
  const reduced = useReducedMotion();
  const coupleId = ctx?.couple.id;
  const userId = ctx?.userId;
  const [notes, setNotes] = useState<JarNote[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<'theirs' | 'mine'>('theirs');
  const [pulled, setPulled] = useState<JarNote | null>(null);
  const [writing, setWriting] = useState(false);
  const [kind, setKind] = useState<JarKind>('reason');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState<'pull' | 'drop' | null>(null);
  const [error, setError] = useState('');
  const [burst, setBurst] = useState(0);
  const [shake] = useState(() => new Animated.Value(0));
  const [unfold] = useState(() => new Animated.Value(0));

  const load = useCallback(async () => {
    const { data, error: err } = await supabase.rpc('get_jar');
    if (err) setError(friendlyError(err));
    else setNotes((data ?? []) as JarNote[]);
    setLoaded(true);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!ctx || !coupleId || !userId) return null;
  const { partner, profile } = ctx;
  const theirs = notes.filter((n) => n.from_user !== userId);
  const mine = notes.filter((n) => n.from_user === userId);
  const folded = theirs.filter((n) => !n.opened_at);
  const opened = theirs.filter((n) => n.opened_at).sort((a, b) => b.opened_at!.localeCompare(a.opened_at!));
  const inside = notes.filter((n) => !n.opened_at).length;
  const k = kindOf(kind);

  function rattle() {
    if (reduced) return;
    shake.setValue(0);
    Animated.timing(shake, { toValue: 1, duration: 520, easing: Easing.linear, useNativeDriver: true }).start();
  }

  async function pull() {
    if (busy) return;
    rattle();
    if (!folded.length) return;
    setBusy('pull');
    setError('');
    const { data, error: err } = await supabase.rpc('pull_jar_note');
    setBusy(null);
    if (err) return setError(friendlyError(err));
    const note = ((data ?? []) as JarNote[])[0];
    if (!note) return load();
    unfold.setValue(reduced ? 1 : 0);
    setPulled(note);
    setBurst((b) => b + 1);
    if (!reduced) Animated.spring(unfold, { toValue: 1, friction: 6, tension: 50, delay: 200, useNativeDriver: true }).start();
    load();
  }

  async function drop() {
    if (!body.trim()) return setError('Write your note first.');
    setBusy('drop');
    setError('');
    const { error: err } = await supabase.from('jar_notes').insert({ couple_id: coupleId, kind, body: body.trim() });
    setBusy(null);
    if (err) return setError(friendlyError(err));
    setBody('');
    setWriting(false);
    rattle();
    load();
  }

  function takeOut(note: JarNote) {
    Alert.alert('Take this note back out?', `${partner.name} hasn't read it yet, so they won't know what it said.`, [
      { text: 'Leave it in', style: 'cancel' },
      {
        text: 'Take it out',
        style: 'destructive',
        onPress: async () => {
          const { error: err } = await supabase.from('jar_notes').delete().eq('id', note.id);
          if (err) setError(friendlyError(err));
          load();
        },
      },
    ]);
  }

  const list = tab === 'theirs' ? opened : mine;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.page }}>
      <ThemeBackdrop />
      <BackHeader title="Our Love Jar" home="/together" />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: space.xxl }}>
        <View style={{ alignItems: 'center', gap: space.sm }}>
          <Pressable onPress={pull} accessibilityRole="button" accessibilityLabel={folded.length ? 'Pull a note out of the jar' : 'Shake the jar'}>
            <Animated.View style={{ transform: [{ rotate: shake.interpolate({ inputRange: [0, 0.2, 0.4, 0.6, 0.8, 1], outputRange: ['0deg', '-5deg', '5deg', '-4deg', '3deg', '0deg'] }) }] }}>
              <Jar notes={inside} />
            </Animated.View>
          </Pressable>
          <T variant="heading" style={{ textAlign: 'center' }}>
            {!loaded ? 'Opening the jar…' : folded.length ? `${folded.length} ${folded.length === 1 ? 'note' : 'notes'} waiting for you` : 'No notes for you right now'}
          </T>
          <T variant="small" muted style={{ textAlign: 'center', maxWidth: 340 }}>
            {folded.length ? 'Save them for a day you need one, or pull one out now.' : `Drop one in for ${partner.name}, and it stays folded until they pull it out.`}
          </T>
        </View>

        {pulled && <Unfolded note={pulled} from={partner.name} open={unfold} />}
        {!writing && <ErrorText>{error}</ErrorText>}

        <Row gap={space.sm}>
          {folded.length > 0 && <Button title={pulled ? 'Pull another' : 'Pull one out'} onPress={pull} loading={busy === 'pull'} style={{ flex: 1, paddingHorizontal: space.md }} />}
          <Button
            title="Drop one in"
            variant={folded.length ? 'outline' : 'primary'}
            onPress={() => {
              setError('');
              setWriting(true);
            }}
            icon={<Glyph name="plus" color={folded.length ? c.ink : c.onAccent} size={18} />}
            style={{ flex: 1, paddingHorizontal: space.md }}
          />
        </Row>

        <View style={{ gap: space.md }}>
          <Row gap={space.sm}>
            <Chip label={`Pulled out (${opened.length})`} selected={tab === 'theirs'} onPress={() => setTab('theirs')} />
            <Chip label={`From you (${mine.length})`} selected={tab === 'mine'} onPress={() => setTab('mine')} />
          </Row>
          {loaded && !list.length && <Empty>{tab === 'theirs' ? `Notes from ${partner.name} stay here once you've pulled them out.` : `You haven't dropped one in yet.`}</Empty>}
          {list.map((n) => (
            <Card key={n.id}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T variant="small" accent style={{ flex: 1, fontWeight: '700' }}>
                  {kindOf(n.kind).emoji} {kindOf(n.kind).label}
                </T>
                {tab === 'mine' && !n.opened_at && (
                  <Pressable onPress={() => takeOut(n)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Take this note back out" style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}>
                    <Glyph name="trash" color={c.muted} size={18} />
                  </Pressable>
                )}
              </Row>
              <T>{n.body}</T>
              <T variant="fine">{tab === 'theirs' ? `Pulled out ${when(n.opened_at!)}` : n.opened_at ? `${partner.name} read it ${when(n.opened_at)}` : `Dropped in ${when(n.created_at)}, still folded`}</T>
            </Card>
          ))}
        </View>
      </ScrollView>

      <Sheet open={writing} onClose={() => setWriting(false)}>
        <T variant="heading">A note for {partner.name}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {KINDS.map((x) => (
            <Chip key={x.key} label={`${x.emoji} ${x.label}`} selected={kind === x.key} onPress={() => setKind(x.key)} />
          ))}
        </View>
        <Field label={k.label} value={body} onChangeText={setBody} multiline maxLength={300} placeholder={k.hint} />
        <ErrorText>{error}</ErrorText>
        <Button title="Fold it and drop it in" onPress={drop} loading={busy === 'drop'} disabled={!body.trim()} />
        <T variant="fine" style={{ textAlign: 'center' }}>
          Signed {profile.name}. {partner.name} hears that there&apos;s a note, but not what it says.
        </T>
      </Sheet>
      <FloatingHearts burst={burst} />
    </SafeAreaView>
  );
}
