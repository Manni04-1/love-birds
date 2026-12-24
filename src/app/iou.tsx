import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DUO, hasArt } from '@/components/animal-art';
import { ThemeBackdrop } from '@/components/backdrop';
import { MoodPicker } from '@/components/daily';
import { FloatingHearts } from '@/components/floating-hearts';
import { BackHeader } from '@/components/game-ui';
import { dailies, IouJar } from '@/components/iou';
import { Button, Card, ErrorText, Field, Glyph, Row, Sheet, T } from '@/components/ui';
import { animalEmoji } from '@/content/animals';
import { FORFEITS } from '@/content/forfeits';
import { Alert } from '@/lib/alert';
import { parseISODate } from '@/lib/dates';
import { onComputer } from '@/lib/device';
import { dayName, daysLeft, forgiveIous, giveForfeit, kindInfo, payIou, useIous, type Slip } from '@/lib/iou';
import { pickPhoto, takePhoto, uploadPhoto, type PickedPhoto } from '@/lib/photos';
import { loadQuestions, questionFor } from '@/lib/questions';
import { useCouple } from '@/lib/session';
import { friendlyError } from '@/lib/supabase';
import { radius, space, useColors } from '@/lib/theme';

const slipKey = (s: Slip) => `${s.day}:${s.kind}`;

/** "Tuesday's photo of the day". */
const slipName = (s: Slip) => `${dayName(s.day)} ${kindInfo(s.kind).short}`;

function leftLabel(s: Slip) {
  const n = daysLeft(s.day);
  return n <= 1 ? 'Last day to pay back' : `${n} days left to pay back`;
}

