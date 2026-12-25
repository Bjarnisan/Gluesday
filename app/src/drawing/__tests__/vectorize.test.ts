import { describe, expect, it } from 'vitest';
import { vectorize, type Drawing, type Pt } from '../vectorize';
import { chosen, openPaths, strip, toPieces, DEFAULT_CHOICES } from '../toPieces';
import { createProject } from '../../model/factory';
import { useStore } from '../../state/store';
import { addDrawing } from '../addToCard';

// Every picture here is made by the program, not drawn by a child and not photographed.
const W = 700, H = 500;
type Stroke = { pts: Pt[]; rgb: [number, number, number]; r?: number };

/** A white sheet with felt-pen strokes: round pen, `r` px. `light(x, y)` multiplies the whole picture (uneven light). */
function sheet(strokes: Stroke[], light: (x: number, y: number) => number = () => 1, lined = false) {
  const data = new Uint8ClampedArray(W * H * 4).fill(232);
  if (lined) for (let y = 50; y < H; y += 32) for (let x = 0; x < W; x++) for (const d of [0, 1]) data.set([188, 204, 225, 255], ((y + d) * W + x) * 4);
  for (const { pts, rgb, r = 6 } of strokes)
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      const n = Math.ceil(Math.hypot(bx - ax, by - ay));
      for (let k = 0; k <= n; k++) {
        const cx = Math.round(ax + ((bx - ax) * k) / n), cy = Math.round(ay + ((by - ay) * k) / n);
        for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) data.set([...rgb, 255], ((cy + y) * W + cx + x) * 4);
      }
    }
  let s = 1;
  for (let i = 0; i < W * H; i++) {
    s = (s * 16807) % 2147483647;
    const m = light(i % W, (i / W) | 0), grain = (s / 2147483647 - 0.5) * 8;
    for (let c = 0; c < 3; c++) data[i * 4 + c] = data[i * 4 + c] * m + grain;
  }
  return data;
}
const ring = (cx: number, cy: number, rx: number, ry: number): Pt[] => Array.from({ length: 73 }, (_, i) => [cx + rx * Math.cos((i / 72) * 6.2832), cy + ry * Math.sin((i / 72) * 6.2832)]);
/** Colouring in: back and forth across a box. */
const scribble = (x0: number, y0: number, x1: number, y1: number): Pt[] => {
  const out: Pt[] = [];
  for (let y = y0, side = 0; y <= y1; y += 9, side++) out.push([side % 2 ? x1 : x0, y]);
  return out;
};
const ORANGE: [number, number, number] = [235, 120, 20];
const BLUE: [number, number, number] = [40, 80, 200];
const BLACK: [number, number, number] = [30, 28, 32];
const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];

const read = (data: Uint8ClampedArray): Drawing => {
  const r = vectorize(data, W, H);
  if (!r.ok) throw new Error(r.why);
  return r.drawing;
};

/** What is cut when shapes are filled (the default). */
const filled = (d: Drawing) => d.items.filter((i) => i.only !== 'lines');

