import type { ReactElement } from 'react';

type Frame = (props: { route: { name: string }; children: ReactElement }) => ReactElement;

/** Phones show every screen edge to edge. On a computer (screen-frame.web.tsx) they get a frame. */
export const screenFrame: Frame | undefined = undefined;

/** Forms open over the screen you came from. */
export const formOptions: { presentation: 'modal' | 'transparentModal'; contentStyle?: { backgroundColor: string } } = { presentation: 'modal' };
