import { Image } from 'expo-image';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Modal, Platform, Pressable, ScrollView, Vibration, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FloatingHearts } from '@/components/floating-hearts';
import { openLink } from '@/components/links';
import { Avatar, Button, Glyph, IconButton, Row, T, sheetWidth } from '@/components/ui';
import { serviceOf, SERVICES, setNowPlaying } from '@/lib/music';
import { useRoom, type ListenSong } from '@/lib/room';
import { useCouple } from '@/lib/session';
import { friendlyError, supabase } from '@/lib/supabase';
import { alpha, radius, space, useColors } from '@/lib/theme';

/** What floats up both screens while you listen. */
const LISTEN_REACTIONS = ['❤️', '😍', '🔥', '🥺', '😂', '🎉'];

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const buzz = (ms: number) => {
  if (Platform.OS !== 'web') Vibration.vibrate(ms);
};

/** A square cover, or a music note when the song has none. */
export function Cover({ uri, size, round = radius.md }: { uri: string | null | undefined; size: number; round?: number }) {
  const c = useColors();
  return uri ? (
    <Image source={{ uri }} style={{ width: size, height: size, borderRadius: round }} contentFit="cover" transition={150} accessibilityIgnoresInvertColors />
  ) : (
    <View style={{ width: size, height: size, borderRadius: round, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
      <T style={{ fontSize: size * 0.42, lineHeight: size * 0.56 }}>🎵</T>
    </View>
  );
}

/**
 * Listening together: the screen for one song, where you both get it ready, count down 3-2-1 and press
 * play at the same moment, then send hearts that float up both screens while it plays. And the invite
 * that pops up when your partner opens it.
 */
export function ListenTogether() {
  const room = useRoom();
  const [dismissed, setDismissed] = useState<string | null>(null);
  const partnerListen = room.partnerListen;
  // Once your partner leaves, the next time they open it you're asked again.
  if (!partnerListen && dismissed) setDismissed(null);
  const invite = !room.listenSong && partnerListen && partnerListen.song.key !== dismissed ? partnerListen.song : null;
  return (
    <>
      <Invite song={invite} onJoin={() => invite && room.openListen(invite)} onLater={() => invite && setDismissed(invite.key)} />
      {room.listenSong ? <ListenRoom key={room.listenSong.key} song={room.listenSong} /> : null}
    </>
  );
}

function Invite({ song, onJoin, onLater }: { song: ListenSong | null; onJoin: () => void; onLater: () => void }) {
  const c = useColors();
  const ctx = useCouple();
  const [shown, setShown] = useState<ListenSong | null>(song);
  // Keeps the card drawn while it fades away.
  if (song && song !== shown) setShown(song);
  if (!ctx || !shown) return null;
  return (
    <Modal visible={!!song} transparent animationType="fade" onRequestClose={onLater} statusBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'center', padding: space.lg }} onPress={onLater} accessibilityLabel="Not now">
        <Pressable style={{ ...sheetWidth, backgroundColor: c.page, borderRadius: radius.xl, padding: space.lg, gap: space.md, alignItems: 'center' }} accessibilityViewIsModal>
          <T style={{ fontSize: 34, lineHeight: 42 }}>🎧</T>
          <T variant="heading" style={{ textAlign: 'center' }}>
            {`${ctx.partner.name} wants to listen together`}
          </T>
          <Row gap={space.md} style={{ alignSelf: 'stretch', backgroundColor: c.surface, borderRadius: radius.md, padding: space.sm }}>
            <Cover uri={shown.cover} size={56} />
            <View style={{ flex: 1 }}>
              <T variant="strong" numberOfLines={2}>
                {shown.title}
              </T>
              {shown.artist ? (
                <T variant="small" muted numberOfLines={1}>
                  {shown.artist}
                </T>
              ) : null}
            </View>
          </Row>
          <Button title="Join" style={{ alignSelf: 'stretch' }} icon={<T style={{ fontSize: 18 }}>🎶</T>} onPress={onJoin} />
          <Button title="Not now" variant="ghost" style={{ alignSelf: 'stretch' }} onPress={onLater} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

type Phase = 'getting-ready' | 'counting' | 'playing';

function ListenRoom({ song }: { song: ListenSong }) {
  const c = useColors();
  const ctx = useCouple();
  const room = useRoom();
  const { sendListen, onListen, closeListen } = room;
  const [ready, setReady] = useState(false);
  const [phase, setPhase] = useState<Phase>('getting-ready');
  const [count, setCount] = useState(3);
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [asked, setAsked] = useState('');
  const [pop] = useState(() => new Animated.Value(1));
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const phaseRef = useRef<Phase>('getting-ready');
  const readyRef = useRef(false);
  useEffect(() => {
    phaseRef.current = phase;
    readyRef.current = ready;
  });
  const lastSent = useRef(0);

  const partnerHere = room.partnerListen?.song.key === song.key;
  const partnerReady = partnerHere && !!room.partnerListen?.ready;
  const elsewhere = room.partnerListen && !partnerHere ? room.partnerListen.song : null;
  const service = serviceOf(song.url);
  const app = service ? SERVICES[service].label : 'the app';

  const say = useCallback(
    (step: 'here' | 'go' | 'again' | 'bye', isReady = readyRef.current) => {
      lastSent.current = Date.now();
      sendListen({ step, song, ready: isReady });
    },
    [sendListen, song],
  );

  const beat = useCallback(
    (n: number) => {
      pop.setValue(1.6);
      Animated.timing(pop, { toValue: 1, duration: 600, easing: Easing.out(Easing.back(2)), useNativeDriver: true }).start();
      buzz(n === 0 ? 220 : 40);
    },
    [pop],
  );

  const countDown = useCallback(() => {
    if (phaseRef.current !== 'getting-ready') return;
    setPhase('counting');
    phaseRef.current = 'counting';
    let n = 3;
    setCount(n);
    beat(n);
    if (timer.current) clearInterval(timer.current);
    timer.current = setInterval(() => {
      n -= 1;
      setCount(n);
      beat(n);
      if (n <= 0) {
        if (timer.current) clearInterval(timer.current);
        timer.current = null;
        setPhase('playing');
        phaseRef.current = 'playing';
        setStartedAt(Date.now());
        if (ctx) setNowPlaying(ctx.couple.id, ctx.userId, song).catch(() => {});
      }
    }, 1000);
  }, [beat, ctx, song]);

  const reset = useCallback(() => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    setPhase('getting-ready');
    phaseRef.current = 'getting-ready';
    setReady(false);
    readyRef.current = false;
  }, []);

  // Say you're here every few seconds, and goodbye when you leave.
  useEffect(() => {
    say('here');
    const t = setInterval(() => say('here'), 4000);
    return () => {
      clearInterval(t);
      if (timer.current) clearInterval(timer.current);
      sendListen({ step: 'bye', song });
    };
  }, [say, sendListen, song]);

  // What your partner's phone says.
  useEffect(
    () =>
      onListen((sig) => {
        if (sig.song.key !== song.key) return;
        if (sig.step === 'go') countDown();
        else if (sig.step === 'again') reset();
        // Answer straight away when they arrive, so they see you without waiting for the next beat.
        else if (sig.step === 'here' && Date.now() - lastSent.current > 1500) say('here');
      }),
    [onListen, song.key, countDown, reset, say],
  );

  // Both ready: one phone calls it (the other does if that word gets lost).
  const leader = !!ctx && ctx.userId < ctx.partner.id;
  useEffect(() => {
    if (phase !== 'getting-ready' || !ready || !partnerReady) return;
    const t = setTimeout(
      () => {
        if (phaseRef.current !== 'getting-ready') return;
        say('go');
        countDown();
      },
      leader ? 300 : 2500,
    );
    return () => clearTimeout(t);
  }, [phase, ready, partnerReady, leader, say, countDown]);

  useEffect(() => {
    if (phase !== 'playing') return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [phase]);

  if (!ctx) return null;
  const { partner } = ctx;

  function toggleReady() {
    const next = !ready;
    setReady(next);
    readyRef.current = next;
    say('here', next);
  }

  async function ask() {
    setAsked('');
    const { error } = await supabase.rpc('invite_to_listen', { p_song: song.id });
    setAsked(error ? friendlyError(error) : `Sent. ${partner.name}'s phone will buzz with your invite.`);
  }

  function again() {
    say('again', false);
    reset();
  }

  const partnerLine = partnerReady
    ? `${partner.name} is ready ✓`
    : partnerHere
      ? `${partner.name} is here, getting the song ready…`
      : elsewhere
        ? `${partner.name} is on “${elsewhere.title}” instead`
        : room.partnerOnline
          ? `${partner.name} has the app open. They'll see your invite.`
          : `Waiting for ${partner.name} to join`;

  return (
    <Modal visible animationType="slide" onRequestClose={closeListen} statusBarTranslucent navigationBarTranslucent>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.page }}>
        <Row style={{ paddingHorizontal: space.lg, paddingVertical: space.sm }}>
          <IconButton label="Close" onPress={closeListen}>
            <Glyph name="close" color={c.ink} />
          </IconButton>
          <T variant="strong" style={{ fontSize: 18, flex: 1 }}>
            Listen together
          </T>
        </Row>
        <ScrollView contentContainerStyle={{ ...sheetWidth, padding: space.lg, gap: space.lg, alignItems: 'center', paddingBottom: space.xxl }}>
          <Cover uri={song.cover} size={phase === 'playing' ? 180 : 220} round={radius.lg} />
          <View style={{ alignItems: 'center', gap: 2 }}>
            <T variant="heading" style={{ textAlign: 'center' }} numberOfLines={2}>
              {song.title}
            </T>
            {song.artist ? (
              <T muted style={{ textAlign: 'center' }} numberOfLines={1}>
                {song.artist}
              </T>
            ) : null}
          </View>

          {phase === 'counting' ? (
            <Animated.View style={{ alignItems: 'center', transform: [{ scale: pop }] }} accessibilityLiveRegion="assertive">
              <T variant="display" accent style={{ fontSize: count > 0 ? 96 : 64, lineHeight: count > 0 ? 110 : 80 }}>
                {count > 0 ? String(count) : 'Play!'}
              </T>
            </Animated.View>
          ) : phase === 'playing' ? (
            <View style={{ alignSelf: 'stretch', alignItems: 'center', gap: space.md }}>
              <T variant="strong" accent>
                {`▶ Playing together · ${clock(now - startedAt)}`}
              </T>
              <T variant="small" muted style={{ textAlign: 'center' }}>
                Tap to send a feeling. It floats up both your screens.
              </T>
              <Row gap={space.sm} style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
                {LISTEN_REACTIONS.map((e) => (
                  <Pressable
                    key={e}
                    onPress={() => room.sendHearts(e)}
                    accessibilityRole="button"
                    accessibilityLabel={`Send ${e}`}
                    style={({ pressed }) => ({
                      width: 54,
                      height: 54,
                      borderRadius: 27,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: c.surface,
                      borderWidth: 1,
                      borderColor: c.line,
                      transform: [{ scale: pressed ? 0.88 : 1 }],
                    })}>
                    <T style={{ fontSize: 26, lineHeight: 32 }}>{e}</T>
                  </Pressable>
                ))}
              </Row>
              <Row gap={space.sm} style={{ alignSelf: 'stretch' }}>
                <Button title={`Open in ${app}`} variant="outline" style={{ flex: 1, paddingHorizontal: space.md }} onPress={() => openLink(song.url)} />
                <Button title="Again" variant="outline" style={{ flex: 1, paddingHorizontal: space.md }} icon={<Glyph name="repeat" color={c.ink} size={18} />} onPress={again} />
              </Row>
            </View>
          ) : (
            <View style={{ alignSelf: 'stretch', gap: space.md }}>
              <Step n={1} done={false} text={`Open the song in ${app}, then pause it right at the start and come back here.`}>
                <Button title={`Open in ${app}`} variant="outline" onPress={() => openLink(song.url)} />
              </Step>
              <Step n={2} done={ready} text="Tap Ready. When you're both ready, it counts down 3, 2, 1 on both phones.">
                <Button title={ready ? 'Ready ✓ (tap to undo)' : "I'm ready"} variant={ready ? 'dark' : 'primary'} onPress={toggleReady} />
              </Step>
              <Step n={3} done={false} text="On Play!, press play. The play button in your notifications works without leaving this screen." />
              <Row gap={space.md} style={{ padding: space.md, borderRadius: radius.md, backgroundColor: alpha(c.accent, partnerReady ? 0.16 : 0.08) }}>
                <Avatar name={partner.name} animal={partner.animal} partner size={40} />
                <T variant="small" style={{ flex: 1, fontWeight: '700' }} color={partnerReady ? c.accent : c.ink}>
                  {partnerLine}
                </T>
              </Row>
              {!partnerHere && (
                <>
                  <Button title={`Ask ${partner.name} to join`} variant="ghost" icon={<Glyph name="bell" color={c.accent} size={18} />} onPress={ask} />
                  {asked ? (
                    <T variant="small" muted style={{ textAlign: 'center' }}>
                      {asked}
                    </T>
                  ) : null}
                </>
              )}
            </View>
          )}
        </ScrollView>
        <FloatingHearts burst={room.hearts} emoji={room.heartsEmoji} />
      </SafeAreaView>
    </Modal>
  );
}

function Step({ n, done, text, children }: { n: number; done: boolean; text: string; children?: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ gap: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line }}>
      <Row gap={space.sm} style={{ alignItems: 'flex-start' }}>
        <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: done ? c.accent : c.surface2, alignItems: 'center', justifyContent: 'center' }}>
          {done ? (
            <Glyph name="check" color={c.onAccent} size={16} />
          ) : (
            <T variant="small" style={{ fontWeight: '800' }}>
              {String(n)}
            </T>
          )}
        </View>
        <T variant="small" style={{ flex: 1 }}>
          {text}
        </T>
      </Row>
      {children}
    </View>
  );
}
