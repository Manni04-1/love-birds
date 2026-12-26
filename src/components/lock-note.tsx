import { useCallback, useEffect, useState } from 'react';
import { AppState, Modal, Pressable, View } from 'react-native';

import { CritterArt } from '@/components/animal-art';
import { useAppLock } from '@/components/app-lock';
import { FloatingHearts } from '@/components/floating-hearts';
import { Button, ErrorText, Field, Glyph, Hand, Row, Sheet, T } from '@/components/ui';
import { dayLabel, toISODate } from '@/lib/dates';
import { leaveLockNote, loadLockNotes, NOTE_MAX, seeLockNote, takeBackLockNote, waitingNote, type LockNote } from '@/lib/lock-notes';
import { useCouple } from '@/lib/session';
import { friendlyError } from '@/lib/supabase';
import { radius, space, useColors } from '@/lib/theme';

const whenLeft = (n: LockNote) => dayLabel(toISODate(new Date(n.created_at))).replace('Today', 'today').replace('Yesterday', 'yesterday');

/** Write a note that waits for your partner. They find it the next time they open Love Birds. */
export function LockNoteSheet({ open, onClose, partnerName, onLeft }: { open: boolean; onClose: () => void; partnerName: string; onLeft?: () => void }) {
  return (
    <Sheet open={open} onClose={onClose}>
      {open ? <Writer onClose={onClose} partnerName={partnerName} onLeft={onLeft} /> : null}
    </Sheet>
  );
}

function Writer({ onClose, partnerName, onLeft }: { onClose: () => void; partnerName: string; onLeft?: () => void }) {
  const c = useColors();
  const ctx = useCouple();
  const coupleId = ctx?.couple.id;
  const userId = ctx?.userId;
  const [text, setText] = useState('');
  const [mine, setMine] = useState<LockNote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!coupleId || !userId) return;
    let active = true;
    loadLockNotes(coupleId, userId)
      .then((n) => active && setMine(n.mine))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [coupleId, userId]);

  async function run(work: () => Promise<void>, then: () => void) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await work();
      then();
    } catch (e) {
      setError(friendlyError(e));
    }
    setBusy(false);
  }

  const waiting = mine && !mine.seen_at ? mine : null;
  return (
    <>
      <Row style={{ justifyContent: 'space-between' }}>
        <T variant="heading">Leave a note for next time</T>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10}>
          <Glyph name="close" color={c.muted} />
        </Pressable>
      </Row>
      <T variant="small" muted>
        {partnerName} finds it the next time they open Love Birds. No notification, so it&apos;s a surprise.
      </T>
      {waiting ? (
        <View style={{ padding: space.md, gap: space.xs, borderRadius: radius.md, backgroundColor: c.surface2 }}>
          <T variant="small" muted style={{ fontWeight: '700' }}>
            Waiting for {partnerName}
          </T>
          <T>{waiting.body}</T>
          <Pressable onPress={() => run(takeBackLockNote, () => setMine(null))} accessibilityRole="button" hitSlop={8} style={{ alignSelf: 'flex-start' }}>
            <T variant="small" accent style={{ fontWeight: '700' }}>
              Take it back
            </T>
          </Pressable>
        </View>
      ) : mine ? (
        <T variant="small" accent style={{ fontWeight: '700' }}>
          {partnerName} has read your last one ❤️
        </T>
      ) : null}
      <Field label={waiting ? 'Write a new one instead' : 'Your note'} value={text} onChangeText={setText} maxLength={NOTE_MAX} multiline placeholder="I hope something makes you smile today." />
      <T variant="fine" style={{ textAlign: 'right' }}>
        {text.length} of {NOTE_MAX}
      </T>
      <ErrorText>{error}</ErrorText>
      <Button
        title={waiting ? 'Swap the note' : 'Leave it'}
        loading={busy}
        disabled={!text.trim()}
        onPress={() =>
          run(
            () => leaveLockNote(text.trim()),
            () => {
              onLeft?.();
              onClose();
            },
          )
        }
      />
    </>
  );
}

/** Opens the note your partner left, once the app is unlocked. */
export function LockNoteHost() {
  const c = useColors();
  const ctx = useCouple();
  const { unlocked } = useAppLock();
  const coupleId = ctx?.couple.id;
  const userId = ctx?.userId;
  const [note, setNote] = useState<LockNote | null>(null);
  const [writing, setWriting] = useState(false);

  const check = useCallback(async () => {
    if (!coupleId || !userId || AppState.currentState === 'background') return;
    const found = await waitingNote(coupleId, userId).catch(() => null);
    if (found) setNote(found);
  }, [coupleId, userId]);

  useEffect(() => {
    if (!unlocked) return;
    const soon = setTimeout(check, 700);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => {
      clearTimeout(soon);
      sub.remove();
    };
  }, [unlocked, check]);

  if (!ctx) return null;
  const { partner } = ctx;

  function close() {
    if (note) seeLockNote(note.id);
    setNote(null);
  }

  const open = unlocked && !!note;
  return (
    <>
      <Modal visible={open} transparent animationType="fade" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
        {open && note ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, backgroundColor: 'rgba(0,0,0,0.78)' }} accessibilityViewIsModal>
            <CritterArt animal={partner.animal} size={120} fallback="🦜" />
            <View style={{ width: '100%', maxWidth: 380, marginTop: -space.sm, padding: space.xl, gap: space.md, borderRadius: radius.xl, backgroundColor: c.surface }}>
              <T variant="strong" accent style={{ textAlign: 'center' }}>
                A little note from {partner.name}
              </T>
              <Hand size={23} color={c.ink} style={{ textAlign: 'center' }}>
                {note.body}
              </Hand>
              <T variant="fine" style={{ textAlign: 'center' }}>
                Left for you {whenLeft(note)}
              </T>
              <Button
                title="Leave one back"
                onPress={() => {
                  close();
                  setWriting(true);
                }}
              />
              <Button title="Close" variant="ghost" onPress={close} />
            </View>
            <FloatingHearts burst={1} />
          </View>
        ) : null}
      </Modal>
      <LockNoteSheet open={writing} onClose={() => setWriting(false)} partnerName={partner.name} />
    </>
  );
}
