import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { readPage, splitLinks } from '@/components/links';
import { supabase } from './supabase';

/* Which music app a link is from ---------------------------------------- */

export type Service = 'spotify' | 'youtube' | 'apple' | 'boomplay' | 'audiomack' | 'soundcloud' | 'deezer';

export const SERVICES: Record<Service, { label: string; color: string; emoji: string }> = {
  spotify: { label: 'Spotify', color: '#1DB954', emoji: '🟢' },
  youtube: { label: 'YouTube', color: '#FF0033', emoji: '▶️' },
  apple: { label: 'Apple Music', color: '#FA2D48', emoji: '🍎' },
  boomplay: { label: 'Boomplay', color: '#1E8CFF', emoji: '🔵' },
  audiomack: { label: 'Audiomack', color: '#FFA200', emoji: '🟠' },
  soundcloud: { label: 'SoundCloud', color: '#FF5500', emoji: '☁️' },
  deezer: { label: 'Deezer', color: '#A238FF', emoji: '🟣' },
};

const HOSTS: [RegExp, Service][] = [
  [/^(open\.spotify\.com|spotify\.link)$/, 'spotify'],
  [/^((www|m|music)\.)?youtube\.com$|^youtu\.be$/, 'youtube'],
  [/^music\.apple\.com$/, 'apple'],
  [/^(www\.)?boomplay\.com$/, 'boomplay'],
  [/^(www\.)?audiomack\.com$/, 'audiomack'],
  [/^((www|m|on)\.)?soundcloud\.com$/, 'soundcloud'],
  [/^((www\.)?deezer\.com|deezer\.page\.link|link\.deezer\.com)$/, 'deezer'],
];

