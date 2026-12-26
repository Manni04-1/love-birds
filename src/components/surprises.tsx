import { useCallback, useEffect, useState } from 'react';
import { Animated, AppState, Easing, Modal, Pressable, View } from 'react-native';

import { CritterArt } from '@/components/animal-art';
import { useAppLock } from '@/components/app-lock';
import { FloatingHearts } from '@/components/floating-hearts';
import { useReducedMotion } from '@/components/hero';
import { LockNoteSheet } from '@/components/lock-note';
import { Button, ErrorText, Glyph, Row, Sheet, T } from '@/components/ui';
import { heartbeat } from '@/lib/daily';
import { go } from '@/lib/go';
import { useCouple } from '@/lib/session';
import { friendlyError, supabase } from '@/lib/supabase';
import { loadUnseenSurprises, sendSurprise, SURPRISES, type SurpriseKind } from '@/lib/surprises';
import { radius, space, useColors } from '@/lib/theme';

/** Pick something little to send. onSent gets its emoji, to float up the screen. */
export function SurpriseSheet({ open, onClose, partnerName, onSent }: { open: boolean; onClose: () => void; partnerName: string; onSent: (emoji: string) => void }) {
  const c = useColors();
  const [busy, setBusy] = useState<SurpriseKind | null>(null);
  const [error, setError] = useState('');
  const [writing, setWriting] = useState(false);

  async function send(kind: SurpriseKind, emoji: string) {
    if (busy) return;
    setBusy(kind);
    setError('');
    try {
      await sendSurprise(kind);
      heartbeat();
      onSent(emoji);
      onClose();
    } catch (e) {
      setError(friendlyError(e));
    }
    setBusy(null);
  }

  if (writing) return <LockNoteSheet open={open} onClose={() => { setWriting(false); onClose(); }} partnerName={partnerName} onLeft={() => onSent('💌')} />;

  return (
    <Sheet open={open} onClose={onClose}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="heading">Send a little surprise</T>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10}>
          <Glyph name="close" color={c.muted} />
        </Pressable>
      </Row>
      <T variant="small" muted>
        It plays on {partnerName}&apos;s screen as soon as they open Love Birds.
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {SURPRISES.map((s) => (
          <Pressable
            key={s.kind}
            onPress={() => send(s.kind, s.emoji)}
            accessibilityRole="button"
            accessibilityLabel={`Send ${s.label.toLowerCase()}`}
            style={({ pressed }) => ({
              flexBasis: '30%',
              flexGrow: 1,
              alignItems: 'center',
              gap: 4,
              paddingVertical: space.md,
              borderRadius: radius.md,
              backgroundColor: c.surface,
              borderWidth: 1,
              borderColor: c.line,
              opacity: busy && busy !== s.kind ? 0.5 : 1,
              transform: [{ scale: pressed || busy === s.kind ? 0.95 : 1 }],
            })}>
            <T style={{ fontSize: 34, lineHeight: 42 }}>{s.emoji}</T>
            <T variant="small" style={{ fontWeight: '700' }}>
              {s.label}
            </T>
          </Pressable>
        ))}
      </View>
      <ErrorText>{error}</ErrorText>
      <Button title="Leave a note for next time" variant="outline" icon={<Glyph name="mail" color={c.ink} size={18} />} onPress={() => setWriting(true)} />
      <Button
        title="Record a voice note instead"
        variant="outline"
        icon={<Glyph name="mic" color={c.ink} size={18} />}
        onPress={() => {
          onClose();
          go('/chat');
        }}
      />
    </Sheet>
  );
}

