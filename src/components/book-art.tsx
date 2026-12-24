import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

/** The same little random numbers every time for the same page. */
function dice(seed: number) {
  let s = (seed * 9301 + 49297) % 233280;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

/** Paper grain: a few fibres and specks, a little different on every page. Drawn as two paths, so it costs next to nothing. */
export function PaperGrain({ page }: { page: number }) {
  const { fibres, specks } = useMemo(() => {
    const roll = dice(page + 3);
    let f = '';
    for (let i = 0; i < 46; i++) {
      const x = roll() * 360;
      const y = roll() * 640;
      const a = roll() * Math.PI;
      const l = 5 + roll() * 13;
      f += `M${x.toFixed(1)},${y.toFixed(1)}q${(Math.cos(a) * l * 0.5 + 2).toFixed(1)},${(Math.sin(a) * l * 0.5 - 2).toFixed(1)} ${(Math.cos(a) * l).toFixed(1)},${(Math.sin(a) * l).toFixed(1)}`;
    }
    let d = '';
    for (let i = 0; i < 110; i++) d += `M${(roll() * 360).toFixed(1)},${(roll() * 640).toFixed(1)}h0.01`;
    return { fibres: f, specks: d };
  }, [page]);
  return (
    <Svg style={StyleSheet.absoluteFill} viewBox="0 0 360 640" preserveAspectRatio="xMidYMid slice" pointerEvents="none">
      <Path d={fibres} stroke="#B99F70" strokeWidth={0.7} fill="none" opacity={0.3} strokeLinecap="round" />
      <Path d={specks} stroke="#8B7259" strokeWidth={1.5} opacity={0.2} strokeLinecap="round" />
    </Svg>
  );
}

/** The little camera on a page that has no photo yet. */
export function WaitingCamera({ size = 108, accent }: { size?: number; accent: string }) {
  return (
    <Svg width={size} height={size * 0.86} viewBox="0 0 108 93">
      {/* The strap */}
      <Path d="M18,38 C-2,18 28,2 54,10 C80,2 110,18 90,38" stroke="#C9AF82" strokeWidth={3.4} fill="none" strokeLinecap="round" />
      <Rect x={26} y={24} width={22} height={12} rx={4} fill="#8B7259" />
      <Rect x={66} y={27} width={12} height={8} rx={3} fill={accent} />
      <Rect x={14} y={32} width={80} height={52} rx={12} fill="#F3E3C2" stroke="#8B7259" strokeWidth={2.6} />
      <Path d="M15.5,50 H92.5" stroke="#8B7259" strokeWidth={2} opacity={0.5} />
      <Circle cx={54} cy={59} r={19} fill="#FFFDF6" stroke="#8B7259" strokeWidth={2.6} />
      <G transform="translate(54 61) scale(0.95)">
        <Path d="M0,8 C-14,-2 -9,-13 -3.5,-11 C-1.4,-10.2 0,-8 0,-6.4 C0,-8 1.4,-10.2 3.5,-11 C9,-13 14,-2 0,8 Z" fill={accent} />
      </G>
      <Circle cx={83} cy={42} r={2.8} fill="#8B7259" />
      {/* A flash, ready to go */}
      <Path d="M98,22 l5,-5 M101,29 l7,-1 M92,17 l1,-7" stroke="#E0A93B" strokeWidth={2.6} strokeLinecap="round" />
    </Svg>
  );
}

/** Leafy sprigs in two corners of the cover. */
export function CoverLeaves({ color }: { color: string }) {
  const sprig = (
    <>
      <Path d="M0,0 C26,30 44,64 52,112" stroke={color} strokeWidth={2.4} fill="none" strokeLinecap="round" />
      {[
        [14, 16, -8],
        [25, 34, 4],
        [35, 54, 12],
        [43, 76, 20],
        [49, 98, 26],
      ].map(([x, y, a], i) => (
        <G key={i} transform={`translate(${x} ${y}) rotate(${a})`}>
          <Ellipse cx={15} cy={-5} rx={14} ry={5.6} fill={color} transform="rotate(-18 15 -5)" />
          <Ellipse cx={-12} cy={9} rx={12} ry={5} fill={color} transform="rotate(-40 -12 9)" opacity={0.75} />
        </G>
      ))}
    </>
  );
  return (
    <Svg style={StyleSheet.absoluteFill} viewBox="0 0 300 480" preserveAspectRatio="none" pointerEvents="none">
      <G opacity={0.32}>
        <G transform="translate(6 -8)">{sprig}</G>
        <G transform="translate(294 488) rotate(180)">{sprig}</G>
      </G>
    </Svg>
  );
}
