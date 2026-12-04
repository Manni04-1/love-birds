import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemeBackdrop } from '@/components/backdrop';
import { Avatar, Button, Card, ErrorText, Field, Glyph, IconButton, Row, T } from '@/components/ui';
import { clockLabel, dayLabel, today } from '@/lib/dates';
import { refreshQuestionReminder } from '@/lib/notifications';
import { useQuestions, type DayAnswers } from '@/lib/questions';
import { useCouple } from '@/lib/session';
import { friendlyError, supabase } from '@/lib/supabase';
import { space, useColors } from '@/lib/theme';

export default function QuestionScreen() {
  const c = useColors();
  const ctx = useCouple();
  const { today: q, past, reload } = useQuestions(ctx?.userId, 14);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');

  useFocusEffect(
    useCallback(() => {
      reload();
      // Check again every 15 seconds so a partner's answer unlocks without leaving the screen.
      const t = setInterval(reload, 15000);
      return () => clearInterval(t);
    }, [reload]),
  );

  if (!ctx) return null;
  const { profile, partner, couple } = ctx;

  async function submit() {
    if (!q?.question) return;
    setError('');
    if (!answer.trim()) return setError('Write something first. Even one line is perfect.');
    setBusy(true);
    const { error: err } = await supabase.from('answers').insert({
      couple_id: couple.id,
      day: q.day,
      question_id: q.question.id,
      body: answer.trim(),
    });
    setBusy(false);
    if (err) return setError(friendlyError(err));
    setAnswer('');
    refreshQuestionReminder();
    await reload();
  }

  async function saveEdit() {
    if (!q?.mine) return;
    setError('');
    if (!draft.trim()) return setError('Write something first. Even one line is perfect.');
    if (draft.trim() === q.mine.body?.trim()) return setEditing(false);
    setBusy(true);
    const { error: err } = await supabase.rpc('edit_answer', { p_day: q.day, p_body: draft.trim() });
    setBusy(false);
    if (err) return setError(friendlyError(err));
    setEditing(false);
    await reload();
  }

  function confirmEdit() {
    Alert.alert('Change your answer?', 'You can change it once. After that it stays as it is.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Save change', onPress: saveEdit },
    ]);
  }

  const todayLabel = today().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.page }}>
      <ThemeBackdrop />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <Row style={{ paddingHorizontal: space.lg, paddingVertical: space.sm }}>
          <IconButton label="Back" onPress={() => router.back()}>
            <Glyph name="back" color={c.ink} />
          </IconButton>
          <T variant="strong" style={{ fontSize: 18 }}>
            Daily question
          </T>
        </Row>
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xxl }} keyboardShouldPersistTaps="handled">
          <T variant="eyebrow">{todayLabel}</T>
          <T variant="title">{q?.question?.text ?? 'Loading…'}</T>

          {q && !q.mine && (
            <>
              <Card>
                <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
                  <Avatar name={partner.name} partner size={38} />
                  <View style={{ flex: 1, gap: 4 }}>
                    <T variant="small" muted style={{ fontWeight: '700' }}>
                      {q.partner ? `${partner.name} answered at ${clockLabel(q.partner.created_at)}` : `${partner.name} hasn't answered yet`}
                    </T>
                    <Row gap={6}>
                      <Glyph name="lock" color={c.muted} size={14} />
                      <T variant="small" muted>
                        Answer to unlock
                      </T>
                    </Row>
                  </View>
                </Row>
              </Card>
              <Field label="Your answer" value={answer} onChangeText={setAnswer} multiline placeholder="Write your answer" maxLength={2000} />
              <ErrorText>{error}</ErrorText>
              <Button title="Share my answer" onPress={submit} loading={busy} />
              <T variant="fine">Neither of you sees the other&apos;s answer until you&apos;ve both replied.</T>
            </>
          )}

          {q?.mine && (
            <>
              <Card>
                <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
                  <Avatar name={profile.name} size={38} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <T variant="small" muted style={{ fontWeight: '700' }}>
                      You{q.mine.edited_at ? ' · edited' : ''}
                    </T>
                    {editing ? (
                      <View style={{ gap: space.sm, marginTop: 4 }}>
                        <Field label="Your new answer" value={draft} onChangeText={setDraft} multiline maxLength={2000} autoFocus />
                        <ErrorText>{error}</ErrorText>
                        <Row gap={space.sm}>
                          <Button style={{ flex: 1 }} title="Cancel" variant="outline" onPress={() => setEditing(false)} />
                          <Button style={{ flex: 1 }} title="Save" onPress={confirmEdit} loading={busy} />
                        </Row>
                      </View>
                    ) : (
                      <T>{q.mine.body}</T>
                    )}
                  </View>
                </Row>
                {!q.mine.edited_at && !editing && (
                  <Pressable
                    onPress={() => {
                      setDraft(q.mine?.body ?? '');
                      setError('');
                      setEditing(true);
                    }}
                    accessibilityRole="button"
                    hitSlop={8}
                    style={{ alignSelf: 'flex-end', marginTop: 4 }}>
                    <T variant="small" accent style={{ fontWeight: '700' }}>
                      ✏️ Change my answer (once)
                    </T>
                  </Pressable>
                )}
              </Card>
              <Card>
                <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
                  <Avatar name={partner.name} partner size={38} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <T variant="small" muted style={{ fontWeight: '700' }}>
                      {partner.name}
                      {q.partner?.body && q.partner.edited_at ? ' · edited' : ''}
                    </T>
                    <T muted={!q.partner?.body}>{q.partner?.body ?? `Waiting for ${partner.name} to answer. You'll both see each other's answers then.`}</T>
                  </View>
                </Row>
              </Card>
              <T variant="fine">A new question arrives tomorrow.</T>
            </>
          )}

          {past.length > 0 && (
            <T variant="strong" style={{ marginTop: space.md }}>
              Earlier questions
            </T>
          )}
          {past.map((p) => (
            <PastQuestion key={p.day} entry={p} partnerName={partner.name} coupleId={couple.id} onAnswered={reload} />
          ))}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** An earlier day's question. A day you missed in the last week can still be answered, which unlocks your partner's answer too. */
