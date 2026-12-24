import { useId } from 'react';
import Svg, { Circle, Defs, Ellipse, G, Path, RadialGradient, Stop } from 'react-native-svg';

import type { Level } from '@/content/games';

/** Each talk deck's own colour, and a deeper one for words on its cream card. */
export const DECK_COLORS: Record<Level, { main: string; deep: string }> = {
  light: { main: '#F2BE4B', deep: '#8A5A00' },
  deep: { main: '#8FA6F2', deep: '#3B4EA3' },
  flirty: { main: '#E65AA5', deep: '#A3246B' },
  erotic: { main: '#F0774A', deep: '#A83A14' },
};

const HEART = 'M0,8 C-14,-2 -9,-13 -3.5,-11 C-1.4,-10.2 0,-8 0,-6.4 C0,-8 1.4,-10.2 3.5,-11 C9,-13 14,-2 0,8 Z';

/** A small drawing for each deck: a sunrise over leaves, a moon over still water, a winking heart, a candle flame. */
export function DeckArt({ level, size = 72 }: { level: Level; size?: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const { main, deep } = DECK_COLORS[level];
  return (
    <Svg width={size} height={size} viewBox="0 0 72 72">
      <Defs>
        <RadialGradient id={`${id}g`} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={main} stopOpacity={0.45} />
          <Stop offset="1" stopColor={main} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={36} cy={36} r={35} fill={`url(#${id}g)`} />
      {level === 'light' ? (
        <>
          {Array.from({ length: 9 }, (_, i) => (
            <Path key={i} d="M36,14 V7" stroke={main} strokeWidth={3} strokeLinecap="round" transform={`rotate(${-100 + i * 25} 36 38)`} />
          ))}
          <Path d="M20,42 A16,16 0 0 1 52,42 Z" fill={main} />
          <Path d="M12,44 H60" stroke={main} strokeWidth={3} strokeLinecap="round" />
          <Path d="M36,64 C24,62 19,55 18,49 C27,49 34,54 36,64 Z" fill="#82C878" />
          <Path d="M36,64 C48,62 53,55 54,49 C45,49 38,54 36,64 Z" fill="#5FA557" />
        </>
      ) : level === 'deep' ? (
        <>
          <Path d="M42,10 A20,20 0 1 0 55,38 A17,17 0 0 1 42,10 Z" fill={main} />
          <Circle cx={54} cy={16} r={2} fill="#FFF3C4" />
          <Circle cx={60} cy={27} r={1.4} fill="#FFF3C4" />
          <Circle cx={49} cy={25} r={1.2} fill="#FFF3C4" />
          <Path d="M12,52 Q20,48 28,52 T44,52 T60,52" stroke={main} strokeWidth={2.6} fill="none" strokeLinecap="round" />
          <Path d="M20,60 Q27,56.5 34,60 T48,60" stroke={main} strokeWidth={2.2} fill="none" strokeLinecap="round" opacity={0.6} />
        </>
      ) : level === 'flirty' ? (
        <G transform="translate(36 40) scale(1.95)">
          <Path d="M-8,-9.5 C-9.5,-13 -9,-15 -8,-16 C-7,-13.5 -6,-12.5 -4.5,-11.4 Z" fill={deep} />
          <Path d="M8,-9.5 C9.5,-13 9,-15 8,-16 C7,-13.5 6,-12.5 4.5,-11.4 Z" fill={deep} />
          <Path d={HEART} fill={main} />
          <Circle cx={-3.6} cy={-4.6} r={1.2} fill="#FFFFFF" />
          <Path d="M2,-4.4 Q3.6,-5.8 5.2,-4.4" stroke="#FFFFFF" strokeWidth={1.1} fill="none" strokeLinecap="round" />
          <Path d="M-2.6,-0.8 Q0.6,2.2 3.4,-1.2" stroke="#FFFFFF" strokeWidth={1.1} fill="none" strokeLinecap="round" />
        </G>
      ) : (
        <>
          <Path d="M36,8 C48,22 50,30 46,38 C43.6,43 39.6,45 36,45 C32.4,45 28.4,43 26,38 C22.6,30.6 30,24 36,8 Z" fill={main} />
          <Path d="M36,24 C41.6,31.6 41.6,36 39.6,39.6 C38.6,41.2 37.2,42 36,42 C34.8,42 33.4,41.2 32.4,39.6 C30.4,36 32.4,31.6 36,24 Z" fill="#FFE2A8" />
          <Path d="M36,42 V49" stroke="#5B3A2A" strokeWidth={2} strokeLinecap="round" />
          <Path d="M26,50 Q36,45.6 46,50 V65 H26 Z" fill="#F4E6D2" />
          <Path d="M29,50 V57 A2,2 0 0 0 33,57 V49" fill="#FFF8EC" />
          <Ellipse cx={36} cy={65} rx={17} ry={2.6} fill={deep} />
        </>
      )}
    </Svg>
  );
}

/** The heart at the top of a drawn card. */
export function CardHeart({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="-13 -14 26 24">
      <Path d={HEART} fill={color} />
    </Svg>
  );
}
