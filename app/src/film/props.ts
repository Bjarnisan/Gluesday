/**
 * The things on the desk that are not the card: scissors, glue bottle, tape roll. They are cut from paper and photographed
 * by the same engine under the card's own lamp, so they look like the rest of the picture. And the shadow of a hand.
 */
import { createProject, createShapeLayer } from '../model/factory';
import type { PaperTypeId, Project, ShapeLayer, Vec2 } from '../model/types';
import type { Engine } from '../engine/Engine';

export interface Prop {
  img: HTMLCanvasElement;
  /** Where the prop's own (0, 0) is inside img, logical film px; size of img in logical px. */
  ox: number;
  oy: number;
  w: number;
  h: number;
}
export interface Props {
  /** Two halves, pivot at (0, 0), blades towards +x. */
  scissors: [Prop, Prop];
  /** The nozzle tip at (0, 0), the bottle above it. */
  bottle: Prop;
  /** A roll of tape of this colour, its middle at (0, 0). */
  roll: (colour: string) => Prop;
  /** Every prop by name, also the `extra` ones asked for. */
  all: Record<string, Prop>;
}

export interface Part {
  pts: Vec2[];
  colour: string;
  paper: PaperTypeId;
}

const ellipse = (cx: number, cy: number, rx: number, ry: number, from = 0, to = Math.PI * 2, n = 36): Vec2[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)] as Vec2;
  });
/** A ring as one outline: round the outside, a hair-thin slit in, round the inside the other way. */
const ring = (cx: number, cy: number, rx: number, ry: number, ix: number, iy: number): Vec2[] => [...ellipse(cx, cy, rx, ry, 0, Math.PI * 2 - 0.001), ...ellipse(cx, cy, ix, iy, Math.PI * 2 - 0.001, 0)];
const round = (x: number, y: number, w: number, h: number, r: number): Vec2[] => [
  ...ellipse(x + w - r, y + r, r, r, -Math.PI / 2, 0, 6),
  ...ellipse(x + w - r, y + h - r, r, r, 0, Math.PI / 2, 6),
  ...ellipse(x + r, y + h - r, r, r, Math.PI / 2, Math.PI, 6),
  ...ellipse(x + r, y + r, r, r, Math.PI, Math.PI * 1.5, 6),
];
const flip = (pts: Vec2[]): Vec2[] => pts.map(([x, y]) => [x, -y] as Vec2).reverse();

const SILVER = '#c8ccd4', RED = '#b4372c';
/** One half of a pair of scissors (film px): the blade ahead of the pivot, the handle crossing to the other side. */
const blade: Vec2[] = [[52, 0], [34, -7], [6, -11], [-8, -7], [-30, 4], [-34, 11], [-22, 12], [-4, 4], [10, 1]];
const handle: Vec2[] = ring(-47, 20, 21, 15, 11, 7);

const GROUPS: Record<string, Part[]> = {
  scissorsA: [{ pts: blade, colour: SILVER, paper: 'foil' }, { pts: handle, colour: RED, paper: 'cardstock' }],
  scissorsB: [{ pts: flip(blade), colour: SILVER, paper: 'foil' }, { pts: flip(handle), colour: RED, paper: 'cardstock' }],
  bottle: [
    { pts: [[-4, 0], [4, 0], [15, -34], [-15, -34]], colour: '#d5531f', paper: 'cardstock' },
    { pts: round(-34, -158, 68, 126, 18), colour: '#f6f2e6', paper: 'cardstock' },
    { pts: round(-26, -128, 52, 58, 6), colour: '#2f6b4f', paper: 'construction' },
  ],
};

