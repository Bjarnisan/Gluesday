/** Writing laid on its sheets: the bumps of the sheet it falls on, and a break where it runs over the edge of a piece. */
import { expect, it, vi } from 'vitest';

// (heights of the papers come from the graphics card: here a fixed pattern stands in)
vi.mock('../marks/tooth', () => {
  const n = 1024, tile = new Uint8Array(n * n * 4), warp = new Uint8Array(16 * 16 * 4).fill(128);
  for (let i = 0; i < n * n; i++) for (let c = 0; c < 4; c++) tile[i * 4 + c] = 128 + 60 * Math.sin((i % n) / (7 + c)) * Math.cos(Math.floor(i / n) / (9 + c));
  return { paperData: () => ({ tile, warp }), toothSampler: () => () => {} };
});
const { settledInk } = await import('../settle');
const { layGrip, onPaper } = await import('../marks/bite');
const { createProject } = await import('../../model/factory');
const { getPaperType } = await import('../../model/papers');
const { mat3Translate } = await import('../../render/glkit');
type Layer = Parameters<typeof settledInk>[1];

const W = 300, H = 120;
const project = createProject();
const PX = project.canvas.dpi / 25.4;

function word(tool: 'crayon' | 'ballpoint' = 'crayon'): Layer {
  const paper = getPaperType('construction'), g = layGrip(W, H, 0, 0, PX, [{ tool, ...(tool === 'ballpoint' ? { dent: 1 } : {}), color: '#b01c22', widthMm: tool === 'ballpoint' ? 0.45 : 2, seed: 3, skill: 0.5, points: Array.from({ length: 24 }, (_, i) => [1.5 + i * 0.95, 5, 0.8]) } as never], paper);
  const ink = onPaper(g, W, H, 0, 0, PX, paper, () => 0.6);
  const piece = { key: '0', seed: 4, x: 0, y: 0, width: W, height: H, rings: [], paper, look: { paper: {} }, elevationMm: 0, version: 'w', albedo: { width: W, height: H, data: ink.rgba }, ink: { ...ink, rgba: undefined, grip: g } };
  return { layer: { id: 'w' }, layerMatrix: mat3Translate(100, 100), elevationMm: 0, built: { pieces: [piece], version: 'b' } } as never;
}
/** A sheet whose right edge crosses the word in its middle. */
const sheet = (thick: number): Layer => ({
  layer: { id: 's' }, layerMatrix: mat3Translate(0, 0), elevationMm: 0,
  built: { version: 's', pieces: [{ key: '0', seed: 1, x: 0, y: 0, width: 250, height: 400, rings: [[[0, 0], [250, 0], [250, 400], [0, 400]]], paper: getPaperType('cardstock'), look: { paper: { thicknessMm: thick } }, elevationMm: 0 }] },
}) as never;
/** How much colour lies in the columns a..b. */
const lies = (l: Layer, a: number, b: number): number => {
  const d = (l.built!.pieces[0] as unknown as { albedo: { data: Uint8ClampedArray } }).albedo.data;
  let s = 0;
  for (let y = 0; y < H; y++) for (let x = a; x < b; x++) s += d[(y * W + x) * 4 + 3];
  return s / (b - a);
};

it('breaks beside the edge of the sheet it runs off, and nowhere else', () => {
  const w = word(), flat = settledInk(project, w, [], false), over = settledInk(project, w, [sheet(0.4)], false);
  // (the edge is at 150; the lower side is right of it)
  expect(lies(over, 151, 154)).toBeLessThan(0.4 * lies(flat, 151, 154));
  expect(lies(over, 250, 280)).toBe(lies(flat, 250, 280));
  // a thin sheet makes a narrower gap than a thick one
  expect(lies(settledInk(project, w, [sheet(0.08)], false), 151, 163)).toBeGreaterThan(lies(over, 151, 163));
});

it('is worked out once, and not while a hand moves something', () => {
  const w = word(), one = settledInk(project, w, [], false);
  expect(settledInk(project, w, [], false).built).toBe(one.built);
  expect(settledInk(project, w, [sheet(0.4)], true).built!.pieces).toEqual(one.built!.pieces);
  expect(settledInk(project, w, [sheet(0.4)], false).built).not.toBe(one.built);
});

it('leaves other writing alone', () => {
  const w = word();
  delete (w.built!.pieces[0].ink as { grip?: unknown }).grip;
  expect(settledInk(project, w, [sheet(0.4)], false)).toBe(w);
});

