import type { ReactNode } from 'react';

/** What goes around every screen: nothing on phones, a side menu on computers (shell.web.tsx). */
export function Shell({ children }: { children: ReactNode }) {
  return children;
}
