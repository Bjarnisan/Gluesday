/** The desk commands (DOC-187, DOC-196, DOC-202 to DOC-205): the broom, the Edit and View menus and the right-click menu use these. */
import type { Draft } from 'immer';
import { engine } from '../../engine/Engine';
import { groupIndex } from '../../model/groups';
import type { Layer, Project } from '../../model/types';
import { useStore } from '../../state/store';
import { zoomToRect } from '../../ui/viewport/viewActions';
import type { MenuItem } from '../../ui/menus/NotepadMenu';
import { cleanDesk, setSwitch, tidyDesk, type DeskSwitch } from '../log';
import { discardOf, putBackScrap, scrapName, takeable } from '../putBack';
import { deskScene, sceneBox, type SceneOutlines } from '../scene';
import { fromTheHand } from '../../hands/settings';
import { storedMode } from '../../state/mode';
import { fetching, getPileUp, setPileUp } from '../session';
import type { Desk, PlacedScrap } from '../types';

/** The built outlines of the open card. A piece that is being built right now has its scraps wait for it. */
export function engineOutlines(project: Project): SceneOutlines {
  const gi = groupIndex(project);
  return (l: Layer) => engine.builder.latest(l.id) ?? (gi.visible(l) ? 'pending' : undefined);
}

export const hasScraps = (p: Pick<Project, 'desk'>): boolean => !!p.desk?.events.length && getPileUp();

/** One undo step; nothing at all when nothing changes. */
function editDesk(label: string, fn: (d: Desk | undefined) => Desk | undefined): boolean {
  const s = useStore.getState();
  const was = s.project.desk, next = fn(was);
  if (next === was) return false;
  s.updateProject((d: Draft<Project>) => {
    if (next) d.desk = next as Draft<Desk>;
    else delete d.desk;
  }, { label });
  return true;
}
const say = (status: string): void => useStore.getState().setUi({ status });

export function tidyUp(): void {
  if (editDesk('Tidy up the desk', tidyDesk)) say('Tidied up: sheets stacked, bits in a heap');
  else say('The desk is tidy already');
}
export function cleanUp(): void {
  if (editDesk('Clean the desk', cleanDesk)) say('Desk cleaned. Undo brings the scraps back');
}
export function toggleSwitch(key: DeskSwitch, label: string): void {
  editDesk(label, (d) => setSwitch(d, key, !d?.[key]));
}
export function togglePileUp(): void {
  setPileUp(!getPileUp());
  say(getPileUp() ? 'Scraps pile up on the desk again' : 'No more scraps on the desk');
}

/** Fits the card and every scrap in the view. Fit card itself never looks at the scraps. */
export function showWholeDesk(): void {
  const p = useStore.getState().project;
  const b = sceneBox(deskScene(p, engineOutlines(p)));
  const k = p.canvas.dpi / 25.4;
  zoomToRect([b.x0 * k, b.y0 * k, b.x1 * k, b.y1 * k]);
}

/** The thrown-away pieces that can be fetched back, newest first. */
export function takeableScraps(p: Project): PlacedScrap[] {
  if (!hasScraps(p)) return [];
  return deskScene(p, engineOutlines(p)).scraps.filter((s) => takeable(p, s)).reverse();
}

/** Glues a thrown-away piece onto the card: `at` card mm, or where it was before. One undo step. */
export function putBack(key: string, at?: readonly [number, number]): boolean {
  const s = useStore.getState();
  const all = deskScene(s.project, engineOutlines(s.project)).scraps;
  const scrap = all.find((x) => x.key === key);
  if (!scrap || !takeable(s.project, scrap)) return false;
  const total = all.filter((x) => x.event === scrap.event).length + ((s.project.desk?.events.find((e) => e.id === scrap.event) as { taken?: string[] }).taken?.length ?? 0);
  const name = scrapName(s.project, scrap), spots = discardOf(s.project, scrap)?.spots;
  let id: string | null = null;
  const back = (): void => fetching(() => s.updateProject((d: Draft<Project>) => {
    id = putBackScrap(d as Project, { scrap, total, at, now: Date.now() });
  }, { label: 'Put back on the card' }));
  if (at) fromTheHand(back);
  else back();
  if (!id) return false;
  useStore.getState().select([id]);
  if (spots) void import('../../glitter/spots/make').then((m) => m.fetchSpots(id!, spots));
  say(`Put back: ${name}. Undo reverses it`);
  return true;
}

/** Most rows in a menu, one per thrown-away piece. */
const PUT_BACK_ROWS = 5;
function putBackItems(p: Project): MenuItem[] {
  // (For keeps it is mended as well as this hand can, at its old place: desk/mend.ts)
  const hint = storedMode(p) === 'keeps' ? 'Glued back where it was, the right way up. What happened to it still shows' : 'Glued down where it was, as it lies now';
  return takeableScraps(p).slice(0, PUT_BACK_ROWS).map((s) => ({ id: `desk-back-${s.key}`, label: `Put back on the card: ${scrapName(p, s)}`, icon: 'undo', action: () => void putBack(s.key), hint }));
}

export const TIDY = 'Tidy up the desk';
export const CLEAN = 'Clean the desk';
export const WHOLE = 'Show the whole desk';
export const AUTO = 'Keep it tidy as I go';
export const LEFT = 'I cut with my left hand';
export const PILE_UP = 'Let scraps pile up';

export function tidyItems(p: Pick<Project, 'desk'>): MenuItem[] {
  const none = !hasScraps(p);
  return [
    { id: 'desk-tidy', label: TIDY, icon: 'layers', disabled: none, action: tidyUp, hint: 'Stacks the sheets and heaps the bits' },
    { id: 'desk-clean', label: CLEAN, icon: 'brush', disabled: none, action: cleanUp, hint: 'Sweeps every scrap into the bin' },
  ];
}
export function wholeDeskItem(p: Pick<Project, 'desk'>): MenuItem {
  return { id: 'desk-whole', label: WHOLE, icon: 'fit', disabled: !hasScraps(p), action: showWholeDesk, hint: 'The card and all the scraps around it' };
}
/** Everything about the desk: the broom's menu and the right-click menu beside the card. */
export function deskItems(p: Project): MenuItem[] {
  return [
    { id: 'desk-h', label: 'The desk', heading: true },
    ...putBackItems(p),
    ...tidyItems(p),
    wholeDeskItem(p),
    { id: 'desk-s', label: '', separator: true },
    { id: 'desk-auto', label: AUTO, checked: !!p.desk?.auto, action: () => toggleSwitch('auto', AUTO), hint: 'Only your newest scraps lie about. Kept with this card' },
    { id: 'desk-left', label: LEFT, checked: !!p.desk?.left, action: () => toggleSwitch('left', LEFT), hint: 'Scraps land on the left. Kept with this card' },
    { id: 'desk-pile', label: PILE_UP, checked: getPileUp(), action: togglePileUp, hint: 'Off: no scraps on any card' },
  ];
}
