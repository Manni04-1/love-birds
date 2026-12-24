import { useCallback, useEffect, useState } from 'react';

import { supabase } from './supabase';
import type { Memory } from './types';

/* The cover of the memory book ---------------------------------------------- */

export const COVER_COLORS = [
  { key: 'theme', label: 'Theme', color: null },
  { key: 'forest', label: 'Forest', color: '#234A33' },
  { key: 'rose', label: 'Rose', color: '#A83A6E' },
  { key: 'wine', label: 'Wine', color: '#6B2237' },
  { key: 'ocean', label: 'Ocean', color: '#1F5573' },
  { key: 'plum', label: 'Plum', color: '#54376F' },
  { key: 'clay', label: 'Clay', color: '#A2542F' },
  { key: 'ink', label: 'Ink', color: '#24262E' },
] as const;

export const COVER_ART = [
  { key: 'heart', label: 'Heart' },
  { key: 'us', label: 'Us two' },
  { key: 'leaves', label: 'Leaves' },
  { key: 'photo', label: 'A photo' },
] as const;

export type CoverColor = (typeof COVER_COLORS)[number]['key'];
export type CoverArt = (typeof COVER_ART)[number]['key'];
export type BookCover = { title: string | null; color: string; art: string; photo_path: string | null };

export const PLAIN_COVER: BookCover = { title: null, color: 'theme', art: 'heart', photo_path: null };

/** The book's cover, shared by you both. `ready` is false until love-notes.sql has run, and then the cover can't be changed. */
export function useBookCover(coupleId: string | undefined) {
  const [cover, setCover] = useState<BookCover>(PLAIN_COVER);
  const [ready, setReady] = useState(false);
  const load = useCallback(async () => {
    if (!coupleId) return;
    const { data, error } = await supabase.from('book_covers').select('title, color, art, photo_path').eq('couple_id', coupleId).maybeSingle();
    if (error) return;
    setReady(true);
    if (data) setCover(data as BookCover);
  }, [coupleId]);
  const save = useCallback(
    async (next: BookCover) => {
      if (!coupleId) return;
      const { data: user } = await supabase.auth.getSession();
      const { error } = await supabase
        .from('book_covers')
        .upsert({ couple_id: coupleId, ...next, updated_by: user.session?.user.id, updated_at: new Date().toISOString() }, { onConflict: 'couple_id' });
      if (error) throw error;
      setCover(next);
    },
    [coupleId],
  );
  return { cover, ready, load, save };
}

/* Badges for places --------------------------------------------------------- */

/** Firsts you can give a memory. `guess` puts the likely memories first when you pick one. Never change a key. */
export const BADGES: { key: string; emoji: string; title: string; guess: RegExp }[] = [
  { key: 'road-trip', emoji: '🚗', title: 'Our first road trip', guess: /road ?trip|drive|drove|naivasha|nakuru|nanyuki|highway|car\b/i },
  { key: 'beach', emoji: '🏖️', title: 'First beach visit', guess: /beach|ocean|sea\b|coast|diani|mombasa|malindi|watamu|kilifi|lamu|zanzibar|island/i },
  { key: 'abroad', emoji: '🌍', title: 'First adventure abroad', guess: /airport|flight|passport|abroad|zanzibar|dubai|kigali|kampala|arusha|cape town|london|paris/i },
  { key: 'wild', emoji: '🦒', title: 'First time in the wild', guess: /safari|park|mara|amboseli|tsavo|giraffe|lion|camp|hike|mountain|forest|ngong|kenya/i },
  { key: 'staycation', emoji: '🏨', title: 'First stay away together', guess: /hotel|airbnb|lodge|resort|staycation|cabin|weekend/i },
  { key: 'dinner', emoji: '🍽️', title: 'First fancy dinner', guess: /dinner|restaurant|lunch|date night|rooftop/i },
];

export type Badge = { badge: string; memory_id: string };

export function usePlaceBadges(coupleId: string | undefined) {
  const [badges, setBadges] = useState<Badge[]>([]);
  const [ready, setReady] = useState(false);
  const load = useCallback(async () => {
    if (!coupleId) return;
    const { data, error } = await supabase.from('place_badges').select('badge, memory_id').eq('couple_id', coupleId);
    if (error) return;
    setReady(true);
    setBadges((data ?? []) as Badge[]);
  }, [coupleId]);
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);
  const give = async (badge: string, memoryId: string) => {
    if (!coupleId) return;
    await supabase.from('place_badges').delete().eq('couple_id', coupleId).eq('badge', badge);
    const { error } = await supabase.from('place_badges').insert({ couple_id: coupleId, badge, memory_id: memoryId });
    await load();
    if (error) throw error;
  };
  const take = async (badge: string) => {
    if (!coupleId) return;
    const { error } = await supabase.from('place_badges').delete().eq('couple_id', coupleId).eq('badge', badge);
    await load();
    if (error) throw error;
  };
  return { badges, ready, load, give, take };
}

/* Places -------------------------------------------------------------------- */

export type Stop = { place: string; memories: Memory[]; first: string; last: string; days: string[] };

/** Every place you've saved, in the order you first went. Spelling that differs only by capitals or spaces is one place. */
export function placesOf(memories: Memory[]): Stop[] {
  const groups = new Map<string, Memory[]>();
  for (const m of memories) {
    const key = m.place?.trim().replace(/\s+/g, ' ').toLowerCase();
    if (key) groups.set(key, [...(groups.get(key) ?? []), m]);
  }
  return [...groups.values()]
    .map((list) => {
      const days = [...new Set(list.map((m) => m.happened_on))].sort();
      return { place: list[0].place!.trim(), memories: [...list].sort((a, b) => a.happened_on.localeCompare(b.happened_on)), first: days[0], last: days[days.length - 1], days };
    })
    .sort((a, b) => a.first.localeCompare(b.first));
}
