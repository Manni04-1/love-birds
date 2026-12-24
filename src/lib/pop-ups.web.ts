const KEY = 'pc.pop-ups';

/** Whether this computer shows a pop-up when a message arrives while you're in another window. */
export function popUpsOn(): boolean {
  try {
    return 'Notification' in window && Notification.permission === 'granted' && localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

/** Switches pop-ups on or off. 'blocked' means the browser won't allow them for this page. */
export async function setPopUps(on: boolean): Promise<'on' | 'off' | 'blocked'> {
  if (!on) {
    localStorage.removeItem(KEY);
    return 'off';
  }
  if (!('Notification' in window) || (await Notification.requestPermission()) !== 'granted') return 'blocked';
  localStorage.setItem(KEY, '1');
  return 'on';
}

export function popUp(title: string, body: string, onOpen: () => void) {
  if (!popUpsOn()) return;
  // The same tag, so a run of messages is one pop-up and not a pile of them.
  const n = new Notification(title, { body, tag: 'love-birds-chat', icon: document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"],link[rel="icon"]')?.href });
  n.onclick = () => {
    window.focus();
    onOpen();
    n.close();
  };
}
