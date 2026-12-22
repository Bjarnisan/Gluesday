/** View > Card comes alive (a submenu): whether it may, and to see it at once. App preferences: no undo step. */
import { ALIVE_TEXT, setAliveWelcome } from '../../alive/choice';
import { callAlive } from '../../alive/install';
import type { MenuItem } from './NotepadMenu';

export function aliveMenuItems(welcome: boolean): MenuItem[] {
  return [
    {
      id: 'alive',
      label: ALIVE_TEXT.heading,
      submenu: [
        { id: 'alivewelcome', label: ALIVE_TEXT.welcome, checked: welcome, action: () => setAliveWelcome(!welcome), hint: ALIVE_TEXT.welcomeHint },
        { id: 'alivecall', label: ALIVE_TEXT.call, action: () => void callAlive(), hint: ALIVE_TEXT.callHint },
      ],
    },
  ];
}