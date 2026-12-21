/** View > App look (SKL-51, SKL-68): who the app looks made by, and how big the hand-made pointers are. */
import { setStatus } from '../menus/actions';
import type { MenuItem } from '../menus/NotepadMenu';
import { CRAFT_SOURCES, POINTER_SIZES, sameSource, useCraftPrefs, type CraftPrefs } from './craftPrefs';
import { CURSOR_SIZE_NAME } from './cursors';

export function appLookMenuItem(p: Pick<CraftPrefs, 'source' | 'pointer' | 'pointerSize'>): MenuItem {
  const { set } = useCraftPrefs.getState();
  return {
    id: 'applook',
    label: 'App look',
    hint: 'How well made the menus, panels and pointers look',
    submenu: [
      { id: 'applook-by', label: 'The app is made by', heading: true },
      ...CRAFT_SOURCES.map(
        (c): MenuItem => ({
          id: `applook-${c.id}`,
          label: c.name,
          compact: true,
          radio: true,
          checked: sameSource(c.source, p.source),
          hint: c.id === 'card' ? "Menus and panels look as well made as the card's skill level" : 'Menus and panels keep this look, whatever the card',
          action: () => {
            set({ source: c.source });
            setStatus(c.id === 'card' ? "App look: follows the card's maker" : `App look: ${c.name.replace('Always', 'always')}`);
          },
        }),
      ),
      { id: 'applook-sep', label: '', separator: true },
      { id: 'applook-size', label: 'Size of the hand-made pointers', heading: true },
      ...POINTER_SIZES.map(
        (s): MenuItem => ({
          id: `applook-pointer-${s}`,
          label: CURSOR_SIZE_NAME[s],
          compact: true,
          radio: true,
          checked: s === p.pointerSize,
          disabled: !p.pointer,
          hint: p.pointer ? undefined : 'Turn on Hand cursors first',
          action: () => {
            set({ pointerSize: s });
            setStatus(`Pointer size: ${CURSOR_SIZE_NAME[s].toLowerCase()}`);
          },
        }),
      ),
    ],
  };
}

export function useAppLookMenuItem(): MenuItem {
  const source = useCraftPrefs((s) => s.source);
  const pointer = useCraftPrefs((s) => s.pointer);
  const pointerSize = useCraftPrefs((s) => s.pointerSize);
  return appLookMenuItem({ source, pointer, pointerSize });
}
