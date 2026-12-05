import { Pressable, View } from 'react-native';

import { Cover } from '@/components/listen-together';
import { openLink } from '@/components/links';
import { T } from '@/components/ui';
import { serviceOf, SERVICES, useSongInfo, type Song, type SongInfo } from '@/lib/music';

/** A small rounded button on a song card. */
function Pill({ label, a11y, on, ink, onPress }: { label: string; a11y: string; on?: boolean; ink: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={on === undefined ? undefined : { selected: on }}
      hitSlop={4}
      style={({ pressed }) => ({
        flexGrow: 1,
        alignItems: 'center',
        paddingVertical: 7,
        paddingHorizontal: 8,
        borderRadius: 999,
        backgroundColor: on ? 'rgba(127,127,127,0.38)' : 'rgba(127,127,127,0.16)',
        borderWidth: on ? 1.5 : 0,
        borderColor: ink,
        opacity: pressed ? 0.7 : 1,
      })}>
      <T variant="fine" color={ink} style={{ fontWeight: '800' }} numberOfLines={1}>
        {label}
      </T>
    </Pressable>
  );
}

/**
 * A song sent in the chat, drawn like a little record: cover, name, artist and the app it's on.
 * Play opens it, Together starts listening together, and the one who didn't send it can put it
 * on repeat or say it's not their vibe.
 */
export function SongCard({
  url,
  song,
  mine,
  partnerName,
  ours,
  ink,
  fine,
  onVibe,
  onListen,
}: {
  url: string;
  song: Song | null;
  mine: boolean;
  partnerName: string;
  ours: boolean;
  ink: string;
  fine: string;
  onVibe: (vibe: 'repeat' | 'skip' | null) => void;
  onListen: (info: SongInfo) => void;
}) {
  const info = useSongInfo(url, song);
  const service = serviceOf(url);
  const app = service ? SERVICES[service] : null;
  const title = info?.title ?? (app ? `A song on ${app.label}` : 'A song');
  const vibe = song?.vibe ?? null;
  return (
    <View style={{ marginHorizontal: 8, marginBottom: 8, marginTop: 4, borderRadius: 12, overflow: 'hidden', backgroundColor: 'rgba(127,127,127,0.15)', width: 250, padding: 8, gap: 8 }}>
      <Pressable
        onPress={() => openLink(url)}
        accessibilityRole="link"
        accessibilityLabel={`${title}${info?.artist ? ` by ${info.artist}` : ''}${app ? `, on ${app.label}` : ''}. Opens the song`}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, opacity: pressed ? 0.75 : 1 })}>
        <View>
          <Cover uri={info?.cover} size={62} round={8} />
          <View style={{ position: 'absolute', right: -4, bottom: -4, width: 24, height: 24, borderRadius: 12, backgroundColor: app?.color ?? '#888', alignItems: 'center', justifyContent: 'center' }}>
            <T style={{ fontSize: 11, lineHeight: 14, color: '#FFFFFF', fontWeight: '900' }} allowFontScaling={false}>
              ▶
            </T>
          </View>
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          {ours ? (
            <T variant="fine" color={fine} style={{ fontWeight: '800' }}>
              💞 Our song
            </T>
          ) : null}
          <T variant="small" color={ink} numberOfLines={2} style={{ fontWeight: '800' }}>
            {title}
          </T>
          {info?.artist ? (
            <T variant="fine" color={fine} numberOfLines={1}>
              {info.artist}
            </T>
          ) : null}
          {app ? (
            <T variant="fine" color={fine} numberOfLines={1} style={{ fontWeight: '700' }}>
              {app.label}
            </T>
          ) : null}
        </View>
      </Pressable>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Pill label="▶ Play" a11y={`Play ${title}`} ink={ink} onPress={() => openLink(url)} />
        {song ? <Pill label="🎧 Listen together" a11y={`Listen to ${title} together with ${partnerName}`} ink={ink} onPress={() => onListen(info ?? { title, artist: null, cover: null })} /> : null}
      </View>
      {song && !mine ? (
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Pill label="🔁 On repeat" a11y="On repeat" on={vibe === 'repeat'} ink={ink} onPress={() => onVibe(vibe === 'repeat' ? null : 'repeat')} />
          <Pill label="🙈 Not my vibe" a11y="Not my vibe" on={vibe === 'skip'} ink={ink} onPress={() => onVibe(vibe === 'skip' ? null : 'skip')} />
        </View>
      ) : song && mine && vibe ? (
        <T variant="fine" color={ink} style={{ fontWeight: '800', paddingHorizontal: 4 }}>
          {vibe === 'repeat' ? `${partnerName} has it on repeat 🔁` : `Not ${partnerName}'s vibe 🙈`}
        </T>
      ) : null}
    </View>
  );
}
