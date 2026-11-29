import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemeBackdrop } from '@/components/backdrop';
import { BackHeader } from '@/components/game-ui';
import { hotLevel } from '@/components/talk-card';
import { Button, ErrorText, Glyph, Row, T } from '@/components/ui';
import { LEVELS, levelInfo, TALK, unlockedLevels, type Level } from '@/content/games';
import { hashRank, sharedHeat } from '@/lib/games';
import { go } from '@/lib/go';
import { useCouple } from '@/lib/session';
import { friendlyError, supabase } from '@/lib/supabase';
import { radius, space, useColors } from '@/lib/theme';

function shuffled(cards: string[], seed: string) {
  return cards
    .map((text, i) => ({ text, rank: hashRank(seed, String(i)) }))
    .sort((a, b) => a.rank - b.rank)
    .map((x) => x.text);
}

/** A short key for a card, so this phone can remember which cards you've already seen. */
const cardKey = (text: string) => hashRank('talk', text).toString(36);
const seenKey = (level: Level) => `talk-seen:${level}`;
/** How many cards each deck had before the November 2026 batch. */
const FIRST_CARDS = 20;

/**
 * Cards you haven't seen on this phone come first, then the rest, and last the ones you've both
 * talked about. Each part is shuffled.
 */
function ordered(cards: string[], seed: string, seen: Set<string>, talked: Set<string>) {
  const all = shuffled(cards, seed);
  const open = all.filter((c) => !talked.has(cardKey(c)));
  return [...open.filter((c) => !seen.has(cardKey(c))), ...open.filter((c) => seen.has(cardKey(c))), ...all.filter((c) => talked.has(cardKey(c)))];
}

/** The cards you've talked about in this deck, shared by you both. Null until talk-cards.sql has been run. */
async function loadTalked(level: Level): Promise<Set<string> | null> {
  const { data, error } = await supabase.from('talk_talked').select('card_key').eq('level', level);
  if (error) return null;
  return new Set((data ?? []).map((r: { card_key: string }) => r.card_key));
}

/** A small rounded button on the card. */
function CardButton({ icon, label, onPress, hot, busy, a11yLabel, hint }: { icon: 'chat' | 'check'; label: string; onPress: () => void; hot: boolean; busy?: boolean; a11yLabel?: string; hint?: string }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel ?? label}
      accessibilityHint={hint}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        borderRadius: radius.pill,
        backgroundColor: hot ? 'rgba(255,255,255,0.18)' : c.surface2,
        opacity: pressed || busy ? 0.7 : 1,
      })}>
      <Glyph name={icon} color={hot ? c.onAccent : c.accent} size={18} />
      <T variant="small" color={hot ? c.onAccent : c.ink} style={{ fontWeight: '700' }}>
        {label}
      </T>
    </Pressable>
  );
}

const TIPS: Record<Level, string> = {
  light: 'Take turns answering. There are no wrong answers.',
  deep: 'Listen without fixing. Ask one follow-up question before you answer yourself.',
  flirty: 'Keep it playful. Either of you can skip a card.',
  erotic: 'Go at your own pace. Either of you can skip a card or stop, no questions asked.',
};

