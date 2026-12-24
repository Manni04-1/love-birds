import { supabase } from './supabase';

export type SurpriseKind = 'hug' | 'kiss' | 'flowers' | 'chocolate' | 'dance' | 'sunshine';

/** Little things to send. `said` finishes "Panda …" on your partner's screen. The keys match supabase/love-jar.sql. */
export const SURPRISES: { kind: SurpriseKind; emoji: string; label: string; said: string }[] = [
  { kind: 'hug', emoji: '🤗', label: 'A hug', said: 'sent you a big hug' },
  { kind: 'kiss', emoji: '💋', label: 'A kiss', said: 'blew you a kiss' },
  { kind: 'flowers', emoji: '💐', label: 'Flowers', said: 'sent you flowers' },
  { kind: 'chocolate', emoji: '🍫', label: 'Chocolates', said: 'sent you chocolates' },
  { kind: 'dance', emoji: '💃', label: 'A dance', said: 'wants to dance with you' },
  { kind: 'sunshine', emoji: '☀️', label: 'Sunshine', said: 'sent you some sunshine' },
];

export async function sendSurprise(kind: SurpriseKind) {
  const { error } = await supabase.rpc('send_surprise', { p_kind: kind });
  if (error) throw error;
}

/** What your partner has sent that hasn't played yet, newest first. Empty until love-jar.sql has run. */
export async function loadUnseenSurprises(coupleId: string, userId: string): Promise<SurpriseKind[]> {
  const { data } = await supabase.from('surprises').select('kind').eq('couple_id', coupleId).neq('from_user', userId).is('seen_at', null).order('created_at', { ascending: false }).limit(20);
  return ((data ?? []) as { kind: SurpriseKind }[]).map((r) => r.kind);
}

let askedOn = '';

/** Now and then a surprise coupon turns up. The database decides when; this only asks, once a day. */
export async function maybeSurpriseCoupon(day: string) {
  if (askedOn === day) return;
  askedOn = day;
  await supabase.rpc('maybe_surprise_coupon');
}
