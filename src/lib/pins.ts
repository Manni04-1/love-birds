import type { Message } from '@/lib/types';

/** When this person pinned the message, or null if they haven't. Before own-pins.sql has run, a message has one pin at most. */
export function pinnedAt(m: Message, who: string | undefined): string | null {
  // Unsending a message clears pinned_at, and with it everyone's pin.
  if (!who || !m.pinned_at || m.unsent_at) return null;
  if (m.pins) return m.pins[who] ?? null;
  return m.pinned_by === who ? m.pinned_at : null;
}

/** The messages this person pinned, their newest pin first. */
export function pinsOf(list: Message[], who: string | undefined): Message[] {
  const time = (m: Message) => Date.parse(pinnedAt(m, who) ?? '');
  return list.filter((m) => pinnedAt(m, who)).sort((a, b) => time(b) - time(a));
}

/** The message with this person's pin added or taken off, leaving the other person's pin alone. */
export function withPin(m: Message, who: string, on: boolean): Message {
  const pins: Record<string, string> = { ...(m.pins ?? (m.pinned_at && m.pinned_by ? { [m.pinned_by]: m.pinned_at } : {})) };
  delete pins[who];
  if (on) pins[who] = new Date().toISOString();
  const latest = Object.entries(pins).sort(([, a], [, b]) => Date.parse(b) - Date.parse(a))[0];
  return { ...m, pins, pinned_at: latest?.[1] ?? null, pinned_by: latest?.[0] ?? null };
}

/** This person's pins put in the order given, first one first, the way order_pins saves them. */
export function inOrder(ordered: Message[], who: string): Message[] {
  const start = Date.now();
  return ordered.map((m, i) => ({ ...m, pins: { ...(m.pins ?? {}), [who]: new Date(start - i * 1000).toISOString() } }));
}