describe('a drawing becomes pieces', () => {
  it('keeps all five legs', () => {
    const legs = [240, 300, 360, 420, 480].map((x) => ({ pts: [[x, 270], [x + 8, 400]] as Pt[], rgb: ORANGE }));
    const d = read(sheet([{ pts: ring(360, 200, 180, 90), rgb: ORANGE }, ...legs]));
    expect(filled(d).filter((i) => i.kind === 'fill')).toHaveLength(1);
    expect(filled(d).filter((i) => i.kind === 'line')).toHaveLength(5);
  });

  it('keeps the fingers on a hand', () => {
    const arm: Pt[][] = [[[320, 250], [130, 250]], [[130, 250], [92, 214]], [[130, 250], [80, 252]], [[130, 250], [94, 290]]];
    const d = read(sheet([{ pts: ring(440, 250, 120, 120), rgb: ORANGE }, ...arm.map((pts) => ({ pts, rgb: ORANGE }))]));
    const lines = d.items.filter((i) => i.kind === 'line');
    for (const [x, y] of [[92, 214], [80, 252], [94, 290]]) expect(Math.min(...lines.flatMap((l) => l.pts.map((p) => Math.hypot(p[0] - x, p[1] - y))))).toBeLessThan(16);
  });

  it("cuts along the drawer's own outline, lumps and all", () => {
    const outline: Pt[] = [[150, 120], [300, 150], [520, 100], [500, 380], [330, 350], [170, 400], [150, 120]];
    const [shape] = read(sheet([{ pts: outline, rgb: BLUE }])).items;
    for (const [x, y] of outline) expect(Math.min(...shape.pts.map((p) => Math.hypot(p[0] - x, p[1] - y)))).toBeLessThan(12);
  });

  it('keeps a black outline and the colour inside it apart', () => {
    const d = read(sheet([{ pts: scribble(215, 165, 465, 325), rgb: BLUE }, { pts: box(200, 150, 480, 340), rgb: BLACK }]));
    const fill = d.items.filter((i) => i.kind === 'fill');
    expect(fill.map((i) => i.ink)).toEqual(['blue']);
    const lines = d.items.filter((i) => i.pen);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((l) => l.ink === 'black')).toBe(true);
    // the outline lies on top of its colour, and can be left out
    expect(d.items.indexOf(lines[0])).toBeGreaterThan(d.items.indexOf(fill[0]));
    expect(chosen(d, { ...DEFAULT_CHOICES, penLines: false }).map((c) => c.item.kind)).toEqual(['fill']);
  });

  it('a yellow sun in a thick black outline is one yellow piece, not a dark one', () => {
    // coloured right up to the line: between yellow and black the photo has a dark brown edge
    const disc = Array.from({ length: 21 }, (_, k) => {
      const y = -80 + 8 * k, x = Math.sqrt(88 * 88 - y * y) * (k % 2 ? 1 : -1);
      return [[350 - x, 250 + y], [350 + x, 250 + y]] as Pt[];
    }).flat();
    const d = read(sheet([{ pts: disc, rgb: [250, 225, 30], r: 8 }, { pts: ring(350, 250, 90, 90), rgb: BLACK, r: 11 }]));
    const fills = d.items.filter((i) => i.kind === 'fill' && i.only !== 'lines');
    expect(fills.map((i) => i.ink)).toEqual(['yellow']);
    expect(d.items.some((i) => i.kind === 'line' && i.ink === 'black')).toBe(true);
  }, 30_000);

  it('reads the same through uneven light and a shadow, and on lined paper', () => {
    const strokes = [{ pts: ring(250, 240, 90, 90), rgb: ORANGE }, { pts: scribble(430, 180, 560, 300), rgb: BLUE }];
    const shadow = (x: number, y: number) => (1 - (0.3 * x) / W) * (Math.hypot(x, y - H) < 330 ? 0.6 : 1);
    for (const lined of [false, true]) {
      const d = read(sheet(strokes, shadow, lined));
      expect(filled(d).map((i) => i.ink).sort()).toEqual(['blue', 'orange']);
    }
  });

  it('says so for an empty page, and for a picture that is no drawing', () => {
    expect(vectorize(sheet([], (x) => 1 - (0.4 * x) / W), W, H)).toEqual({ ok: false, why: 'empty' });
    expect(vectorize(sheet([{ pts: [[300, 250], [315, 258]], rgb: BLACK, r: 3 }]), W, H)).toEqual({ ok: false, why: 'empty' });
    const noise = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < W * H; i++) {
      const x = i % W, y = (i / W) | 0;
      noise.set([60 + 120 * Math.abs(Math.sin(x / 37)), 90 + 100 * Math.abs(Math.sin(y / 23 + x / 91)), 40 + (x % 80), 255], i * 4);
    }
    expect(vectorize(noise, W, H)).toEqual({ ok: false, why: 'notDrawing' });
  });
});

