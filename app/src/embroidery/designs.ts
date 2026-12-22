/** The cards of the prototype: the demo card, a word or a line of your own, and a picture made of pin holes only. */
import { heart, rng, sew, starOutline, treeOutline, wordPaths, type Element, type Hole, type P, type Plan, type Rgb } from './plan';

export const CARD = { w: 100, h: 70 };

export const RED: Rgb = [0.72, 0.09, 0.1];
export const GOLD: Rgb = [0.87, 0.62, 0.16];
export const GREEN: Rgb = [0.13, 0.37, 0.23];
export const BLUE: Rgb = [0.17, 0.33, 0.62];
export const CREAM: Rgb = [0.93, 0.89, 0.78];

export function demoElements(): Element[] {
  const tree = treeOutline(77, 41, 35);
  const b = { x: 16, y: 17, r: 6.2, color: [0.2, 0.42, 0.45] as Rgb };
  const q = b.r * 0.27 * Math.SQRT1_2;
  return [
    { kind: 'back', paths: wordPaths('jul', 34, 47, 19), color: RED, len: 3.4 },
    { kind: 'star', paths: [[[52, 17], ...starOutline(52, 17, 9.5)]], color: GOLD, r: 0.34 },
    // the tree is a piece of paper, sewn on instead of glued
    { kind: 'running', paths: [treeOutline(77, 41.8, 35).map(([x, y]) => [77 + (x - 77) * 0.74, 41.5 + (y - 41.5) * 0.84] as P)], color: CREAM, len: 3.2, r: 0.34, piece: { poly: tree, color: [0.16, 0.38, 0.25] } },
    { kind: 'running', paths: [[[b.x - q, b.y - q], [b.x + q, b.y + q]], [[b.x + q, b.y - q], [b.x - q, b.y + q]]], color: CREAM, len: 4, button: b },
    { kind: 'cross', paths: [[[13, 56]], [[24, 62]], [[37, 57]], [[50, 62]]], color: BLUE, len: 4.2 },
  ];
}

export function demo(skill: number, seed = 7): Plan {
  return sew(CARD.w, CARD.h, demoElements(), { skill, seed });
}

export function shapeElements(shape: string, color: Rgb, kind: Element['kind']): Element[] {
  const cx = CARD.w / 2, cy = CARD.h / 2;
  const path = shape === 'star' ? starOutline(cx, cy, 24) : shape === 'tree' ? treeOutline(cx, cy, 48) : heart(cx, cy, 46);
  // filled: long stitches from the middle out to the outline
  if (kind === 'star') return [{ kind, paths: [[[cx, cy], ...path.filter((_, i) => shape !== 'heart' || i % 3 === 0)]], color }];
  if (kind === 'cross') {
    const cells: P[][] = [];
    for (let i = 1; i < path.length; i++) {
      const [ax, ay] = path[i - 1], [bx, by] = path[i];
      const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 0.5));
      for (let k = 0; k < n; k++) {
        const p: P = [ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n];
        if (!cells.some((c) => Math.hypot(c[0][0] - p[0], c[0][1] - p[1]) < 4.6)) cells.push([p]);
      }
    }
    return [{ kind, paths: cells, color, len: 3.6 }];
  }
  return [{ kind, paths: [path], color }];
}

/** A winter night drawn with nothing but holes: two needle sizes and an awl. */
export function pinPicture(skill = 1, seed = 3): Plan {
  const rand = rng(seed);
  const holes: Hole[] = [];
  const add = (x: number, y: number, r: number) => {
    const j = (1 - skill) * 1.6;
    if (holes.some((h) => Math.hypot(h.x - x, h.y - y) < 1.1)) return;
    holes.push({ x: x + (rand() - 0.5) * j, y: y + (rand() - 0.5) * j, r, order: holes.length, used: false });
  };
  const line = (pts: P[], step: number, r: number) => {
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step));
      for (let k = 0; k <= n; k++) add(ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n, r);
    }
  };
  // the moon: a fat crescent
  for (let i = 0; i <= 22; i++) {
    const a = 0.55 + (i / 22) * 4.35;
    add(18 + Math.cos(a) * 9, 18 + Math.sin(a) * 9, 0.42);
  }
  for (let i = 1; i < 13; i++) {
    const t = i / 13;
    const a: P = [18 + Math.cos(0.55) * 9, 18 + Math.sin(0.55) * 9], b: P = [18 + Math.cos(4.9) * 9, 18 + Math.sin(4.9) * 9];
    const bulge = Math.sin(Math.PI * t) * 5.6;
    add(a[0] + (b[0] - a[0]) * t - bulge * 0.82, a[1] + (b[1] - a[1]) * t + bulge * 0.57, 0.3);
  }
  // a fir in three skirts, with lights in it
  const fir: P[] = [[72, 12], [81, 26], [74.5, 25], [86, 40], [77, 39], [91, 53], [53, 53], [67, 39], [58, 40], [69.5, 25], [63, 26], [72, 12]];
  line(fir, 2.3, 0.33);
  line([[70, 53], [70, 58], [74, 58], [74, 53]], 2, 0.33);
  for (const [x, y] of [[72, 20], [70, 32], [75.5, 33], [66, 47], [73.5, 45], [80, 47.5]]) add(x, y, 0.5);
  for (let k = 0; k < 8; k++) add(72 + Math.cos((k * Math.PI) / 4) * 2.6, 8.5 + Math.sin((k * Math.PI) / 4) * 2.6, 0.26);
  add(72, 8.5, 0.75);
  // a little house with a lit window
  line([[20, 56], [20, 42], [32, 32], [44, 42], [44, 56], [20, 56]], 2.3, 0.33);
  line([[38.5, 37], [38.5, 31], [41.5, 31], [41.5, 39.6]], 2, 0.26);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (i !== 1 || j < 4) add(25 + i * 1.7, 45 + j * 1.7, 0.46);
  line([[35, 56], [35, 47], [40, 47], [40, 56]], 1.9, 0.26);
  // smoke and snow
  for (let i = 0; i < 9; i++) add(40 + Math.sin(i * 1.1) * 2.4 + i * 0.7, 28 - i * 2.2, 0.2 + i * 0.012);
  for (let x = 6; x <= 94; x += 2.6) add(x, 61 + Math.sin(x * 0.11) * 2.2, 0.28);
  for (let i = 0, n = 0; i < 400 && n < 38; i++) {
    const x = 5 + rand() * 90, y = 4 + rand() * 50;
    if (holes.some((h) => Math.hypot(h.x - x, h.y - y) < 5.5)) continue;
    add(x, y, 0.2 + rand() ** 3 * 0.45);
    n++;
  }
  return { w: CARD.w, h: CARD.h, holes, stitches: [], extras: [], back: [], tapes: [], pieces: [], buttons: [], pencil: [] };
}