export default function Talk() {
  const c = useColors();
  const ctx = useCouple();
  const params = useLocalSearchParams<{ level?: string }>();
  const level: Level = LEVELS.some((l) => l.level === params.level) ? (params.level as Level) : 'light';
  const [seed, setSeed] = useState(() => Math.random().toString(36).slice(2));
  const [index, setIndex] = useState(0);
  // The cards already seen when this round started, which sets the order. Cards seen during the round
  // are saved as you go but only change the order on the next shuffle.
  const [seenAtStart, setSeenAtStart] = useState<Set<string> | null>(null);
  const seenNow = useRef<Set<string>>(new Set());
  // The cards you've both talked about: as they were when this round started (which sets the order),
  // and as they are now (which sets the marks). Null when the marks aren't switched on yet.
  const [talkedAtStart, setTalkedAtStart] = useState<Set<string>>(() => new Set());
  const [talked, setTalked] = useState<Set<string> | null>(null);
  // Cards sent into the chat while this deck is open.
  const [sent, setSent] = useState<Set<string>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    const seen = AsyncStorage.getItem(seenKey(level))
      // Before this phone kept track, you'd played the first 20 cards of each deck, so those count as seen.
      .then((raw) => (raw ? (JSON.parse(raw) as string[]) : TALK[level].slice(0, FIRST_CARDS).map(cardKey)))
      .catch(() => [] as string[]);
    Promise.all([seen, loadTalked(level).catch(() => null)]).then(([keys, done]) => {
      if (!live) return;
      seenNow.current = new Set(keys);
      setSeenAtStart(new Set(keys));
      setTalked(done);
      setTalkedAtStart(new Set(done ?? []));
      setIndex(0);
    });
    return () => {
      live = false;
    };
  }, [level]);

  const cards = seenAtStart ? ordered(TALK[level], seed, seenAtStart, talkedAtStart) : [];
  const card = cards.length ? cards[index % cards.length] : null;

  // Remember each card once it's shown.
  useEffect(() => {
    if (!card) return;
    const key = cardKey(card);
    if (seenNow.current.has(key)) return;
    seenNow.current.add(key);
    AsyncStorage.setItem(seenKey(level), JSON.stringify([...seenNow.current])).catch(() => {});
  }, [card, level]);

  if (!ctx) return null;
  const info = levelInfo(level);

  /** Marks a card as talked about, or takes the mark off, for you both. */
  async function markTalked(text: string, on: boolean) {
    if (!ctx || !talked) return null;
    const key = cardKey(text);
    setTalked((prev) => {
      const next = new Set(prev);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
    const { error: err } = on
      ? await supabase.from('talk_talked').upsert({ couple_id: ctx.couple.id, level, card_key: key }, { onConflict: 'couple_id,level,card_key', ignoreDuplicates: true })
      : await supabase.from('talk_talked').delete().eq('couple_id', ctx.couple.id).eq('level', level).eq('card_key', key);
    if (err) {
      // Put the mark back the way it was.
      setTalked((prev) => {
        const next = new Set(prev);
        if (on) next.delete(key);
        else next.add(key);
        return next;
      });
    }
    return err;
  }

  async function toggleTalked() {
    if (!card || !talked || busy) return;
    setError('');
    const err = await markTalked(card, !talked.has(cardKey(card)));
    if (err) setError(friendlyError(err));
  }

  /** Sends this card into the chat, where your partner can swipe on it to answer, and marks it talked about. */
  async function askInChat() {
    if (!ctx || !card || busy) return;
    setBusy(true);
    setError('');
    let { error: err } = await supabase.from('messages').insert({ couple_id: ctx.couple.id, body: card, talk_card: level });
    // Until talk-cards.sql has been run, it goes as a plain message.
    if (err && /talk_card/i.test(err.message ?? '')) {
      ({ error: err } = await supabase.from('messages').insert({ couple_id: ctx.couple.id, body: `${info.emoji} ${card}` }));
    }
    setBusy(false);
    if (err) {
      setError(friendlyError(err));
      return;
    }
    setSent((prev) => new Set(prev).add(card));
    if (talked && !talked.has(cardKey(card))) markTalked(card, true);
  }

  const open = unlockedLevels(sharedHeat(ctx.profile, ctx.partner)).includes(level);
  const fresh = TALK[level].filter((c) => !seenAtStart?.has(cardKey(c)) && !talkedAtStart.has(cardKey(c))).length;
  const hot = hotLevel(level);
  const wasSent = !!card && sent.has(card);
  const isTalked = !!card && !!talked?.has(cardKey(card));
  // Counted as at the start of the round, since that's what set the order.
  const talkedCount = TALK[level].filter((c) => talkedAtStart.has(cardKey(c))).length;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.page }}>
      <ThemeBackdrop />
      <BackHeader title={`${info.emoji} ${info.label} talk deck`} />
      {!open ? (
        <View style={{ flex: 1, padding: space.xl, justifyContent: 'center', gap: space.md }}>
          <Glyph name="lock" color={c.muted} size={36} />
          <T variant="heading">This deck is still locked</T>
          <T muted>It appears once you and {ctx.partner.name} have both switched it on under Settings, After dark.</T>
          <Button title="Open Settings" onPress={() => router.push('/settings')} />
        </View>
      ) : (
        <View style={{ flex: 1, padding: space.lg, gap: space.lg }}>
          <T variant="small" muted style={{ textAlign: 'center' }}>
            {TIPS[level]}
            {seenAtStart && fresh > 0 ? ` ${fresh === 1 ? 'One card' : `${fresh} cards`} you haven't seen yet come first.` : ''}
            {talkedCount > 0 ? ` ${talkedCount === 1 ? 'The one' : `The ${talkedCount}`} you've talked about ${talkedCount === 1 ? 'comes' : 'come'} last.` : ''}
          </T>
          <View
            accessibilityLiveRegion="polite"
            style={{
              flex: 1,
              borderRadius: radius.xl,
              backgroundColor: hot ? c.accent : c.surface,
              borderColor: c.line,
              borderWidth: hot ? 0 : 1,
              padding: space.xxl,
              justifyContent: 'center',
              gap: space.lg,
            }}>
            <T variant="eyebrow" color={hot ? c.onAccent : c.accent}>
              Card {index + 1} of {TALK[level].length}
              {isTalked ? ' · Talked about ✓' : card && seenAtStart && !seenAtStart.has(cardKey(card)) ? ' · New' : ''}
            </T>
            <T variant="title" color={hot ? c.onAccent : c.ink} style={{ fontSize: 30, lineHeight: 38 }}>
              {card}
            </T>
            {card ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                <CardButton
                  hot={hot}
                  busy={busy}
                  icon={wasSent ? 'check' : 'chat'}
                  label={busy ? 'Sending…' : wasSent ? 'Sent · Open chat' : `Ask ${ctx.partner.name} in chat`}
                  a11yLabel={wasSent ? 'Sent to the chat. Open the chat' : undefined}
                  hint={wasSent ? undefined : `Sends this card to the chat for ${ctx.partner.name} to answer`}
                  onPress={wasSent ? () => go('/chat') : askInChat}
                />
                {talked && !wasSent ? (
                  <CardButton
                    hot={hot}
                    icon="check"
                    label={isTalked ? 'Talked about' : 'We talked about this'}
                    a11yLabel={isTalked ? 'Talked about. Tap to take the mark off' : 'Mark as talked about'}
                    hint={isTalked ? undefined : `Marks this card for you and ${ctx.partner.name}, and moves it to the back of the deck`}
                    onPress={toggleTalked}
                  />
                ) : null}
              </View>
            ) : null}
            {error ? <ErrorText>{error}</ErrorText> : null}
          </View>
          <Row gap={space.sm}>
            <Button style={{ flex: 1 }} title="Back" variant="outline" disabled={index === 0} onPress={() => setIndex((i) => Math.max(0, i - 1))} />
            {index < TALK[level].length - 1 ? (
              <Button style={{ flex: 2 }} title="Next card" onPress={() => setIndex((i) => i + 1)} />
            ) : (
              <Button
                style={{ flex: 2 }}
                title="Shuffle and start again"
                onPress={() => {
                  setSeed(Math.random().toString(36).slice(2));
                  setSeenAtStart(new Set(seenNow.current));
                  setTalkedAtStart(new Set(talked ?? []));
                  setIndex(0);
                }}
              />
            )}
          </Row>
        </View>
      )}
    </SafeAreaView>
  );
}
