/** EXPERIMENT (lantern): a night village made to be lit from behind, and what the candle needs to know about it. */
import { createProject, createShapeLayer, createTextLayer } from '../model/factory';
import { captureFor, withCapture } from '../model/capture';
import type { PaperTypeId, Project, ShapeLayer, Vec2 } from '../model/types';

export const W = 2100;
export const H = 1500;
export const PX_MM = 300 / 25.4;

export type Ring = Vec2[];

export interface Lantern {
  project: Project;
  /** Openings cut through the card itself (canvas px). */
  cardHoles: Ring[];
  /** Pin pricks through the card: [x, y, radius px]. */
  pins: [number, number, number][];
  /** White glue the maker squeezed on: beads as polylines with a width (canvas px). */
  glue: { pts: Vec2[]; w: number }[];
  /** A thumb print in glue: [x, y, radius px]. */
  thumbs: [number, number, number][];
  /** Badly glued edges: light escapes sideways. */
  leaks: { a: Vec2; b: Vec2; w: number }[];
  /** Layers hanging a little behind the card: their shadow is soft and moves with the flame (gap mm). */
  gapped: Record<string, number>;
  /** Layers of glow-in-the-dark sticker film. */
  glow: string[];
}

const rnd = (() => {
  let s = 20261222;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
})();
const j = (a: number) => (rnd() - 0.5) * 2 * a;

/** A ring with its straight runs broken up, so a hand-cut outline is never ruler straight. */
function hand(pts: Vec2[], amp = 3, step = 40): Ring {
  const out: Ring = [];
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 0; k < n; k++) out.push([ax + ((bx - ax) * k) / n + (k ? j(amp) : 0), ay + ((by - ay) * k) / n + (k ? j(amp) : 0)]);
  }
  return out;
}
const rect = (x: number, y: number, w: number, h: number, amp = 3): Ring => hand([[x + j(amp), y + j(amp)], [x + w + j(amp), y + j(amp)], [x + w + j(amp), y + h + j(amp)], [x + j(amp), y + h + j(amp)]], amp);
const ellipse = (cx: number, cy: number, rx: number, ry: number, amp = 2, n = 56): Ring =>
  Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * Math.PI * 2) * rx + j(amp), cy + Math.sin((i / n) * Math.PI * 2) * ry + j(amp)] as Vec2);
/** An arched opening: a rectangle with a round top. */
const arch = (cx: number, top: number, w: number, h: number): Ring => {
  const r = w / 2, pts: Vec2[] = [];
  for (let i = 0; i <= 14; i++) {
    const a = Math.PI + (i / 14) * Math.PI;
    pts.push([cx + Math.cos(a) * r + j(1.5), top + r + Math.sin(a) * r + j(1.5)]);
  }
  pts.push([cx + r, top + h], [cx - r, top + h]);
  return pts;
};
/** Four panes with paper bars left between them. */
const cross = (x: number, y: number, w: number, h: number, bar = 13): Ring[] => {
  const pw = (w - bar) / 2, ph = (h - bar) / 2;
  return [rect(x, y, pw, ph, 3), rect(x + pw + bar, y, pw, ph, 3), rect(x, y + ph + bar, pw, ph, 3), rect(x + pw + bar, y + ph + bar, pw, ph, 3)];
};

