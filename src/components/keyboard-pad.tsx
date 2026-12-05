import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, View, type StyleProp, type ViewStyle } from 'react-native';

/**
 * Keeps what's at the bottom (the message box) just above the keyboard.
 *
 * On Android the app draws edge to edge, so the screen doesn't shrink when the keyboard opens, and
 * KeyboardAvoidingView works out the gap from where the view sits inside its parent, not on the
 * screen. With a pinned message or a "looking back" card above the chat, that sum could come out
 * short and leave the message box behind the keyboard. Here the view's real place on the screen is
 * measured each time the keyboard opens or changes height, and exactly the covered part is padded.
 */
export function KeyboardPad({ children, style, iosOffset = 0 }: { children: ReactNode; style?: StyleProp<ViewStyle>; iosOffset?: number }) {
  const box = useRef<ComponentRef<typeof View>>(null);
  const [pad, setPad] = useState(0);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const show = Keyboard.addListener('keyboardDidShow', (e) => {
      const top = e.endCoordinates.screenY;
      box.current?.measureInWindow((_x: number, y: number, _w: number, h: number) => {
        // If the phone already shrank the screen for the keyboard, nothing is covered.
        setPad(Math.max(0, Math.round(y + h - top)));
      });
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => setPad(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  if (Platform.OS !== 'android') {
    return (
      <KeyboardAvoidingView style={style} behavior="padding" keyboardVerticalOffset={iosOffset}>
        {children}
      </KeyboardAvoidingView>
    );
  }
  return (
    <View ref={box} collapsable={false} style={[style, { paddingBottom: pad }]}>
      {children}
    </View>
  );
}
