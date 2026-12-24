import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { Glyph, type GlyphName } from '@/components/ui';
import { useDesk } from '@/lib/desk';
import { useColors } from '@/lib/theme';

export type HoverTool = { icon: GlyphName; label: string; onPress: () => void };

/** With a mouse, small buttons appear beside a message as you point at it. Phones just show the message. */
export function HoverTools({ side, tools, children }: { side: 'left' | 'right'; tools: HoverTool[]; children: ReactNode }) {
  const c = useColors();
  const { wide } = useDesk();
  const [over, setOver] = useState(false);
  if (!wide || !tools.length) return <>{children}</>;
  const mouse: object = { onMouseEnter: () => setOver(true), onMouseLeave: () => setOver(false) };
  return (
    <View {...mouse}>
      {children}
      {over && (
        <View style={{ position: 'absolute', top: 0, bottom: 0, justifyContent: 'center', paddingHorizontal: 8, ...(side === 'left' ? { right: '100%' } : { left: '100%' }) }}>
          <View style={{ flexDirection: 'row', padding: 3, borderRadius: 20, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, boxShadow: '0px 3px 10px rgba(0,0,0,0.12)' }}>
            {tools.map((t) => (
              <Pressable key={t.label} onPress={t.onPress} accessibilityRole="button" accessibilityLabel={t.label} style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }}>
                <Glyph name={t.icon} color={c.muted} size={18} />
              </Pressable>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}
