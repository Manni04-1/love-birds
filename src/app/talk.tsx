import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemeBackdrop } from '@/components/backdrop';
import { buzz } from '@/components/chat-feel';
import { CardHeart, DeckArt, DECK_COLORS } from '@/components/deck-art';
import { BackHeader } from '@/components/game-ui';
import { useReducedMotion } from '@/components/hero';
import { Button, Chip, ErrorText, Glyph, Hand, IconButton, Row, Sheet, T, type GlyphName } from '@/components/ui';
import { LEVELS, levelInfo, TALK, unlockedLevels, type Level } from '@/content/games';
import { Alert } from '@/lib/alert';
import { shortDate, toISODate } from '@/lib/dates';
import { sharedHeat } from '@/lib/games';
import { go } from '@/lib/go';
import { showMoment } from '@/lib/moments';
import { useCouple } from '@/lib/session';
import { friendlyError, supabase } from '@/lib/supabase';
import { cardKey, useTalkTable, type TableAction } from '@/lib/talk-table';
import { alpha, radius, space, useColors } from '@/lib/theme';

/** The card itself: warm cream paper, the same in light and dark. */
const PAPER = { page: '#F6F1DF', edge: '#E2D8BC', ink: '#22301F', soft: '#6C745C' };

const TIPS: Record<Level, string> = {
  light: 'Take turns answering. No rushing.',
  deep: 'Listen without fixing. Ask one question before you answer yourself.',
  flirty: 'Keep it playful. Take turns answering.',
  erotic: 'Go at your own pace. Skip or stop whenever you like.',
};

const said: Record<TableAction, string> = {
  draw: 'drew a card',
  skip: 'skipped that one',
  answered: 'marked the last card as answered',
  shuffle: 'shuffled the deck',
  pick: 'put this card back on the table',
};

function CardAction({ icon, label, onPress, on, color, a11yLabel, side }: { icon: GlyphName; label: string; onPress: () => void; on?: boolean; color: string; a11yLabel?: string; side?: 'end' }) {
  const glyph = <Glyph name={icon} color={on ? color : PAPER.ink} size={19} />;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel ?? label}
      accessibilityState={{ selected: !!on }}
      hitSlop={6}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 4, opacity: pressed ? 0.6 : 1 })}>
      {side === 'end' ? null : glyph}
      <T variant="small" color={on ? color : PAPER.ink} style={{ fontWeight: '700' }}>
        {label}
      </T>
      {side === 'end' ? glyph : null}
    </Pressable>
  );
}