describe('the pieces on the card', () => {
  const drawing = read(sheet([
    { pts: ring(150, 150, 60, 60), rgb: ORANGE },
    { pts: scribble(300, 120, 420, 220), rgb: BLUE },
    { pts: scribble(480, 120, 560, 200), rgb: [30, 150, 60] },
    { pts: scribble(150, 320, 230, 400), rgb: [220, 30, 40] },
    { pts: [[350, 380], [380, 340], [420, 390], [470, 345]], rgb: BLACK },
  ]));
  const project = (skill: number) => ({ ...createProject({ name: 't', styleId: 'cutglue' }), pieceDefaults: { skill } });

  it('arrive as one group named Drawing, in one undo step', () => {
    useStore.getState().setProject(createProject({ name: 't', styleId: 'cutglue' }), { resetHistory: true });
    const n = addDrawing(drawing, DEFAULT_CHOICES);
    const now = useStore.getState();
    expect(now.project.layers).toHaveLength(n);
    expect(now.project.groups?.list.map((g) => g.name)).toEqual(['Drawing']);
    expect(now.selection).toHaveLength(n);
    now.undo();
    expect(useStore.getState().project.layers).toHaveLength(0);
    expect(useStore.getState().project.groups?.list ?? []).toHaveLength(0);
  });

  it('never gives a small piece the paper it lies on, and black stays black', () => {
    const shape = (ink: 'green' | 'red' | 'blue' | 'orange' | 'black', color: string, x: number, r: number) => ({
      kind: 'fill' as const, ink, color, width: 8, area: 4 * r * r, group: x, z: 1,
      pts: [[x - r, 100 - r], [x + r, 100 - r], [x + r, 100 + r], [x - r, 100 + r]] as Pt[],
    });
    // a red apple on a green tree (its own red near that green), a black hub, and three large pieces for the three sheets
    const items = [shape('green', '#207030', 100, 90), shape('blue', '#2040a0', 400, 80), shape('orange', '#e08020', 600, 70), shape('red', '#386030', 100, 10), shape('black', '#34323a', 120, 6)];
    const out = chosen({ w: 700, h: 500, items, dropped: 0 }, { ...DEFAULT_CHOICES, colours: 3 });
    expect(out[3].color).not.toBe(out[0].color);
    expect(out[4].color).toBe('#34323a');
  });

  it('can leave outlines as their lines instead of filled shapes', () => {
    const d = read(sheet([{ pts: ring(300, 250, 150, 110), rgb: ORANGE }]));
    expect(chosen(d, DEFAULT_CHOICES).map((c) => c.item.kind)).toEqual(['fill']);
    const lines = chosen(d, { ...DEFAULT_CHOICES, fill: false });
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((c) => c.item.kind === 'line')).toBe(true);
  });

  it('can use fewer colours of paper', () => {
    expect(new Set(chosen(drawing, DEFAULT_CHOICES).map((c) => c.color)).size).toBeGreaterThan(3);
    // (black and white are always there, besides the three)
    expect(new Set(chosen(drawing, { ...DEFAULT_CHOICES, colours: 3 }).filter((c) => c.item.ink !== 'black' && c.item.ink !== 'white').map((c) => c.color)).size).toBeLessThanOrEqual(3);
  });

  it('are ordinary paper shapes that fit the card and leave skill and glue to the card', () => {
    const p = project(0.5);
    const layers = toPieces(p, drawing, DEFAULT_CHOICES);
    expect(layers.length).toBe(chosen(drawing, DEFAULT_CHOICES).length);
    for (const l of layers) {
      expect(l.kind).toBe('shape');
      expect(l.look.cut?.skill).toBeUndefined();
      expect(l.look.glue).toBeUndefined();
      expect(l.transform.x).toBeGreaterThan(0);
      expect(l.transform.x).toBeLessThan(p.canvas.widthPx);
      expect(l.transform.y).toBeLessThan(p.canvas.heightPx);
    }
  });

  it('land exactly where they were drawn at God-like, and less truly at Daycare', () => {
    const at = (skill: number) => toPieces(project(skill), drawing, DEFAULT_CHOICES).map((l) => l.transform);
    const god = at(1), young = at(0);
    expect(god.every((t) => t.rotation === 0)).toBe(true);
    expect(young.some((t, i) => Math.hypot(t.x - god[i].x, t.y - god[i].y) > 1)).toBe(true);
  });

  it('cuts a line that closes on itself as two strips', () => {
    expect(openPaths(ring(100, 100, 50, 50), 8)).toHaveLength(2);
    expect(openPaths([[0, 0], [100, 0]], 8)).toHaveLength(1);
    expect(strip([[0, 0], [10, 0]], 2)).toEqual([[-2, 0], [0, 2], [10, 2], [12, 0], [10, -2], [0, -2]]);
  });
});
