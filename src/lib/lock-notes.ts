import { supabase } from './supabase';

/** A little note waiting for your partner at the lock screen. One each at a time. */
export type LockNote = { id: string; from_user: string; body: string; created_at: string; seen_at: string | null };

export const NOTE_MAX = 140;

/** Read on the lock screen already, so it doesn't open again before the server hears. */
const read = new Set<string>();

/** Yours and your partner's latest. Both null until lock-notes.sql has run, or without a connection. */
export async function loadLockNotes(coupleId: string, userId: string): Promise<{ mine: LockNote | null; theirs: LockNote | null }> {
  const { data } = await supabase.from('lock_notes').select('id, from_user, body, created_at, seen_at').eq('couple_id', coupleId);
  const rows = (data ?? []) as LockNote[];
  return { mine: rows.find((n) => n.from_user === userId) ?? null, theirs: rows.find((n) => n.from_user !== userId) ?? null };
}

export async function waitingNote(coupleId: string, userId: string): Promise<LockNote | null> {
  const { theirs } = await loadLockNotes(coupleId, userId);
  return theirs && !theirs.seen_at && !read.has(theirs.id) ? theirs : null;
}

export async function leaveLockNote(body: string) {
  const { error } = await supabase.rpc('leave_lock_note', { p_body: body });
  if (error) throw error;
}

export async function takeBackLockNote() {
  const { error } = await supabase.rpc('take_back_lock_note');
  if (error) throw error;
}

export function seeLockNote(id: string) {
  read.add(id);
  supabase.rpc('see_lock_note', { p_id: id }).then(() => {});
}
