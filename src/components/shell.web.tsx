import { SymbolView, type AndroidSymbol } from 'expo-symbols';
import { router, usePathname } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';

import { AnimalPortrait } from '@/components/animal-art';
import { PinSetup, useAppLock } from '@/components/app-lock';
import { HeartShape } from '@/components/hero';
import { LoveBirdsMark } from '@/components/mark';
import { PartnerCard } from '@/components/partner-card';
import { SkySwitch } from '@/components/sky-switch';
import { T } from '@/components/ui';
import { Alert } from '@/lib/alert';
import { foldMenu, FULL_MENU, menuWidth, NARROW, useMenuFolded } from '@/lib/desk';
import { go } from '@/lib/go';
import { useNewMemories } from '@/lib/new-memories';
import { popUp } from '@/lib/pop-ups';
import { useColorScheme } from '@/lib/scheme';
import { useCouple } from '@/lib/session';
import { radius, space, useColors } from '@/lib/theme';
import { useUnreadCount } from '@/lib/unread';

/** short: the label where there's little room, along the bottom of a narrow window. */
type Item = { href: string; label: string; short?: string; icon: AndroidSymbol };

const ITEMS: Item[] = [
  { href: '/', label: 'Home', icon: 'home' },
  { href: '/calendar', label: 'Our calendar', short: 'Calendar', icon: 'calendar_month' },
  { href: '/chat', label: 'Love notes', icon: 'chat_bubble' },
  { href: '/together', label: 'Together', icon: 'auto_awesome' },
  { href: '/memories', label: 'Memories', icon: 'photo_library' },
];
const SETTINGS: Item = { href: '/settings', label: 'Settings', icon: 'tune' };

const ASKED_PIN = 'pc.asked-pin';

/** What a mouse and keyboard expect everywhere: things light up as you point at them, the focused one is ringed, and scroll bars match the theme. */
const mouseStyles = (accent: string, line: string, muted: string, dark: boolean) => `
/* Boxes for longer text start at one line and grow as you type. */
textarea { field-sizing: content; }
* { scrollbar-width: thin; scrollbar-color: ${line} transparent; }
*:hover { scrollbar-color: ${muted} transparent; }
@media (hover: hover) {
  [role="button"]:not([aria-disabled="true"]), [role="tab"], [role="radio"], [role="imagebutton"] { transition: filter 120ms; }
  [role="button"]:not([aria-disabled="true"]):hover, [role="tab"]:hover, [role="radio"]:hover, [role="imagebutton"]:hover { filter: brightness(${dark ? 1.14 : 0.965}); }
}
@media (prefers-reduced-motion: reduce) { .side-icon { transition: none !important; transform: none !important; } }
[role="button"]:focus-visible, [role="link"]:focus-visible, [role="tab"]:focus-visible, [role="radio"]:focus-visible, [role="switch"]:focus-visible, [role="imagebutton"]:focus-visible { outline: 2px solid ${accent}; outline-offset: 2px; }
`;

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

function SideItem({ icon, label, small, keys, selected, onPress, badge = 0 }: { icon: AndroidSymbol; label: string; small: boolean; keys?: string; selected?: boolean; onPress: () => void; badge?: number }) {
  const c = useColors();
  const [hover, setHover] = useState(false);
  // The icon leans in a little as you point at it. mouseStyles switches that off when less motion is asked for.
  const icons: object = { className: 'side-icon', style: { display: 'flex', transition: 'transform 160ms ease-out', transform: hover ? 'scale(1.14)' : 'none' } };
  const tip: object = { title: [small ? label : '', keys].filter(Boolean).join(' · ') || undefined };
  return (
    <View {...tip}>
      <Pressable
        onPress={onPress}
        onHoverIn={() => setHover(true)}
        onHoverOut={() => setHover(false)}
        accessibilityRole="link"
        accessibilityLabel={badge ? `${label}, ${badge} new` : label}
        aria-current={selected ? 'page' : undefined}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: small ? 'center' : 'flex-start',
          gap: space.md,
          minHeight: 42,
          paddingHorizontal: small ? 0 : space.md,
          borderRadius: radius.md,
          backgroundColor: selected ? c.accentSoft : hover ? c.surface2 : 'transparent',
        }}>
        {/* Where you are: a bar down the side as well as the colour. */}
        {selected && <View style={{ position: 'absolute', left: 0, top: 9, bottom: 9, width: 4, borderRadius: 2, backgroundColor: c.accent }} />}
        <div {...icons}>
          <SymbolView name={{ web: icon, android: icon }} tintColor={selected ? c.accent : hover ? c.ink : c.muted} size={20} />
        </div>
        {!small && (
          <T variant="strong" numberOfLines={1} color={selected ? c.accent : c.ink} style={{ flex: 1, fontSize: 15, fontWeight: selected ? '800' : '600' }}>
            {label}
          </T>
        )}
        {small ? (
          <View style={{ position: 'absolute', top: 2, right: 2 }}>
            <Badge count={badge} />
          </View>
        ) : (
          <Badge count={badge} />
        )}
      </Pressable>
    </View>
  );
}