it('a ballpoint presses each sheet as deep as that sheet lets it, and not beside the edge it comes down from', () => {
  const at = project.background.paper.type;
  project.background.paper.type = 'construction';
  const map = (settledInk(project, word('ballpoint'), [sheet(0.4)], false).built!.pieces[0].ink!).map;
  project.background.paper.type = at;
  /** Mean over the columns a..b of how far the map's third channel goes below the sheet as it was. */
  const deep = (a: number, b: number): number => { let s = 0; for (let x = a; x < b; x++) { let most = 0; for (let y = 0; y < H; y++) most = Math.max(most, 160 - map[(y * W + x) * 4 + 2]); s += most; } return s / (b - a); };
  // (left of 150 lies the card stock, right of it the construction paper below)
  expect(deep(60, 130)).toBeGreaterThan(20);
  expect(deep(200, 260)).toBeGreaterThan(1.5 * deep(60, 130));
  expect(deep(150, 153)).toBeLessThan(0.4 * deep(200, 260));
});

it('a free drawing rides on ribs: crayon thins out over their hollows, along them, on the card and on a piece; felt pen and other paper as drawn', async () => {
  const { riddenInk } = await import('../settle');
  const n = 120, data = new Uint8ClampedArray(n * n * 4).fill(200), at = project.background.paper.type;
  const drawn = (more: object): Layer => ({ layer: { id: 'd' }, layerMatrix: mat3Translate(30, 40), elevationMm: 0, built: { buildScale: 1, version: 'd', pieces: [{ key: 'ink', x: 0, y: 0, width: n, height: n, rings: [], paper: getPaperType('cardstock'), version: 'd', albedo: { width: n, height: n, data }, ink: { multiply: false, dry: true, map: new Uint8ClampedArray(n * n * 4).fill(90), ...more } }] } }) as never;
  /** How much the mean of a row, and of a column, varies: along ribs that run across the card only the rows do. */
  const varies = (l: Layer): { rows: number; columns: number; least: number } => {
    const d = (l.built!.pieces[0] as unknown as { albedo: { data: Uint8ClampedArray } }).albedo.data, line = (f: (i: number, j: number) => number) => Array.from({ length: n }, (_, i) => { let s = 0; for (let j = 0; j < n; j++) s += d[f(i, j) * 4 + 3]; return s / n; }), spread = (v: number[]) => Math.max(...v) - Math.min(...v), rows = line((i, j) => i * n + j);
    return { rows: spread(rows), columns: spread(line((i, j) => j * n + i)), least: Math.min(...rows) };
  };
  const wide = project.canvas.widthPx >= project.canvas.heightPx;
  const host = (paper: string): Layer => ({ layer: { id: 's' }, layerMatrix: mat3Translate(0, 0), elevationMm: 0, built: { buildScale: 1, version: 's', pieces: [{ key: '0', x: 0, y: 0, width: 400, height: 400, rings: [[[0, 0], [400, 0], [400, 400], [0, 400]]], paper: getPaperType(paper as never), look: { paper: {} }, elevationMm: 0 }] } }) as never;
  try {
    const plain = drawn({});
    project.background.paper.type = 'cardstock';
    expect(riddenInk(project, plain, [], false)).toBe(plain);
    const on = drawn({ on: { id: 's', m: [1, 0, 0, 0, 1, 0, 0, 0, 1] } });
    expect(riddenInk(project, on, [host('construction')], false)).toBe(on);
    const piece = varies(riddenInk(project, on, [host('cardstock-ribbed')], false));
    expect(Math.max(piece.rows, piece.columns)).toBeGreaterThan(70);
    project.background.paper.type = 'cardstock-ribbed';
    const felt = drawn({ dry: undefined, multiply: true });
    expect(riddenInk(project, felt, [], false)).toBe(felt);
    const r = riddenInk(project, plain, [], false), v = varies(r), [across, along] = wide ? [v.rows, v.columns] : [v.columns, v.rows];
    expect(across).toBeGreaterThan(70);
    expect(along).toBeLessThan(0.5 * across);
    expect(v.least).toBeGreaterThan(10);
    // (worked out once, and not anew while a hand moves something)
    expect(riddenInk(project, plain, [], false).built).toBe(r.built);
    expect(riddenInk(project, { ...plain, layerMatrix: mat3Translate(33, 90) } as Layer, [], true).built!.pieces[0]).toBe(r.built!.pieces[0]);
  } finally {
    project.background.paper.type = at;
  }
});
