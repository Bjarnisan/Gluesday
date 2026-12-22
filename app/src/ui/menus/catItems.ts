/** View > Paper cat (a submenu): invite it back or tell it to stay away, call it, and the paw prints. App preferences: no undo step. */
import { CAT_TEXT, setCat, type CatChoice } from '../../cat/choice';
import { callCat } from '../../cat/install';
import type { MenuItem } from './NotepadMenu';

export function catMenuItems(c: CatChoice): MenuItem[] {
  // one row in the View menu: the menu is already as tall as a small window
  return [
    { id: 'catsep', label: '', separator: true },
    {
      id: 'cat',
      label: CAT_TEXT.heading,
      submenu: [
        { id: 'catwelcome', label: CAT_TEXT.welcome, checked: c.welcome, action: () => setCat('welcome', !c.welcome), hint: CAT_TEXT.welcomeHint },
        { id: 'catcall', label: CAT_TEXT.call, action: () => void callCat(), hint: CAT_TEXT.callHint },
        { id: 'catprints', label: CAT_TEXT.prints, checked: c.prints, action: () => setCat('prints', !c.prints), hint: CAT_TEXT.printsHint },
      ],
    },
  ];
}