/** One slip in a list: what it's for, how long is left, and a button. */
function SlipRow({ slip, action, onAction, busy, forfeitNote }: { slip: Slip; action: string; onAction: () => void; busy?: boolean; forfeitNote: string }) {
  const c = useColors();
  return (
    <Row gap={space.md} style={{ paddingVertical: 6 }}>
      <View style={{ width: 40, height: 30, borderRadius: 6, backgroundColor: slip.forfeit ? c.surface2 : '#FFF3B0', alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-4deg' }] }}>
        <T style={{ fontSize: 17, lineHeight: 22 }}>{kindInfo(slip.kind).emoji}</T>
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <T variant="strong" numberOfLines={1}>
          {slipName(slip)}
        </T>
        <T variant="fine" numberOfLines={2}>
          {slip.forfeit ? `${forfeitNote}: ${slip.forfeit.emoji ?? '🎟️'} ${slip.forfeit.title}` : leftLabel(slip)}
        </T>
      </View>
      <Button title={action} variant={action === 'Pay back' ? 'primary' : 'outline'} onPress={onAction} loading={busy} style={{ minHeight: 38, paddingHorizontal: space.md }} />
    </Row>
  );
}

/** Pays one slip back: the same daily as usual, filed under the day you missed. */
function PaySheet({ slip, onClose, onPaid }: { slip: Slip | null; onClose: () => void; onPaid: () => void }) {
  const c = useColors();
  const ctx = useCouple();
  const [question, setQuestion] = useState<{ id: number; text: string } | null>(null);
  const [body, setBody] = useState('');
  const [rose, setRose] = useState('');
  const [thorn, setThorn] = useState('');
  const [bud, setBud] = useState('');
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [shown, setShown] = useState<string | null>(null);

  // Start afresh for each slip.
  const key = slip ? slipKey(slip) : null;
  if (key !== shown) {
    setShown(key);
    setBody('');
    setRose('');
    setThorn('');
    setBud('');
    setPhoto(null);
    setCaption('');
    setError('');
    setQuestion(null);
    if (slip?.kind === 'question') {
      loadQuestions()
        .then((qs) => setQuestion(questionFor(qs, parseISODate(slip.day))))
        .catch(() => setError('Couldn’t load that day’s question. Check your connection.'));
    }
  }

  if (!slip || !ctx) return null;

  async function pay(run: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await run();
      onPaid();
    } catch (e) {
      setError(friendlyError(e));
    }
    setBusy(false);
  }

  async function choose(from: 'camera' | 'library') {
    setError('');
    try {
      const p = from === 'camera' ? await takePhoto() : await pickPhoto();
      if (p) setPhoto(p);
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  if (slip.kind === 'mood') {
    return (
      <MoodPicker
        open
        current={null}
        onClose={onClose}
        onSave={async (emoji, word) => {
          await payIou(slip.day, { kind: 'mood', emoji, word });
          onPaid();
        }}
      />
    );
  }

  return (
    <Sheet open onClose={onClose}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <T variant="eyebrow">Paying back</T>
          <T variant="heading">{slipName(slip)}</T>
        </View>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10}>
          <Glyph name="close" color={c.muted} />
        </Pressable>
      </Row>
      <ScrollView style={{ flexGrow: 0, maxHeight: 420 }} contentContainerStyle={{ gap: space.md }} keyboardShouldPersistTaps="handled">
        {slip.kind === 'question' && (
          <>
            <Card tone="soft">
              <T variant="strong">{question?.text ?? 'Loading…'}</T>
            </Card>
            <Field label="Your answer" value={body} onChangeText={setBody} multiline maxLength={2000} style={{ minHeight: 90 }} placeholder="Better late than never…" />
          </>
        )}
        {slip.kind === 'checkin' && (
          <>
            <Field label="🌹 Rose" placeholder="The best bit of that day" value={rose} onChangeText={setRose} multiline maxLength={500} style={{ minHeight: 60 }} />
            <Field label="🥀 Thorn (optional)" placeholder="The hard bit" value={thorn} onChangeText={setThorn} multiline maxLength={500} style={{ minHeight: 60 }} />
            <Field label="🌱 Bud (optional)" placeholder="Something you were looking forward to" value={bud} onChangeText={setBud} multiline maxLength={500} style={{ minHeight: 60 }} />
          </>
        )}
        {slip.kind === 'photo' && (
          <>
            {photo ? (
              <View style={{ height: 220, borderRadius: radius.md, overflow: 'hidden', backgroundColor: c.surface2 }}>
                <Image source={{ uri: photo.uri }} style={{ flex: 1 }} contentFit="cover" />
              </View>
            ) : (
              <T variant="small" muted>
                Any photo will do: one from that day if you have it, or a moment from right now.
              </T>
            )}
            <Row gap={space.sm}>
              {!onComputer && <Button title="Take one" variant="outline" onPress={() => choose('camera')} style={{ flex: 1 }} />}
              <Button title={photo ? 'Pick another' : 'Pick a photo'} variant="outline" onPress={() => choose('library')} style={{ flex: 1 }} />
            </Row>
            {photo ? <Field label="Caption (optional)" value={caption} onChangeText={setCaption} maxLength={140} /> : null}
          </>
        )}
      </ScrollView>
      <ErrorText>{error}</ErrorText>
      <Button
        title="Pay it back 🫶"
        loading={busy}
        onPress={() =>
          pay(async () => {
            if (slip.kind === 'question') {
              if (!question) throw new Error('The question is still loading.');
              await payIou(slip.day, { kind: 'question', question_id: question.id, body });
            } else if (slip.kind === 'checkin') {
              await payIou(slip.day, { kind: 'checkin', rose, thorn, bud });
            } else if (slip.kind === 'photo') {
              if (!photo) throw new Error('Pick a photo first.');
              const path = await uploadPhoto(ctx.couple.id, photo);
              await payIou(slip.day, { kind: 'photo', path, caption });
            }
          })
        }
      />
    </Sheet>
  );
}

/** Pick a forfeit for your partner's slips. It becomes a love coupon from them to you. */
function ForfeitSheet({ open, slips, partnerName, onClose, onGiven }: { open: boolean; slips: Slip[]; partnerName: string; onClose: () => void; onGiven: (title: string) => void }) {
  const c = useColors();
  const [pick, setPick] = useState<{ emoji: string; title: string } | null>(null);
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function give() {
    const title = (pick?.title ?? custom).trim();
    if (!title) return setError('Pick a forfeit or write your own.');
    setBusy(true);
    setError('');
    try {
      await giveForfeit(slips, title, pick?.emoji ?? '🎟️');
      setPick(null);
      setCustom('');
      onGiven(title);
    } catch (e) {
      setError(friendlyError(e));
    }
    setBusy(false);
  }

  return (
    <Sheet open={open} onClose={onClose}>
      <View style={{ gap: 2 }}>
        <T variant="heading">Pick a forfeit 🎟️</T>
        <T variant="small" muted>
          For {partnerName}&apos;s {dailies(slips.length)}. It lands in your coupon wallet, and the slips clear once {partnerName} makes it happen.
        </T>
      </View>
      <ScrollView style={{ flexGrow: 0, maxHeight: 360 }} contentContainerStyle={{ gap: space.sm }} keyboardShouldPersistTaps="handled">
        {FORFEITS.map((f) => {
          const on = pick?.title === f.title;
          return (
            <Pressable
              key={f.title}
              onPress={() => {
                setPick(on ? null : f);
                setCustom('');
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.md,
                padding: space.md,
                borderRadius: radius.md,
                borderWidth: 2,
                borderColor: on ? c.accent : 'transparent',
                backgroundColor: on ? c.accentSoft : c.surface,
              }}>
              <T style={{ fontSize: 22, lineHeight: 28 }}>{f.emoji}</T>
              <T variant="strong" style={{ flex: 1 }}>
                {f.title}
              </T>
            </Pressable>
          );
        })}
        <Field
          label="Or write your own"
          value={custom}
          onChangeText={(t) => {
            setCustom(t);
            if (t) setPick(null);
          }}
          maxLength={80}
          placeholder="Massage my feet for ten minutes"
        />
      </ScrollView>
      <ErrorText>{error}</ErrorText>
      <Button title="Give the forfeit" onPress={give} loading={busy} disabled={!pick && !custom.trim()} />
    </Sheet>
  );
}

/** The IOU jar: what you owe and can still pay back, and what your partner owes you. */
export default function IouScreen() {
  const c = useColors();
  const ctx = useCouple();
  const coupleId = ctx?.couple.id;
  const { ious, loaded, reload } = useIous(coupleId);
  const [paying, setPaying] = useState<Slip | null>(null);
  const [forfeitOpen, setForfeitOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [burst, setBurst] = useState(0);
  const [burstEmoji, setBurstEmoji] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload]),
  );

  if (!ctx) return null;
  const { partner, profile } = ctx;
  const mine = ious.me?.owed ?? [];
  const theirs = ious.partner?.owed ?? [];
  const theirFree = theirs.filter((s) => !s.forfeit);
  const passesLeft = ious.me?.passes_left ?? 2;
  const passed = ious.me?.passed ?? [];
  const theirPassed = ious.partner?.passed ?? [];

  function celebrate(emoji: string | null, text: string) {
    setBurstEmoji(emoji);
    setBurst((b) => b + 1);
    setNote(text);
  }

  async function forgive(slips: Slip[] | 'all') {
    const key = slips === 'all' ? 'all' : slipKey(slips[0]);
    setBusy(key);
    setError('');
    try {
      await forgiveIous(slips);
      celebrate('💋', slips === 'all' ? `All forgiven. ${partner.name} got a kiss 💋` : `Forgiven, with a kiss 💋`);
      await reload();
    } catch (e) {
      setError(friendlyError(e));
    }
    setBusy(null);
  }

  function forgiveAll() {
    Alert.alert(`Forgive all ${dailies(theirs.length)}?`, `${partner.name}'s jar empties and they get a kiss.`, [
      { text: 'Not yet', style: 'cancel' },
      { text: 'Forgive 💋', onPress: () => forgive('all') },
    ]);
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.page }}>
      <ThemeBackdrop />
      <BackHeader title="IOU jar" home="/" />
      <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xxl }}>
        {loaded && !ious.active ? (
          <Card style={{ gap: space.md, alignItems: 'center' }}>
            {hasArt(profile.animal) && hasArt(partner.animal) ? <Image source={DUO} style={{ width: 170, height: 170 }} contentFit="contain" /> : <IouJar slips={[]} size={96} />}
            <T variant="heading" style={{ textAlign: 'center' }}>
              IOUs are off
            </T>
            <T variant="small" muted style={{ textAlign: 'center' }}>
              {ious.me_on
                ? `You've switched them on. They start once ${partner.name} does too.`
                : ious.partner_on
                  ? `${partner.name} has switched them on. Switch yours on in Settings and missed dailies start counting from tomorrow.`
                  : 'When you both switch them on in Settings, every daily you miss becomes a slip in your jar, until you pay it back.'}
            </T>
            <Button title="Open Settings" variant="outline" onPress={() => router.push('/settings')} />
          </Card>
        ) : null}

        {ious.active ? (
          <>
            <ErrorText>{error}</ErrorText>
            {note ? (
              <Card tone="soft">
                <T variant="strong">{note}</T>
              </Card>
            ) : null}

            {/* Your jar */}
            <Card style={{ gap: space.md }}>
              <Row gap={space.lg}>
                <IouJar slips={mine} size={96} />
                <View style={{ flex: 1, gap: 4 }}>
                  <T variant="eyebrow">Your jar {animalEmoji(profile.animal) ?? ''}</T>
                  <T variant="title" style={{ fontSize: 24, lineHeight: 30 }}>
                    {mine.length ? `You owe ${dailies(mine.length)}` : 'All square 🫶'}
                  </T>
                  <T variant="small" muted>
                    {mine.length
                      ? 'Do them late to pay them back. Slips older than a week fall out of the jar.'
                      : `Nothing owed. ${partner.name} can't say a thing.`}
                  </T>
                </View>
              </Row>
              <Row gap={space.sm} style={{ padding: space.md, borderRadius: radius.md, backgroundColor: c.surface2 }}>
                <T style={{ fontSize: 18 }}>🎟️</T>
                <T variant="small" style={{ flex: 1 }}>
                  {passesLeft === 1 ? '1 free pass' : `${passesLeft} free passes`} left this month
                  {passed.length ? `. Used on ${passed.map((d) => dayName(d).replace(/'s$/, '')).join(' and ')}.` : '. A pass covers a whole missed day, by itself.'}
                </T>
              </Row>
              {mine.map((s) => (
                <SlipRow key={slipKey(s)} slip={s} action="Pay back" onAction={() => setPaying(s)} forfeitNote={`${partner.name} picked a forfeit`} />
              ))}
            </Card>

            {/* Their jar */}
            <Card style={{ gap: space.md }}>
              <Row gap={space.lg}>
                <IouJar slips={theirs} size={96} />
                <View style={{ flex: 1, gap: 4 }}>
                  <T variant="eyebrow">
                    {partner.name}&apos;s jar {animalEmoji(partner.animal) ?? ''}
                  </T>
                  <T variant="title" style={{ fontSize: 24, lineHeight: 30 }}>
                    {theirs.length ? `Owes you ${dailies(theirs.length)}` : 'All square 🫶'}
                  </T>
                  <T variant="small" muted>
                    {theirs.length
                      ? theirFree.length >= 3
                        ? 'Forgive them with a kiss, or pick a forfeit.'
                        : 'Forgive them with a kiss, or wait for them to pay up. At 3 you can pick a forfeit.'
                      : theirPassed.length
                        ? `${partner.name} used a free pass this week.`
                        : `${partner.name} has kept up with everything.`}
                  </T>
                </View>
              </Row>
              {theirs.length ? (
                <Row gap={space.sm}>
                  <Button title="Forgive all 💋" variant="outline" onPress={forgiveAll} loading={busy === 'all'} style={{ flex: 1 }} />
                  {theirFree.length >= 3 ? <Button title="Pick a forfeit" onPress={() => setForfeitOpen(true)} style={{ flex: 1 }} /> : null}
                </Row>
              ) : null}
              {theirs.map((s) => (
                <SlipRow key={slipKey(s)} slip={s} action="Forgive" busy={busy === slipKey(s)} onAction={() => forgive([s])} forfeitNote="In a forfeit" />
              ))}
            </Card>

            <T variant="fine" style={{ textAlign: 'center' }}>
              Counting {ious.kinds.map((k) => kindInfo(k).short).join(', ')}. Change it in Settings.
            </T>
          </>
        ) : null}
      </ScrollView>

      <PaySheet
        slip={paying}
        onClose={() => setPaying(null)}
        onPaid={() => {
          const left = mine.length - 1;
          setPaying(null);
          celebrate(null, left > 0 ? `Paid back! ${dailies(left)} to go.` : `All paid back. ${partner.name} has been told 🫶`);
          reload();
        }}
      />
      <ForfeitSheet
        open={forfeitOpen}
        slips={theirFree}
        partnerName={partner.name}
        onClose={() => setForfeitOpen(false)}
        onGiven={(title) => {
          setForfeitOpen(false);
          celebrate('🎟️', `Forfeit given: ${title}. It's in your coupon wallet.`);
          reload();
        }}
      />
      <FloatingHearts burst={burst} emoji={burstEmoji} />
    </SafeAreaView>
  );
}