function BottomItem({ item, selected, badge }: { item: Item; selected: boolean; badge: number }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => go(item.href)}
      accessibilityRole="link"
      accessibilityLabel={badge ? `${item.label}, ${badge} new` : item.label}
      aria-current={selected ? 'page' : undefined}
      style={{ flex: 1, alignItems: 'center', paddingVertical: space.sm, gap: 2 }}>
      <View style={{ paddingHorizontal: 18, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: selected ? c.accentSoft : 'transparent' }}>
        <SymbolView name={{ web: item.icon, android: item.icon }} tintColor={selected ? c.accent : c.muted} size={22} />
        <View style={{ position: 'absolute', top: -4, right: 0 }}>
          <Badge count={badge} />
        </View>
      </View>
      <T variant="fine" color={selected ? c.accent : c.muted} style={{ fontWeight: '700' }}>
        {item.short ?? item.label}
      </T>
    </Pressable>
  );
}

/**
 * Love Birds on a computer: a menu down the side that stays put on every screen, and the screen beside it. The window's title and icon show how many messages are waiting.
 */
export function Shell({ children }: { children: ReactNode }) {
  const c = useColors();
  const ctx = useCouple();
  const dark = useColorScheme() === 'dark';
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

  // Shortcuts: Alt+1 to 5 for the tabs, Ctrl+K to search the chat, Esc to go back or close a form.
  useEffect(() => {
    if (!linked || !unlocked) return;
    const onKey = (e: KeyboardEvent) => {
      // While a panel or a photo is open, keys belong to it.
      if (document.querySelector('[aria-modal="true"]')) return;
      const tab = /^Digit([1-5])$/.exec(e.code);
      if (e.altKey && !e.ctrlKey && !e.metaKey && tab) {
        e.preventDefault();
        go(ITEMS[Number(tab[1]) - 1].href);
      } else if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === 'KeyK') {
        e.preventDefault();
        if (path !== '/chat-search') router.push('/chat-search');
      } else if (e.key === 'Escape' && !e.isComposing) {
        // The first Esc leaves the box you're typing in, so a form with words in it doesn't vanish.
        const typing = document.activeElement;
        if (typing instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(typing.tagName)) typing.blur();
        else if (!ITEMS.some((i) => i.href === path) && router.canGoBack()) router.back();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [linked, unlocked, path]);

  // A pop-up when messages come in while you're in another window, if you've switched them on in Settings.
  const partnerName = ctx?.partner.name;
  const before = useRef<number | null>(null);
  useEffect(() => {
    // The first count is what was already waiting when Love Birds opened.
    if (unread === null) return;
    const more = before.current !== null && unread > before.current;
    before.current = unread;
    if (more && partnerName && !document.hasFocus()) popUp(partnerName, unread === 1 ? 'Sent you a message' : `${unread} messages waiting`, () => go('/chat'));
  }, [unread, partnerName]);

  // A file dropped anywhere but the chat does nothing, instead of the browser leaving Love Birds to open it.
  useEffect(() => {
    const ignore = (e: DragEvent) => e.dataTransfer?.types.includes('Files') && e.preventDefault();
    window.addEventListener('dragover', ignore);
    window.addEventListener('drop', ignore);
    return () => {
      window.removeEventListener('dragover', ignore);
      window.removeEventListener('drop', ignore);
    };
  }, []);

  // Buttons that are only a picture say what they do when you rest the mouse on them.
  useEffect(() => {
    const onOver = (e: MouseEvent) => {
      const el = (e.target as Element).closest?.('[aria-label][role="button"]');
      if (el && el.clientWidth <= 72 && el.clientHeight <= 72) el.setAttribute('title', el.getAttribute('aria-label') ?? '');
    };
    document.addEventListener('mouseover', onOver, { passive: true });
    return () => document.removeEventListener('mouseover', onOver);
  }, []);

  const wide = width >= NARROW;
  const folded = useMenuFolded();
  const small = width < FULL_MENU || folded;
  const memories = useNewMemories(ctx?.couple.id, ctx?.userId);
  const [cardOpen, setCardOpen] = useState(false);
  const badgeFor = (href: string) => (href === '/chat' ? (unread ?? 0) : href === '/memories' ? memories : 0);
  const onTab = ITEMS.some((i) => i.href === path);

  return (
    <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column', backgroundColor: c.page }}>
      <style>{mouseStyles(c.accent, c.line, c.muted, dark)}</style>
      {linked && wide && (
        <View role="navigation" style={{ width: menuWidth(width, folded), padding: space.md, gap: 4, backgroundColor: c.surface, borderRightWidth: 1, borderRightColor: c.line }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: small ? 'center' : 'flex-start', gap: space.sm, paddingHorizontal: small ? 0 : space.sm, paddingVertical: space.md, marginBottom: space.sm }}>
            <LoveBirdsMark size={36} />
            {!small && <T variant="heading">Love Birds</T>}
          </View>
          {ITEMS.map((i, n) => (
            <SideItem key={i.href} small={small} icon={i.icon} label={i.label} keys={`Alt+${n + 1}`} selected={path === i.href} badge={badgeFor(i.href)} onPress={() => go(i.href)} />
          ))}
          <View style={{ flex: 1 }} />
          {settings.on && <SideItem small={small} icon="lock" label="Lock app" onPress={lockNow} />}
          <View style={{ alignItems: small ? 'center' : 'flex-start', paddingHorizontal: small ? 0 : space.sm, paddingVertical: space.sm }}>
            <SkySwitch height={small ? 21 : 34} />
          </View>
          <SideItem small={small} icon={SETTINGS.icon} label={SETTINGS.label} selected={path === SETTINGS.href} onPress={() => path !== SETTINGS.href && go(SETTINGS.href)} />
          {width >= FULL_MENU && <SideItem small={small} icon={folded ? 'keyboard_double_arrow_right' : 'keyboard_double_arrow_left'} label={folded ? 'Open the menu' : 'Fold the menu'} onPress={() => foldMenu(!folded)} />}
          {/* The two of you, at the foot of the menu. */}
          <Pressable
            onPress={() => setCardOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`Open ${ctx.partner.name}'s profile`}
            style={{ flexDirection: small ? 'column' : 'row', alignItems: 'center', gap: small ? 2 : space.sm, marginTop: space.sm, paddingTop: space.md, paddingHorizontal: small ? 0 : space.xs, borderTopWidth: 1, borderTopColor: c.line }}>
            <View style={{ flexDirection: small ? 'column' : 'row', alignItems: 'center' }}>
              <AnimalPortrait name={ctx.profile.name} animal={ctx.profile.animal} size={38} />
              <View style={{ margin: -5, zIndex: 1 }}>
                <HeartShape size={16} color={c.accent} />
              </View>
              <AnimalPortrait name={ctx.partner.name} animal={ctx.partner.animal} partner size={38} />
            </View>
            {!small && (
              <T variant="small" numberOfLines={2} style={{ flex: 1, fontWeight: '700' }}>
                {ctx.profile.name} & {ctx.partner.name}
              </T>
            )}
          </Pressable>
        </View>
      )}
      <View style={{ flex: 1 }}>{children}</View>
      {linked && !wide && onTab && (
        <View role="navigation" style={{ flexDirection: 'row', backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.line }}>
          {ITEMS.map((i) => (
            <BottomItem key={i.href} item={i} selected={path === i.href} badge={badgeFor(i.href)} />
          ))}
        </View>
      )}
      {linked && <PartnerCard open={cardOpen} onClose={() => setCardOpen(false)} />}
      <PinSetup task={choosingPin ? 'on' : null} onClose={() => setChoosingPin(false)} />
    </View>
  );
}
