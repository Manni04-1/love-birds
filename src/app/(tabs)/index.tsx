import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Animated, Pressable, RefreshControl, ScrollView, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemeBackdrop } from '@/components/backdrop';
import { AnimalPortrait, hasArt } from '@/components/animal-art';
import { Critters } from '@/components/critters';
import { GestureCard, HeartBurst, MoodPicker, NudgeToast, TilePhoto, TodayTile } from '@/components/daily';
import { HeartShape, Hero, heroInk, usePulse, useReducedMotion } from '@/components/hero';
import { ArrangeSheet, ComingUp, DoneTicks, LookBackCard, UsStrip, WaitingCard, type DoneItem } from '@/components/home-parts';
import { HomeSafeAlert, useHomeSafe } from '@/components/home-safe';
import { IouHomeCard } from '@/components/iou';
import { PartnerCard } from '@/components/partner-card';
import { Photo } from '@/components/photo';
import { Button, Card, DateField, Glyph, HoldContext, Row, T } from '@/components/ui';
import { gestureFor } from '@/content/gestures';
import { saveMood, useCheckins, useDailyPhotos, useGestureDone, useMoods, useNudges } from '@/lib/daily';
import { addDays, dayNumber, daysBetween, greeting, longDate, parseISODate, shortDate, toISODate, today } from '@/lib/dates';
import { pageWidth, useDesk } from '@/lib/desk';
import { ago, latestActivity, loadLastMessageFrom, loadLookBack, loadWaiting, useHomeLayout, useSeen, type HomeSection, type LookBack, type Waiting } from '@/lib/home';
import { songLine, useNowPlaying } from '@/lib/music';
import { loadUpcoming, type Occurrence } from '@/lib/plans';
import { guiltLevel, useIous } from '@/lib/iou';
import { useQuestions } from '@/lib/questions';
import { monthKey, shiftMonth } from '@/lib/recap';
import { useRoom } from '@/lib/room';
import { useCouple } from '@/lib/session';
import { specialDays } from '@/lib/special-days';
import { useMilestones } from '@/lib/story';
import { friendlyError, supabase } from '@/lib/supabase';
import { radius, space, tabBarInset, useColors, useThemeName } from '@/lib/theme';
import type { Memory } from '@/lib/types';


/** A heart that beats between your two initials. */
function Heartbeat({ color, size = 34 }: { color: string; size?: number }) {
  const reduced = useReducedMotion();
  const beat = usePulse(1100, 0, reduced);
  const scale = beat.interpolate({ inputRange: [0, 1], outputRange: [1, 1.22] });
  return (
    <Animated.View style={{ transform: [{ scale }], marginHorizontal: -6, zIndex: 1 }}>
      <HeartShape size={size} color={color} />
    </Animated.View>
  );
}

/** "642 days together", plus a note on anniversaries and every hundredth day. */
function milestone(since: string, days: number): string {
  const start = parseISODate(since);
  const t = today();
  const years = t.getFullYear() - start.getFullYear();
  if (years > 0 && t.getMonth() === start.getMonth() && t.getDate() === start.getDate()) {
    return `🎉 Happy anniversary! ${years} ${years === 1 ? 'year' : 'years'} today`;
  }
  if (days > 0 && days % 100 === 0) return `🎉 ${days.toLocaleString('en-GB')} days today!`;
  const next = Math.ceil((days + 1) / 100) * 100;
  return `${next - days} ${next - days === 1 ? 'day' : 'days'} until day ${next.toLocaleString('en-GB')}`;
}

/** During the first week of a month, last month's recap. */
function recapMonth(): Date | null {
  const t = today();
  return t.getDate() <= 7 ? shiftMonth(t, -1) : null;
}