/** The cards you've answered together, and your favourites. Any of them can go back on the table. */
function PastCards({ open, onClose, level, tableState }: { open: boolean; onClose: () => void; level: Level; tableState: ReturnType<typeof useTalkTable> }) {
  const c = useColors();
  const ctx = useCouple();
  const [show, setShow] = useState<'answered' | 'favourites'>('answered');
  const { answered, favourites, shared, pick, favourite } = tableState;
  if (!ctx) return null;
  const words = new Map(TALK[level].map((t) => [cardKey(t), t]));
  const day = new Map(answered.map((a) => [a.card_key, a.created_at]));
  const keys = (show === 'answered' ? answered.map((a) => a.card_key) : [...new Set(favourites.map((f) => f.card_key))]).filter((k) => words.has(k));
  return (
    <Sheet open={open} onClose={onClose}>
      <T variant="heading">Cards you’ve had</T>
      <Row gap={space.sm}>
        <Chip label={`Answered · ${answered.filter((a) => words.has(a.card_key)).length}`} selected={show === 'answered'} onPress={() => setShow('answered')} />
        {shared ? <Chip label={`Favourites · ${new Set(favourites.map((f) => f.card_key)).size}`} selected={show === 'favourites'} onPress={() => setShow('favourites')} /> : null}
      </Row>
      <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: space.sm }}>
        {!keys.length ? (
          <T muted style={{ paddingVertical: space.lg }}>
            {show === 'answered' ? 'Nothing here yet. Cards you’ve both answered collect here.' : 'No favourites yet. Tap Favourite on a card you love.'}
          </T>
        ) : null}
        {keys.map((k) => {
          const mine = favourites.some((f) => f.card_key === k && f.user_id === ctx.userId);
          const theirs = favourites.some((f) => f.card_key === k && f.user_id !== ctx.userId);
          const when = day.get(k);
          const note = [when ? `Answered ${shortDate(toISODate(new Date(when)))}` : null, mine && theirs ? 'You both love this one' : theirs ? `${ctx.partner.name} loves this one` : null].filter(Boolean).join(' · ');
          return (
            <View key={k} style={{ padding: space.md, gap: space.sm, borderRadius: radius.md, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }}>
              <T>{words.get(k)}</T>
              {note ? <T variant="fine">{note}</T> : null}
              <Row gap={space.sm}>
                <Button
                  title="Talk about it again"
                  variant="outline"
                  size="small"
                  onPress={() => {
                    onClose();
                    pick(k);
                  }}
                />
                <View style={{ flex: 1 }} />
                {shared ? (
                  <IconButton label={mine ? 'Take it out of your favourites' : 'Add it to your favourites'} onPress={() => favourite(k)}>
                    <Glyph name={mine ? 'heart' : 'heartOutline'} color={mine ? DECK_COLORS[level].main : c.muted} />
                  </IconButton>
                ) : null}
              </Row>
            </View>
          );
        })}
      </ScrollView>
    </Sheet>
  );
}