export function village(): Lantern {
  const p = createProject({ sizeMm: { w: 177.8, h: 127 } });
  p.background = { ...p.background, color: '#24345e', paper: { ...p.background.paper, type: 'cardstock', tint: null } };
  p.finish = { ...withCapture(p.finish, captureFor('clean')), showSurface: false };
  const L: Lantern = { project: p, cardHoles: [], pins: [], glue: [], thumbs: [], leaks: [], gapped: {}, glow: [] };

  const piece = (name: string, color: string, paper: PaperTypeId, ring: Ring, holes: Ring[] = [], tool: 'scissors' | 'knife' = 'scissors'): ShapeLayer => {
    const l = createShapeLayer(p, 'polygon', color);
    l.id = `lan_${name}`;
    l.name = name;
    l.seed = p.layers.length + 7;
    l.transform = { ...l.transform, x: W / 2, y: H / 2 };
    l.points = ring.map(([x, y]) => [x - W / 2, y - H / 2]);
    l.holes = holes.map((h) => h.map(([x, y]) => [x - W / 2, y - H / 2] as Vec2));
    l.look = { ...l.look, cut: { ...l.look.cut, tool: tool as never, skill: 0.6 }, paper: { ...l.look.paper, type: paper, printMode: 'none', wrinkle: 0, aging: 0 }, glue: { ...l.look.glue, type: 'glue-stick' } };
    p.layers.push(l);
    return l;
  };

  // ---- the moon: a hole in the card, tissue over it, a second scrap that only half covers it
  L.cardHoles.push(ellipse(1668, 300, 160, 160, 3));
  piece('moon', '#fbe9a0', 'tissue', ellipse(1640, 310, 176, 172, 4));
  piece('moonShade', '#f4d27a', 'tissue', ellipse(1583, 292, 112, 138, 5));

  // ---- church window tissue (scraps overlap: every overlap is darker)
  const cx = 1120;
  piece('tBlue', '#3f74d8', 'tissue', rect(cx - 125, 640, 140, 250, 9));
  piece('tRed', '#e0342c', 'tissue', rect(cx - 30, 610, 165, 205, 9));
  piece('tGold', '#f6c62c', 'tissue', rect(cx - 110, 790, 245, 175, 9));
  piece('tGreen', '#39a35a', 'tissue', rect(cx - 40, 760, 90, 105, 9));
  piece('tRose', '#c2418f', 'tissue', ellipse(cx, 505, 68, 68, 5));

  // ---- house window tissue
  const win: [number, number, number, number, string][] = [
    [215, 930, 112, 112, '#ffd24a'], [385, 925, 112, 112, '#ffa92e'], [600, 1000, 108, 108, '#ffd24a'],
    [1420, 940, 110, 112, '#ffbe3a'], [1590, 945, 110, 110, '#ffd24a'], [1810, 1030, 100, 100, '#f8742c'],
  ];
  // (the fifth scrap went on crooked: a bright sliver of bare opening beside it)
  win.forEach(([x, y, w, h, c], i) => piece(`tWin${i}`, c, 'tissue', rect(x - 16 + (i === 4 ? 19 : 0), y - 18, w + 34, h + 36, i === 4 ? 2 : 8)));

  // ---- houses (dyed school paper, dark at night)
  const house = (name: string, color: string, x0: number, x1: number, eave: number, peak: number, windows: Ring[]) =>
    piece(name, color, 'construction', hand([[x0, 1250], [x0 + 6, eave], [x0 - 26, eave + 8], [(x0 + x1) / 2, peak], [x1 + 28, eave + 6], [x1 - 4, eave], [x1, 1250]], 4, 60), windows);
  house('houseA', '#a8322d', 170, 540, 870, 650, [...cross(215, 930, 112, 112), ...cross(385, 925, 112, 112), ellipse(355, 800, 34, 34, 2)]);
  house('houseB', '#3d6b4c', 560, 750, 960, 800, cross(600, 1000, 108, 108));
  house('houseC', '#8a5a34', 1375, 1745, 880, 690, [...cross(1420, 940, 110, 112), ...cross(1590, 945, 110, 110)]);
  house('houseD', '#2f6f7a', 1770, 1950, 990, 850, cross(1810, 1030, 100, 100));
  for (const [x, y, w, h] of win) L.cardHoles.push(rect(x - 6, y - 6, w + 12, h + 12, 2));
  L.cardHoles.push(ellipse(355, 800, 40, 40, 1));
  piece('tAttic', '#ff9a2a', 'tissue', ellipse(355, 800, 52, 52, 4));
  // the attic scrap went on after the house: move it under
  p.layers.splice(p.layers.findIndex((l) => l.id === 'lan_houseA'), 0, p.layers.pop()!);

  // ---- the church
  const panes = [arch(cx - 62, 640, 98, 300), arch(cx + 62, 640, 98, 300)];
  const rose = Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
    return ellipse(cx + Math.cos(a) * 38, 505 + Math.sin(a) * 38, 17, 17, 1, 16);
  });
  const bars = panes.flatMap((pane, k) => {
    const x = cx - 111 + k * 124;
    return [pane.filter(([, y]) => y <= 730).concat([[x + 98, 728], [x, 728]]), rect(x, 741, 98, 92, 2), rect(x, 846, 98, 94, 2)];
  });
  piece('church', '#4a4d57', 'cardstock', hand([[900, 1250], [905, 560], [880, 566], [1040, 400], [1100, 250], [1120, 150], [1142, 252], [1200, 398], [1362, 566], [1335, 560], [1340, 1250]], 4, 70), [...bars, ...rose, ellipse(cx, 505, 15, 15, 1, 16)], 'knife');
  L.cardHoles.push(rect(cx - 118, 636, 236, 310, 3), ellipse(cx, 505, 60, 60, 1));
  piece('crossV', '#e9d9a8', 'cardstock', rect(1112, 92, 17, 74, 1));
  piece('crossH', '#e9d9a8', 'cardstock', rect(1091, 110, 60, 15, 1));

  // ---- glued BEHIND the snow: by day nobody knows
  piece('cat', '#141318', 'construction', hand([[570, 1294], [564, 1250], [598, 1275], [634, 1275], [668, 1250], [662, 1294], [668, 1314], [650, 1336], [670, 1372], [672, 1410], [704, 1404], [716, 1370], [706, 1342], [728, 1334], [744, 1374], [730, 1418], [696, 1430], [562, 1430], [554, 1408], [562, 1370], [582, 1336], [564, 1314]], 1.2, 30));
  const noel = createTextLayer(p, 'NOEL');
  noel.id = 'lan_noel';
  noel.sizeMm = 14;
  noel.backing = 'none';
  noel.jitter = 0.8;
  noel.palette = ['#141318'];
  noel.colorMode = 'alternate';
  noel.transform = { ...noel.transform, x: 1150, y: 1350 };
  noel.look = { ...noel.look, paper: { ...noel.look.paper, type: 'construction' } };
  p.layers.push(noel);
  piece('fish', '#141318', 'construction', hand([[1530, 1350], [1590, 1312], [1662, 1322], [1712, 1348], [1752, 1318], [1744, 1356], [1756, 1394], [1710, 1366], [1660, 1392], [1592, 1394]], 2, 30));
  L.gapped['lan_fish'] = 4;

  // ---- snow: thin white printer paper over a big opening in the card
  const hill = (x: number) => 1188 + Math.sin(x / 250 + 0.6) * 46 + Math.sin(x / 97) * 9;
  const snow: Vec2[] = [[-40, 1190]];
  for (let i = 1; i <= 20; i++) {
    const x = (i / 20) * (W + 80) - 40;
    snow.push([x, hill(x)]);
  }
  snow.push([W + 40, H + 40], [-40, H + 40]);
  const snowPiece = piece('snow', '#f5f5f2', 'printer', hand(snow, 3, 50));
  snowPiece.look = { ...snowPiece.look, glue: { ...snowPiece.look.glue, type: 'none' } };
  // the opening behind follows the hill and leaves a rim of card
  const under = Array.from({ length: 14 }, (_, i) => [60 + i * 152, hill(60 + i * 152) + 30 + j(12)] as Vec2);
  L.cardHoles.push(hand([...under, [2052, 1330], [2012, 1446], [1760, 1430], [1500, 1462], [1180, 1438], [880, 1456], [540, 1432], [300, 1458], [84, 1436], [50, 1350]], 9, 60));

  // ---- trees in front
  const tree = (name: string, x: number, y: number, s: number, color: string) =>
    piece(name, color, 'construction', hand([[x, y - 300 * s], [x + 62 * s, y - 190 * s], [x + 32 * s, y - 192 * s], [x + 92 * s, y - 90 * s], [x + 54 * s, y - 94 * s], [x + 118 * s, y], [x + 18 * s, y - 4], [x + 16 * s, y + 46 * s], [x - 18 * s, y + 46 * s], [x - 20 * s, y - 2], [x - 118 * s, y], [x - 56 * s, y - 92 * s], [x - 94 * s, y - 90 * s], [x - 36 * s, y - 190 * s], [x - 62 * s, y - 188 * s]], 3, 40));
  tree('treeA', 820, 1215, 0.95, '#1f5b39');
  tree('treeB', 100, 1180, 0.8, '#2b6a3f');
  tree('treeC', 1370, 1240, 0.62, '#1f5b39');
  tree('treeD', 2000, 1190, 1.05, '#2b6a3f');

  // ---- glow-in-the-dark stars
  const star = (name: string, x: number, y: number, r: number, turn: number) => {
    const l = piece(name, '#e2f2c4', 'matte-photo', Array.from({ length: 10 }, (_, i) => {
      const a = turn + (i / 10) * Math.PI * 2, q = i % 2 ? r * 0.46 : r;
      return [x + Math.cos(a) * q, y + Math.sin(a) * q] as Vec2;
    }), [], 'knife');
    L.glow.push(l.id);
  };
  star('glow1', 250, 250, 62, -1.45);
  star('glow2', 790, 160, 42, -1.9);
  star('glow3', 1950, 640, 46, -1.2);
  star('glow4', 470, 480, 30, -1.75);

  // ---- pin pricks: the Plough, and a sprinkle
  const plough: Vec2[] = [[360, 150], [452, 178], [520, 232], [600, 296], [598, 396], [724, 428], [752, 322]];
  for (const [x, y] of plough) L.pins.push([x, y, 7]);
  for (const [x, y] of [[130, 420], [215, 560], [690, 560], [860, 330], [935, 95], [1330, 130], [1420, 430], [1500, 90], [1900, 130], [1990, 360], [1780, 560], [1430, 640], [90, 110], [330, 390], [870, 520], [1300, 330], [2030, 830], [60, 760], [760, 700]] as Vec2[]) L.pins.push([x + j(14), y + j(14), 3 + rnd() * 2.5]);

  // ---- what gives the maker away
  L.glue.push(
    { pts: [[150, 1330], [230, 1270], [290, 1370], [360, 1280], [420, 1365], [470, 1300]], w: 17 },
    { pts: [[196, 1180], [202, 920]], w: 20 },
    { pts: [[1400, 905], [1560, 875], [1720, 903]], w: 14 },
  );
  for (const [x, y] of [[850, 1340], [905, 1385], [1350, 1300], [1395, 1372], [540, 690], [960, 1100], [1290, 1090]]) L.glue.push({ pts: [[x, y], [x + 4, y + 3]], w: 34 + rnd() * 20 });
  L.thumbs.push([1885, 1345, 82]);
  return L;
}

