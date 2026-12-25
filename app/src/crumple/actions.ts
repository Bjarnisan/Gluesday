/**
 * The crumple commands of the Edit menu and of the right-click menu on the card. Small on purpose: the simulation, its worker and the
 * film are fetched when somebody asks for them.
 */
import { resolveLook } from '../model/look';
import { groupIndex } from '../model/groups';
import { isOfTheCard } from '../model/candle';
import { pageLabel, type PageId } from '../model/pages';
import type { ID, Project } from '../model/types';
import { useStore } from '../state/store';
import { fixInPlace } from '../state/pieceDefaults';
import type { MenuItem } from '../ui/menus/NotepadMenu';
import { confirmBox, toast } from '../ui/project/overlays';
import { canSmooth, smoothed } from './record';
import { hasLoose, putBack } from './apply';

const st = () => useStore.getState();

/** Pieces that only lie on the card. */
export function looseIds(p: Project): ID[] {
  const gi = groupIndex(p);
  return p.layers.filter((l) => gi.visible(l) && !isOfTheCard(l) && (l.kind === 'image' || l.kind === 'shape' || (l.kind === 'text' && !l.written)) && (p.editMode === 'dry-fit' || resolveLook(p, l).glue.type === 'none')).map((l) => l.id);
}

/** The pointer rests on the menu item: the calculation starts, so that it is ahead of the film (show/run.ts getReady). */
function nearCrumple(): void {
  void import('./show/run').then((m) => m.getReady()).catch(() => {});
}

export async function crumpleCard(): Promise<void> {
  const p = st().project;
  const loose = looseIds(p);
  if (loose.length) {
    nearCrumple();
    const one = loose.length === 1;
    let anyway = false;
    const ok = await confirmBox({
      title: 'Crumple the card?',
      message: `${one ? '1 piece is' : `${loose.length} pieces are`} only laid on the card, not glued. ${one ? 'It' : 'They'} will fall off and lie beside it. Undo brings everything back.`,
      confirmLabel: one ? 'Glue it down first' : 'Glue them down first',
      cancelLabel: 'Cancel',
      extra: { label: 'Crumple it anyway', onPick: () => void (anyway = true) },
    });
    if (!ok || st().project !== p) return;
    if (!anyway) {
      if (p.editMode === 'dry-fit') st().updateProject((d) => void (d.editMode = 'stuck'), { label: 'Stuck down' });
      fixInPlace(loose);
    }
  }
  try {
    const { crumpleShow } = await import('./show/run');
    await crumpleShow();
  } catch (e) {
    console.error('crumple could not be loaded', e);
    toast('That did not work, so your card is just as it was.', 'warn');
  }
}

export function smoothMore(): void {
  const c = st().project.crease;
  const next = c && smoothed(c);
  if (!next) return st().setUi({ status: 'It is as smooth as it gets. Paper does not forget.' });
  st().updateProject((d) => void (d.crease = next), { label: 'Smooth it more' });
  st().setUi({ status: canSmooth(next) ? 'Smoothed out a little more.' : 'It is as smooth as it gets. Paper does not forget.' });
}

export function putLooseBack(): void {
  const o = st().project.opening;
  if (!hasLoose(st().project)) return;
  let pages: PageId[] = [];
  st().updateProject((d) => void (pages = putBack(d as Project, Date.now())), { label: 'Put the loose pieces back' });
  if (!o || pages.every((p) => p === o.open)) return st().setUi({ status: 'Back in place, and glued again.' });
  const names = pages.map((p) => `the ${pageLabel(p, o.fold).toLowerCase()}`);
  st().setUi({ status: `The loose pieces are back on ${[names.slice(0, -1).join(', '), names[names.length - 1]].filter(Boolean).join(' and ')}, glued again.` });
}

export function crumpleItems(p: Pick<Project, 'crease'>): MenuItem[] {
  const items: MenuItem[] = [{ id: 'crumple', label: p.crease ? 'Crumple the card again…' : 'Crumple the card…', icon: 'file', action: () => void crumpleCard(), onNear: nearCrumple, hint: 'Squeeze it into a ball, throw it, regret it and smooth it out. The creases stay. Undo takes it all back.' }];
  if (p.crease) items.push({ id: 'crumple-smooth', label: 'Smooth it more', icon: 'brush', action: smoothMore, disabled: !canSmooth(p.crease), hint: 'The creases get weaker, but they never go away' });
  items.push({ id: 'post-send', label: 'Send it through the post', icon: 'file', action: () => void import('../post/actions').then((m) => m.sendThroughPost(m.DEFAULT_TRIP)), hint: 'Bent corners, creases, scuffs, dirt and a postmark. How rough it was: Style tab, The card. Undo takes it back.' });
  if (hasLoose(p)) items.push({ id: 'crumple-back', label: 'Put the loose pieces back', icon: 'undo', action: putLooseBack, hint: 'What came off goes back to its place, glued again' });
  return items;
}
