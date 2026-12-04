import { Text, View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Path, RadialGradient, Stop } from 'react-native-svg';

import { Avatar } from '@/components/ui';
import { animalEmoji } from '@/content/animals';

/* Cartoon portraits, sticker style: a thick dark outline, a wink, and a glowing ring. ------------- */

const INK = '#3A1F10';

/** A winking kangaroo in a red bandana, giving a thumbs up. */
export function KangarooPortrait({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120">
      <Defs>
        <RadialGradient id="kgBg" cx="50%" cy="45%" r="60%">
          <Stop offset="0" stopColor="#FFB45C" />
          <Stop offset="1" stopColor="#E8741E" />
        </RadialGradient>
        <ClipPath id="kgClip">
          <Circle cx={60} cy={60} r={54} />
        </ClipPath>
      </Defs>
      <Circle cx={60} cy={60} r={58} fill="#F7A23B" />
      <Circle cx={60} cy={60} r={54} fill="url(#kgBg)" />
      <G clipPath="url(#kgClip)">
        {/* Shoulders and chest. */}
        <Path d="M22 124 C 24 96, 40 86, 60 86 C 80 86, 96 96, 98 124 Z" fill="#D9822B" stroke={INK} strokeWidth={2.5} />
        <Ellipse cx={60} cy={110} rx={16} ry={14} fill="#F6CF9C" />
        {/* Red bandana. */}
        <Path d="M38 90 Q 60 102 82 90 L 78 100 Q 60 110 42 100 Z" fill="#C8352B" stroke={INK} strokeWidth={2.2} strokeLinejoin="round" />
        <Path d="M54 100 L 60 116 L 66 100 Z" fill="#A92A22" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        {/* Ears. */}
        <Path d="M40 52 C 30 30, 32 12, 40 8 C 48 12, 52 32, 50 50 Z" fill="#D9822B" stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
        <Path d="M41 46 C 36 30, 37 18, 41 14 C 45 20, 47 32, 46 44 Z" fill="#F2A7A0" />
        <Path d="M72 50 C 74 30, 82 12, 90 10 C 96 16, 90 36, 80 52 Z" fill="#D9822B" stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
        <Path d="M76 46 C 78 32, 84 20, 89 16 C 91 24, 86 36, 80 46 Z" fill="#F2A7A0" />
        {/* Head. */}
        <Path d="M34 64 C 32 46, 44 38, 60 38 C 76 38, 88 46, 86 62 C 85 76, 74 88, 60 88 C 46 88, 35 78, 34 64 Z" fill="#E08E36" stroke={INK} strokeWidth={2.5} />
        {/* Muzzle and nose. */}
        <Ellipse cx={62} cy={74} rx={16} ry={12} fill="#F6CF9C" />
        <Ellipse cx={66} cy={67} rx={6} ry={4.2} fill={INK} />
        <Ellipse cx={64.5} cy={65.8} rx={1.8} ry={1.1} fill="#FFFFFF" opacity={0.7} />
        {/* Big smile. */}
        <Path d="M52 75 Q 62 86 74 74" stroke={INK} strokeWidth={2.4} fill="none" strokeLinecap="round" />
        <Path d="M57 79 Q 63 85 69 79.5 Q 63 82 57 79 Z" fill="#B23A35" />
        {/* Winking left eye, open right eye. */}
        <Path d="M42 58 Q 48 53 54 58" stroke={INK} strokeWidth={2.8} fill="none" strokeLinecap="round" />
        <Path d="M41 53 L 44 55 M44 51 L 46 54" stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
        <Ellipse cx={74} cy={57} rx={5} ry={6} fill={INK} />
        <Circle cx={75.8} cy={54.8} r={1.9} fill="#FFFFFF" />
        <Path d="M68 48 Q 74 45 80 48" stroke={INK} strokeWidth={2} fill="none" strokeLinecap="round" />
        <Circle cx={47} cy={70} r={4} fill="#F07A6A" opacity={0.45} />
        {/* Thumbs up. */}
        <Path d="M20 104 C 18 96, 22 90, 30 90 L 36 90 C 36 82, 38 76, 42 76 C 46 76, 46 82, 44 90 L 48 92 C 50 98, 48 110, 40 112 L 28 112 C 22 112, 20 108, 20 104 Z" fill="#E08E36" stroke={INK} strokeWidth={2.4} strokeLinejoin="round" />
        <Path d="M30 98 L 44 98 M30 104 L 44 104" stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
      </G>
      <Circle cx={60} cy={60} r={54} fill="none" stroke="#FFD27A" strokeWidth={3} />
    </Svg>
  );
}

