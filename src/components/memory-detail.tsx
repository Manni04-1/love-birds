import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { ChatExcerpt } from '@/components/chat-excerpt';
import { LiquidHeart } from '@/components/chat-feel';
import { Photo } from '@/components/photo';
import { Button, ErrorText, Field, Glyph, Row, Sheet, T } from '@/components/ui';
import { longDate } from '@/lib/dates';
import type { MemoryComment } from '@/lib/memory-comments';
import { friendlyError } from '@/lib/supabase';
import { radius, space, useColors, usePartnerColor } from '@/lib/theme';
import type { Memory } from '@/lib/types';

/** One memory opened up from the timeline or a place: the whole photo, the words, the chat kept with it and everything you've both written under it. */
export function MemoryDetail({
  memory: m,
  userId,
  partnerName,
  comments,
  commentsReady,
  newHeart,
  onClose,
  onOpenPhoto,
  onToggleLove,
  onEdit,
  onDelete,
  onAddComment,
  onDeleteComment,
}: {
  memory: Memory | null;
  userId: string;
  partnerName: string;
  comments: MemoryComment[];
  commentsReady: boolean;
  newHeart: boolean;
  onClose: () => void;
  onOpenPhoto: (m: Memory) => void;
  onToggleLove: (m: Memory) => void;
  onEdit: (m: Memory) => void;
  onDelete: (m: Memory) => void;
  onAddComment: (m: Memory, body: string) => Promise<void>;
  onDeleteComment: (c: MemoryComment) => void;
}) {
  const c = useColors();
  const partnerColor = usePartnerColor();
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const loved = !!m?.memory_loves?.some((l) => l.user_id === userId);
  const partnerLoved = !!m?.memory_loves?.some((l) => l.user_id !== userId);

  async function add() {
    if (!m || !draft.trim()) return;
    setBusy(true);
    setError('');
    try {
      await onAddComment(m, draft);
      setDraft('');
    } catch (e) {
      setError(friendlyError(e));
    }
    setBusy(false);
  }

  const pill = { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.pill, paddingHorizontal: 14, minHeight: 38 } as const;
  return (
    <Sheet
      open={!!m}
      onClose={() => {
        setDraft('');
        setError('');
        onClose();
      }}>
      {m ? (
        <ScrollView style={{ maxHeight: 640, flexShrink: 1 }} contentContainerStyle={{ gap: space.md }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {m.photo_path ? (
            <Pressable onPress={() => onOpenPhoto(m)} accessibilityRole="imagebutton" accessibilityLabel={`Open photo: ${m.caption}`}>
              <Photo path={m.photo_path} style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md }} label={m.caption} />
            </Pressable>
          ) : null}
          <View style={{ gap: 4 }}>
            <T variant="small" accent style={{ fontWeight: '700' }}>
              {longDate(m.happened_on)}
            </T>
            <T style={{ fontSize: 18, lineHeight: 26, fontWeight: '600' }}>{m.caption}</T>
            <T variant="small" muted>
              {[m.place ? `📍 ${m.place}` : null, m.created_by === userId ? 'Added by you' : `Added by ${partnerName}`].filter(Boolean).join(' · ')}
            </T>
          </View>
          {m.chat?.length ? (
            <View style={{ padding: space.md, borderRadius: radius.md, backgroundColor: c.surface }}>
              <ChatExcerpt lines={m.chat} userId={userId} partnerName={partnerName} />
            </View>
          ) : null}
          <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
            <Pressable onPress={() => onToggleLove(m)} accessibilityRole="button" accessibilityState={{ selected: loved }} style={{ ...pill, backgroundColor: loved ? c.accentSoft : c.surface2 }}>
              {loved ? <LiquidHeart animate={newHeart} size={15} /> : <Glyph name="heartOutline" color={c.muted} size={16} />}
              <T variant="small" color={loved ? c.accent : c.ink} style={{ fontWeight: '700' }}>
                {loved && partnerLoved ? 'You both love this' : loved ? 'Loved' : partnerLoved ? `${partnerName} loves this` : 'Love'}
              </T>
            </Pressable>
            {m.created_by === userId ? (
              <>
                <Pressable onPress={() => onEdit(m)} accessibilityRole="button" style={{ ...pill, backgroundColor: c.surface2 }}>
                  <Glyph name="edit" color={c.muted} size={16} />
                  <T variant="small" style={{ fontWeight: '700' }}>
                    Edit
                  </T>
                </Pressable>
                <Pressable onPress={() => onDelete(m)} accessibilityRole="button" accessibilityLabel="Delete this memory" style={{ ...pill, backgroundColor: c.surface2 }}>
                  <Glyph name="trash" color={c.muted} size={16} />
                </Pressable>
              </>
            ) : null}
          </Row>
          {commentsReady ? (
            <View style={{ gap: space.sm }}>
              {comments.map((cm) => {
                const mine = cm.user_id === userId;
                return (
                  <Pressable
                    key={cm.id}
                    onLongPress={mine ? () => onDeleteComment(cm) : undefined}
                    accessibilityHint={mine ? 'Hold to delete your comment' : undefined}
                    style={{ paddingLeft: space.md, paddingVertical: 2, borderLeftWidth: 3, borderLeftColor: mine ? c.accent : partnerColor }}>
                    <T variant="fine" color={mine ? c.accent : partnerColor} style={{ fontWeight: '700' }}>
                      {mine ? 'You' : partnerName}
                    </T>
                    <T>{cm.body}</T>
                  </Pressable>
                );
              })}
              <Field label="Write a comment" value={draft} onChangeText={setDraft} maxLength={500} multiline placeholder="Remember how we laughed…" style={{ minHeight: 64 }} />
              <ErrorText>{error}</ErrorText>
              {draft.trim() ? <Button title="Add comment" onPress={add} loading={busy} /> : null}
            </View>
          ) : null}
        </ScrollView>
      ) : null}
    </Sheet>
  );
}
