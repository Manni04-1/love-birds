import { useId } from 'react';
import { Defs, G, LinearGradient, Path, Stop } from 'react-native-svg';

import { mix, type Colors } from '@/lib/theme';

type Point = [number, number];
/** The lit edge of a fold: a start, then curves (two handles and an end each). Fractions of the picture. */
type Fold = { start: Point; curves: [Point, Point, Point][]; close: Point[]; fall: [Point, Point]; glow: [number, number, number] };

const TALL: Fold[] = [
  // A thin veil across the top right.
  { start: [0.22, 0.2], curves: [[[0.45, 0.2], [0.62, 0.1], [1.05, 0.075]]], close: [[1.05, 0.34], [0.5, 0.3]], fall: [[0.62, 0.12], [0.7, 0.32]], glow: [0.3, 0.72, 1] },
  // A broad fold down the left.
  { start: [0.1, -0.02], curves: [[[0.24, 0.1], [0.34, 0.2], [0.66, 0.31]], [[0.86, 0.38], [0.96, 0.45], [1.05, 0.56]]], close: [[1.05, 1], [-0.05, 1], [-0.05, -0.02]], fall: [[0.34, 0.16], [0.05, 0.42]], glow: [0, 0.5, 1] },
  // And one rising from the bottom left.
  { start: [-0.05, 0.93], curves: [[[0.34, 0.86], [0.56, 0.62], [1.05, 0.52]]], close: [[1.05, 1.05], [-0.05, 1.05]], fall: [[0.5, 0.7], [0.72, 1]], glow: [0.02, 0.42, 0.98] },
];
const WIDE: Fold[] = [
  { start: [0.33, 0.24], curves: [[[0.6, 0.18], [0.78, 0.08], [1.03, 0.08]]], close: [[1.03, 0.5], [0.5, 0.4]], fall: [[0.7, 0.12], [0.74, 0.45]], glow: [0.2, 0.75, 1] },
  { start: [0.1, -0.03], curves: [[[0.22, 0.13], [0.3, 0.26], [0.56, 0.42]], [[0.72, 0.52], [0.9, 0.58], [1.03, 0.6]]], close: [[1.03, 1.03], [-0.03, 1.03], [-0.03, -0.03]], fall: [[0.28, 0.18], [0.1, 0.6]], glow: [0, 0.45, 1] },
  { start: [0.26, 1.04], curves: [[[0.56, 0.86], [0.7, 0.42], [1.03, 0.27]]], close: [[1.03, 1.05], [0.26, 1.05]], fall: [[0.62, 0.66], [0.82, 1]], glow: [0.02, 0.4, 1] },
];

/**
 * Folds of silk with light running along their edges, in your theme's colours. By day they're pale
 * and the edges shine; at night only the edges catch the light. Goes inside an Svg.
 */
export function Silk({ w, h, c, dark, strength = 1 }: { w: number; h: number; c: Colors; dark: boolean; strength?: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const folds = w > h * 1.15 ? WIDE : TALL;
  const cloth = dark ? mix(c.accent2, c.ink, 0.35) : mix(c.accent2, c.accent, 0.35);
  const edge = dark ? mix(c.accent2, '#FFF1E2', 0.6) : '#FFFFFF';
  const halo = dark ? c.accent2 : mix(c.accent2, '#FFFFFF', 0.35);
  const pt = ([x, y]: Point) => `${(x * w).toFixed(1)} ${(y * h).toFixed(1)}`;
  return (
    <G opacity={strength}>
      <Defs>
        {folds.map((f, i) => (
          <LinearGradient key={`c${i}`} id={`cloth${i}${id}`} gradientUnits="userSpaceOnUse" x1={f.fall[0][0] * w} y1={f.fall[0][1] * h} x2={f.fall[1][0] * w} y2={f.fall[1][1] * h}>
            <Stop offset="0" stopColor={cloth} stopOpacity={dark ? 0.24 : 0.2} />
            <Stop offset="0.35" stopColor={cloth} stopOpacity={dark ? 0.1 : 0.1} />
            <Stop offset="1" stopColor={cloth} stopOpacity={0} />
          </LinearGradient>
        ))}
        {folds.map((f, i) =>
          [edge, halo].map((color, k) => (
            <LinearGradient key={`e${i}${k}`} id={`edge${i}${k}${id}`} gradientUnits="userSpaceOnUse" x1={f.start[0] * w} y1={0} x2={f.curves[0][2][0] * w} y2={0}>
              <Stop offset={String(f.glow[0])} stopColor={color} stopOpacity={0} />
              <Stop offset={String(f.glow[1])} stopColor={color} stopOpacity={1} />
              <Stop offset={String(f.glow[2])} stopColor={color} stopOpacity={0.05} />
            </LinearGradient>
          )),
        )}
      </Defs>
      {folds.map((f, i) => {
        const line = `M${pt(f.start)} ${f.curves.map((q) => `C${q.map(pt).join(' ')}`).join(' ')}`;
        return (
          <G key={i}>
            <Path d={`${line} ${f.close.map((q) => `L${pt(q)}`).join(' ')} Z`} fill={`url(#cloth${i}${id})`} />
            <Path d={line} stroke={`url(#edge${i}1${id})`} strokeOpacity={dark ? 0.1 : 0.22} strokeWidth={16} fill="none" />
            <Path d={line} stroke={`url(#edge${i}1${id})`} strokeOpacity={dark ? 0.2 : 0.4} strokeWidth={6} fill="none" />
            <Path d={line} stroke={`url(#edge${i}0${id})`} strokeOpacity={dark ? 0.75 : 1} strokeWidth={1.5} fill="none" />
          </G>
        );
      })}
    </G>
  );
}