/** A winking panda in a black hoodie with a gold crown, waving a paw with a heart on it. */
export function PandaPortrait({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120">
      <Defs>
        <RadialGradient id="pdBg" cx="50%" cy="45%" r="60%">
          <Stop offset="0" stopColor="#FFE7A3" />
          <Stop offset="1" stopColor="#F2B53A" />
        </RadialGradient>
        <ClipPath id="pdClip">
          <Circle cx={60} cy={60} r={54} />
        </ClipPath>
      </Defs>
      <Circle cx={60} cy={60} r={58} fill="#E9A92E" />
      <Circle cx={60} cy={60} r={54} fill="url(#pdBg)" />
      <G clipPath="url(#pdClip)">
        {/* Hoodie, drawstrings and the crown on the chest. */}
        <Path d="M18 124 C 20 98, 38 86, 60 86 C 82 86, 100 98, 102 124 Z" fill="#1E1A1A" stroke={INK} strokeWidth={2.5} />
        <Path d="M40 92 Q 60 104 80 92" stroke="#3A3434" strokeWidth={3} fill="none" />
        <Path d="M50 98 L 49 112 M70 98 L 71 112" stroke="#F2C14E" strokeWidth={2} strokeLinecap="round" />
        <Path d="M70 108 L 72 102 L 75 106 L 78 101 L 81 106 L 84 102 L 85 108 Z" fill="#F2C14E" stroke="#B9861E" strokeWidth={1} strokeLinejoin="round" />
        {/* Ears. */}
        <Circle cx={36} cy={36} r={11} fill="#1E1A1A" stroke={INK} strokeWidth={2.5} />
        <Circle cx={84} cy={36} r={11} fill="#1E1A1A" stroke={INK} strokeWidth={2.5} />
        {/* Head. */}
        <Path d="M30 62 C 28 44, 42 32, 60 32 C 78 32, 92 44, 90 62 C 89 78, 76 90, 60 90 C 44 90, 31 78, 30 62 Z" fill="#FBF7F1" stroke={INK} strokeWidth={2.5} />
        {/* Eye patches: an open eye on the left, a wink on the right. */}
        <Ellipse cx={45} cy={58} rx={9} ry={11} fill="#1E1A1A" transform="rotate(25 45 58)" />
        <Ellipse cx={75} cy={58} rx={9} ry={11} fill="#1E1A1A" transform="rotate(-25 75 58)" />
        <Circle cx={46} cy={58} r={5} fill="#FFFFFF" />
        <Circle cx={47} cy={58.5} r={3.4} fill="#1E1A1A" />
        <Circle cx={48.2} cy={57} r={1.3} fill="#FFFFFF" />
        <Path d="M69 59 Q 75 54 81 59" stroke="#FFFFFF" strokeWidth={2.6} fill="none" strokeLinecap="round" />
        {/* Nose and open, laughing mouth. */}
        <Ellipse cx={60} cy={69} rx={4.6} ry={3.2} fill="#1E1A1A" />
        <Path d="M51 74 Q 60 88 69 74 Z" fill="#B23A35" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        <Path d="M54.5 79 Q 60 76 65.5 79 Q 60 86 54.5 79 Z" fill="#F07A8A" />
        <Circle cx={38} cy={72} r={4.5} fill="#F07A8A" opacity={0.55} />
        <Circle cx={82} cy={72} r={4.5} fill="#F07A8A" opacity={0.55} />
        {/* Waving paw with a heart pad, raised by the cheek. */}
        <Path d="M88 104 C 86 92, 86 80, 92 74 C 98 68, 108 72, 108 82 C 108 90, 104 98, 100 106 Z" fill="#1E1A1A" stroke={INK} strokeWidth={2.4} strokeLinejoin="round" />
        <Path d="M97.5 88 C 94 84, 97 80, 99.8 83 C 102.6 80, 105.6 84, 102 88 L 99.8 91 Z" fill="#F07A8A" />
        <Circle cx={95} cy={77} r={2} fill="#F07A8A" />
        <Circle cx={100} cy={75} r={2} fill="#F07A8A" />
        <Circle cx={105} cy={77} r={2} fill="#F07A8A" />
      </G>
      <Circle cx={60} cy={60} r={54} fill="none" stroke="#FFE08A" strokeWidth={3} />
    </Svg>
  );
}

