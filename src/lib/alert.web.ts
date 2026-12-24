import type { AlertButton, AlertOptions } from 'react-native';

export type OpenAlert = { id: number; title: string; message?: string; buttons: AlertButton[]; onDismiss?: () => void };

let open: OpenAlert[] = [];
let count = 0;
const watchers = new Set<() => void>();
const tell = () => watchers.forEach((w) => w());

/** Same as React Native's Alert, drawn by AlertHost. Several wait their turn. */
export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions) {
    open = [...open, { id: count++, title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }], onDismiss: options?.onDismiss }];
    tell();
  },
};

export const alertStore = {
  subscribe(cb: () => void) {
    watchers.add(cb);
    return () => {
      watchers.delete(cb);
    };
  },
  current: () => open[0] ?? null,
  close(id: number) {
    open = open.filter((a) => a.id !== id);
    tell();
  },
};
