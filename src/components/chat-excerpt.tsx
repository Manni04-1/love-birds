import { View } from 'react-native';

import { T } from '@/components/ui';
import { clockLabel } from '@/lib/dates';
import { alpha, useColors, usePartnerColor } from '@/lib/theme';
import type { ChatLine } from '@/lib/types';

/** A bit of your chat kept with a memory: little bubbles, yours on the right. `ink` is set on the book's cream pages. */
export function ChatExcerpt({ lines, userId, partnerName, ink }: { lines: ChatLine[]; userId: string; partnerName: string; ink?: string }) {
  const c = useColors();
  const partner = usePartnerColor();
  return (
    <View style={{ gap: 5, alignSelf: 'stretch' }}>
      {lines.map((l, i) => {
        const mine = l.by === userId;
        return (
          <View key={i} accessible accessibilityLabel={`${mine ? 'You' : partnerName}: ${l.text}`} style={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '86%', alignItems: mine ? 'flex-end' : 'flex-start' }}>
            <View
              style={{
                paddingHorizontal: 12,
                paddingVertical: 7,
                borderRadius: 16,
                borderBottomRightRadius: mine ? 5 : 16,
                borderBottomLeftRadius: mine ? 16 : 5,
                backgroundColor: alpha(mine ? c.accent : partner, 0.22),
              }}>
              <T variant="small" color={ink ?? c.ink}>
                {l.text}
              </T>
            </View>
            {/* One time for a run of lines from the same person. */}
            {lines[i + 1]?.by !== l.by ? (
              <T variant="fine" color={ink} style={{ fontSize: 11, opacity: ink ? 0.6 : 1, marginHorizontal: 6 }}>
                {clockLabel(l.at)}
              </T>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
