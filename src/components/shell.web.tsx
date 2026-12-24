import { SymbolView, type AndroidSymbol } from 'expo-symbols';
import { usePathname } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';

import { PinSetup, useAppLock } from '@/components/app-lock';
import { ThemeBackdrop } from '@/components/backdrop';
import { LoveBirdsMark } from '@/components/mark';
import { T } from '@/components/ui';
import { Alert } from '@/lib/alert';
import { go } from '@/lib/go';
import { useCouple } from '@/lib/session';
import { radius, space, useColors } from '@/lib/theme';
import { useUnreadCount } from '@/lib/unread';

type Item = { href: string; label: string; icon: AndroidSymbol };

const ITEMS: Item[] = [
  { href: '/', label: 'Home', icon: 'home' },
  { href: '/calendar', label: 'Calendar', icon: 'calendar_month' },
  { href: '/chat', label: 'Chat', icon: 'chat_bubble' },
  { href: '/together', label: 'Together', icon: 'auto_awesome' },
  { href: '/memories', label: 'Memories', icon: 'photo_library' },
];
const SETTINGS: Item = { href: '/settings', label: 'Settings', icon: 'tune' };

/** Narrower than this, the menu moves to the bottom like on a phone. */
const WIDE = 820;
/** Screens keep to a comfortable reading width in the middle of the window. */
const COLUMN = 820;

const ASKED_PIN = 'pc.asked-pin';

function Badge({ count }: { count: number }) {
  const c = useColors();
  if (!count) return null;
  return (
    <View style={{ minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
      <T variant="fine" color={c.onAccent} style={{ fontWeight: '800' }}>
        {count > 99 ? '99+' : count}
      </T>
    </View>
  );
}

function SideItem({ icon, label, selected, onPress, badge = 0 }: { icon: AndroidSymbol; label: string; selected?: boolean; onPress: () => void; badge?: number }) {
  const c = useColors();
  const [hover, setHover] = useState(false);
  return (
    <Pressable
      onPress={onPress}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      accessibilityRole="link"
      accessibilityLabel={badge ? `${label}, ${badge} unread` : label}
      aria-current={selected ? 'page' : undefined}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        minHeight: 46,
        paddingHorizontal: space.md,
        borderRadius: radius.md,
        backgroundColor: selected ? c.accentSoft : hover ? c.surface2 : 'transparent',
      }}>
      <SymbolView name={{ web: icon, android: icon }} tintColor={selected ? c.accent : c.muted} size={22} />
      <T variant="strong" color={selected ? c.accent : c.ink} style={{ flex: 1 }}>
        {label}
      </T>
      <Badge count={badge} />
    </Pressable>
  );
}

function BottomItem({ item, selected, badge }: { item: Item; selected: boolean; badge: number }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => go(item.href)}
      accessibilityRole="link"
      accessibilityLabel={badge ? `${item.label}, ${badge} unread` : item.label}
      aria-current={selected ? 'page' : undefined}
      style={{ flex: 1, alignItems: 'center', paddingVertical: space.sm, gap: 2 }}>
      <View style={{ paddingHorizontal: 18, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: selected ? c.accentSoft : 'transparent' }}>
        <SymbolView name={{ web: item.icon, android: item.icon }} tintColor={selected ? c.accent : c.muted} size={22} />
        <View style={{ position: 'absolute', top: -4, right: 0 }}>
          <Badge count={badge} />
        </View>
      </View>
      <T variant="fine" color={selected ? c.accent : c.muted} style={{ fontWeight: '700' }}>
        {item.label}
      </T>
    </Pressable>
  );
}

/**
 * Love Birds on a computer: a menu down the side that stays put on every screen, and the screen in the
 * middle. The window's title and icon show how many messages are waiting.
 */
