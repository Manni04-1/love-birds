import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { Photo } from '@/components/photo';
import { Button, Chip, ErrorText, Field, Glyph, Sheet, T } from '@/components/ui';
import { COVER_ART, COVER_COLORS, type BookCover } from '@/lib/memory-extras';
import { friendlyError } from '@/lib/supabase';
import { radius, space, useColors } from '@/lib/theme';

function Editor({ cover, photos, onSave, onClose }: { cover: BookCover; photos: string[]; onSave: (c: BookCover) => Promise<void>; onClose: () => void }) {
  const c = useColors();
  const [next, setNext] = useState(cover);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    setBusy(true);
    setError('');
    try {
      await onSave({ ...next, title: next.title?.trim() || null, photo_path: next.art === 'photo' ? (next.photo_path ?? photos[0] ?? null) : null });
      onClose();
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  }

  return (
    <>
      <T variant="heading">Your book’s cover</T>
      <Field label="Title" value={next.title ?? ''} onChangeText={(title) => setNext({ ...next, title })} placeholder="Our memory book" maxLength={40} />
      <T variant="small" muted style={{ fontWeight: '700' }}>
        Colour
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
        {COVER_COLORS.map((k) => {
          const on = next.color === k.key;
          return (
            <Pressable
              key={k.key}
              onPress={() => setNext({ ...next, color: k.key })}
              accessibilityRole="radio"
              accessibilityLabel={k.label}
              accessibilityState={{ selected: on }}
              style={{ width: 44, height: 44, borderRadius: 22, padding: 3, borderWidth: 2, borderColor: on ? c.ink : 'transparent' }}>
              <View style={{ flex: 1, borderRadius: 18, backgroundColor: k.color ?? c.accent, alignItems: 'center', justifyContent: 'center' }}>{on ? <Glyph name="check" color={k.color ? '#FFFFFF' : c.onAccent} size={18} /> : null}</View>
            </Pressable>
          );
        })}
      </View>
      <T variant="small" muted style={{ fontWeight: '700' }}>
        On the front
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {COVER_ART.filter((a) => a.key !== 'photo' || photos.length).map((a) => (
          <Chip key={a.key} label={a.label} selected={next.art === a.key} onPress={() => setNext({ ...next, art: a.key })} />
        ))}
      </View>
      {next.art === 'photo' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: space.sm }}>
          {photos.slice(0, 40).map((p) => {
            const on = (next.photo_path ?? photos[0]) === p;
            return (
              <Pressable key={p} onPress={() => setNext({ ...next, photo_path: p })} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel="A photo from your memories" style={{ borderRadius: radius.sm + 3, borderWidth: 2, borderColor: on ? c.accent : 'transparent', padding: 2 }}>
                <Photo path={p} style={{ width: 76, height: 76, borderRadius: radius.sm }} />
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
      <ErrorText>{error}</ErrorText>
      <Button title="Save the cover" onPress={save} loading={busy} />
      <T variant="fine" style={{ textAlign: 'center' }}>
        It changes for both of you.
      </T>
    </>
  );
}

/** Choose the book's title, colour and what's on the front. */
export function CoverEditor({ open, onClose, ...rest }: { open: boolean; cover: BookCover; photos: string[]; onSave: (c: BookCover) => Promise<void>; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose}>
      {open ? <Editor {...rest} onClose={onClose} /> : null}
    </Sheet>
  );
}
