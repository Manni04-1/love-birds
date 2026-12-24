import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useImperativeHandle, useRef, useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { Animated, PanResponder, TextInput, View } from 'react-native';

import { buzz, MorphIcon } from '@/components/chat-feel';
import { Glyph, IconButton, Row } from '@/components/ui';
import { onComputer } from '@/lib/device';
import { space, tabBarInset, useColors } from '@/lib/theme';

export type ComposerHandle = {
  getText: () => string;
  setText: (text: string) => void;
  focus: () => void;
};

/** How long you press the mic before it counts as holding it, and how far left you slide to cancel. */
const HOLD_AFTER = 280;
export const SLIDE_TO_CANCEL = 110;

/**
 * The round button at the end of the row. A tap records or sends. Holding the mic records for as long as
 * you hold it, and sliding left before letting go throws it away. Holding Send opens the ways to send.
 */
function MainButton({
  label,
  hint,
  talk,
  onTap,
  onHold,
  onHoldEnd,
  slide,
  children,
}: {
  label: string;
  hint?: string;
  /** The button is the mic, so holding it records. */
  talk: boolean;
  onTap: () => void;
  onHold?: () => void;
  onHoldEnd: (cancelled: boolean) => void;
  slide: Animated.Value;
  children: ReactNode;
}) {
  const c = useColors();
  const [down, setDown] = useState(false);
  const [grow] = useState(() => new Animated.Value(1));
  const live = useRef({ talk, onTap, onHold, onHoldEnd });
  useEffect(() => {
    live.current = { talk, onTap, onHold, onHoldEnd };
  });
  const press = useRef<{ timer: ReturnType<typeof setTimeout> | null; held: 'talk' | 'other' | null; far: boolean }>({ timer: null, held: null, far: false });
  // The handlers read the refs only while a finger is down, never during render.
  // eslint-disable-next-line react-hooks/refs
  const [pan] = useState(() => {
    const end = (cancelled: boolean) => {
      const p = press.current;
      if (p.timer) clearTimeout(p.timer);
      p.timer = null;
      const was = p.held;
      p.held = null;
      setDown(false);
      Animated.spring(grow, { toValue: 1, friction: 6, useNativeDriver: true }).start();
      if (was === 'talk') live.current.onHoldEnd(cancelled || p.far);
      else if (!was && !cancelled) live.current.onTap();
      slide.setValue(0);
      p.far = false;
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        const p = press.current;
        p.held = null;
        p.far = false;
        setDown(true);
        slide.setValue(0);
        p.timer = setTimeout(() => {
          const { onHold: hold, talk: talking } = live.current;
          if (!hold) return;
          p.held = talking ? 'talk' : 'other';
          buzz(18);
          if (talking) Animated.spring(grow, { toValue: 1.35, friction: 5, useNativeDriver: true }).start();
          hold();
        }, HOLD_AFTER);
      },
      onPanResponderMove: (_e, g) => {
        const p = press.current;
        if (p.held !== 'talk') return;
        slide.setValue(Math.min(0, g.dx));
        const far = g.dx < -SLIDE_TO_CANCEL;
        if (far && !p.far) buzz(24);
        p.far = far;
      },
      onPanResponderRelease: () => end(false),
      onPanResponderTerminate: () => end(true),
    });
  });
  return (
    <View
      {...pan.panHandlers}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityActions={[{ name: 'activate' }, ...(onHold && !talk ? [{ name: 'longpress' }] : [])]}
      onAccessibilityAction={(e) => (e.nativeEvent.actionName === 'longpress' ? onHold?.() : onTap())}
      hitSlop={6}>
      <Animated.View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accent, opacity: down ? 0.85 : 1, transform: [{ scale: grow }] }}>
        {children}
      </Animated.View>
    </View>
  );
}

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
  onHoldVoice,
  onHoldVoiceEnd,
  held,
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
  /** Holding the mic: starts recording, then sends or throws away what you said when you let go. */
  onHoldVoice: () => void;
  onHoldVoiceEnd: (cancelled: boolean) => void;
  /** Shown in place of the message box while you hold the mic. Gets how far left your finger has slid. */
  held: ((slide: Animated.Value) => ReactNode) | null;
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

  const [slide] = useState(() => new Animated.Value(0));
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
      {held ? held(slide) : null}
      {!held && !editing && !typed && !hasPhotos && (
        <IconButton label="Send love: a hug, a kiss or a sticker" onPress={onSticker}>
          <Glyph name="smile" color={c.ink} />
        </IconButton>
      )}
      {!held && !editing && (
        <IconButton label={hasPhotos ? 'Add more photos' : 'Send photos'} onPress={onPhoto}>
          <Glyph name="photo" color={c.ink} />
        </IconButton>
      )}
      {!held && !editing && !typed && !onComputer && (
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
          // Kept while you hold the mic, so what you typed and the keyboard stay as they were.
          display: held ? 'none' : 'flex',
          flex: 1,
          minHeight: 44,
          maxHeight: 148,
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
      <MainButton
        label={main === 'mic' ? 'Record a voice note' : main === 'check' ? 'Save change' : 'Send'}
        talk={main === 'mic'}
        onTap={main === 'mic' ? onVoice : onSend}
        onHold={main === 'mic' ? onHoldVoice : main === 'send' && typed && !hasPhotos ? onEffects : undefined}
        onHoldEnd={onHoldVoiceEnd}
        slide={slide}
        hint={
          main === 'mic'
            ? 'Or hold it while you talk, and let go to send'
            : main === 'send' && typed && !hasPhotos
              ? 'Hold to send it loud, whispered, as a secret, or with hearts, confetti, kisses or stars'
              : undefined
        }>
        <MorphIcon name={main} color={c.onAccent} />
      </MainButton>
    </Row>
  );
}
