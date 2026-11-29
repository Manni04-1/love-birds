import { router, type Href } from 'expo-router';

/** The five tabs. They share one tab bar, under every other screen. */
const TABS = new Set(['/', '/chat', '/calendar', '/memories', '/together']);

const pathOf = (href: string | { pathname: string }) => (typeof href === 'string' ? href.split('?')[0] : href.pathname);

/**
 * Opens a screen from anywhere, including a notification. From another screen, a tab is reached
 * by going back down to the tab bar that's already open: pushing it on top would open a second
 * copy of every tab, and the copies' live connections clash, which closes the app. From a tab,
 * it just switches tabs.
 */
export function go(href: string | { pathname: string; params?: Record<string, string> }) {
  if (TABS.has(pathOf(href)) && router.canDismiss()) router.dismissTo(href as Href);
  else router.push(href as Href);
}
