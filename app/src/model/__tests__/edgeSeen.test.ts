/**
 * A torn or fancy card edge is seen without a table too (Project.edgeSeen). "Why is the edge on the right straight?": without
 * a table the card was drawn as its plain rectangle, whatever its edge. New cards have the mark; a card from before keeps its look.
 */
import { describe, expect, it } from 'vitest';
import { defaultOptions, exportProject, planExport, type ExportChoice, type ExportOptions } from '../../export/choices';
import { normalizeProject } from '../../project/zip';
import { layoutOf } from '../../render/capture/caps';
import { wavyEdge } from '../../render/edgeWarp';
import { captureFor, withCapture } from '../capture';
import { asRectangle, asStraight, beyondCard } from '../cardShapes';
import { createProject, createShapeLayer } from '../factory';
import type { Project, ShapeLayer } from '../types';

function card(edge: Project['background']['edge'] = 'torn', o: { table?: boolean; across?: boolean; old?: boolean } = {}): Project {
  const p = createProject();
  p.background = { ...p.background, edge };
  p.finish = { ...p.finish, showSurface: !!o.table };
  if (o.old) delete p.edgeSeen;
  if (o.across) {
    const l = createShapeLayer(p, 'rect', '#2a5cc0') as ShapeLayer;
    p.layers = [{ ...l, width: 0.3 * p.canvas.widthPx, height: 200, transform: { ...l.transform, x: 0.95 * p.canvas.widthPx, y: 500, scale: 1, rotation: 0 } }];
  }
  return p;
}
/** (-0 is 0) */
const plus = (r: readonly number[]): number[] => r.map((v) => v + 0);
const saved = (p: Project): Project => normalizeProject(JSON.parse(JSON.stringify(p)));

describe('the card edge without a table', () => {
  it('a new card shows it: see-through beside it, nothing laid round it', () => {
    for (const edge of ['torn', 'burned', 'deckle', 'pinking', 'scissors'] as const) {
      const lay = layoutOf(card(edge));
      expect(lay.surround, edge).toBe('cut');
      expect(plus(lay.sceneRect), edge).toEqual([0, 0, 1500, 2100]);
    }
  });

  it('a plain trimmed card is its rectangle, as ever', () => {
    const p = card('clean', { across: true });
    expect(beyondCard(p)).toBeUndefined();
    expect(layoutOf(p).surround).toBe('none');
    expect(asRectangle(p)).toBe(p);
    expect(asStraight(p)).toBe(p);
  });

  it('with a table nothing changes: the same picture as for a card from before', () => {
    for (const across of [false, true]) expect(layoutOf(card('torn', { table: true, across }))).toEqual(layoutOf(card('torn', { table: true, across, old: true })));
  });

  it('a piece across a torn edge tears past the rectangle on its own line: there is room for that, so it is not cut straight', () => {
    const [x0, y0, x1, y1] = layoutOf(card('torn', { across: true })).sceneRect, mm = 300 / 25.4;
    expect(-x0).toBeGreaterThan(1.5 * mm);
    expect(-x0).toBeLessThan(4 * mm);
    expect(plus([y0, x1 - 1500, y1 - 2100])).toEqual([x0, -x0, -x0]);
    // (other edges cut what lies across off at the card)
    expect(plus(layoutOf(card('deckle', { across: true })).sceneRect)).toEqual([0, 0, 1500, 2100]);
  });

  it('a card from before is drawn as it was, also after it is saved and opened again', () => {
    const old = card('torn', { old: true, across: true });
    expect(layoutOf(old).surround).toBe('none');
    const read = saved(old);
    expect('edgeSeen' in read).toBe(false);
    expect(layoutOf(read).surround).toBe('none');
    expect(saved(card()).edgeSeen).toBe(1);
    expect(saved({ ...card(), edgeSeen: 7 as unknown as 1 }).edgeSeen).toBeUndefined();
  });

  it('a file without the mark of fire does not take the one of a new card either', () => {
    const p = card('burned', { old: true });
    delete p.burnedAs;
    expect('burnedAs' in saved(p)).toBe(false);
  });

  it('views that know rectangles only get the rectangle', () => {
    const p = card('torn', { across: true }), r = asRectangle(p);
    expect(r.edgeSeen).toBeUndefined();
    expect(layoutOf(r).surround).toBe('none');
    expect(asRectangle(p)).toBe(r);
  });

  it('a camera whose picture has to be full keeps the rectangle rather than a dark ragged rim', () => {
    const p = card('torn', { across: true });
    p.finish = withCapture(p.finish, captureFor('vhs'));
    expect(layoutOf(p).surround).toBe('none');
    expect(plus(layoutOf(p).sceneRect)).toEqual([0, 0, 1500, 2100]);
  });

  it('saved without a table: a PNG is see-through beyond the edge; JPEG, a post and paper have the straight edge', () => {
    const p = card();
    const of = (choice: ExportChoice, o: Partial<ExportOptions>) => exportProject(p, choice, { ...defaultOptions(choice, p), table: false, ...o });
    expect(layoutOf(of('picture', { format: 'png' })).surround).toBe('cut');
    expect(layoutOf(of('picture', { format: 'jpeg' })).surround).toBe('none');
    expect(layoutOf(of('post', { format: 'png' })).surround).toBe('none');
    for (const choice of ['home', 'shop'] as const) {
      expect(of(choice, {}).edgeSeen).toBeUndefined();
      expect(planExport(p, choice, { ...defaultOptions(choice, p), make: 'flat' }).outline).toBeNull();
    }
  });

  it('a crumpled card with a torn edge waves as it did, not as a card with a shape', () => {
    const p: Project = { ...card('torn', { across: true }), crease: { v: 1, sheets: [], relief: 1, at: {}, fell: [] } as unknown as Project['crease'] };
    expect(wavyEdge(p)?.in).toBe(wavyEdge({ ...p, edgeSeen: undefined, finish: { ...p.finish, showSurface: true } })?.in);
  });
});
