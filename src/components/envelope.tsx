import { Animated, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { HeartShape } from '@/components/hero';
import { Glyph } from '@/components/ui';
import { useColors } from '@/lib/theme';

/** A sealed envelope with a heart for a wax seal. */
export function Envelope({ width, flap, sealed, lock }: { width: number; flap?: Animated.AnimatedInterpolation<number>; sealed: boolean; lock?: boolean }) {
  const c = useColors();
  const h = width * 0.62;
  return (
    <View style={{ width, height: h }}>
      <Svg width={width} height={h} viewBox="0 0 100 62">
        <Path d="M2 6 Q2 2 6 2 L94 2 Q98 2 98 6 L98 56 Q98 60 94 60 L6 60 Q2 60 2 56 Z" fill={c.surface} stroke={c.line} strokeWidth={1.2} />
        <Path d="M2 58 L42 30 M98 58 L58 30" stroke={c.line} strokeWidth={1.2} />
      </Svg>
      <Animated.View
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width,
          height: h * 0.62,
          transformOrigin: 'top',
          transform: flap ? [{ scaleY: flap }] : [],
        }}>
        <Svg width={width} height={h * 0.62} viewBox="0 0 100 38">
          <Path d="M3 1.5 L97 1.5 L52 36 Q50 37.5 48 36 Z" fill={c.surface2} stroke={c.line} strokeWidth={1.2} />
        </Svg>
      </Animated.View>
      {sealed && (
        <View
          style={{
            position: 'absolute',
            left: width / 2 - 15,
            top: h * 0.62 - 17,
            width: 30,
            height: 30,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Svg width={30} height={30} viewBox="0 0 30 30" style={{ position: 'absolute' }}>
            <Circle cx={15} cy={15} r={14} fill={c.accent} />
          </Svg>
          {lock ? <Glyph name="lock" color={c.onAccent} size={14} /> : <HeartShape size={14} color={c.onAccent} />}
        </View>
      )}
    </View>
  );
}
