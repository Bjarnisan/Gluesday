/**
 * EXPERIMENT (paper mechanisms): the card as a list of cut pieces. Every piece is a real shape layer (polygon) that the
 * app's builder cuts with the app's cut tool, so it has the paper, the edge and the hand of the skill. A piece belongs to
 * a `group`; the physics moves groups, never single pieces. Design units are picture px of the 1260 x 960 card.
 */
import { createProject, createShapeLayer, createTapeLayer } from '../model/factory';
import type { Project, ShapeLayer, TapeLayer, Vec2 } from '../model/types';

export const W = 1260;
export const H = 960;
/** Canvas px per design px (the card is rendered at 1 / K). */
export const K = 5 / 3;

export interface Part {
  layer: ShapeLayer | TapeLayer;
  group: string;
  /** Height of the piece above the card, mm (the renderer casts the shadows from it). */
  z: number;
}

export interface CardScene {
  project: Project;
  parts: Part[];
}

type P = [number, number];

const circle = (cx: number, cy: number, r: number, n = 48, ry = r): P[] =>
  Array.from({ length: n }, (_, i): P => [cx + r * Math.cos((i / n) * 2 * Math.PI), cy + ry * Math.sin((i / n) * 2 * Math.PI)]);
const rect = (x0: number, y0: number, x1: number, y1: number): P[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** A sleeve or a leg: a rounded strip from the pin downwards. */
const limb = (len: number, w0: number, w1: number): P[] => {
  const top = Array.from({ length: 9 }, (_, i): P => [-w0 * Math.cos((i / 8) * Math.PI), -w0 * Math.sin((i / 8) * Math.PI)]);
  return [...top, [w1, len], [-w1, len]];
};

export function buildScene(skill: number): CardScene {
  const project = createProject({ sizeMm: { w: (W * K * 25.4) / 300, h: (H * K * 25.4) / 300 } });
  project.background = { ...project.background, color: '#26416b', paper: { ...project.background.paper, type: 'cardstock', tint: null } };
  project.finish = { ...project.finish, showSurface: false };
  const parts: Part[] = [];
  const neat = skill > 0.5;
  let seed = 11;

  /** `at` = the piece's origin (its pin), points relative to it. */
  const cut = (group: string, z: number, color: string, at: P, points: P[], o: { glued?: boolean; holes?: boolean; paper?: 'cardstock' | 'construction' | 'foil' | 'glossy-photo' } = {}): ShapeLayer => {
    const l = createShapeLayer(project, 'polygon', color);
    l.seed = seed += 7919;
    l.transform = { x: at[0] * K, y: at[1] * K, rotation: 0, scale: 1, flipX: false };
    l.points = points.map(([x, y]): Vec2 => [x * K, y * K]);
    const xs = l.points.map((p) => p[0]);
    const ys = l.points.map((p) => p[1]);
    l.width = Math.max(...xs) - Math.min(...xs);
    l.height = Math.max(...ys) - Math.min(...ys);
    l.elevationMm = 0;
    l.look = {
      cut: { tool: 'scissors', skill, marginMm: 0, fillHoles: o.holes ? false : 'auto', roughness: neat ? 0 : 0.35 },
      paper: { type: o.paper ?? 'construction', tint: null, wrinkle: neat ? 0 : 0.25 },
      glue: o.glued ? { type: 'glue-stick', amount: 0.6, mess: neat ? 0 : 0.6, lift: neat ? 0.04 : 0.3 } : { type: 'none', mess: 0, lift: neat ? 0 : 0.15 },
    };
    parts.push({ layer: l, group, z });
    return l;
  };
  const tape = (group: string, z: number, x: number, y: number, rot: number, len: number, wid = 14): void => {
    const t = createTapeLayer(project, x * K, y * K, rot);
    t.seed = seed += 7919;
    t.lengthMm = len;
    t.widthMm = wid;
    t.laid = { v: 1, skill };
    parts.push({ layer: t, group, z });
  };

  const RED = '#c62f33';
  const WHITE = '#f6f2e8';
  const SKIN = '#f0bd94';
  const GREEN = '#2f7d4a';
  const BLACK = '#26211f';
  const GOLD = '#e8b23a';
  const BROWN = '#7b4a2c';

  // ---- sky ---------------------------------------------------------------------------------------------------------------
  cut('still', 0.15, '#f4d981', [1140, 100], circle(0, 0, 56), { glued: true });
  for (const [x, y, r] of [[90, 90, 17], [230, 205, 11], [640, 85, 15], [690, 300, 10], [1070, 260, 13], [560, 190, 9]] as const)
    cut('still', 0.15, GOLD, [x, y], Array.from({ length: 10 }, (_, i): P => {
      const a = (i / 10) * 2 * Math.PI - Math.PI / 2;
      const rr = i % 2 ? r * 0.45 : r;
      return [rr * Math.cos(a), rr * Math.sin(a)];
    }), { glued: true });

  // ---- the wheel behind the window (three pictures, gear edge to turn it by) ----------------------------------------------
  const WC: P = [178, 590];
  cut('wheel', 0.12, '#f2b63d', WC, Array.from({ length: 72 }, (_, i): P => {
    const a = (i / 72) * 2 * Math.PI;
    const r = i % 4 < 2 ? 124 : 114;
    return [r * Math.cos(a), r * Math.sin(a)];
  }), { paper: 'cardstock' });
  const onWheel = (deg: number, color: string, pts: P[], z = 0.35): void => {
    const a = (deg * Math.PI) / 180;
    const c = Math.cos(a);
    const s = Math.sin(a);
    // drawn upright at three o'clock, then carried round the wheel
    cut('wheel', z, color, WC, pts.map(([x, y]): P => [(x + 66) * c - y * s, (x + 66) * s + y * c]), { glued: true });
  };
  onWheel(0, GREEN, [[0, -40], [18, -12], [9, -12], [28, 16], [14, 16], [36, 40], [-36, 40], [-14, 16], [-28, 16], [-9, -12], [-18, -12]]);
  onWheel(120, RED, rect(-13, -6, 13, 40));
  onWheel(120, '#fff0a0', [[0, -40], [11, -20], [8, -9], [-8, -9], [-11, -20]], 0.45);
  onWheel(240, WHITE, circle(0, 16, 25, 32));
  onWheel(240, WHITE, circle(0, -20, 17, 24), 0.45);
  onWheel(240, BLACK, rect(-15, -46, 15, -34), 0.55);

  // ---- Santa (rises behind the chimney and the roof) ----------------------------------------------------------------------
  const S: P = [455, 370];
  cut('santaArm', 0.3, RED, [488, 392], limb(62, 13, 11));
  cut('santaArm', 0.4, BLACK, [488, 392], circle(0, 66, 14, 24));
  cut('santa', 0.45, RED, S, [[-40, 5], [-22, -5], [22, -5], [40, 5], [46, 80], [-46, 80]]);
  cut('santa', 0.55, BLACK, S, rect(-44, 45, 44, 58), { glued: true });
  cut('santa', 0.65, GOLD, S, rect(-10, 42, 10, 61), { glued: true, paper: 'foil' });
  cut('santa', 0.55, SKIN, S, circle(0, -32, 30), { glued: true });
  cut('santa', 0.7, WHITE, S, [[-34, -30], [-22, -20], [0, -26], [22, -20], [34, -30], [33, -2], [24, 4], [20, 20], [8, 16], [0, 30], [-8, 16], [-20, 20], [-24, 4], [-33, -2]], { glued: true });
  cut('santa', 0.8, '#e27a70', S, circle(0, -27, 7, 16), { glued: true });
  cut('santa', 0.75, BLACK, S, circle(-11, -37, 4, 12), { glued: true });
  cut('santa', 0.75, BLACK, S, circle(11, -37, 4, 12), { glued: true });
  cut('santa', 0.8, RED, S, [[-34, -50], [-14, -76], [20, -84], [48, -68], [32, -64], [34, -50]], { glued: true });
  cut('santa', 0.9, WHITE, S, [[-37, -56], [37, -56], [36, -42], [-36, -42]], { glued: true });
  cut('santa', 0.95, WHITE, S, circle(39, -68, 11, 20), { glued: true });

  // ---- the house ----------------------------------------------------------------------------------------------------------
  // the wall, with the window cut out of it (one outline, in and out along a slit)
  const win = circle(244, 590, 46, 48).reverse();
  cut('still', 1.0, '#8c4a3c', [0, 0], [[80, 470], [560, 470], [560, 770], [80, 770], [80, 590], ...win.slice(24), ...win.slice(0, 25), [80, 590.5]], { glued: true, holes: true });
  cut('still', 1.15, WHITE, [244, 590], rect(-3, -46, 3, 46));
  cut('still', 1.15, WHITE, [244, 590], rect(-46, -3, 46, 3));
  cut('still', 1.15, WHITE, [244, 644], rect(-58, -6, 58, 7), { glued: true });

  // behind the door: a cat that was waiting
  cut('still', 1.1, '#2a1c1a', [0, 0], rect(402, 620, 488, 735), { glued: true });
  cut('still', 1.2, '#d98a3a', [445, 690], circle(0, 0, 32, 32, 28), { glued: true });
  cut('still', 1.2, '#d98a3a', [445, 690], [[-31, -6], [-28, -42], [-6, -24]], { glued: true });
  cut('still', 1.2, '#d98a3a', [445, 690], [[31, -6], [28, -42], [6, -24]], { glued: true });
  for (const x of [-12, 12]) {
    cut('still', 1.3, '#f4e27a', [445, 690], circle(x, -5, 8, 16), { glued: true });
    cut('still', 1.4, BLACK, [445, 690], circle(x, -5, 2.5, 10, 7), { glued: true });
  }
  cut('still', 1.3, '#e27a70', [445, 690], [[-5, 8], [5, 8], [0, 14]], { glued: true });
  // the door: a flap hinged at its left edge
  cut('door', 1.55, GREEN, [400, 620], rect(0, 0, 90, 117), { paper: 'cardstock' });
  cut('door', 1.7, GOLD, [400, 620], circle(72, 62, 8, 20), { glued: true, paper: 'foil' });

  cut('still', 1.6, WHITE, [0, 0], [[40, 492], [300, 308], [340, 308], [600, 492], [586, 508], [540, 496], [500, 510], [450, 495], [390, 508], [320, 494], [260, 510], [190, 495], [130, 508], [90, 496], [54, 508]], { glued: true });
  cut('still', 1.9, '#a8432f', [0, 0], [[400, 292], [510, 292], [510, 420], [455, 396], [400, 428]], { glued: true });
  for (const [x, y] of [[408, 306], [462, 318], [426, 342], [474, 364], [410, 376]] as const) cut('still', 2.0, '#7d2e22', [x, y], rect(0, 0, 32, 13), { glued: true });
  cut('still', 2.15, WHITE, [0, 0], [[390, 262], [520, 262], [524, 292], [500, 302], [480, 290], [455, 306], [430, 292], [404, 300], [386, 290]], { glued: true });

  // ---- the pull tab and the snow it slides under ---------------------------------------------------------------------------
  cut('tab', 0.7, '#e9dfc4', [455, 735], [[-27, 0], [27, 0], [27, 96], [42, 108], [42, 142], [22, 158], [-22, 158], [-42, 142], [-42, 108], [-27, 96]], { paper: 'cardstock' });
  cut('tab', 0.85, RED, [455, 735], [[-9, 104], [9, 104], [9, 126], [22, 126], [0, 150], [-22, 126], [-9, 126]], { glued: true });
  cut('still', 2.2, WHITE, [0, 0], [[-20, 748], [90, 728], [210, 746], [330, 724], [455, 736], [580, 722], [700, 748], [840, 776], [990, 752], [1120, 770], [1280, 744], [1280, 822], [-20, 822]], { glued: true, paper: 'cardstock' });

  // ---- the jumping jack ----------------------------------------------------------------------------------------------------
  const E: P = [905, 330];
  for (const [g, x, dir] of [['legL', 872, -1], ['legR', 938, 1]] as const) {
    cut(g, 0.9, WHITE, [x, 535], limb(150, 22, 17), { paper: 'cardstock' });
    for (const y of [30, 72, 114]) cut(g, 1.0, RED, [x, 535], rect(-20 + y * 0.03, y, 20 - y * 0.03, y + 20), { glued: true });
    cut(g, 1.15, BROWN, [x, 535], [[-19, 138], [19, 138], [20, 152], [dir * 52, 164], [dir * 48, 182], [-dir * 18, 180]], { paper: 'cardstock' });
  }
  for (const [g, x] of [['armL', 874], ['armR', 936]] as const) {
    cut(g, 1.3, '#286b40', [x, 372], limb(132, 23, 15), { paper: 'cardstock' });
    cut(g, 1.45, WHITE, [x, 372], rect(-18, 118, 18, 134), { glued: true });
    cut(g, 1.4, RED, [x, 372], circle(0, 150, 24, 28, 22), { paper: 'cardstock' });
  }
  cut('elf', 2.0, GREEN, E, [[-48, 18], [48, 18], [84, 228], [60, 214], [42, 236], [20, 216], [0, 238], [-20, 216], [-42, 236], [-60, 214], [-84, 228]], { paper: 'cardstock' });
  cut('elf', 2.15, BLACK, E, rect(-66, 140, 66, 162), { glued: true });
  cut('elf', 2.25, GOLD, E, rect(-16, 136, 16, 166), { glued: true, paper: 'foil' });
  cut('elf', 2.15, RED, E, [[-55, 14], [-30, 46], [-16, 26], [0, 58], [16, 26], [30, 46], [55, 14]], { glued: true });
  for (const dir of [-1, 1]) cut('elf', 2.2, SKIN, E, [[dir * 46, -74], [dir * 98, -92], [dir * 54, -34]], { glued: true });
  cut('elf', 2.4, SKIN, E, circle(0, -48, 66, 56, 62), { glued: true });
  for (const dir of [-1, 1]) {
    cut('elf', 2.55, BLACK, E, circle(dir * 23, -56, 8, 16, 10), { glued: true });
    cut('elf', 2.5, '#e8857a', E, circle(dir * 38, -30, 13, 20, 10), { glued: true });
  }
  cut('elf', 2.55, '#e5a67f', E, circle(0, -38, 9, 16, 12), { glued: true });
  cut('elf', 2.6, '#8c2a2a', E, [[-28, -20], [-12, -12], [0, -9], [12, -12], [28, -20], [18, -2], [0, 6], [-18, -2]], { glued: true });
  cut('elf', 2.75, RED, E, [[-70, -84], [-42, -142], [8, -188], [66, -196], [104, -152], [78, -160], [48, -156], [58, -122], [70, -84]], { glued: true });
  cut('elf', 2.9, WHITE, E, [[-74, -100], [74, -100], [72, -76], [-72, -76]], { glued: true });
  cut('elf', 2.95, GOLD, E, circle(107, -148, 18, 24), { glued: true, paper: 'foil' });

  if (!neat) {
    // held together with what was in the drawer
    tape('still', 2.6, 505, 420, -0.9, 34);
    tape('still', 2.6, 118, 505, 0.55, 30);
    tape('still', 2.7, 470, 745, 0.12, 42, 19);
    tape('elf', 3.2, 868, 372, 1.1, 24);
    tape('tab', 1.2, 452, 838, -1.35, 20);
    tape('elf', 3.2, 940, 515, -0.5, 26);
  }
  project.layers = parts.map((p) => p.layer);
  return { project, parts };
}
