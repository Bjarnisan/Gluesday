import { afterEach, describe, expect, it, vi } from 'vitest';
import { createProject, createShapeLayer, createTextLayer } from '../../model/factory';
import { packStroke } from '../../build/drawing';
import { normalizeProject } from '../../project/zip';
import { CALM_MS, CalmSwell, paintSwell } from '../paintRelief';
import { wettings } from '../paintWet';
import type { PaperTypeId, Project, TextLayer } from '../../model/types';
import type { StoredStroke } from '../../build/drawing';

const W = 210, H = 148;
const mm = (v: number) => Math.round((v * 300) / 25.4);

/** A patch of zig-zag paint, x from -46 to -10 mm of the card's middle, from `top` mm down, `rows` passes 3 mm apart. */
function patch(tool: StoredStroke['t'] = 'poster', skill = 0.5, top = 16, rows = 9): StoredStroke {
  const pts: number[][] = [];
  for (let i = 0; i < rows; i++) pts.push([i % 2 ? -10 : -46, top + i * 3]);
  return packStroke(tool, '#c81e32', 5, pts as [number, number][], skill, 3);
}

/** As paint was saved before the waves came: the newest way of drawing, no mark. */
function unmarked(s: StoredStroke): StoredStroke {
  const { wave: _, ...old } = s;
  return old;
}

/** An A5 card with a drawing on it. */
function card(paper: PaperTypeId, ...strokes: StoredStroke[]): Project {
  const p = createProject({ styleId: 'cutglue' });
  p.canvas = { widthPx: mm(W), heightPx: mm(H), dpi: 300, presetId: 'custom' };
  p.id = 'waves'; // (the card's waves are its own: by its id)
  p.background = { ...p.background, paper: { ...p.background.paper, type: paper } };
  const layer = createTextLayer(p, ' ');
  layer.id = 'drawing';
  layer.text = '';
  layer.written = { v: 1, tool: 'poster', strokes: strokes.length ? strokes : [patch()] };
  layer.transform = { ...layer.transform, x: p.canvas.widthPx / 2, y: p.canvas.heightPx / 2, rotation: 0, scale: 1 };
  p.layers = [layer];
  return p;
}

/** The card's height every 2 mm. */
function heights(p: Project): number[] {
  const f = paintSwell(p)?.card, out: number[] = [];
  if (f) for (let y = 0; y <= H; y += 2) for (let x = 0; x <= W; x += 2) out.push(f(x, y));
  return out;
}
const swing = (p: Project): number => Math.max(0, ...heights(p));

