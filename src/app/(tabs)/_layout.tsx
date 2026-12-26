import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, type ReactNode } from 'react';
import { View } from 'react-native';

import { useAppLock } from '@/components/app-lock';
import { AppTabs } from '@/components/app-tabs';
import { FloatingHearts } from '@/components/floating-hearts';
import { ListenTogether } from '@/components/listen-together';
import { Oops } from '@/components/oops';
import { LockNoteHost } from '@/components/lock-note';
import { SurpriseHost } from '@/components/surprises';
import { addDays, toISODate, today } from '@/lib/dates';
import { showMoment } from '@/lib/moments';
import { useClearNotifications, useNotificationSetup, useNotificationTaps, useReminders } from '@/lib/notifications';
import { RoomProvider, useRoom } from '@/lib/room';
import { useCouple } from '@/lib/session';
import { specialDays, type SpecialDay } from '@/lib/special-days';
import { useMilestones } from '@/lib/story';
import { useWidgetSync } from '@/widgets/sync';

/** If a tab breaks, say so in place of the tabs and offer to try again, instead of the app closing. */
export const ErrorBoundary = Oops;

/**
 * Hearts (or a reaction) your partner sends float up whichever tab you're on. Listening together
 * opens over any screen too, and so do little surprises and notes left at the lock.
 */
function Hearts({ children }: { children: ReactNode }) {
  const { hearts, heartsEmoji } = useRoom();
  return (
    <View style={{ flex: 1 }}>
      {children}
      <FloatingHearts burst={hearts} emoji={heartsEmoji} />
      <ListenTogether />
      <SurpriseHost />
      <LockNoteHost />
    </View>
  );
}

export default function TabsLayout() {
  const ctx = useCouple();
  return (
    <RoomProvider coupleId={ctx?.couple.id} userId={ctx?.userId}>
      <Hearts>
        <Tabs />
      </Hearts>
    </RoomProvider>
  );
}

/** On an anniversary, a birthday or a hundredth day, both animals turn up once to celebrate. */
function useBigDay(specials: SpecialDay[]) {
  const { unlocked } = useAppLock();
  const day = toISODate(today());
  const big = specials.find((s) => s.day === day && s.kind !== 'holiday');
  const text = big ? `${big.title} ${big.emoji}` : null;
  useEffect(() => {
    if (!unlocked || !text) return;
    let live = true;
    const t = setTimeout(async () => {
      const seen = await AsyncStorage.getItem('big-day').catch(() => null);
      if (!live || seen === `${day}|${text}`) return;
      showMoment({ kind: 'milestone', text, to: '/our-story' });
      AsyncStorage.setItem('big-day', `${day}|${text}`).catch(() => {});
    }, 1800);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [unlocked, text, day]);
}

function Tabs() {
  const ctx = useCouple();
  const together = ctx?.couple.together_since;
  const mine = ctx?.profile.birthday;
  const theirs = ctx?.partner.birthday;
  const name = ctx?.partner.name ?? '';
  const { milestones } = useMilestones(ctx?.couple.id, 'tabs');
  const specials = useMemo(
    () => specialDays(today(), addDays(today(), 60), { togetherSince: together, myBirthday: mine, partnerBirthday: theirs, partnerName: name, story: milestones }),
    [together, mine, theirs, name, milestones],
  );
  useNotificationSetup(ctx?.userId, ctx?.profile.chime);
  useReminders(ctx?.couple.id, specials);
  useNotificationTaps();
  useBigDay(specials);
  const { unlocked } = useAppLock();
  useClearNotifications(unlocked);
  // Anything a widget shows: when one of these changes, the widgets draw again.
  const p = ctx?.profile;
  useWidgetSync(
    ctx ? [ctx.userId, ctx.couple.id, together, p?.name, p?.animal, p?.theme, p?.partner_nickname, p?.private_notifications, name, ctx.partner.animal].join('|') : null,
  );
  return <AppTabs />;
}
