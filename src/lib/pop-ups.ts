/** Pop-ups on a computer while Love Birds is open (pop-ups.web.ts). Phones have real notifications instead. */
export const popUpsOn = () => false;
export async function setPopUps(_on: boolean): Promise<'on' | 'off' | 'blocked'> {
  return 'off';
}
export function popUp(_title: string, _body: string, _onOpen: () => void) {}
