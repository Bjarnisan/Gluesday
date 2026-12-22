/**
 * The sample card: a birthday card cut from coloured paper (shapes and lettering only, no photo). The older Christmas
 * sample (./demo.ts, ?demo=1) stays as the second example and as the fixed card the browser tests measure.
 */
import { createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import { STOCK } from '../../model/occasions';
import type { Project, ShapeKind } from '../../model/types';
import { engine } from '../../engine/Engine';
import { useStore } from '../../state/store';
import { mmToPx } from '../../model/units';

/** [shape, colour, x and y as fractions of the card, size mm, turn (radians)], bottom of the stack first. */
const PIECES: [ShapeKind, string, number, number, number, number, string][] = [
  ['balloon', STOCK.red, 0.27, 0.3, 44, -0.14, 'Red balloon'],
  ['balloon', STOCK.sky, 0.73, 0.32, 40, 0.16, 'Blue balloon'],
  ['balloon', STOCK.amber, 0.5, 0.26, 48, 0.02, 'Yellow balloon'],
  ['cake', STOCK.pink, 0.5, 0.6, 48, 0.01, 'Cake'],
  ['star', STOCK.leaf, 0.17, 0.6, 20, -0.2, 'Green star'],
  ['star', STOCK.orange, 0.83, 0.58, 17, 0.25, 'Orange star'],
];

export function birthdayExample(): Project {
  const p = createProject({ name: 'Birthday card' });
  for (const [kind, color, x, y, sizeMm, turn, name] of PIECES) {
    const l = createShapeLayer(p, kind, color);
    l.name = name;
    l.width = l.height = Math.round(mmToPx(sizeMm, p.canvas.dpi));
    l.transform = { ...l.transform, x: p.canvas.widthPx * x, y: p.canvas.heightPx * y, rotation: turn };
    p.layers.push(l);
  }
  const words = createTextLayer(p, 'HAPPY\nBIRTHDAY');
  words.transform = { ...words.transform, x: p.canvas.widthPx / 2, y: p.canvas.heightPx * 0.87 };
  p.layers.push(words);
  return p;
}

export async function loadBirthdayExample(): Promise<void> {
  const s = useStore.getState();
  s.setProject(birthdayExample(), { savedName: null });
  s.select([]);
  s.setUi({ status: 'Example card loaded — click a piece to edit it', tool: 'select' });
  await engine.whenIdle();
}
