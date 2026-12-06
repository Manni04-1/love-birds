import { View } from 'react-native';

import { T } from '@/components/ui';
import { parseISODate } from '@/lib/dates';
import { supabase } from '@/lib/supabase';
import { radius, space, useColors } from '@/lib/theme';

/** Starts the body, so the notification reads as a nudge: "👀 Tell me more: <question>". */
const NUDGE = '👀 Tell me more: ';

/**
 * A daily question sent into the chat with "Tell me more": the nudge and question, then each answer as
 * "Name: answer", separated by blank lines. Kept as plain text so the notification, search and backups read well.
 */
export function dailyBody(question: string, answers: { name: string; body: string }[]) {
  const flat = (s: string) => s.replace(/\s*\n+\s*/g, ' ').trim();
  return [NUDGE + flat(question), ...answers.map((a) => `${flat(a.name)}: ${flat(a.body)}`)].join('\n\n');
}

export function parseDailyBody(body: string) {
  const [first = '', ...rest] = body.split('\n\n');
  const question = first.startsWith(NUDGE) ? first.slice(NUDGE.length) : first;
  const answers = rest.map((line) => {
    const at = line.indexOf(': ');
    return at > 0 ? { name: line.slice(0, at), text: line.slice(at + 2) } : { name: '', text: line };
  });
  return { question, answers };
}

/** "Sat 5 Dec": the day the question was for. It stays the same as the chat gets older. */
export const dailyDayLabel = (day: string) => parseISODate(day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

/** The chat's one-line version, for quotes and notifications. */
export const dailySnippet = (body: string | null | undefined) => `👀 Tell me more: ${parseDailyBody(body ?? '').question}`;

/**
 * Sends a day's question and both answers into the chat. Until daily-talk.sql has been run, it goes as a
 * plain message. Returns the new message's id.
 */
export async function sendDailyToChat(coupleId: string, day: string, body: string): Promise<{ id?: string; error?: { message?: string } }> {
  let { data, error } = await supabase.from('messages').insert({ couple_id: coupleId, body, daily_day: day }).select('id').single();
  if (error && /daily_day/i.test(error.message ?? '')) {
    ({ data, error } = await supabase.from('messages').insert({ couple_id: coupleId, body }).select('id').single());
  }
  if (error) return { error };
  return { id: (data as { id: string } | null)?.id };
}

/**
 * A daily question in the chat: the day, the question, and both answers. The one who sent it wants to
 * hear more, so the other sees a nudge to reply until they have.
 */
export function DailyCardBubble({
  day,
  body,
  myName,
  senderName,
  mine,
  answerHint,
}: {
  day: string;
  body: string;
  myName: string;
  senderName: string;
  mine: boolean;
  answerHint?: boolean;
}) {
  const c = useColors();
  const { question, answers } = parseDailyBody(body);
  return (
    <View
      style={{
        width: 270,
        borderRadius: radius.lg,
        backgroundColor: c.surface,
        borderWidth: 1,
        borderColor: c.line,
        paddingHorizontal: space.lg,
        paddingVertical: space.lg,
        gap: space.sm,
      }}>
      <T variant="eyebrow" color={c.accent}>
        {`📝 Daily question · ${dailyDayLabel(day)}`}
      </T>
      <T variant="small" muted style={{ fontStyle: 'italic' }}>
        {mine ? 'You asked to hear more 👀' : `${senderName} wants to hear more 👀`}
      </T>
      <T variant="strong" style={{ fontSize: 18, lineHeight: 24 }}>
        {question}
      </T>
      {answers.map((a, i) => (
        <View key={i} style={{ borderLeftWidth: 3, borderLeftColor: c.accent, paddingLeft: space.sm, marginTop: 2 }}>
          {a.name ? (
            <T variant="small" muted style={{ fontWeight: '700' }}>
              {a.name === myName ? 'You' : a.name}
            </T>
          ) : null}
          <T variant="small">{a.text}</T>
        </View>
      ))}
      {answerHint ? (
        <T variant="fine" muted>
          Swipe right on it to tell them more
        </T>
      ) : null}
    </View>
  );
}
