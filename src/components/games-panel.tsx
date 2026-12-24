import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { CritterArt } from '@/components/animal-art';
import { DeckArt, DECK_COLORS } from '@/components/deck-art';
import { Button, Card, Glyph, Row, T } from '@/components/ui';
import { LEVELS, QUIZ, TALK, unlockedLevels, WYR } from '@/content/games';
import { pageWidth, useDesk } from '@/lib/desk';
import { quizStats, sharedHeat, useGameAnswers, wyrStats } from '@/lib/games';
import { useRoom } from '@/lib/room';
import { useCouple } from '@/lib/session';
import { deckProgress } from '@/lib/talk-table';
import { alpha, cardShadow, radius, space, tabBarInset, useColors } from '@/lib/theme';
import type { GameAnswer } from '@/lib/types';

/** Where a game stands. `hot` means it's waiting on you, so it stands out. */
type Status = { label: string; hot?: boolean };

/** A bar for how far you are. */
function Bar({ value, total, color, label }: { value: number; total: number; color: string; label: string }) {
  const c = useColors();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: total, now: value }} style={{ height: 5, borderRadius: 3, backgroundColor: alpha(c.ink, 0.1), overflow: 'hidden' }}>
      <View style={{ width: `${total ? Math.max(value ? 3 : 0, (value / total) * 100) : 0}%`, height: 5, borderRadius: 3, backgroundColor: color }} />
    </View>
  );
}

function GameCard({ art, tint, title, status, stat, progress, onPress }: { art: ReactNode; tint: string; title: string; status: Status; stat: string; progress?: { value: number; total: number }; onPress: () => void }) {
  const c = useColors();
  const { wide } = useDesk();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${status.label}. ${stat}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: status.hot ? tint : c.line,
        backgroundColor: c.surface,
        overflow: 'hidden',
        boxShadow: cardShadow(c),
        transform: [{ scale: pressed ? 0.985 : 1 }],
        ...(wide && { flex: 1 }),
      })}>
      {/* Each game has its own colour and scene, so you can tell them apart at a glance. */}
      <View style={{ width: 104, backgroundColor: alpha(tint, 0.2), alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden' }}>{art}</View>
      <View style={{ flex: 1, padding: space.md, paddingLeft: space.lg, gap: 5, minHeight: 112, justifyContent: 'center' }}>
        <View style={{ alignSelf: 'flex-start', paddingHorizontal: 9, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: status.hot ? tint : c.surface2 }}>
          <T variant="fine" color={status.hot ? '#1B1207' : c.muted} style={{ fontWeight: '800' }}>
            {status.label}
          </T>
        </View>
        <T variant="strong" style={{ fontSize: 18, lineHeight: 23 }}>
          {title}
        </T>
        <T variant="small" muted>
          {stat}
        </T>
        {progress ? <Bar value={progress.value} total={progress.total} color={tint} label={`${progress.value} of ${progress.total} played`} /> : null}
      </View>
    </Pressable>
  );
}

/** Rounds only you have answered, and questions you haven't answered yet. */
function counts(answers: Map<string, GameAnswer>, keys: Set<string>) {
  let mineOnly = 0;
  let mine = 0;
  for (const a of answers.values()) {
    if (!keys.has(a.question_key) || a.my_choice == null) continue;
    mine++;
    if (a.partner_choice == null) mineOnly++;
  }
  return { mineOnly, left: keys.size - mine };
}

function statusOf(waiting: number, n: { mineOnly: number; left: number }, partner: string): Status {
  if (waiting) return { label: waiting === 1 ? 'Your turn' : `Your turn · ${waiting} waiting`, hot: true };
  if (n.left === 0 && n.mineOnly === 0) return { label: 'Game completed' };
  if (n.mineOnly) return { label: `Waiting for ${partner}` };
  return { label: `${n.left} rounds remaining` };
}