/** Once you've both done everything today, the hearts burst. Once a day on each phone. */
function useCelebrate(all: boolean): number {
  const [burst, setBurst] = useState(0);
  useEffect(() => {
    if (!all) return;
    const key = `home-celebrated:${toISODate(today())}`;
    let live = true;
    AsyncStorage.getItem(key)
      .then((v) => {
        if (!live || v) return;
        setBurst((b) => b + 1);
        AsyncStorage.setItem(key, '1').catch(() => {});
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [all]);
  return burst;
}

function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <Row style={{ justifyContent: 'space-between', marginTop: space.md }}>
      <T variant="heading">{children}</T>
      {right}
    </Row>
  );
}

/** On a wide computer window these go on the left, under the picture. The rest goes on the right. */
const MAIN = new Set<HomeSection>(['waiting', 'today', 'lookback']);

export default function Home() {
  const c = useColors();
  const { wide } = useDesk();
  const theme = useThemeName();
  const dark = useColorScheme() === 'dark';
  const ink = heroInk(theme, dark);
  const ctx = useCouple();
  const room = useRoom();
  const coupleId = ctx?.couple.id;
  const userId = ctx?.userId;
  const playing = useNowPlaying(coupleId, userId);
  const partnerId = ctx?.partner.id;
  const partnerName = ctx?.partner.name ?? '';
  const { today: q, reload: reloadQuestions } = useQuestions(userId, 0);
  const checkins = useCheckins(userId);
  const photos = useDailyPhotos(userId);
  const { moods, reload: reloadMoods } = useMoods(coupleId);
  const [ping, setPing] = useState(0);
  const nudges = useNudges(coupleId, userId, () => setPing((p) => p + 1));
  const gesture = useGestureDone();
  const { ious, reload: reloadIous } = useIous(coupleId);
  const hs = useHomeSafe(coupleId ?? '', userId ?? '', partnerName);
  const { milestones } = useMilestones(coupleId, 'home');
  const { layout, move, toggle, reset } = useHomeLayout();
  const { seen, mark } = useSeen();
  const [moodOpen, setMoodOpen] = useState(false);
  const [cardOpen, setCardOpen] = useState(false);
  const [arrangeOpen, setArrangeOpen] = useState(false);
  const [showGesture, setShowGesture] = useState(false);
  const [plans, setPlans] = useState<Occurrence[]>([]);
  const [latest, setLatest] = useState<Memory | null>(null);
  const [lookBack, setLookBack] = useState<LookBack | null>(null);
  const [waiting, setWaiting] = useState<Waiting[]>([]);
  const [lastMessage, setLastMessage] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [since, setSince] = useState<string | null>(null);
  const [saveError, setSaveError] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const reloadCheckins = checkins.reload;
  const reloadPhotos = photos.reload;
  const reloadNudges = nudges.reload;

  const load = useCallback(async () => {
    if (!coupleId || !userId || !partnerId) return;
    const [upcoming, mems, back, wait, msg] = await Promise.all([
      loadUpcoming(coupleId, toISODate(today()), 3),
      supabase.from('memories').select('*').eq('couple_id', coupleId).order('happened_on', { ascending: false }).order('created_at', { ascending: false }).limit(1),
      loadLookBack(coupleId, userId).catch(() => null),
      loadWaiting(coupleId, userId, partnerName).catch(() => [] as Waiting[]),
      loadLastMessageFrom(coupleId, partnerId).catch(() => null),
      reloadQuestions(),
      reloadCheckins(),
      reloadPhotos(),
      reloadMoods(),
      reloadNudges(),
      reloadIous(),
    ]);
    setPlans(upcoming);
    setLatest((mems.data?.[0] as Memory | undefined) ?? null);
    setLookBack(back);
    setWaiting(wait);
    setLastMessage(msg);
    setNow(Date.now());
  }, [coupleId, userId, partnerId, partnerName, reloadQuestions, reloadCheckins, reloadPhotos, reloadMoods, reloadNudges, reloadIous]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // "20 min ago" keeps up while Home stays open.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);

  const together = ctx?.couple.together_since;
  const myBirthday = ctx?.profile.birthday;
  const partnerBirthday = ctx?.partner.birthday;
  // The next day worth counting down to. Hundredth days are already in the picture up top.
  const special = useMemo(
    () =>
      specialDays(addDays(today(), 1), addDays(today(), 366), { togetherSince: together, myBirthday, partnerBirthday, partnerName, story: milestones }).find(
        (d) => d.kind !== 'holiday' && d.kind !== 'milestone',
      ) ?? null,
    [together, myBirthday, partnerBirthday, partnerName, milestones],
  );

  const myMood = moods.find((m) => m.user_id === userId) ?? null;
  const theirMood = moods.find((m) => m.user_id !== userId) ?? null;
  const ci = checkins.today;
  const ph = photos.today;
  const done = [!!q?.mine, !!ci?.mine, !!ph?.mine, gesture.done].filter(Boolean).length;
  const bothDone = done === 4 && !!q?.partner && !!ci?.partner && !!ph?.partner;
  const celebrate = useCelebrate(bothDone);

  if (!ctx) return null;
  const { profile, partner, couple, refresh } = ctx;
  const days = together ? Math.max(0, daysBetween(parseISODate(together), today())) : 0;
  // Cartoon portraits (panda, kangaroo) are big and bold; emoji and initials stay small.
  const bigFaces = hasArt(profile.animal) || hasArt(partner.animal);
  const face = bigFaces ? 104 : 52;

  async function saveSince() {
    if (!since) return;
    setSaveError('');
    const { error } = await supabase.from('couples').update({ together_since: since }).eq('id', couple.id);
    if (error) return setSaveError(friendlyError(error));
    await refresh();
  }

  /* What your partner's been up to */
  const activity = latestActivity([
    q?.partner && { at: q.partner.created_at, text: "answered today's question" },
    ci?.partner && { at: ci.partner.created_at, text: 'shared their rose, thorn and bud' },
    ph?.partner && { at: ph.partner.created_at, text: 'added a photo of the day' },
    theirMood && { at: theirMood.updated_at, text: 'shared how they feel' },
    nudges.lastTheirs && { at: nudges.lastTheirs, text: 'thought of you' },
    hs.theirSafe && { at: hs.theirSafe.created_at, text: 'got home safe' },
    lastMessage && { at: lastMessage, text: 'sent you a message' },
  ]);
  // What they're listening to beats what they last did.
  const listening = playing.theirs ? `🎧 ${songLine(playing.theirs)}` : null;
  const nowLine = listening
    ? room.partnerOnline
      ? `Here now · ${listening}`
      : listening
    : room.partnerOnline
    ? activity && now - new Date(activity.at).getTime() < 3600000
      ? `Here now · ${activity.text} ${ago(activity.at, now)}`
      : 'Here in the app now'
    : activity
      ? `${activity.text[0].toUpperCase()}${activity.text.slice(1)} ${ago(activity.at, now)}`
      : 'Nothing new yet today';

  /* Today */
  const qStatus = !q
    ? ''
    : q.mine
      ? q.partner?.body
        ? `You both answered. See what ${partner.name} said.`
        : `You answered. Waiting for ${partner.name}.`
      : q.partner
        ? `${partner.name} answered. Your turn.`
        : 'Be the first to answer today.';
  const checkinStatus = !ci?.mine
    ? ci?.partner
      ? `${partner.name} shared theirs. Your turn.`
      : "The best bit, the hard bit, and what's next."
    : ci.partner?.rose
      ? `See ${partner.name}'s day`
      : `Waiting for ${partner.name}`;
  const photoStatus = !ph?.mine
    ? ph?.partner
      ? `${partner.name} added one. Add yours to see it.`
      : 'Snap a moment from your day.'
    : ph.partner?.photo_path
      ? `See ${partner.name}'s photo`
      : `Waiting for ${partner.name}`;

  const ticks: DoneItem[] = [];
  if (q?.mine)
    ticks.push({
      key: 'q',
      emoji: '💬',
      title: 'Question',
      status: q.partner?.body ? `See ${partner.name}'s answer` : `Waiting for ${partner.name}`,
      fresh: !!q.partner?.body,
      onPress: () => router.push('/question'),
    });
  if (ci?.mine) ticks.push({ key: 'ci', emoji: '🌹', title: 'Rose & thorn', status: checkinStatus, fresh: !!ci.partner?.rose, onPress: () => router.push('/checkin') });
  if (ph?.mine) ticks.push({ key: 'ph', emoji: '📸', title: 'Photo of the day', status: photoStatus, fresh: !!ph.partner?.photo_path, onPress: () => router.push('/photo-of-the-day') });
  if (gesture.done) ticks.push({ key: 'g', emoji: '💝', title: 'Sweet gesture', status: showGesture ? 'Tap to fold away' : 'Done. Lovely!', onPress: () => setShowGesture((v) => !v) });

  /* Something's waiting */
  const recap = recapMonth();
  const recapItem: Waiting | null = recap
    ? {
        key: `recap:${monthKey(recap)}`,
        emoji: '📊',
        title: `Your ${recap.toLocaleDateString('en-GB', { month: 'long' })} together`,
        sub: 'Your monthly recap is ready',
        href: `/recap?month=${monthKey(recap)}`,
      }
    : null;
  const waitingShown = seen ? [...(recapItem ? [recapItem] : []), ...waiting].filter((w) => w.key.startsWith('letter:') || !seen.has(w.key)) : [];

  const heart = ink.ink === '#FFFFFF' ? '#FFFFFF' : c.accent;
  const shadow = { textShadowColor: ink.shadow, textShadowRadius: 10, textShadowOffset: { width: 0, height: 1 } };
  const pillBg = dark || ink.ink === '#FFFFFF' ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.6)';
  // Your animals snuggle up once you've both done something today.
  const meToday = done > 0 || !!myMood || nudges.mine > 0;
  const themToday = !!q?.partner || !!ci?.partner || !!ph?.partner || !!theirMood || nudges.theirs > 0;

  const sections: Record<HomeSection, ReactNode> = {
    waiting: waitingShown.length ? (
      <WaitingCard
        items={waitingShown}
        onOpen={(w) => {
          if (!w.key.startsWith('letter:')) mark(w.key);
          router.push(w.href as never);
        }}
        onDismiss={(w) => mark(w.key)}
      />
    ) : null,
    today: (
      <View style={{ gap: space.md }}>
        <SectionTitle
          right={
            <T variant="small" muted style={{ fontWeight: '700' }}>
              {bothDone ? 'All done, both of you 💯' : done === 4 ? 'All done 💯' : `${done} of 4 done`}
            </T>
          }>
          Today
        </SectionTitle>
        {!q?.mine && (
          <Card tone="accent" onPress={() => router.push('/question')} accessibilityLabel="Open today's question">
            <T variant="eyebrow" color={c.onAccent}>
              💬 Today&apos;s question
            </T>
            <T variant="heading" color={c.onAccent}>
              {q?.question?.text ?? 'Loading…'}
            </T>
            <Row gap={6}>
              <Glyph name="lock" color={c.onAccent} size={14} />
              <T variant="small" color={c.onAccent} style={{ flex: 1 }}>
                {qStatus}
              </T>
            </Row>
          </Card>
        )}
        {(!ci?.mine || !ph?.mine) && (
          <Row gap={space.sm} style={{ alignItems: 'stretch' }}>
            {!ci?.mine && <TodayTile emoji="🌹" title="Rose, thorn, bud" status={checkinStatus} todo onPress={() => router.push('/checkin')} />}
            {!ph?.mine && (
              <TodayTile emoji="📸" title="Photo of the day" status={photoStatus} todo onPress={() => router.push('/photo-of-the-day')}>
                <TilePhoto path={null} />
              </TodayTile>
            )}
          </Row>
        )}
        <IouHomeCard ious={ious} partnerName={partner.name} myAnimal={profile.animal} partnerAnimal={partner.animal} />
        {(!gesture.done || showGesture) && <GestureCard text={gestureFor(dayNumber(), profile.id, partner.id)} done={gesture.done} onToggle={gesture.toggle} />}
        <DoneTicks items={ticks} />
      </View>
    ),
    us: <UsStrip partnerName={partner.name} myMood={myMood} theirMood={theirMood} onPickMood={() => setMoodOpen(true)} nudges={nudges} hs={hs} />,
    coming: (
      <View style={{ gap: space.md }}>
        <SectionTitle>Coming up</SectionTitle>
        <ComingUp plans={plans} special={special} />
      </View>
    ),
    lookback: lookBack ? <LookBackCard item={lookBack} /> : null,
    memory: latest ? (
      <Card onPress={() => router.push('/memories')} accessibilityLabel="Open memories">
        <Row gap={space.lg}>
          <Photo path={latest.photo_path} style={{ width: 62, height: 62, borderRadius: radius.sm }} />
          <View style={{ flex: 1, gap: 2 }}>
            <T variant="eyebrow">Latest memory</T>
            <T variant="strong" numberOfLines={2}>
              {latest.caption}
            </T>
            <T variant="small" muted numberOfLines={1}>
              {shortDate(latest.happened_on)}
              {latest.place ? ` · ${latest.place}` : ''}
            </T>
          </View>
        </Row>
      </Card>
    ) : (
      <Card onPress={() => router.push('/new-memory')}>
        <T variant="eyebrow">Memories</T>
        <T variant="strong">Save your first memory</T>
        <T variant="small" muted>
          A photo, a few words, and a date to remember.
        </T>
      </Card>
    ),
  };

  const shown = layout.order.filter((k) => !layout.hidden.includes(k) && sections[k]);
  const section = (k: HomeSection) => <View key={k}>{sections[k]}</View>;
  const top = (
    <>
      <Hero height={(together ? 366 : 326) + (bigFaces ? 52 : 0)}>
        <View style={{ flex: 1, padding: space.lg, justifyContent: 'space-between' }}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1, gap: 4 }}>
              <T variant="eyebrow" color={ink.soft} style={shadow}>
                {greeting()}
              </T>
              <T variant="title" color={ink.ink} numberOfLines={1} style={shadow}>
                {profile.name} & {partner.name}
              </T>
              <Pressable
                onPress={() => setCardOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={`${partner.name}: ${theirMood ? `feels ${theirMood.word ?? theirMood.emoji}. ` : ''}${nowLine}. Open ${partner.name}'s profile`}
                style={({ pressed }) => ({
                  alignSelf: 'flex-start',
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  maxWidth: '100%',
                  paddingVertical: 4,
                  paddingLeft: 6,
                  paddingRight: 10,
                  borderRadius: radius.pill,
                  backgroundColor: pillBg,
                  opacity: pressed ? 0.75 : 1,
                })}>
                {room.partnerOnline ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#34C759', marginLeft: 2 }} /> : null}
                <T style={{ fontSize: 15, lineHeight: 19 }}>{theirMood?.emoji ?? '💭'}</T>
                <T variant="fine" color={ink.ink} numberOfLines={1} style={{ flexShrink: 1, fontWeight: '700' }}>
                  {partner.name} · {nowLine}
                </T>
              </Pressable>
            </View>
            <Pressable
              onPress={() => router.push('/settings')}
              accessibilityRole="button"
              accessibilityLabel="Settings"
              hitSlop={6}
              style={({ pressed }) => ({
                width: 42,
                height: 42,
                borderRadius: 21,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: pillBg,
                opacity: pressed ? 0.7 : 1,
              })}>
              <Glyph name="settings" color={ink.ink} />
            </Pressable>
          </Row>
          <View style={{ alignItems: 'center' }}>
            <Row gap={0}>
              <AnimalPortrait name={profile.name} animal={profile.animal} size={face} />
              <Heartbeat color={heart} size={bigFaces ? 44 : 34} />
              <Pressable onPress={() => setCardOpen(true)} accessibilityRole="button" accessibilityLabel={`Open ${partner.name}'s profile`} hitSlop={6}>
                <AnimalPortrait name={partner.name} animal={partner.animal} partner size={face} />
              </Pressable>
            </Row>
            {together ? (
              <>
                <T variant="display" color={ink.ink} style={[{ fontSize: 56, lineHeight: 62, marginTop: 4, fontVariant: ['tabular-nums'] }, shadow]}>
                  {days.toLocaleString('en-GB')}
                </T>
                <T variant="strong" color={ink.ink} style={[{ marginTop: -4 }, shadow]}>
                  days together
                </T>
                <T variant="small" color={ink.soft} style={[{ marginTop: 2 }, shadow]}>
                  {bothDone ? '🎉 You both did everything today' : milestone(together, days)}
                </T>
              </>
            ) : (
              <T variant="strong" color={ink.ink} style={[{ marginTop: space.sm }, shadow]}>
                Your love story starts here
              </T>
            )}
            <HeartBurst burst={celebrate} color={heart} />
          </View>
          <Critters
            mine={profile.animal}
            theirs={partner.animal}
            close={meToday && themToday}
            ping={ping + celebrate}
            heart={heart}
            guilt={{ mine: guiltLevel(ious.me?.owed.length ?? 0), theirs: guiltLevel(ious.partner?.owed.length ?? 0) }}
          />
        </View>
      </Hero>

      <HomeSafeAlert hs={hs} partnerName={partner.name} />

      {!together && (
        <Card style={{ gap: space.md }}>
          <T variant="strong">When did you two get together?</T>
          <DateField label="Together since" value={since} onChange={setSince} maximumDate={today()} />
          {saveError ? (
            <T variant="small" color={c.danger}>
              {saveError}
            </T>
          ) : null}
          <Button title="Save" onPress={saveSince} disabled={!since} />
        </Card>
      )}
    </>
  );

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: c.page }}>
      <ThemeBackdrop />
      <NudgeToast name={partner.name} ping={ping} />
      <HoldContext.Provider value={() => setArrangeOpen(true)}>
        <ScrollView
          contentContainerStyle={{ padding: wide ? space.xl : space.lg, paddingBottom: tabBarInset + space.xl, gap: space.md, ...(wide && pageWidth) }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={c.accent}
              onRefresh={async () => {
                setRefreshing(true);
                await Promise.all([refresh(), load()]);
                setRefreshing(false);
              }}
            />
          }>
          {wide ? (
            // On a computer: today on the left, the two of you and what's ahead on the right.
            <View style={{ flexDirection: 'row', gap: space.xl, alignItems: 'flex-start' }}>
              <View style={{ flex: 1.35, gap: space.md }}>
                {top}
                {shown.filter((k) => MAIN.has(k)).map(section)}
              </View>
              <View style={{ flex: 1, gap: space.md }}>{shown.filter((k) => !MAIN.has(k)).map(section)}</View>
            </View>
          ) : (
            <>
              {top}
              {shown.map(section)}
            </>
          )}

          <Pressable
            onPress={() => setArrangeOpen(true)}
            accessibilityRole="button"
            style={({ pressed }) => ({ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: space.sm, paddingHorizontal: space.md, opacity: pressed ? 0.6 : 1 })}>
            <Glyph name="edit" color={c.muted} size={16} />
            <T variant="small" muted style={{ fontWeight: '700' }}>
              Arrange Home
            </T>
          </Pressable>

          {together ? (
            <T variant="fine" style={{ textAlign: 'center' }}>
              Together since {longDate(together)} 💕
            </T>
          ) : null}
        </ScrollView>
      </HoldContext.Provider>
      <MoodPicker
        open={moodOpen}
        current={myMood}
        onClose={() => setMoodOpen(false)}
        onSave={async (emoji, word) => {
          await saveMood(couple.id, profile.id, emoji, word);
          await reloadMoods();
        }}
      />
      <PartnerCard open={cardOpen} onClose={() => setCardOpen(false)} onNudge={nudges.send} />
      <ArrangeSheet open={arrangeOpen} onClose={() => setArrangeOpen(false)} layout={layout} onMove={move} onToggle={toggle} onReset={reset} />
    </SafeAreaView>
  );
}
