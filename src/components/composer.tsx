import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useImperativeHandle, useRef, useState, type ComponentRef, type Ref } from 'react';
import { TextInput } from 'react-native';

import { MorphIcon } from '@/components/chat-feel';
import { Glyph, IconButton, Row } from '@/components/ui';
import { onComputer } from '@/lib/device';
import { space, tabBarInset, useColors } from '@/lib/theme';

export type ComposerHandle = {
  getText: () => string;
  setText: (text: string) => void;
  focus: () => void;
};

/**
 * The message box at the bottom of the chat. It keeps what you type to itself, so typing redraws only
 * this row and not every message above it. A message you haven't sent yet is kept on the phone under
 * `draftKey`, so it's still there after you leave the chat or the app closes.
 */
export function Composer({
  ref,
  draftKey,
  gutter = space.lg,
  editing,
  hasPhotos,
  onSend,
  onLater,
  onSticker,
  onPhoto,
  onCamera,
  onVoice,
  onTyping,
  onEffects,
}: {
  ref: Ref<ComposerHandle>;
  draftKey?: string;
  /** The space either side, so on a computer the box lines up with the messages. */
  gutter?: number;
  editing: boolean;
  /** Photos are waiting to be sent, so the send button shows even with nothing typed. */
  hasPhotos: boolean;
  onSend: () => void;
  onLater: () => void;
  onSticker: () => void;
  onPhoto: () => void;
  /** Takes a photo with the camera and adds it to the photos waiting to be sent. */
  onCamera: () => void;
  onVoice: () => void;
  onTyping: () => void;
  /** Holding Send picks how the message goes: loud, whispered, secret or with an effect. */
  onEffects: () => void;
}) {
  const c = useColors();
  const [text, setText] = useState('');
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const textNow = useRef('');
  // Nothing is saved until the last draft has been read, so an empty box can't wipe it first.
  const draftRead = useRef(false);

  // Brings back what you were writing last time, unless you've already started something new.
  useEffect(() => {
    if (!draftKey) return;
    let alive = true;
    AsyncStorage.getItem(draftKey)
      .then((saved) => {
        if (!alive || !saved || textNow.current) return;
        textNow.current = saved;
        setText(saved);
      })
      .catch(() => {})
      .finally(() => {
        draftRead.current = true;
      });
    return () => {
      alive = false;
    };
  }, [draftKey]);

  // Saves what you're writing a moment after you stop typing. A message you're changing isn't a draft.
  useEffect(() => {
    if (!draftKey || editing || !draftRead.current) return;
    const timer = setTimeout(() => {
      (text.trim() ? AsyncStorage.setItem(draftKey, text) : AsyncStorage.removeItem(draftKey)).catch(() => {});
    }, 400);
    return () => clearTimeout(timer);
  }, [draftKey, editing, text]);

  useImperativeHandle(ref, () => ({
    getText: () => textNow.current,
    setText: (t: string) => {
      textNow.current = t;
      setText(t);
    },
    focus: () => input.current?.focus(),
  }));

  const typed = !!text.trim();
  const main = editing ? 'check' : typed || hasPhotos ? 'send' : 'mic';

  return (
    <Row
      gap={space.sm}
      style={{
        paddingHorizontal: gutter,
        paddingTop: space.sm,
        paddingBottom: tabBarInset + space.sm,
        borderTopWidth: 1,
        borderTopColor: c.line,
        backgroundColor: c.surface,
      }}>
      {!editing && !typed && !hasPhotos && (
        <IconButton label="Send a sticker" onPress={onSticker}>
          <Glyph name="smile" color={c.ink} />
        </IconButton>
      )}
      {!editing && (
        <IconButton label={hasPhotos ? 'Add more photos' : 'Send photos'} onPress={onPhoto}>
          <Glyph name="photo" color={c.ink} />
        </IconButton>
      )}
      {!editing && !typed && !onComputer && (
        <IconButton label="Take a photo" onPress={onCamera}>
          <Glyph name="camera" color={c.ink} />
        </IconButton>
      )}
      <TextInput
        ref={input}
        value={text}
        onChangeText={(t) => {
          textNow.current = t;
          setText(t);
          if (t.trim()) onTyping();
        }}
        // On a computer, Enter sends and Shift+Enter starts a new line.
        onKeyPress={
          onComputer
            ? (e) => {
                const key = e.nativeEvent as unknown as KeyboardEvent;
                if (key.key !== 'Enter' || key.shiftKey || key.isComposing) return;
                e.preventDefault();
                if (main !== 'mic') onSend();
              }
            : undefined
        }
        placeholder={editing ? 'Change your message' : hasPhotos ? 'Add a caption' : 'Message'}
        placeholderTextColor={c.muted}
        accessibilityLabel="Message"
        multiline
        rows={onComputer ? 1 : undefined}
        maxLength={4000}
        style={{
          flex: 1,
          minHeight: 44,
          maxHeight: 120,
          borderWidth: 1.5,
          borderColor: c.line,
          borderRadius: 22,
          paddingHorizontal: 16,
          paddingTop: 11,
          paddingBottom: 11,
          backgroundColor: c.page,
          color: c.ink,
          fontSize: 16,
        }}
      />
      {typed && !editing && !hasPhotos && (
        <IconButton label="Send later" onPress={onLater}>
          <Glyph name="clock" color={c.ink} />
        </IconButton>
      )}
      {/* One main button, always in the same spot: the mic turns into Send as you type, and into a tick while you change a message. */}
      <IconButton
        label={main === 'mic' ? 'Record a voice note' : main === 'check' ? 'Save change' : 'Send'}
        accent
        onPress={main === 'mic' ? onVoice : onSend}
        onLongPress={main === 'send' && typed && !hasPhotos ? onEffects : undefined}
        hint={main === 'send' && typed && !hasPhotos ? 'Hold to send it loud, whispered, as a secret, or with hearts, confetti, kisses or stars' : undefined}>
        <MorphIcon name={main} color={c.onAccent} />
      </IconButton>
    </Row>
  );
}