export function GamesPanel() {
  const c = useColors();
  const { wide } = useDesk();
  const ctx = useCouple();
  const wyr = useGameAnswers('wyr');
  const quiz = useGameAnswers('quiz');
  const room = useRoom();
  const coupleId = ctx?.couple.id;
  const [decks, setDecks] = useState<Awaited<ReturnType<typeof deckProgress>> | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!coupleId) return;
      let live = true;
      deckProgress(coupleId)
        .then((d) => live && setDecks(d))
        .catch(() => {});
      return () => {
        live = false;
      };
    }, [coupleId]),
  );
  if (!ctx) return null;
  const { profile, partner } = ctx;

  const heat = sharedHeat(profile, partner);
  const levels = new Set(unlockedLevels(heat));
  const wyrKeys = new Set(WYR.filter((q) => levels.has(q.level)).map((q) => q.key));
  const quizKeys = new Set(QUIZ.filter((x) => levels.has(x.level)).map((x) => x.key));
  const w = wyrStats(wyr.answers, wyrKeys);
  const q = quizStats(quiz.answers, quizKeys);

  const games = (
    <>
      <GameCard
        tint="#82C878"
        art={
          <Row gap={0} style={{ marginLeft: -6, marginRight: -6 }}>
            <CritterArt animal={profile.animal} size={62} fallback="🦜" />
            <View style={{ marginLeft: -10 }}>
              <CritterArt animal={partner.animal} size={62} fallback="🦜" flip />
            </View>
          </Row>
        }
        title="Play live"
        status={room.partnerOnline ? { label: `${partner.name} is here`, hot: true } : { label: `Invite ${partner.name}` }}
        stat={room.partnerOnline ? 'You’re both in the app. Four quick games to play right now.' : 'Four quick games for when you’re both in the app.'}
        onPress={() => router.push('/live')}
      />
      <GameCard
        tint="#E98BBE"
        art={
          <View style={{ alignItems: 'center' }}>
            <T style={{ fontSize: 26, lineHeight: 32, marginTop: 6, marginBottom: -4 }}>🤔</T>
            <CritterArt animal={profile.animal} size={72} fallback="🦜" />
          </View>
        }
        title="Would you rather"
        status={statusOf(w.waiting, counts(wyr.answers, wyrKeys), partner.name)}
        stat={w.both ? `${w.agree} of ${w.both} answers match so far` : 'Pick one of two, then see what they picked'}
        progress={w.both ? { value: w.both, total: wyrKeys.size } : undefined}
        onPress={() => router.push('/wyr')}
      />
      <GameCard
        tint="#F2BE4B"
        art={
          <View style={{ alignItems: 'center' }}>
            <T style={{ fontSize: 26, lineHeight: 32, marginTop: 6, marginBottom: -4 }}>🎯</T>
            <CritterArt animal={partner.animal} size={72} fallback="🦜" />
          </View>
        }
        title="How well do you know me"
        status={statusOf(q.waiting, counts(quiz.answers, quizKeys), partner.name)}
        stat={q.both ? `You ${q.youKnow} · ${partner.name} ${q.theyKnow}, out of ${q.both}` : 'Earn a point for every right guess'}
        progress={q.both ? { value: q.both, total: quizKeys.size } : undefined}
        onPress={() => router.push('/quiz')}
      />
    </>
  );

  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: wide ? space.xl : space.lg, paddingBottom: tabBarInset + space.xl, gap: space.md, ...(wide && pageWidth) }}>
      <T variant="heading">Play together</T>
      {wide ? <View style={{ flexDirection: 'row', gap: space.md }}>{games}</View> : games}

      <View style={{ gap: 2, marginTop: space.md }}>
        <T variant="heading">Talk decks</T>
        <T variant="small" muted>
          Pull a card and talk it through. You both see the same one.
        </T>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
        {LEVELS.map((l) => {
          const open = levels.has(l.level);
          const { main } = DECK_COLORS[l.level];
          const total = TALK[l.level].length;
          const p = decks?.[l.level];
          return (
            <Pressable
              key={l.level}
              onPress={() => (open ? router.push({ pathname: '/talk', params: { level: l.level } }) : router.push('/settings'))}
              accessibilityRole="button"
              accessibilityLabel={open ? `${l.label} talk deck, ${p?.answered ?? 0} of ${total} cards answered` : `${l.label} talk deck, locked. Opens Settings.`}
              style={({ pressed }) => ({ flexBasis: wide ? '22%' : '46%', flexGrow: 1, opacity: open ? 1 : 0.6, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
              {/* A second card behind the first, so it reads as a deck. */}
              <View style={{ position: 'absolute', left: 10, right: 10, top: 0, height: 40, borderRadius: radius.lg, backgroundColor: alpha(main, 0.35) }} />
              <View style={{ flexGrow: 1, marginTop: 6, borderRadius: radius.lg, borderWidth: 1, borderColor: alpha(main, 0.45), backgroundColor: c.surface, overflow: 'hidden' }}>
                <View style={{ flexGrow: 1, padding: space.md, gap: 4, backgroundColor: alpha(main, 0.1) }}>
                  <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <DeckArt level={l.level} size={62} />
                    {!open ? (
                      <Glyph name="lock" color={c.muted} size={16} />
                    ) : p?.favourites ? (
                      <Row gap={3}>
                        <Glyph name="heart" color={main} size={13} />
                        <T variant="fine" style={{ fontWeight: '700' }}>
                          {p.favourites}
                        </T>
                      </Row>
                    ) : null}
                  </Row>
                  <T variant="strong" style={{ fontSize: 18, lineHeight: 23 }}>
                    {l.label}
                  </T>
                  <T variant="fine" style={{ flexGrow: 1 }}>
                    {open ? l.blurb : 'Switch it on in Settings, After dark'}
                  </T>
                  {open ? (
                    <View style={{ gap: 5, marginTop: 4 }}>
                      <Bar value={p?.answered ?? 0} total={total} color={main} label={`${p?.answered ?? 0} of ${total} cards answered`} />
                      <T variant="fine" color={c.ink} style={{ fontWeight: '700' }}>
                        {p?.answered ? `${p.answered} of ${total} cards` : `${total} cards`}
                      </T>
                    </View>
                  ) : null}
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>
      {heat < 2 && (
        <Card tone="soft" style={{ gap: space.sm }}>
          <T variant="small">
            Flirty and Erotic questions appear in all three games once you&apos;ve both switched them on under Settings, After dark. The app only shows
            what&apos;s on for you both.
          </T>
          <Button title="Open Settings" variant="outline" onPress={() => router.push('/settings')} />
        </Card>
      )}
    </ScrollView>
  );
}
