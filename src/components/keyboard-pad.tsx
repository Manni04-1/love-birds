import { useCallback, useRef, type ComponentRef, type ReactNode } from 'react';
import { Dimensions, KeyboardAvoidingView, Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { KeyboardState, useAnimatedKeyboard, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

/**
 * Keeps what's at the bottom (the message box) just above the keyboard.
 *
 * On Android the app draws edge to edge, so the screen doesn't shrink when the keyboard opens. The
 * keyboard's height comes straight from the phone's window insets (Reanimated's keyboard tracking),
 * frame by frame, so it follows the keyboard up and back down and can't get stuck open. Only the part
 * of the chat the keyboard actually covers is padded: the tab bar and the phone's own buttons below
 * the chat are taken off.
 */
export function KeyboardPad({ children, style, iosOffset = 0 }: { children: ReactNode; style?: StyleProp<ViewStyle>; iosOffset?: number }) {
  if (Platform.OS !== 'android') {
    return (
      <KeyboardAvoidingView style={style} behavior="padding" keyboardVerticalOffset={iosOffset}>
        {children}
      </KeyboardAvoidingView>
    );
  }
  return <AndroidPad style={style}>{children}</AndroidPad>;
}

function AndroidPad({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  // Height measured from the very bottom of the screen, the same way the chat's place is measured.
  const keyboard = useAnimatedKeyboard({ isStatusBarTranslucentAndroid: true, isNavigationBarTranslucentAndroid: true });
  const box = useRef<ComponentRef<typeof View>>(null);
  // How far the bottom of the chat sits above the bottom of the screen (the tab bar and phone buttons).
  const below = useSharedValue(0);

  const measure = useCallback(() => {
    box.current?.measureInWindow((_x: number, y: number, _w: number, h: number) => {
      below.value = Math.max(0, Dimensions.get('screen').height - (y + h));
    });
  }, [below]);

  const padded = useAnimatedStyle(() => {
    const s = keyboard.state.value;
    const open = s === KeyboardState.OPEN || s === KeyboardState.OPENING || s === KeyboardState.CLOSING;
    return { paddingBottom: open ? Math.max(0, keyboard.height.value - below.value) : 0 };
  });

  return (
    <View ref={box} collapsable={false} style={style} onLayout={measure}>
      <Animated.View style={[{ flex: 1 }, padded]}>{children}</Animated.View>
    </View>
  );
}
