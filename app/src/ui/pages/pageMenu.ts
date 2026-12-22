/** The menu items of a card that opens (card menu, piece menu, Edit menu). */
import { openPage, PAGE_IDS, pageLabel } from '../../model/pages';
import type { Project } from '../../model/types';
import type { MenuItem } from '../menus/NotepadMenu';
import { useStore } from '../../state/store';
import { fold, makeSingle, sendSelection } from './pageOps';

const popup: MenuItem = { id: 'popup', label: 'Pop-up card…', action: () => useStore.getState().openDialog('popup') };

export function foldItems(p: Pick<Project, 'opening'>): MenuItem[] {
  if (!p.opening) {
    return [
      { id: 'fold-side', label: 'Fold the card: opens at the side', action: () => fold('side') },
      { id: 'fold-top', label: 'Fold the card: opens upwards', action: () => fold('top') },
      popup,
    ];
  }
  const other = p.opening.fold === 'side' ? 'top' : 'side';
  return [
    { id: 'fold-change', label: other === 'side' ? 'Fold at the side instead' : 'Fold at the top instead', action: () => fold(other) },
    { id: 'fold-off', label: 'Make it a single card…', action: () => void makeSingle() },
    popup,
  ];
}

/** "Move to" and "Copy to" another page; nothing on a single card. */
export function pageSendItems(p: Project, canMove: boolean): MenuItem[] {
  if (!p.opening) return [];
  const { fold: kind } = p.opening;
  const pages = (copy: boolean): MenuItem[] =>
    PAGE_IDS.filter((id) => id !== openPage(p)).map((id) => ({ id: `${copy ? 'copy' : 'move'}-${id}`, label: pageLabel(id, kind), action: () => void sendSelection(id, copy) }));
  return [
    { id: 'move-page', label: 'Move to page', disabled: !canMove, submenu: pages(false) },
    { id: 'copy-page', label: 'Copy to page', submenu: pages(true) },
    { id: 's-page', label: '', separator: true },
  ];
}
