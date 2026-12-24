import { useCallback, useState } from 'react';

import { addDays, dayNumber, daysBetween, toISODate, today } from './dates';
import { supabase } from './supabase';
import type { Answer, Question, QuestionCategory } from './types';

let questionCache: Question[] | null = null;

export async function loadQuestions(): Promise<Question[]> {
  if (questionCache) return questionCache;
  const themed = await supabase.from('questions').select('id, text, category').order('id');
  // Before love-jar.sql has run there are no categories to ask for.
  const { data } = themed.error ? await supabase.from('questions').select('id, text').order('id') : themed;
  if (!data) return [];
  questionCache = data as Question[];
  return questionCache;
}

/** The app started with this many questions, which went round every 30 days. */
const FIRST_SET = 30;
/** From this day the new questions (supabase/more-questions.sql) come first, one a day, before any repeats. */
const NEW_FROM = new Date(2026, 11, 20);

/** From this Monday, four days a week have a theme. */
const THEMES_FROM = new Date(2026, 11, 28);
/** Day of the week (0 is Sunday) to its theme. */
const THEME_DAYS: Partial<Record<number, QuestionCategory>> = { 0: 'intimate', 1: 'deep', 3: 'fun', 5: 'flirty' };

export const CATEGORY: Record<QuestionCategory, { emoji: string; label: string }> = {
  fun: { emoji: '🤪', label: 'Fun' },
  deep: { emoji: '🌊', label: 'Deep' },
  flirty: { emoji: '😏', label: 'Flirty' },
  intimate: { emoji: '🕯️', label: 'Intimate' },
};

/** How many themed days fall from THEMES_FROM up to, not including, a day. They don't use up everyday questions. */
function themedDaysBefore(day: Date): number {
  const days = Math.max(0, daysBetween(THEMES_FROM, day));
  let n = Math.floor(days / 7) * Object.keys(THEME_DAYS).length;
  for (let i = days - (days % 7); i < days; i++) if (THEME_DAYS[addDays(THEMES_FROM, i).getDay()]) n++;
  return n;
}

/** The question for a given day. Every couple gets the same one. */
export function questionFor(questions: Question[], date: Date): Question | null {
  if (!questions.length) return null;
  // Only the day counts, not the time (a reminder at 8 PM is still that day's question).
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const inOrder = [...questions].sort((a, b) => a.id - b.id);
  const sorted = inOrder.filter((q) => !q.category);
  const wrap = (list: Question[], n: number) => list[((n % list.length) + list.length) % list.length];
  // Days before the switch keep the question they always had, so the past doesn't change.
  if (day < NEW_FROM) return wrap(sorted.slice(0, FIRST_SET), dayNumber(day));
  // Themed days: the next of that theme, one a week.
  const hasThemes = sorted.length < inOrder.length && day >= THEMES_FROM;
  const theme = hasThemes ? THEME_DAYS[day.getDay()] : undefined;
  const pool = theme ? inOrder.filter((q) => q.category === theme) : [];
  if (pool.length) return wrap(pool, Math.floor(daysBetween(THEMES_FROM, day) / 7));
  // After it, every newer question once, then the first 30, and round again.
  return wrap([...sorted.slice(FIRST_SET), ...sorted.slice(0, FIRST_SET)], daysBetween(NEW_FROM, day) - (hasThemes ? themedDaysBefore(day) : 0));
}

export type DayAnswers = {
  day: string;
  question: Question | null;
  mine: Answer | null;
  /** Present once your partner has answered, even if the text is still hidden. */
  partner: Answer | null;
};

/** How far back a missed question still shows, ready to answer late. */
export const MISSED_DAYS = 7;

/** Today's question plus the last few days, with answers. */
export function useQuestions(userId: string | null | undefined, pastDays = 7) {
  const [todayEntry, setToday] = useState<DayAnswers | null>(null);
  const [past, setPast] = useState<DayAnswers[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!userId) return;
    const t = today();
    const from = toISODate(addDays(t, -pastDays));
    const to = toISODate(t);
    const [questions, { data }] = await Promise.all([
      loadQuestions(),
      supabase.rpc('get_answers', { p_from: from, p_to: to }),
    ]);
    const answers = (data ?? []) as Answer[];
    const byId = new Map(questions.map((q) => [q.id, q]));

    const entryFor = (date: Date): DayAnswers => {
      const day = toISODate(date);
      const rows = answers.filter((a) => a.day === day);
      const mine = rows.find((a) => a.user_id === userId) ?? null;
      const partner = rows.find((a) => a.user_id !== userId) ?? null;
      const qid = (mine ?? partner)?.question_id;
      return { day, question: (qid ? byId.get(qid) : null) ?? questionFor(questions, date), mine, partner };
    };

    setToday(entryFor(t));
    const older: DayAnswers[] = [];
    for (let i = 1; i <= pastDays; i++) {
      const e = entryFor(addDays(t, -i));
      // The last week shows every day, so a missed question can still be answered.
      if (e.mine || e.partner || i <= MISSED_DAYS) older.push(e);
    }
    setPast(older);
    setLoading(false);
  }, [userId, pastDays]);

  return { today: todayEntry, past, loading, reload: load };
}