/** Your partner's animal runs in with what they sent, and yours hops for joy. */
function Scene({ kind, more, onClose }: { kind: SurpriseKind; more: number; onClose: () => void }) {
  const ctx = useCouple();
  const reduced = useReducedMotion();
  const [t] = useState(() => new Animated.Value(0));
  const [burst, setBurst] = useState(0);
  const [sent, setSent] = useState('');

  useEffect(() => {
    heartbeat();
    const float = setTimeout(() => setBurst(1), reduced ? 0 : 750);
    const anim = Animated.timing(t, { toValue: 1, duration: reduced ? 0 : 1700, easing: Easing.linear, useNativeDriver: true });
    anim.start();
    return () => {
      clearTimeout(float);
      anim.stop();
    };
  }, [t, reduced]);

  if (!ctx) return null;
  const { profile, partner } = ctx;
  const s = SURPRISES.find((x) => x.kind === kind) ?? SURPRISES[0];
  const run = t.interpolate({ inputRange: [0, 0.42, 1], outputRange: [-240, 0, 0], easing: Easing.out(Easing.quad) });
  const step = t.interpolate({ inputRange: [0, 0.08, 0.16, 0.24, 0.32, 0.42, 1], outputRange: [0, -14, 0, -14, 0, 0, 0] });
  const hop = t.interpolate({ inputRange: [0, 0.45, 0.58, 0.7, 0.82, 0.92, 1], outputRange: [0, 0, -26, 0, -14, 0, 0] });
  const pop = t.interpolate({ inputRange: [0, 0.42, 0.58, 0.7, 1], outputRange: [0, 0, 1.25, 1, 1] });

  async function sendBack() {
    try {
      await sendSurprise(kind);
      setSent(`Sent back to ${partner.name}`);
      setBurst((b) => b + 1);
    } catch (e) {
      setSent(friendlyError(e));
    }
  }

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, backgroundColor: 'rgba(0,0,0,0.86)' }} accessibilityViewIsModal>
      {/* They float up behind the words and buttons. */}
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: -1 }}>
        <FloatingHearts burst={burst} emoji={s.emoji} />
      </View>
      <Animated.View style={{ transform: [{ scale: pop }], marginBottom: space.sm }}>
        <T style={{ fontSize: 84, lineHeight: 104 }}>{s.emoji}</T>
      </Animated.View>
      <Row gap={0} style={{ height: 130, alignItems: 'flex-end' }}>
        <Animated.View style={{ transform: [{ translateX: run }, { translateY: step }] }}>
          <CritterArt animal={partner.animal} size={120} fallback="🦜" />
        </Animated.View>
        <Animated.View style={{ transform: [{ translateY: hop }] }}>
          <CritterArt animal={profile.animal} size={120} fallback="🦜" flip />
        </Animated.View>
      </Row>
      <T variant="title" color="#FFFFFF" style={{ textAlign: 'center', marginTop: space.lg }} accessibilityLiveRegion="polite">
        {partner.name} {s.said}
      </T>
      <T variant="small" color="rgba(255,255,255,0.8)" style={{ textAlign: 'center', minHeight: 24, marginTop: 4 }}>
        {sent || (more ? `And ${more} more while you were away` : '')}
      </T>
      <View style={{ gap: space.sm, marginTop: space.lg, width: '100%', maxWidth: 320 }}>
        {!sent && <Button title="Send one back" onPress={sendBack} />}
        <Pressable onPress={onClose} accessibilityRole="button" style={({ pressed }) => ({ alignItems: 'center', padding: space.md, borderRadius: radius.md, backgroundColor: 'rgba(255,255,255,0.14)', opacity: pressed ? 0.7 : 1 })}>
          <T variant="strong" color="#FFFFFF">
            Close
          </T>
        </Pressable>
      </View>
    </View>
  );
}

/** Plays what your partner sent over any screen, once the app is unlocked. */
export function SurpriseHost() {
  const ctx = useCouple();
  const { unlocked } = useAppLock();
  const coupleId = ctx?.couple.id;
  const userId = ctx?.userId;
  const [queue, setQueue] = useState<SurpriseKind[]>([]);

  const check = useCallback(async () => {
    if (!coupleId || !userId || AppState.currentState === 'background') return;
    const kinds = await loadUnseenSurprises(coupleId, userId);
    if (kinds.length) setQueue(kinds);
  }, [coupleId, userId]);

  useEffect(() => {
    if (!coupleId || !unlocked) return;
    const soon = setTimeout(check, 1200);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    const channel = supabase
      .channel(`surprises:${coupleId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'surprises', filter: `couple_id=eq.${coupleId}` }, () => check())
      .subscribe();
    return () => {
      clearTimeout(soon);
      sub.remove();
      supabase.removeChannel(channel);
    };
  }, [coupleId, unlocked, check]);

  function close() {
    setQueue([]);
    supabase.rpc('see_surprises').then(() => {});
  }

  const open = unlocked && queue.length > 0;
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      {open && <Scene kind={queue[0]} more={queue.length - 1} onClose={close} />}
    </Modal>
  );
}