const hostOf = (url: string) => /^https?:\/\/([^/?#]+)/i.exec(url)?.[1]?.toLowerCase() ?? '';

/** The music app a link opens, or null when it isn't a song link. Matches song_link() in supabase/music.sql. */
export function serviceOf(url: string | null | undefined): Service | null {
  if (!url) return null;
  const host = hostOf(url);
  // A link needs a path to be a song: youtube.com on its own isn't one.
  if (!/^https?:\/\/[^/]+\/./i.test(url)) return null;
  return HOSTS.find(([re]) => re.test(host))?.[1] ?? null;
}

/** The first song link in a message, if it has one. */
export function songLink(text: string | null | undefined): string | null {
  if (!text) return null;
  return splitLinks(text).find((p) => p.url && serviceOf(p.url))?.url ?? null;
}

/** One key per song, so the same song shared twice counts once. Must match song_key() in supabase/music.sql. */
export function songKey(url: string): string {
  if (/^https?:\/\/([a-z]+\.)?(youtube\.com|youtu\.be)\//i.test(url)) {
    const id = /youtu\.be\/([A-Za-z0-9_-]{6,})/.exec(url)?.[1] ?? /[?&]v=([A-Za-z0-9_-]{6,})/.exec(url)?.[1] ?? /\/(?:shorts|live|embed)\/([A-Za-z0-9_-]{6,})/.exec(url)?.[1];
    if (id) return `youtube:${id}`;
  }
  let v = url.replace(/^https?:\/\/(www\.|m\.)?/i, '');
  v = v.replace(/[?#].*$/, '');
  v = v.replace(/\/intl-[A-Za-z_-]+\//, '/');
  v = v.replace(/\/+$/, '');
  const host = v.split('/')[0];
  return host.toLowerCase() + v.slice(host.length);
}

/** The message text without the song link, so the card isn't repeated as a line of text. */
export function withoutLink(text: string | null | undefined, url: string): string {
  return (text ?? '').replace(url, '').replace(/\s+/g, ' ').trim().replace(/\s+[.,;:!?]+$/, '');
}

/* What a song is ---------------------------------------------------------- */

export type SongInfo = { title: string; artist: string | null; cover: string | null };

export type Song = {
  id: string;
  couple_id: string;
  added_by: string;
  message_id: string | null;
  url: string;
  key: string;
  title: string | null;
  artist: string | null;
  cover: string | null;
  note: string | null;
  vibe: 'repeat' | 'skip' | null;
  vibe_at: string | null;
  ours_at: string | null;
  created_at: string;
};

/** Takes "(Official Video)" and the like off a song title. */
function tidy(title: string): string {
  return title
    .replace(/\s*[([](official|lyrics?|lyric video|audio|visuali[sz]er|music video|video|hd|hq|4k)[^)\]]*[)\]]/gi, '')
    .replace(/\s*\|\s*official.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const cleanArtist = (a: string) => a.replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim();

/** "Artist - Song" into its two halves, as most music videos are titled. */
function splitDash(title: string): { artist: string; title: string } | null {
  const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(title);
  return m ? { artist: m[1].trim(), title: m[2].trim() } : null;
}

async function json(url: string): Promise<Record<string, unknown> | null> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 7000);
  try {
    const res = await fetch(url, { signal: stop.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const https = (v: string | null) => (v && v.startsWith('https://') ? v : null);

/** Looks up a song's name, artist and cover from its link. Null when the page can't be read. */
export async function lookUpSong(url: string): Promise<SongInfo | null> {
  const service = serviceOf(url);
  if (service === 'youtube') {
    const o = await json(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`);
    const raw = str(o?.title);
    if (raw) {
      const t = tidy(raw);
      const split = splitDash(t);
      return {
        title: (split?.title ?? t).slice(0, 200),
        artist: (split?.artist ?? (str(o?.author_name) ? cleanArtist(str(o?.author_name)!) : null))?.slice(0, 200) ?? null,
        cover: https(str(o?.thumbnail_url)),
      };
    }
  }
  if (service === 'spotify') {
    // Spotify's own lookup gives the name and cover reliably. The artist only shows on the song's page,
    // as "Artist · Song · 2024", sometimes after "Listen to … on Spotify."
    const [o, page] = await Promise.all([json(`https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`), readPage(url)]);
    const parts = (page?.description ?? '')
      .replace(/^.*?on Spotify\.\s*/i, '')
      .split(/\s+·\s+/)
      .map((p) => p.replace(/\.$/, '').trim())
      .filter((p) => p && !/^(song|single|album|ep|playlist|podcast|episode)$/i.test(p) && !/^\d{4}$/.test(p));
    const pageTitle = page && !/^spotify\b/i.test(page.title) ? page.title.replace(/\s*[-|]\s*(song|single|album)?\s*by .*$/i, '').replace(/\s*\|\s*Spotify$/i, '') : null;
    const title = str(o?.title) ?? pageTitle;
    if (!title) return null;
    const artist = parts[0] && parts[0] !== title ? parts[0] : null;
    return { title: tidy(title).slice(0, 200), artist: artist?.slice(0, 200) ?? null, cover: https(str(o?.thumbnail_url)) ?? https(page?.image ?? null) };
  }
  const page = await readPage(url);
  if (!page) return null;
  // Apple Music: "Song by Artist on Apple Music". SoundCloud: "Stream Song by Artist".
  const t = page.title
    .replace(/^stream\s+/i, '')
    .replace(/\s+on (apple music|soundcloud|deezer|audiomack|boomplay).*$/i, '')
    .replace(/\s*\|.*$/, '')
    .replace(/^‎/, '');
  const by = /^(.+?)\s+(?:-\s+single\s+)?by\s+(.+)$/i.exec(t);
  const dash = by ? null : splitDash(t);
  return {
    title: tidy(by?.[1] ?? dash?.title ?? t).slice(0, 200),
    artist: (by?.[2] ?? dash?.artist ?? null)?.slice(0, 200) ?? null,
    cover: https(page.image),
  };
}

const infoCache = new Map<string, SongInfo | null>();
const INFO_KEY = (url: string) => `song-info:${songKey(url)}`;

/** A song's name, artist and cover: from Our soundtrack when it's known, otherwise read from its link once and remembered. */
export function useSongInfo(url: string, song?: Song | null): SongInfo | null {
  const known = song?.title ? { title: song.title, artist: song.artist, cover: song.cover } : null;
  const [found, setFound] = useState<SongInfo | null>(() => infoCache.get(url) ?? null);
  const songId = song?.id;
  const needsSave = !!song && !song.title;
  useEffect(() => {
    if (known) return;
    let alive = true;
    (async () => {
      let info = infoCache.get(url) ?? null;
      if (!infoCache.has(url)) {
        const saved = await AsyncStorage.getItem(INFO_KEY(url)).catch(() => null);
        if (saved) {
          try {
            info = JSON.parse(saved) as SongInfo;
          } catch {
            info = null;
          }
        } else {
          info = await lookUpSong(url);
          if (info) AsyncStorage.setItem(INFO_KEY(url), JSON.stringify(info)).catch(() => {});
        }
        infoCache.set(url, info);
      }
      if (alive) setFound(info);
      // Fill in the soundtrack, so the other phone (and every list) has it straight away.
      if (info && needsSave && songId) {
        supabase.from('songs').update({ title: info.title, artist: info.artist, cover: info.cover }).eq('id', songId).then(() => {});
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, !!known, songId, needsSave]);
  return known ?? found;
}

/* Our soundtrack ---------------------------------------------------------- */

let channels = 0;

async function fetchSongs(coupleId: string): Promise<{ list: Song[]; error: boolean }> {
  const { data, error } = await supabase.from('songs').select('*').eq('couple_id', coupleId).order('created_at', { ascending: false }).limit(1000);
  return { list: (data ?? []) as Song[], error: !!error };
}

async function fetchNowPlaying(coupleId: string): Promise<NowPlaying[] | null> {
  const { data, error } = await supabase.from('now_playing').select('*').eq('couple_id', coupleId);
  return error ? null : ((data ?? []) as NowPlaying[]);
}

/** Every song you've sent each other, newest first, kept up to date live. Missing until music.sql has run. */
export function useSongs(coupleId: string | undefined, userId: string | undefined) {
  const [songs, setSongs] = useState<Song[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [missing, setMissing] = useState(false);
  const [loadedAt, setLoadedAt] = useState('');
  const tag = useRef(++channels);

  const load = useCallback(
    () =>
      coupleId
        ? fetchSongs(coupleId).then(({ list, error }) => {
            setMissing(error);
            setLoadedAt(new Date().toISOString());
            if (!error) setSongs(list);
            setLoaded(true);
          })
        : Promise.resolve(),
    [coupleId],
  );

  useEffect(() => {
    if (!coupleId) return;
    load();
    const ch = supabase
      .channel(`songs:${coupleId}:${tag.current}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'songs', filter: `couple_id=eq.${coupleId}` }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const id = (payload.old as { id?: string }).id;
          setSongs((prev) => prev.filter((s) => s.id !== id));
          return;
        }
        const s = payload.new as Song;
        setLoadedAt(new Date().toISOString());
        setSongs((prev) => {
          const at = prev.findIndex((x) => x.id === s.id);
          if (at < 0) return [s, ...prev].sort((a, b) => b.created_at.localeCompare(a.created_at));
          const next = [...prev];
          next[at] = s;
          return next;
        });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [coupleId, load]);

  // A scheduled message's song stays hidden from your partner until the message arrives.
  const visible = useMemo(() => {
    if (!loadedAt) return songs.filter((s) => s.added_by === userId);
    const cutoff = new Date(loadedAt).getTime() + 60_000;
    return songs.filter((s) => s.added_by === userId || new Date(s.created_at).getTime() <= cutoff);
  }, [songs, userId, loadedAt]);
  const byKey = useMemo(() => new Map(visible.map((s) => [s.key, s])), [visible]);
  const ours = useMemo(() => visible.filter((s) => s.ours_at).sort((a, b) => b.ours_at!.localeCompare(a.ours_at!))[0] ?? null, [visible]);
  const patch = useCallback((id: string, change: Partial<Song>) => setSongs((prev) => prev.map((s) => (s.id === id ? { ...s, ...change } : s))), []);
  const drop = useCallback((id: string) => setSongs((prev) => prev.filter((s) => s.id !== id)), []);
  return { songs: visible, byKey, ours, loaded, missing, reload: load, patch, drop };
}

/** Your partner's verdict on a song you sent. Null takes it back. */
export async function setVibe(songId: string, vibe: 'repeat' | 'skip' | null) {
  const { error } = await supabase.rpc('set_song_vibe', { p_song: songId, p_vibe: vibe });
  return error;
}

/* Now playing -------------------------------------------------------------- */

export type NowPlaying = { user_id: string; couple_id: string; title: string; artist: string | null; url: string | null; cover: string | null; updated_at: string };

/** How long "now playing" counts as now. */
export const NOW_PLAYING_FOR = 3 * 3600_000;

export const isFresh = (np: NowPlaying | null | undefined, now = Date.now()) => !!np && now - new Date(np.updated_at).getTime() < NOW_PLAYING_FOR;

/** What you and your partner are listening to right now (only while it's fresh), kept up to date live. */
export function useNowPlaying(coupleId: string | undefined, userId: string | undefined) {
  const [rows, setRows] = useState<NowPlaying[]>([]);
  const [tick, setTick] = useState(() => Date.now());
  const tag = useRef(++channels);

  const load = useCallback(
    () =>
      coupleId
        ? fetchNowPlaying(coupleId).then((list) => {
            if (list) setRows(list);
            setTick(Date.now());
          })
        : Promise.resolve(),
    [coupleId],
  );

  useEffect(() => {
    if (!coupleId) return;
    load();
    const ch = supabase
      .channel(`now-playing:${coupleId}:${tag.current}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'now_playing', filter: `couple_id=eq.${coupleId}` }, () => load())
      .subscribe();
    // "Now" runs out after a few hours, even if nothing changes.
    const t = setInterval(() => setTick(Date.now()), 60_000);
    return () => {
      clearInterval(t);
      supabase.removeChannel(ch);
    };
  }, [coupleId, load]);

  const mine = rows.find((r) => r.user_id === userId) ?? null;
  const theirs = rows.find((r) => r.user_id !== userId) ?? null;
  return { mine: isFresh(mine, tick) ? mine : null, theirs: isFresh(theirs, tick) ? theirs : null, reload: load };
}

/** Tells your partner what you're listening to. */
export async function setNowPlaying(coupleId: string, userId: string, song: { title: string; artist?: string | null; url?: string | null; cover?: string | null }) {
  const { error } = await supabase.from('now_playing').upsert(
    {
      user_id: userId,
      couple_id: coupleId,
      title: song.title.trim().slice(0, 200),
      artist: song.artist?.trim().slice(0, 200) || null,
      url: song.url ?? null,
      cover: song.cover ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  return error;
}

export async function clearNowPlaying(userId: string) {
  const { error } = await supabase.from('now_playing').delete().eq('user_id', userId);
  return error;
}

/** "Song · Artist", or just the song. */
export const songLine = (s: { title: string; artist?: string | null }) => (s.artist ? `${s.title} · ${s.artist}` : s.title);
