import { router } from 'expo-router';
import type { ReactElement } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';

import { ThemeBackdrop } from '@/components/backdrop';
import { Glyph } from '@/components/ui';
import { NARROW } from '@/lib/desk';
import { radius, space, useColors } from '@/lib/theme';

/** Forms that open as a window over the screen you were on, and how tall each one is. */
const FORMS: Record<string, number> = { 'new-plan': 780, 'new-memory': 800, 'new-idea': 500 };
/** Screens that use the whole window and lay themselves out. */
const FULL = new Set(['(tabs)', 'welcome', 'sign-in']);
/** Everything else reads best as one column in the middle. */
const COLUMN = 820;
const SETTINGS = 1080;

function Form({ height, children }: { height: number; children: ReactElement }) {
  const c = useColors();
  const window = useWindowDimensions();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.lg }}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.4)' }]} />
      <View
        role="dialog"
        style={{ width: '100%', maxWidth: 600, height: Math.min(height, window.height - space.lg * 2), borderRadius: radius.xl, overflow: 'hidden', backgroundColor: c.page, boxShadow: '0px 24px 60px rgba(0,0,0,0.35)' }}>
        {children}
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Close"
          style={{ position: 'absolute', top: 14, right: 14, width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface2 }}>
          <Glyph name="close" color={c.ink} size={18} />
        </Pressable>
      </View>
    </View>
  );
}

function Frame({ name, children }: { name: string; children: ReactElement }) {
  const c = useColors();
  const { width } = useWindowDimensions();
  if (FULL.has(name)) return children;
  const form = FORMS[name];
  if (form) return width < NARROW ? children : <Form height={form}>{children}</Form>;
  const max = name === 'settings' ? SETTINGS : COLUMN;
  return (
    <View style={{ flex: 1, alignItems: 'center' }}>
      {width > max && <ThemeBackdrop />}
      <View style={{ flex: 1, width: '100%', maxWidth: max, overflow: 'hidden', borderColor: c.line, borderLeftWidth: width > max + 232 ? 1 : 0, borderRightWidth: width > max + 232 ? 1 : 0 }}>{children}</View>
    </View>
  );
}

/** On a computer, forms open as a window over the screen you were on and reading screens keep to the middle. */
export const screenFrame = ({ route, children }: { route: { name: string }; children: ReactElement }) => <Frame name={route.name}>{children}</Frame>;

/** Transparent, so the screen underneath stays in view behind the form. */
export const formOptions = { presentation: 'transparentModal', contentStyle: { backgroundColor: 'transparent' } } as const;