const TEAR = '#5DB7F0';

/** A kangaroo mid-hop, facing right, with a puff of dust behind. sad: ears droop, a frown and a tear. */
export function KangarooHop({ size, sad }: { size: number; sad?: boolean }) {
  return (
    <Svg width={size * 1.25} height={size} viewBox="0 0 125 100">
      {/* Dust, unless it's too glum to hop. */}
      {sad ? null : (
        <>
          <Circle cx={12} cy={80} r={7} fill="#F3E6D3" opacity={0.85} />
          <Circle cx={22} cy={74} r={5} fill="#F3E6D3" opacity={0.7} />
          <Circle cx={6} cy={70} r={4} fill="#F3E6D3" opacity={0.55} />
        </>
      )}
      {/* Tail. */}
      <Path d="M48 66 C 36 72, 26 78, 16 76" stroke="#C9721F" strokeWidth={7} fill="none" strokeLinecap="round" />
      {/* Back leg stretched out behind, front leg tucked. */}
      <Path d="M58 70 C 50 80, 40 88, 30 90 L 32 94 C 44 94, 56 86, 64 76 Z" fill="#D9822B" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
      {/* Body. */}
      <Ellipse cx={66} cy={60} rx={22} ry={14} fill="#E08E36" stroke={INK} strokeWidth={2.2} transform="rotate(-24 66 60)" />
      <Ellipse cx={72} cy={62} rx={11} ry={7} fill="#F6CF9C" transform="rotate(-24 72 62)" />
      <Path d="M80 62 Q 86 68 82 74" stroke={INK} strokeWidth={2.4} fill="none" strokeLinecap="round" />
      {/* Head and ears (flat back when sad). */}
      {sad ? (
        <>
          <Path d="M86 34 C 78 30, 70 30, 64 34 C 70 38, 78 40, 86 39 Z" fill="#D9822B" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
          <Path d="M88 36 C 80 36, 72 40, 68 44 C 76 46, 84 44, 90 41 Z" fill="#D9822B" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        </>
      ) : (
        <>
          <Path d="M84 30 C 82 18, 86 10, 90 8 C 93 14, 92 24, 90 32 Z" fill="#D9822B" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
          <Path d="M90 32 C 92 20, 98 12, 102 12 C 104 18, 100 28, 94 34 Z" fill="#D9822B" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        </>
      )}
      <Ellipse cx={94} cy={40} rx={12} ry={10} fill="#E08E36" stroke={INK} strokeWidth={2.2} />
      <Ellipse cx={104} cy={44} rx={8} ry={5.5} fill="#F6CF9C" stroke={INK} strokeWidth={1.6} />
      <Circle cx={111} cy={42.5} r={2.2} fill={INK} />
      <Circle cx={95} cy={37} r={2.2} fill={INK} />
      <Circle cx={95.7} cy={36.2} r={0.8} fill="#FFFFFF" />
      {sad ? (
        <>
          <Path d="M101 49.5 Q 104.5 46.5 108 49.5" stroke={INK} strokeWidth={1.5} fill="none" strokeLinecap="round" />
          <Path d="M90 33.5 L 98 30.5" stroke={INK} strokeWidth={1.6} strokeLinecap="round" />
          <Path d="M96 41 C 94 45, 94 47, 96 48 C 98 47, 98 45, 96 41 Z" fill={TEAR} />
        </>
      ) : (
        <Path d="M101 48 Q 105 50 108 47" stroke={INK} strokeWidth={1.4} fill="none" strokeLinecap="round" />
      )}
    </Svg>
  );
}