/** A talk deck, played together: the same card on both phones, answered out loud, then on to the next. */
export default function Talk() {
  const c = useColors();
  const ctx = useCouple();
  const params = useLocalSearchParams<{ level?: string }>();
  const level: Level = LEVELS.some((l) => l.level === params.level) ? (params.level as Level) : 'light';
  const open = unlockedLevels(sharedHeat(ctx?.profile, ctx?.partner)).includes(level);
  const state = useTalkTable(ctx?.couple.id, ctx?.userId, level, open);
  const { table, answeredKeys, favourites, shared, partnerHere, error, bothAnswered, skip, shuffle, startAgain, favourite } = state;
  const [past, setPast] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [sendError, setSendError] = useState('');
  const [news, setNews] = useState('');
  const reduced = useReducedMotion();
  const { height } = useWindowDimensions();
  const [deal] = useState(() => new Animated.Value(1));
  const lastTurn = useRef<number | null>(null);
  const skips = useRef(0);

  const deck = TALK[level];
  const key = table?.card_key ?? null;
  const card = key ? (deck.find((t) => cardKey(t) === key) ?? null) : null;
  const answeredCount = deck.filter((t) => answeredKeys.has(cardKey(t))).length;
  const turn = table?.turn ?? null;

  // Each new card is dealt from the top of the deck, and what your partner just did shows for a moment.
  const onTurn = useEffectEvent((now: number) => {
    const first = lastTurn.current === null;
    lastTurn.current = now;
    if (first || !table || !ctx) return undefined;
    const theirs = table.last_by !== ctx.userId;
    if (table.last_action === 'skip') {
      // Now and then, so it stays funny.
      skips.current += 1;
      if (skips.current % 3 === 1) showMoment({ kind: 'skip', text: theirs ? `Hey! ${ctx.partner.name} skipped my favourite…` : 'Aww. I liked that one…' });
    } else if (table.last_action === 'answered' && answeredCount > 0 && answeredCount % 10 === 0) {
      showMoment({ kind: 'milestone', text: `${answeredCount} cards answered together!` });
    }
    const text = theirs && table.last_action ? `${ctx.partner.name} ${said[table.last_action]}` : '';
    if (text) buzz(12);
    const timers = [setTimeout(() => setNews(text), 0), setTimeout(() => setNews(''), 4000)];
    return () => timers.forEach(clearTimeout);
  });
  useEffect(() => {
    if (turn === null) return;
    const stop = onTurn(turn);
    if (!reduced) {
      deal.setValue(0);
      Animated.timing(deal, { toValue: 1, duration: 250, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    }
    return stop;
  }, [turn, reduced, deal]);

  if (!ctx) return null;
  const info = levelInfo(level);
  const { main, deep } = DECK_COLORS[level];
  const loved = !!key && favourites.some((f) => f.card_key === key && f.user_id === ctx.userId);
  const partnerLoved = !!key && favourites.some((f) => f.card_key === key && f.user_id !== ctx.userId);

  /** Sends this card into the chat, where your partner can swipe on it to answer. */
  async function askInChat() {
    if (!ctx || !card || sending) return;
    setSending(true);
    setSendError('');
    let { error: err } = await supabase.from('messages').insert({ couple_id: ctx.couple.id, body: card, talk_card: level });
    // Until talk-cards.sql has been run, it goes as a plain message.
    if (err && /talk_card/i.test(err.message ?? '')) {
      ({ error: err } = await supabase.from('messages').insert({ couple_id: ctx.couple.id, body: `${info.emoji} ${card}` }));
    }
    setSending(false);
    if (err) return setSendError(friendlyError(err));
    setSent(key);
  }

  const number = String(Math.min(answeredCount + 1, deck.length)).padStart(2, '0');

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.page }}>
      <ThemeBackdrop />
      <BackHeader title="Talk decks" />
      {!open ? (
        <View style={{ flex: 1, padding: space.xl, justifyContent: 'center', gap: space.md }}>
          <Glyph name="lock" color={c.muted} size={36} />
          <T variant="heading">This deck is still locked</T>
          <T muted>It appears once you and {ctx.partner.name} have both switched it on under Settings, After dark.</T>
          <Button title="Open Settings" onPress={() => router.push('/settings')} />
        </View>
      ) : !table ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.xl }}>
          {error ? <ErrorText>{error}</ErrorText> : <ActivityIndicator color={c.accent} accessibilityLabel="Opening the deck" />}
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ flexGrow: 1, padding: space.lg, paddingTop: 0, gap: space.md, width: '100%', maxWidth: 620, alignSelf: 'center' }}>
          <Row gap={space.md}>
            <DeckArt level={level} size={52} />
            <View style={{ flex: 1, gap: 2 }}>
              <T variant="heading">{info.label}</T>
              <T variant="small" muted>
                {card ? `Card ${number} of ${deck.length}` : `All ${deck.length} cards answered`}
              </T>
            </View>
            <IconButton label="Cards you’ve had" onPress={() => setPast(true)}>
              <Glyph name="clock" color={c.ink} />
            </IconButton>
            {card ? (
              <IconButton label="Shuffle the deck" hint="Mixes the cards you haven’t answered, and draws a new one" onPress={shuffle}>
                <Glyph name="shuffle" color={c.ink} />
              </IconButton>
            ) : null}
          </Row>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: c.surface2, overflow: 'hidden' }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: deck.length, now: answeredCount }}>
            <View style={{ width: `${(answeredCount / deck.length) * 100}%`, height: 6, borderRadius: 3, backgroundColor: main }} />
          </View>
          <T variant="small" muted style={{ textAlign: 'center', minHeight: 20 }} accessibilityLiveRegion="polite">
            {news || (!shared ? 'This deck is only on this phone for now.' : partnerHere ? `${ctx.partner.name} is looking at this card too` : `${ctx.partner.name} sees the same card when they open this deck`)}
          </T>

          {card ? (
            <>
              <View style={{ flexGrow: 1, minHeight: Math.min(400, height * 0.46), marginTop: 6 }}>
                {/* The rest of the deck, peeking out from underneath. */}
                <View style={{ position: 'absolute', left: 18, right: 18, top: -10, height: 60, borderRadius: radius.xl, backgroundColor: alpha(PAPER.edge, 0.45) }} />
                <View style={{ position: 'absolute', left: 9, right: 9, top: -5, height: 60, borderRadius: radius.xl, backgroundColor: PAPER.edge }} />
                <Animated.View
                  accessibilityLiveRegion="polite"
                  style={{
                    flexGrow: 1,
                    borderRadius: 24,
                    backgroundColor: PAPER.page,
                    borderWidth: 1,
                    borderColor: PAPER.edge,
                    padding: space.xl,
                    paddingBottom: space.md,
                    opacity: deal,
                    transform: [
                      { translateY: deal.interpolate({ inputRange: [0, 1], outputRange: [-34, 0] }) },
                      { rotate: deal.interpolate({ inputRange: [0, 1], outputRange: ['-3deg', '0deg'] }) },
                    ],
                  }}>
                  <View style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: space.lg }}>
                    <CardHeart size={34} color={main} />
                    <Hand size={18} color={PAPER.soft} style={{ textAlign: 'center' }}>
                      Something to think about…
                    </Hand>
                    <T variant="title" color={PAPER.ink} style={{ fontSize: card.length > 110 ? 22 : 26, lineHeight: card.length > 110 ? 30 : 35, textAlign: 'center' }}>
                      {card}
                    </T>
                    <T variant="small" color={PAPER.soft} style={{ textAlign: 'center' }}>
                      {TIPS[level]}
                    </T>
                    {partnerLoved ? (
                      <T variant="fine" color={deep} style={{ fontWeight: '700' }}>
                        {loved ? 'You both love this card' : `${ctx.partner.name} loves this card`}
                      </T>
                    ) : null}
                  </View>
                  <View style={{ height: 1, backgroundColor: PAPER.edge, marginTop: space.lg, marginBottom: 4 }} />
                  <Row style={{ justifyContent: 'space-between' }}>
                    {shared ? (
                      <CardAction icon={loved ? 'heart' : 'heartOutline'} label={loved ? 'Favourited' : 'Favourite'} on={loved} color={deep} a11yLabel={loved ? 'Take it out of your favourites' : 'Add it to your favourites'} onPress={() => key && favourite(key)} />
                    ) : (
                      <View />
                    )}
                    <CardAction icon="next" side="end" label="Skip card" color={deep} a11yLabel="Skip this card. It goes to the back of the deck" onPress={skip} />
                  </Row>
                </Animated.View>
              </View>
              <Button title="We’ve both answered" onPress={bothAnswered} />
              <Button
                title={sending ? 'Sending…' : sent === key ? 'Sent. Open the chat' : `Not together? Ask ${ctx.partner.name} in chat`}
                variant="ghost"
                onPress={sent === key ? () => go('/chat') : askInChat}
              />
              <ErrorText>{sendError || error}</ErrorText>
            </>
          ) : (
            <View style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.lg }}>
              <CardHeart size={52} color={main} />
              <T variant="heading" style={{ textAlign: 'center' }}>
                You’ve answered the whole deck
              </T>
              <T muted style={{ textAlign: 'center' }}>
                Every card, talked through together. Look back at the ones you loved, or start it again from the top.
              </T>
              <Button title="See your cards" onPress={() => setPast(true)} />
              <Button
                title="Start the deck again"
                variant="outline"
                onPress={() =>
                  Alert.alert('Start the deck again?', 'All the cards go back in, and your answered list for this deck is cleared for both of you. Favourites stay.', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Start again', onPress: startAgain },
                  ])
                }
              />
              <ErrorText>{error}</ErrorText>
            </View>
          )}
        </ScrollView>
      )}
      <PastCards open={past} onClose={() => setPast(false)} level={level} tableState={state} />
    </SafeAreaView>
  );
}