export async function makeProps(eng: Engine, like: Project, tapeColours: readonly string[], res: number, extra: Record<string, Part[]> = {}): Promise<Props> {
  // a sheet of its own, one film px per canvas px, photographed like the card
  const SIZE = 1000;
  const sheet = createProject({ name: 'props', styleId: like.styleId, sizeMm: { w: (SIZE * 25.4) / like.canvas.dpi, h: (SIZE * 25.4) / like.canvas.dpi } });
  const groups: Record<string, Part[]> = { ...GROUPS, ...extra };
  for (const c of new Set(tapeColours)) groups[`roll${c}`] = [{ pts: ring(0, 0, 54, 54, 27, 27), colour: c, paper: 'kraft' }, { pts: ring(0, 0, 29, 29, 22, 22), colour: '#a98a62', paper: 'cardstock' }];

  const names = Object.keys(groups);
  const out: Record<string, Prop> = {};
  // one photograph per prop: parts of one prop lie on each other
  for (const name of names) {
    const layers: ShapeLayer[] = groups[name].map((part, i) => {
      const l = createShapeLayer(sheet, 'polygon', part.colour);
      return {
        ...l,
        id: `prop_${name}_${i}`,
        points: part.pts,
        width: 200,
        height: 200,
        seed: 100 + i,
        elevationMm: 0.3,
        transform: { x: SIZE / 2, y: SIZE / 2, rotation: 0, scale: 1, flipX: false },
        look: { paper: { type: part.paper }, cut: { marginMm: 0 } } as ShapeLayer['look'],
      };
    });
    const card: Project = { ...sheet, layers, lighting: like.lighting, finish: like.finish };
    eng.setProject(card);
    const photo = await createImageBitmap(await eng.exportPng(res));
    const rings = layers.flatMap((l) => eng.outlines(l.id)).filter((r) => r.length > 2);
    const xs = rings.flatMap((r) => r.map((p) => p[0])), ys = rings.flatMap((r) => r.map((p) => p[1]));
    const x0 = Math.floor(Math.min(...xs)) - 3, y0 = Math.floor(Math.min(...ys)) - 3;
    const w = Math.ceil(Math.max(...xs)) + 3 - x0, h = Math.ceil(Math.max(...ys)) + 3 - y0;
    const img = document.createElement('canvas');
    img.width = Math.ceil(w * res);
    img.height = Math.ceil(h * res);
    const g = img.getContext('2d')!;
    g.scale(res, res);
    g.translate(-x0, -y0);
    g.lineWidth = 1.5;
    g.lineJoin = 'round';
    for (const l of layers)
      for (const r of eng.outlines(l.id)) {
        g.beginPath();
        r.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.closePath();
        g.fill();
        g.stroke();
      }
    g.globalCompositeOperation = 'source-in';
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.drawImage(photo, x0 * res, y0 * res, img.width, img.height, 0, 0, img.width, img.height);
    photo.close();
    out[name] = { img, ox: SIZE / 2 - x0, oy: SIZE / 2 - y0, w, h };
  }
  return { scissors: [out.scissorsA, out.scissorsB], bottle: out.bottle, roll: (c) => out[`roll${c}`], all: out };
}

/**
 * The soft shadow of a right hand coming in from the bottom right, drawn once. The tip of the forefinger is at (0, 0); the
 * thumb tip is at (-4, 46), so a pinched edge is near (0, 24).
 */
export function handShadow(): Prop {
  const ox = 70, oy = 60, w = 640, h = 720, blur = 5;
  const flat = document.createElement('canvas');
  flat.width = w;
  flat.height = h;
  const f = flat.getContext('2d')!;
  f.translate(ox, oy);
  f.fillStyle = '#231002';
  const finger = (j: readonly (readonly [number, number, number])[]): void => {
    for (let i = 1; i < j.length; i++)
      for (let s = 0; s <= 1; s += 0.04) {
        const [ax, ay, aw] = j[i - 1], [bx, by, bw] = j[i];
        f.beginPath();
        f.arc(ax + (bx - ax) * s, ay + (by - ay) * s, (aw + (bw - aw) * s) / 2, 0, Math.PI * 2);
        f.fill();
      }
  };
  finger([[2, 2, 30], [34, 34, 40], [70, 62, 46], [130, 128, 62]]);
  finger([[-4, 46, 32], [24, 84, 42], [66, 118, 52], [128, 165, 70]]);
  finger([[58, 6, 30], [86, 20, 38], [112, 54, 44], [160, 120, 58]]);
  finger([[100, 14, 28], [132, 34, 36], [158, 70, 42], [188, 130, 54]]);
  finger([[146, 38, 24], [174, 62, 32], [194, 96, 38], [212, 140, 48]]);
  f.beginPath();
  for (const [i, [x, y]] of ([[92, 104], [170, 90], [228, 134], [250, 210], [300, 290], [560, 660], [360, 700], [170, 290], [106, 190]] as const).entries()) {
    if (i) f.lineTo(x, y);
    else f.moveTo(x, y);
  }
  f.closePath();
  f.fill();
  const img = document.createElement('canvas');
  img.width = w;
  img.height = h;
  const g = img.getContext('2d')!;
  g.filter = `blur(${blur}px)`;
  g.drawImage(flat, 0, 0);
  return { img, ox, oy, w, h };
}