/** A panda's head, winking, with a little gold crown. sad: worried brows, a frown and a tear. */
export function PandaHead({ size, sad }: { size: number; sad?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Circle cx={24} cy={34} r={12} fill="#1E1A1A" stroke={INK} strokeWidth={2} />
      <Circle cx={76} cy={34} r={12} fill="#1E1A1A" stroke={INK} strokeWidth={2} />
      <Path d="M12 62 C 10 42, 28 28, 50 28 C 72 28, 90 42, 88 62 C 87 80, 70 92, 50 92 C 30 92, 13 80, 12 62 Z" fill="#FBF7F1" stroke={INK} strokeWidth={2.5} />
      {/* Crown. */}
      <Path d="M58 30 L 60 14 L 67 22 L 73 10 L 78 22 L 85 15 L 84 32 Z" fill="#F2C14E" stroke="#B9861E" strokeWidth={1.6} strokeLinejoin="round" />
      <Circle cx={73} cy={24} r={2} fill="#E2574C" />
      {/* Patches: open eye, wink. Or, when sad, both eyes looking down under worried brows. */}
      <Ellipse cx={34} cy={58} rx={9} ry={11} fill="#1E1A1A" transform="rotate(25 34 58)" />
      <Ellipse cx={66} cy={58} rx={9} ry={11} fill="#1E1A1A" transform="rotate(-25 66 58)" />
      {sad ? (
        <>
          <Circle cx={35} cy={59} r={5} fill="#FFFFFF" />
          <Circle cx={35} cy={61} r={3.2} fill="#1E1A1A" />
          <Circle cx={65} cy={59} r={5} fill="#FFFFFF" />
          <Circle cx={65} cy={61} r={3.2} fill="#1E1A1A" />
          <Path d="M27 48 L 40 43 M73 48 L 60 43" stroke={INK} strokeWidth={2.4} strokeLinecap="round" />
          <Ellipse cx={50} cy={70} rx={4.4} ry={3} fill="#1E1A1A" />
          <Path d="M43 81 Q 50 75 57 81" stroke={INK} strokeWidth={2.2} fill="none" strokeLinecap="round" />
          <Path d="M38 68 C 35 73, 35 76, 38 77 C 41 76, 41 73, 38 68 Z" fill={TEAR} />
        </>
      ) : (
        <>
          <Circle cx={35} cy={58} r={5} fill="#FFFFFF" />
          <Circle cx={36} cy={58.5} r={3.3} fill="#1E1A1A" />
          <Circle cx={37.2} cy={57} r={1.2} fill="#FFFFFF" />
          <Path d="M60 59 Q 66 54 72 59" stroke="#FFFFFF" strokeWidth={2.6} fill="none" strokeLinecap="round" />
          <Ellipse cx={50} cy={70} rx={4.4} ry={3} fill="#1E1A1A" />
          <Path d="M43 75 Q 50 86 57 75 Z" fill="#B23A35" stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />
        </>
      )}
      <Circle cx={24} cy={72} r={4} fill="#F07A8A" opacity={0.55} />
      <Circle cx={76} cy={72} r={4} fill="#F07A8A" opacity={0.55} />
    </Svg>
  );
}

/* Picking the right drawing for an animal -------------------------------------------------------- */

/** Animals that have a cartoon drawing. The rest show their emoji. */
export const hasArt = (animal: string | null | undefined) => animal === 'panda' || animal === 'kangaroo';

/** The big round picture of you (or your partner) at the top of Home. */
export function AnimalPortrait({ name, animal, partner, size }: { name: string; animal: string | null | undefined; partner?: boolean; size: number }) {
  if (animal === 'kangaroo') return <KangarooPortrait size={size} />;
  if (animal === 'panda') return <PandaPortrait size={size} />;
  return <Avatar name={name} partner={partner} size={size} animal={animal ?? null} />;
}

/** The little animal that walks along the bottom of the hero. */
export function CritterArt({ animal, size, fallback, flip, sad }: { animal: string | null | undefined; size: number; fallback: string; flip?: boolean; sad?: boolean }) {
  if (animal === 'kangaroo')
    return (
      <View style={flip ? { transform: [{ scaleX: -1 }] } : undefined}>
        <KangarooHop size={size} sad={sad} />
      </View>
    );
  if (animal === 'panda') return <PandaHead size={size} sad={sad} />;
  return (
    <View style={{ height: size, justifyContent: 'flex-end' }}>
      <Text style={{ fontSize: size * 0.8, lineHeight: size }} allowFontScaling={false}>
        {animalEmoji(animal) ?? fallback}
      </Text>
    </View>
  );
}
