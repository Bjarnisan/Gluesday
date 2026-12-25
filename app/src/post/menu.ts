/** "Send it through the post" in the menus; the rest of the post is loaded when it is asked for. */
import type { MenuItem } from '../ui/menus/NotepadMenu';

export function postItems(): MenuItem[] {
  return [{ id: 'post-send', label: 'Send it through the post', icon: 'post', action: () => void import('./actions').then((m) => m.sendThroughPost(m.DEFAULT_TRIP)), hint: 'Bent corners, creases, scuffs, dirt and a postmark. How rough it was: Style tab, The card. Undo takes it back.' }];
}
