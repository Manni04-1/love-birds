import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Linking, Pressable, View, type StyleProp, type TextStyle } from 'react-native';

import { T } from '@/components/ui';

// A web address: starts with http(s):// or www., and doesn't end with the punctuation around it.
const URL_RE = /\b((?:https?:\/\/|www\.)[^\s<>"]+[^\s<>".,;:!?')\]}])/gi;

/** Splits text into plain parts and links. */
export function splitLinks(text: string): { text: string; url: string | null }[] {
  const parts: { text: string; url: string | null }[] = [];
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    const at = m.index ?? 0;
    if (at > last) parts.push({ text: text.slice(last, at), url: null });
    parts.push({ text: m[0], url: m[0].toLowerCase().startsWith('www.') ? `https://${m[0]}` : m[0] });
    last = at + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), url: null });
  return parts;
}

export const firstLink = (text: string | null | undefined) => (text ? (splitLinks(text).find((p) => p.url)?.url ?? null) : null);

export function openLink(url: string) {
  Linking.openURL(url).catch(() => {});
}

/** Message text where links are underlined and open in the browser when tapped. */
export function LinkedText({ text, color, style }: { text: string; color: string; style?: StyleProp<TextStyle> }) {
  const parts = splitLinks(text);
  if (!parts.some((p) => p.url)) {
    return (
      <T color={color} style={style}>
        {text}
      </T>
    );
  }
  return (
    <T color={color} style={style}>
      {parts.map((p, i) =>
        p.url ? (
          <T key={i} color={color} onPress={() => openLink(p.url!)} accessibilityRole="link" style={{ textDecorationLine: 'underline', fontWeight: '600' }}>
            {p.text}
          </T>
        ) : (
          p.text
        ),
      )}
    </T>
  );
}

type Preview = { title: string; site: string; image: string | null };

const cache = new Map<string, Preview | null>();
const KEY = (url: string) => `link-preview:${url}`;

const decode = (s: string) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();

/** A meta tag's content, whichever order its attributes come in. */
function meta(html: string, names: string[]): string | null {
  for (const n of names) {
    const a = new RegExp(`<meta[^>]+(?:property|name)=["']${n}["'][^>]*?content=(["'])([\\s\\S]*?)\\1`, 'i').exec(html);
    const b = new RegExp(`<meta[^>]+content=(["'])([\\s\\S]*?)\\1[^>]*?(?:property|name)=["']${n}["']`, 'i').exec(html);
    const v = (a ?? b)?.[2];
    if (v && decode(v)) return decode(v);
  }
  return null;
}

/** What a web page says about itself: its title, description, site name and picture. */
export type PageInfo = Preview & { description: string | null };

/** Reads a page's title, site name and picture, the way chat apps show a link. */
export async function readPage(url: string): Promise<PageInfo | null> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 7000);
  try {
    // Some sites (Spotify among them) only describe a page to something that looks like a browser.
    const res = await fetch(url, {
      signal: stop.signal,
      headers: { Accept: 'text/html', 'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36' },
    });
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('html')) return null;
    const html = (await res.text()).slice(0, 400_000);
    const title = meta(html, ['og:title', 'twitter:title']) ?? (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ? decode(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)![1]) : null);
    if (!title) return null;
    const host = new URL(res.url || url).hostname.replace(/^www\./, '');
    let image = meta(html, ['og:image', 'og:image:url', 'twitter:image']);
    if (image) {
      try {
        image = new URL(image, res.url || url).toString();
        if (!image.startsWith('https://')) image = null;
      } catch {
        image = null;
      }
    }
    const description = meta(html, ['og:description', 'twitter:description', 'description']);
    return { title: title.slice(0, 200), site: meta(html, ['og:site_name']) ?? host, image, description: description ? description.slice(0, 300) : null };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function useLinkPreview(url: string): Preview | null {
  const [preview, setPreview] = useState<Preview | null>(() => cache.get(url) ?? null);
  useEffect(() => {
    if (cache.has(url)) return;
    let alive = true;
    (async () => {
      let found: Preview | null = null;
      const saved = await AsyncStorage.getItem(KEY(url)).catch(() => null);
      if (saved) {
        try {
          found = JSON.parse(saved) as Preview;
        } catch {
          found = null;
        }
      } else {
        const page = await readPage(url);
        found = page ? { title: page.title, site: page.site, image: page.image } : null;
        // Pages that couldn't be read are tried again next time the app opens.
        if (found) AsyncStorage.setItem(KEY(url), JSON.stringify(found)).catch(() => {});
      }
      cache.set(url, found);
      if (alive) setPreview(found);
    })();
    return () => {
      alive = false;
    };
  }, [url]);
  return cache.get(url) ?? preview;
}

/** The card under a message with a link: the page's picture, title and site. Tap to open it. */
export function LinkPreview({ url, ink, fine }: { url: string; ink: string; fine: string }) {
  const preview = useLinkPreview(url);
  if (!preview) return null;
  return (
    <Pressable
      onPress={() => openLink(url)}
      accessibilityRole="link"
      accessibilityLabel={`${preview.title}, ${preview.site}. Opens in your browser`}
      style={({ pressed }) => ({ marginHorizontal: 8, marginBottom: 8, borderRadius: 10, overflow: 'hidden', backgroundColor: 'rgba(127,127,127,0.15)', opacity: pressed ? 0.75 : 1, width: 240 })}>
      {preview.image ? <Image source={{ uri: preview.image }} style={{ width: '100%', aspectRatio: 1.91 }} contentFit="cover" transition={150} accessibilityIgnoresInvertColors /> : null}
      <View style={{ paddingHorizontal: 10, paddingVertical: 8, gap: 2 }}>
        <T variant="small" color={ink} numberOfLines={2} style={{ fontWeight: '700' }}>
          {preview.title}
        </T>
        <T variant="fine" color={fine} numberOfLines={1}>
          {preview.site}
        </T>
      </View>
    </Pressable>
  );
}
