import { useEffect, useState } from 'react';
import { View, type TextStyle } from 'react-native';

import { useReducedMotion } from '@/components/hero';
import { T } from '@/components/ui';
import { daysBetween, parseISODate, today } from '@/lib/dates';
import { radius } from '@/lib/theme';

// The count runs up once each time the app opens, not every time you come back to Home.
let counted = false;

/** The number of days, running up to today's the first time it shows. */
function useCountUp(to: number): number {
  const reduced = useReducedMotion();
  const [n, setN] = useState(() => (counted ? to : Math.max(0, to - 90)));
  useEffect(() => {
    let frame = 0;
    const began = Date.now();
    const from = counted || reduced ? to : Math.max(0, to - 90);
    const tick = () => {
      const t = from === to ? 1 : Math.min(1, (Date.now() - began) / 1300);
      setN(Math.round(from + (to - from) * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(tick);
      else counted = true;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [to, reduced]);
  return n;
}

type Next = { party: string } | { days: number; label: string; progress: number };

/** The anniversary n years on, with 29 February falling on the 28th in other years. */
function anniversary(start: Date, year: number): Date {
  const d = new Date(year, start.getMonth(), start.getDate());
  return d.getMonth() === start.getMonth() ? d : new Date(year, start.getMonth(), 28);
}

const years = (n: number) => `${n} ${n === 1 ? 'year' : 'years'}`;

/** Whichever comes first, the next hundredth day or the next anniversary, and how far along you are since the last one. */
function nextMilestone(since: string, days: number): Next {
  const start = parseISODate(since);
  const t = today();
  const year = t.getFullYear();
  const past = [0, Math.floor(days / 100) * 100];
  let annDays = Infinity;
  let annYears = 0;
  for (const y of [year - 1, year, year + 1]) {
    const n = y - start.getFullYear();
    if (n < 1) continue;
    const at = daysBetween(start, anniversary(start, y));
    if (at === days) return { party: `🎉 Happy anniversary! ${years(n)} today` };
    if (at < days) past.push(at);
    else if (at < annDays) [annDays, annYears] = [at, n];
  }
  if (days > 0 && days % 100 === 0) return { party: `🎉 ${days.toLocaleString('en-GB')} days today!` };
  const hundred = (Math.floor(days / 100) + 1) * 100;
  const at = Math.min(hundred, annDays);
  const last = Math.max(...past);
  return { days: at - days, label: annDays <= hundred ? years(annYears) : `day ${hundred.toLocaleString('en-GB')}`, progress: (days - last) / (at - last) };
}

/** "830 days together", with a bar that fills towards the next milestone. */
export function TogetherCount({ since, ink, soft, shadow, done }: { since: string; ink: string; soft: string; shadow: TextStyle; done?: string }) {
  const days = Math.max(0, daysBetween(parseISODate(since), today()));
  const shown = useCountUp(days);
  const next = nextMilestone(since, days);
  const dark = ink === '#FFFFFF';
  return (
    <View style={{ alignItems: 'center', alignSelf: 'stretch' }}>
      <View accessible accessibilityLabel={`${days} days together`} style={{ alignItems: 'center' }}>
        <T variant="display" color={ink} style={[{ fontSize: 64, lineHeight: 72, marginTop: 2, fontVariant: ['tabular-nums'] }, shadow]}>
          {shown.toLocaleString('en-GB')}
        </T>
        <T variant="strong" color={ink} style={[{ marginTop: -6 }, shadow]}>
          days together
        </T>
      </View>
      {'party' in next || done ? (
        <T variant="strong" color={ink} style={[{ marginTop: 6, textAlign: 'center' }, shadow]}>
          {'party' in next ? next.party : done}
        </T>
      ) : null}
      {'party' in next ? null : (
        <View style={{ width: '100%', maxWidth: 270, gap: 5, marginTop: 6 }}>
          <T variant="small" color={done ? soft : ink} style={[{ textAlign: 'center', fontWeight: '700' }, shadow]}>
            {next.days} {next.days === 1 ? 'day' : 'days'} to {next.label}
          </T>
          <View
            accessibilityRole="progressbar"
            accessibilityLabel={`On the way to ${next.label}`}
            accessibilityValue={{ min: 0, max: 100, now: Math.round(next.progress * 100) }}
            style={{ height: 7, borderRadius: radius.pill, overflow: 'hidden', backgroundColor: dark ? 'rgba(255,255,255,0.28)' : 'rgba(15,42,46,0.18)' }}>
            <View style={{ width: `${Math.max(3, next.progress * 100)}%`, height: '100%', borderRadius: radius.pill, backgroundColor: dark ? '#FFD98A' : '#B4530F' }} />
          </View>
        </View>
      )}
    </View>
  );
}
