import { NativeTabs } from 'expo-router/native-tabs';
import { useMemo, type ReactNode } from 'react';
import { View } from 'react-native';

import { useAppLock } from '@/components/app-lock';
import { FloatingHearts } from '@/components/floating-hearts';
import { Oops } from '@/components/oops';
import { ThumbCall } from '@/components/thumb-kiss';
import { addDays, today } from '@/lib/dates';
import { go } from '@/lib/go';
import { useClearNotifications, useNotificationSetup, useNotificationTaps, useReminders } from '@/lib/notifications';
import { RoomProvider, useRoom } from '@/lib/room';
import { useCouple } from '@/lib/session';
import { specialDays } from '@/lib/special-days';
import { useMilestones } from '@/lib/story';
import { useColors } from '@/lib/theme';
import { useUnreadCount } from '@/lib/unread';
import { useWidgetSync } from '@/widgets/sync';

/** If a tab breaks, say so in place of the tabs and offer to try again, instead of the app closing. */
export const ErrorBoundary = Oops;

/**
 * Hearts (or a reaction) your partner sends float up whichever tab you're on, and a note shows at the
 * top when they're waiting for you on a thumb kiss.
 */
function Hearts({ children }: { children: ReactNode }) {
  const { hearts, heartsEmoji } = useRoom();
  const ctx = useCouple();
  return (
    <View style={{ flex: 1 }}>
      {children}
      <FloatingHearts burst={hearts} emoji={heartsEmoji} />
      {ctx && <ThumbCall name={ctx.partner.name} onJoin={() => go({ pathname: '/chat', params: { thumb: '1' } })} />}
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

function Tabs() {
  const c = useColors();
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
  const { unlocked } = useAppLock();
  useClearNotifications(unlocked);
  // Anything a widget shows: when one of these changes, the widgets draw again.
  const p = ctx?.profile;
  useWidgetSync(
    ctx ? [ctx.userId, ctx.couple.id, together, p?.name, p?.animal, p?.theme, p?.partner_nickname, p?.private_notifications, name, ctx.partner.animal].join('|') : null,
  );
  const unread = useUnreadCount(ctx?.couple.id, ctx?.userId);
  return (
    <NativeTabs
      backgroundColor={c.surface}
      indicatorColor={c.accentSoft}
      badgeBackgroundColor={c.accent}
      badgeTextColor={c.onAccent}
      tintColor={c.accent}
      labelStyle={{ selected: { color: c.accent } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="calendar">
        <NativeTabs.Trigger.Label>Calendar</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="calendar" md="calendar_month" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="chat">
        <NativeTabs.Trigger.Label>Chat</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'bubble.left', selected: 'bubble.left.fill' }} md="chat_bubble" />
        <NativeTabs.Trigger.Badge hidden={!unread}>{unread > 99 ? '99+' : String(unread)}</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="together">
        <NativeTabs.Trigger.Label>Together</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'sparkles', selected: 'sparkles' }} md="auto_awesome" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="memories">
        <NativeTabs.Trigger.Label>Memories</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'photo.on.rectangle', selected: 'photo.fill.on.rectangle.fill' }} md="photo_library" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