function PastQuestion({ entry: p, partnerName, coupleId, onAnswered }: { entry: DayAnswers; partnerName: string; coupleId: string; onAnswered: () => Promise<void> | void }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canAnswer = !p.mine && !!p.question;

  async function submit() {
    if (!p.question) return;
    setError('');
    if (!text.trim()) return setError('Write something first. Even one line is perfect.');
    setBusy(true);
    const { error: err } = await supabase.from('answers').insert({ couple_id: coupleId, day: p.day, question_id: p.question.id, body: text.trim() });
    if (err) {
      setBusy(false);
      return setError(friendlyError(err));
    }
    await onAnswered();
    setBusy(false);
    setOpen(false);
    setText('');
  }

  return (
    <Card>
      <T variant="fine">{dayLabel(p.day)}</T>
      <T variant="strong">{p.question?.text}</T>
      <T variant="small">
        <T variant="small" muted style={{ fontWeight: '700' }}>
          You:{' '}
        </T>
        {p.mine?.body ?? 'No answer yet'}
      </T>
      <T variant="small">
        <T variant="small" muted style={{ fontWeight: '700' }}>
          {partnerName}:{' '}
        </T>
        {p.partner?.body ?? (p.partner ? `Answered. Answer this one to see it.` : 'No answer')}
      </T>
      {canAnswer && !open ? (
        <Button title="Answer it now" variant="outline" onPress={() => setOpen(true)} style={{ marginTop: space.sm, alignSelf: 'flex-start', minHeight: 38, paddingHorizontal: space.md }} />
      ) : null}
      {canAnswer && open ? (
        <View style={{ gap: space.sm, marginTop: space.sm }}>
          <Field label="Your answer" value={text} onChangeText={setText} multiline placeholder="Better late than never" maxLength={2000} autoFocus />
          <ErrorText>{error}</ErrorText>
          <Row gap={space.sm}>
            <Button title="Share my answer" onPress={submit} loading={busy} style={{ flex: 1 }} />
            <Button title="Cancel" variant="ghost" onPress={() => setOpen(false)} disabled={busy} />
          </Row>
          <T variant="fine" color={c.muted}>
            {p.partner ? `${partnerName}'s answer shows once you've shared yours.` : `${partnerName} sees yours once they answer this one too.`}
          </T>
        </View>
      ) : null}
    </Card>
  );
}
