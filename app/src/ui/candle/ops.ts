/** What the user does with the candle, windows and pieces behind the card. Every edit is one undo step. */
import { candleLit, candleOf, canBeBehind, isBehind, isWindow, needsCandle, TISSUE_YELLOW } from '../../model/candle';
import { groupIndex } from '../../model/groups';
import { getPaperType } from '../../model/papers';
import { throughLight } from '../../model/transmission';
import type { ID, Layer, Project } from '../../model/types';
import { useStore } from '../../state/store';
import type { MenuItem } from '../menus/NotepadMenu';
import { editLayers } from '../panels/layerOps';

const st = () => useStore.getState();

export function setCandle(on: boolean): void {
  if (candleLit(st().project) === on) return;
  st().updateProject((p) => void (p.candle = { v: 1, light: candleOf(p).light, on }), { label: on ? 'Light the candle' : 'Blow out the candle' });
  // the plain work light would hide it, and the back of the card is not where it is seen
  st().setUi({ ...(on ? { renderOn: true, behindView: false } : {}), status: on ? 'The lamp is off and a candle burns behind the card. Right-click a piece to glue it behind the card or make it a window.' : 'The candle is out' });
}

export function setCandleLight(light: number): void {
  st().updateProject((p) => void (p.candle = { v: 1, on: candleOf(p).on, light: Math.min(1, Math.max(0, light)) }), { label: 'Candle light', coalesce: 'candle-light' });
}

/** Too thick for what is glued behind it to show. */
function cardIsThick(p: Project): boolean {
  const { paper } = p.background;
  return throughLight(getPaperType(paper.type), paper.thicknessMm).T < 0.06;
}

/** Nothing on this card lets light through: it would only be dark. */
export function cardIsDark(p: Project): boolean {
  return cardIsThick(p) && !p.layers.some((l) => isWindow(l) && groupIndex(p).visible(l));
}

export function setBehindView(on: boolean): void {
  if (st().ui.behindView === on) return;
  st().setUi({ behindView: on, status: on ? 'You look behind the card: move, change or add things there' : 'Back to the front of the card' });
}

export function setBehind(ids: readonly ID[], on: boolean): void {
  const can = st().project.layers.filter((l) => ids.includes(l.id) && canBeBehind(l)).map((l) => l.id);
  if (!can.length) return;
  editLayers(can, (l) => {
    if (on) l.behind = true;
    else delete l.behind;
  }, on ? 'Glue behind the card' : 'Glue on the front');
  st().setUi({ status: on ? (cardIsThick(st().project) ? 'Glued behind the card. This card is thick: it shows in a window, or choose a thinner paper for the card.' : 'Glued behind the card. A candle or a window shows it; right-click the card to look behind.') : 'Glued on the front of the card' });
}

export function setWindow(id: ID, on: boolean): void {
  editLayers([id], (l) => {
    if (l.kind !== 'shape') return;
    if (on) {
      l.window = { v: 1, tissue: TISSUE_YELLOW };
      delete l.behind;
    } else delete l.window;
  }, on ? 'Cut a window' : 'Window back to paper');
}

export function setTissue(id: ID, tissue: string | null): void {
  editLayers([id], (l) => void (l.kind === 'shape' && l.window && (l.window = { v: 1, tissue })), 'Tissue paper', 'tissue');
}

/** Right-click menu of a piece that can be it, on a card that has met the candle or has a window: any other card keeps its short menu. */
export function candlePieceItems(project: Project, layers: readonly Layer[]): MenuItem[] {
  if (!project.candle && !needsCandle(project)) return [];
  const can = layers.filter(canBeBehind);
  const out: MenuItem[] = [];
  if (can.length && can.length === layers.length) {
    const on = can.every(isBehind);
    out.push({
      id: 'behind', label: on ? 'Glue on the front' : 'Glue behind the card',
      hint: on ? 'Takes it from behind the card and glues it on the front' : 'A secret: nobody sees it by day, a candle behind the card shows it',
      action: () => setBehind(can.map((l) => l.id), !on),
    });
  }
  const one = layers.length === 1 && layers[0].kind === 'shape' ? layers[0] : null;
  if (one) {
    const on = isWindow(one);
    out.push({
      id: 'window', label: on ? 'Make it paper again' : 'Cut it out as a window',
      hint: on ? 'The hole is closed and the shape is a piece of paper again' : 'A hole through the card in this shape',
      action: () => setWindow(one.id, !on),
    });
  }
  return out;
}

/** "Look behind the card": offered when there is something there. */
export function behindMenuItems(any: boolean, on: boolean): MenuItem[] {
  if (!on && !any) return [];
  return [{ id: 'behind-view', label: 'Look behind the card', checked: on, action: () => setBehindView(!st().ui.behindView), hint: 'See, move and change what is glued behind it' }];
}
