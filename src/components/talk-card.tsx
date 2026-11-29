import { View } from 'react-native';

import { T } from '@/components/ui';
import { LEVELS, levelInfo, type Level } from '@/content/games';
import { radius, space, useColors } from '@/lib/theme';

export const isTalkLevel = (v: unknown): v is Level => LEVELS.some((l) => l.level === v);

/** Flirty and erotic cards are drawn in the theme's colour, like their decks. */
export const hotLevel = (level: Level) => level === 'flirty' || level === 'erotic';

/** A talk deck card sent into the chat: the deck's name and the question, in the deck's colours. */
export function TalkCardBubble({ level, text, answerHint }: { level: Level; text: string; answerHint?: boolean }) {
  const c = useColors();
  const info = levelInfo(level);
  const hot = hotLevel(level);
  const ink = hot ? c.onAccent : c.ink;
  return (
    <View
      style={{
        width: 250,
        borderRadius: radius.lg,
        backgroundColor: hot ? c.accent : c.surface,
        borderWidth: hot ? 0 : 1,
        borderColor: c.line,
        paddingHorizontal: space.lg,
        paddingVertical: space.lg,
        gap: space.sm,
      }}>
      <T variant="eyebrow" color={hot ? c.onAccent : c.accent}>
        {`${info.emoji} ${info.label} talk card`}
      </T>
      <T variant="title" color={ink} style={{ fontSize: 22, lineHeight: 29 }}>
        {text}
      </T>
      {answerHint ? (
        <T variant="fine" color={ink} style={{ opacity: 0.75 }}>
          Swipe right on it to answer
        </T>
      ) : null}
    </View>
  );
}