export function Shell({ children }: { children: ReactNode }) {
  const c = useColors();
  const ctx = useCouple();
  const path = usePathname();
  const { width } = useWindowDimensions();
  const { settings, unlocked, lockNow } = useAppLock();
  const unread = useUnreadCount(ctx?.couple.id, ctx?.userId);
  const [choosingPin, setChoosingPin] = useState(false);
  const linked = !!ctx;

  // Screens set the title as they open, so this puts it back each time the screen changes too.
  useEffect(() => {
    const title = unread ? `(${unread > 99 ? '99+' : unread}) Love Birds` : 'Love Birds';
    const t = setTimeout(() => {
      document.title = title;
    }, 0);
    const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    (unread ? nav.setAppBadge?.(unread) : nav.clearAppBadge?.())?.catch(() => {});
    return () => clearTimeout(t);
  }, [unread, path]);

  // Other people may use this computer, so the first time you open it here, it offers a PIN.
  useEffect(() => {
    if (!linked || !unlocked || settings.on) return;
    try {
      if (localStorage.getItem(ASKED_PIN)) return;
      localStorage.setItem(ASKED_PIN, '1');
    } catch {
      return;
    }
    Alert.alert('Lock Love Birds on this computer?', 'You stay signed in here, so anyone who uses this computer could open your chats. A PIN keeps them private. You can change it any time in Settings.', [
      { text: 'Not now', style: 'cancel' },
      { text: 'Choose a PIN', onPress: () => setChoosingPin(true) },
    ]);
  }, [linked, unlocked, settings.on]);

  // Rows that scroll sideways (chips, stickers) move with a plain mouse wheel while there's more to see.
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      for (let el = e.target as HTMLElement | null; el && el !== document.body; el = el.parentElement) {
        const { overflowX, overflowY } = getComputedStyle(el);
        if (/auto|scroll/.test(overflowY) && el.scrollHeight > el.clientHeight + 1) return;
        if (!/auto|scroll/.test(overflowX) || el.scrollWidth <= el.clientWidth + 1) continue;
        const before = el.scrollLeft;
        el.scrollLeft += e.deltaY;
        if (el.scrollLeft !== before) e.preventDefault();
        return;
      }
    };
    window.addEventListener('wheel', onWheel, { passive: false });
    return () => window.removeEventListener('wheel', onWheel);
  }, []);

  const wide = width >= WIDE;
  const onTab = ITEMS.some((i) => i.href === path);

  return (
    <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column', backgroundColor: c.page }}>
      {linked && wide && (
        <View role="navigation" style={{ width: 232, padding: space.md, gap: 4, backgroundColor: c.surface, borderRightWidth: 1, borderRightColor: c.line }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.sm, paddingVertical: space.md, marginBottom: space.sm }}>
            <LoveBirdsMark size={40} />
            <T variant="heading">Love Birds</T>
          </View>
          {ITEMS.map((i) => (
            <SideItem key={i.href} icon={i.icon} label={i.label} selected={path === i.href} badge={i.href === '/chat' ? unread : 0} onPress={() => go(i.href)} />
          ))}
          <View style={{ flex: 1 }} />
          {settings.on && <SideItem icon="lock" label="Lock now" onPress={lockNow} />}
          <SideItem icon={SETTINGS.icon} label={SETTINGS.label} selected={path === SETTINGS.href} onPress={() => path !== SETTINGS.href && go(SETTINGS.href)} />
        </View>
      )}
      <View style={{ flex: 1, alignItems: 'center' }}>
        {width > COLUMN && <ThemeBackdrop />}
        <View style={{ flex: 1, width: '100%', maxWidth: COLUMN, overflow: 'hidden', borderColor: c.line, borderLeftWidth: width > COLUMN + 232 ? 1 : 0, borderRightWidth: width > COLUMN + 232 ? 1 : 0 }}>
          {children}
        </View>
      </View>
      {linked && !wide && onTab && (
        <View role="navigation" style={{ flexDirection: 'row', backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.line }}>
          {ITEMS.map((i) => (
            <BottomItem key={i.href} item={i} selected={path === i.href} badge={i.href === '/chat' ? unread : 0} />
          ))}
        </View>
      )}
      <PinSetup task={choosingPin ? 'on' : null} onClose={() => setChoosingPin(false)} />
    </View>
  );
}