describe('thin paper waves under wet brush paint', () => {
  it('runs in pairs of flanks across the grain, from the wet part to the near edge, and dies far off', () => {
    const p = card('printer'), f = paintSwell(p)!.card!;
    expect(swing(p)).toBeGreaterThan(0.4);
    expect(swing(p)).toBeLessThan(1.6);
    // (landscape: the grain lies along x, so the waves go up and down along y; far to the right nothing)
    for (let y = 0; y <= H; y += 4) expect(f(W - 10, y)).toBe(0);
    // across the grain, through the patch: up and down again, flat well above it
    expect(Math.max(...Array.from({ length: H + 1 }, (_, y) => f(77, y)))).toBeGreaterThan(0.4);
    expect(f(77, 20)).toBe(0);
    expect(paintSwell(p)).toBe(paintSwell(p));
  });

  it('puts two to four waves on a sheet painted from top to foot', () => {
    const g = paintSwell(card('printer', patch('poster', 0.5, -60, 41)))!.card!;
    const line = Array.from({ length: H + 1 }, (_, y) => g(77, y));
    // (the full waves; the ones fading out at the two ends stay under this)
    const crests = line.filter((v, y) => v > 0.4 && v > line[y - 1] && v >= line[y + 1]).length;
    expect(crests).toBeGreaterThanOrEqual(2);
    expect(crests).toBeLessThanOrEqual(4);
  });

  it('is much less on thicker paper, and nothing on card', () => {
    const thin = swing(card('printer')), thick = swing(card('construction'));
    expect(thick).toBeGreaterThan(0);
    expect(thick).toBeLessThan(thin / 3);
    expect(paintSwell(card('cardstock'))).toBeNull();
  });

  it('goes by the hand: less for Master paper artist, nothing at God-like', () => {
    expect(swing(card('printer', patch('poster', 0.75)))).toBeLessThan(swing(card('printer')));
    expect(swing(card('printer', patch('poster', 0)))).toBeGreaterThan(swing(card('printer')));
    expect(paintSwell(card('printer', patch('poster', 1)))).toBeNull();
  });

  it('comes from brush paint painted from now on, not from felt pen or crayon, and not from a hidden drawing', () => {
    expect(patch().wave).toBe(1);
    for (const tool of ['felt', 'crayon', 'pencil'] as const) expect(patch(tool).wave).toBeUndefined();
    for (const p of [card('printer', patch('felt')), card('printer', patch('crayon'))]) expect(paintSwell(p)).toBeNull();
    const p = card('printer');
    expect(wettings({ ...p, layers: [{ ...p.layers[0], visible: false }] })).toEqual([]);
  });

  it('a saved card with paint of the newest look but no mark stays flat; on a painted sheet only the new paint waves it', () => {
    const old = unmarked(patch());
    expect(old.e).toBe(4);
    expect(paintSwell(card('printer', old))).toBeNull();
    const elsewhere = patch('poster', 0.5, -55, 7);
    expect(heights(card('printer', old, elsewhere))).toEqual(heights(card('printer', elsewhere)));
  });

  it('keeps the mark through a saved file, and drops any other value', () => {
    const p = card('printer', patch(), unmarked(patch()), { ...patch(), wave: 7 as 1 });
    const back = normalizeProject(JSON.parse(JSON.stringify(p)), []);
    expect((back.layers[0] as TextLayer).written!.strokes!.map((s) => s.wave)).toEqual([1, undefined, undefined]);
  });

  it('under a painted piece a thick card stays flat: only the piece waves', () => {
    // (the stroke remembers the piece it crossed: the same coordinates, and an outline 80 x 50 mm in tenths of a mm)
    const p = card('cardstock', { ...patch('poster', 0.5, -12, 9), on: [{ id: 'piece', m: [1, 0, 0, 0, 1, 0, 0, 0, 1], r: [[-600, -250, 200, -250, 200, 250, -600, 250]] }] });
    const piece = createShapeLayer(p, 'rect');
    piece.id = 'piece';
    piece.width = mm(80);
    piece.height = mm(50);
    piece.transform = { ...piece.transform, x: p.canvas.widthPx / 2, y: p.canvas.heightPx / 2, rotation: 0, scale: 1 };
    piece.look = { ...piece.look, paper: { ...(piece.look.paper ?? {}), type: 'printer' } } as typeof piece.look;
    p.layers = [piece, p.layers[0]];
    const s = paintSwell(p)!;
    expect(s.card).toBeNull();
    const f = s.on('piece')!;
    expect(Math.max(...Array.from({ length: H + 1 }, (_, y) => f(80, y)))).toBeGreaterThan(0.2);
    expect(f(10, 10)).toBe(0);
  });
});

describe('the waves in a view somebody paints in', () => {
  afterEach(() => void vi.useRealTimers());

  it('stay as they are while strokes come, and follow when the brush rests; a card just opened has them at once', async () => {
    vi.useFakeTimers();
    const calm = new CalmSwell(), first = card('printer');
    const had = calm.of(first);
    expect(had).toBe(paintSwell(first));
    expect(calm.wait).toBeNull();
    const more = (n: number): Project => ({ ...first, layers: [{ ...(first.layers[0] as TextLayer), written: { v: 1, tool: 'poster', strokes: Array.from({ length: n }, (_, i) => patch('poster', 0.5, -50 + i * 8, 4)) } }] });
    const two = more(2), three = more(3);
    expect(calm.of(two)).toBe(had);
    const wait = calm.wait;
    let came = false;
    void wait!.then(() => (came = true));
    await vi.advanceTimersByTimeAsync(CALM_MS - 100);
    expect(calm.of(three)).toBe(had);
    expect(calm.wait).toBe(wait);
    await vi.advanceTimersByTimeAsync(CALM_MS - 100);
    expect(came).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(came).toBe(true);
    const now = calm.of(three);
    expect(now).not.toBe(had);
    expect(now).toBe(paintSwell(three));
    expect(calm.wait).toBeNull();
    // the paint taken away: flat at once
    expect(calm.of({ ...three, layers: [] })).toBeNull();
  });
});
