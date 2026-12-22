/**
 * EXPERIMENT (pop-up): the two pop-up cards as scenes at any opening angle. Everything moves by the solver's geometry; the
 * only free motion is the Daycare piece that came unglued and hangs.
 */
import type { Scene3D, Sheet3D } from '../../three/scene3d';
import { archSheets, ARCH, artOf, bounds, cardPiece, move, silhouette, type Art, type Card } from './build';
import { half, place, rectStrip, strip, type Frame, type P2 } from './mesh';
import { ALPHA, parallelPoint, solveParallel, TAB, vFits, vFrame, type Parallel, type PieceIn, type V3, type VPiece } from './solver';

export interface Posing {
  /** Opening, radians. */
  theta: number;
  /** Seconds since the glued-on piece let go (Daycare); < 0 = still stuck. */
  drop?: number;
}

/** How much the hand misses, by skill: degrees a piece leans in its own plane. */
export const lean = (skill: number): number => (skill >= 0.99 ? 0 : skill >= 0.75 ? 0.5 : skill >= 0.45 ? 3 : skill >= 0.2 ? 4.5 : 8);
const wobble = (i: number): number => [1, -0.75, 0.9, -1, 0.6][i % 5];

const STRUT: [number, number, number] = [0.62, 0.6, 0.53];

const sheet = (s: Sheet3D, f: Frame, key: string, id = s.id): Sheet3D => ({ ...s, id, mesh: place(s.mesh, f), meshVersion: `${key}|${id}` });

/** A frame of the box-layer card: `floor`, the page lying on the table (y as on the card); `wall`; a standing layer at depth a; a level strut at height b. */
function frames(theta: number, t: number) {
  const u2: V3 = [0, -Math.cos(theta), Math.sin(theta)];
  const n2: V3 = [0, -Math.sin(theta), -Math.cos(theta)];
  return {
    u2, n2,
    floor: { o: [0, 0, t], ex: [1, 0, 0], ey: [0, 1, 0], n: [0, 0, 1] } as Frame,
    wall: { o: [0, 0, t], ex: [1, 0, 0], ey: u2, n: n2 } as Frame,
    layer: (a: number, cx = 0): Frame => ({ o: parallelPoint(theta, cx, a, 0, t), ex: [1, 0, 0], ey: u2, n: n2 }),
    level: (b: number): Frame => ({ o: parallelPoint(theta, 0, 0, b, t), ex: [1, 0, 0], ey: [0, 1, 0], n: [0, 0, 1] }),
  };
}

export interface Xmas {
  card: Card;
  plan: Parallel;
  arts: Map<string, Sheet3D[]>;
  /** Glued flat on the wall: the sky. */
  sky: Sheet3D[];
  cover: Sheet3D[];
  skill: number;
  stuck: string | null;
}

export function xmas(card: Card, skill: number): Xmas {
  const byName = (n: string) => card.project.layers.find((l) => l.name === n)!;
  const { W, H } = card;
  const art = (name: string): Art => artOf(name, card.alone(byName(name).id), W);
  const tree = art('Christmas tree'), bauble = art('Bauble');
  const letters = card.alone(byName('MERRY XMAS').id);
  const arch = archSheets(card, letters, [0.36, 0.022, 0.02]);
  const archPiece: PieceIn = { id: 'arch', cx: W / 2, w: ARCH.w, h: ARCH.spring + ARCH.rise, rects: silhouette(arch), wishA: 30, sides: true };
  const piece = (a: Art, id: string, cx: number, wishA: number): PieceIn => ({ id, cx, w: a.w, h: a.h, rects: silhouette(a.sheets), wishA });
  const pieces = [archPiece, piece(tree, 'tree', W * 0.45, 72), piece(bauble, 'bauble', W * 0.73, 118)];
  const plan = solveParallel(pieces, W, H);
  const sky = ['Moon', 'Gold star'].flatMap((n) => card.alone(byName(n).id));
  // the star once more on the front of the closed card
  const star = artOf('cover', card.alone(byName('Gold star').id), W);
  return { card, plan, arts: new Map([['arch', arch], ['tree', tree.sheets], ['bauble', bauble.sheets]]), sky, cover: star.sheets, skill, stuck: skill < 0.2 ? 'tree' : null };
}

/** A torn edge along y = v between x0 and x1, the same from both sides of the tear. */
function jagged(x0: number, x1: number, v: number): P2[] {
  return Array.from({ length: 13 }, (_, i) => {
    const k = i / 12;
    const r = Math.sin(i * 12.9898) * 43758.5453;
    return [x0 + (x1 - x0) * k, v + (r - Math.floor(r) - 0.5) * 5];
  });
}

/** The front of the card: the other side of the wall page. */
function coverOn(out: Sheet3D[], x: Xmas, f: ReturnType<typeof frames>, key: string): void {
  const { W, H, t } = x.card;
  const q = H * 0.5;
  const back: Frame = { o: [W / 2, f.u2[1] * q - f.n2[1] * t, t + f.u2[2] * q - f.n2[2] * t], ex: [-1, 0, 0], ey: f.u2, n: [0, -f.n2[1], -f.n2[2]] };
  const cb = bounds(x.cover);
  for (const s of x.cover) out.push(sheet(move(s, 0, -(cb.y1 - cb.y0), 0, 0, 0, 2), back, key, `cover:${s.id}`));
}

export function xmasScene(x: Xmas, pose: Posing, key: string): Scene3D {
  const { card, plan } = x;
  const { W, H, t } = card;
  const f = frames(pose.theta, t);
  const out: Sheet3D[] = [];
  const page = (id: string, y0: number, y1: number, frame: Frame, uv: (x: number, y: number) => P2) =>
    out.push(sheet(cardPiece(card, id, rectStrip(0, W, y0, y1, -t, 0, uv, 40)), frame, key));
  page('floor', -H, 0, f.floor, (px, py) => [px / W, -py / H]);
  page('wall', 0, H, f.wall, (px, py) => [px / W, 1 - py / H]);
  // sky: where it was on the flat card
  for (const s of x.sky) out.push(sheet(move(s, 0, H), f.wall, key));
  coverOn(out, x, f, key);

  const deg = lean(x.skill) * (Math.PI / 180);
  plan.layers.forEach((l, i) => {
    const id = l.piece.id;
    const roll = deg * wobble(i) * (id === 'arch' ? 0.28 : 1);
    const own = x.arts.get(id)!;
    const stuck = x.stuck === id;
    const stock = (name: string, x0: number, x1: number, y0: number, y1: number, h0: number, h1: number, frame: Frame, color?: [number, number, number]) =>
      out.push(sheet(cardPiece(card, `${id}-${name}`, rectStrip(x0, x1, y0, y1, h0, h1, (px, py) => [0.3 + px / 900, 0.3 + py / 900], 2), color), frame, key));
    l.tabs.forEach(([a, b], k) => stock(`tab${k}`, l.piece.cx + a, l.piece.cx + b, -l.a, -l.a + TAB, 0.02, 0.6 * t, f.floor, STRUT));
    if (stuck) {
      // the foot stayed where it was glued
      const top = jagged(l.piece.cx - 8, l.piece.cx + 8, 9);
      out.push(sheet(cardPiece(card, 'torn-stub', strip(top, top.map(([px]) => [px, 0] as P2), -t, 0.02, () => [0.4, 0.4])), f.layer(l.a), key));
      hanging(out, x, own, l.piece.cx, l.a, l.piece.h, f, t, pose.drop ?? -1, key);
      l.struts.forEach((s, k) => {
        // its strut: still stuck to the sky at one end, the other end hanging
        const root: V3 = [0, f.u2[1] * s.b + f.n2[1] * 1.2, t + f.u2[2] * s.b + f.n2[2] * 1.2];
        const d: V3 = [0, -0.45, -0.89];
        stock(`strut${k}`, s.x0, s.x1, -26, 0, -0.3, 0, { o: root, ex: [1, 0, 0], ey: [0, -d[1], -d[2]], n: [0, -d[2], d[1]] }, STRUT);
      });
      return;
    }
    const layer = f.layer(l.a, l.piece.cx);
    for (const s of own) out.push(sheet(move(s, 0, 0, roll, 0, 0), layer, key));
    if (l.post) stock('post', l.piece.cx + l.post.x0, l.piece.cx + l.post.x1, 0, l.post.v1, -t, -0.02, f.layer(l.a), undefined);
    l.struts.forEach((s, k) => {
      stock(`strut${k}`, s.x0, s.x1, -l.a, -s.pBack, -t, 0, f.level(s.b), STRUT);
      // glued at both ends
      stock(`strut${k}-front`, s.x0, s.x1, s.b - 6, s.b, -2 * t, -t, f.layer(l.a), STRUT);
      const onto = s.back ? f.layer(s.pBack) : f.wall;
      stock(`strut${k}-back`, s.x0, s.x1, s.b - 6, s.b, s.back ? t : 0.02, (s.back ? t : 0.02) + 0.6 * t, onto, STRUT);
    });
  });
  return finish(x.card, out, key, W);
}

/** Glued to the sky by a blob where no glue should be: it goes with the wall, then lets go all but one corner. */
function hanging(out: Sheet3D[], x: Xmas, art: Sheet3D[], cx: number, a: number, h: number, f: ReturnType<typeof frames>, t: number, drop: number, key: string): void {
  // the blob: low and to one side, so that most of the piece is above it
  const px = 13, pv = 0.24 * h;
  const rest = Math.PI - Math.atan2(px, 0.5 * h - pv);
  const d = Math.max(0, drop);
  const swing = drop < 0 ? 0 : rest * (1 - Math.exp(-2.1 * d) * (Math.cos(5.6 * d) + 0.37 * Math.sin(5.6 * d)));
  const tip = drop < 0 ? 0 : 0.11 * (1 - Math.exp(-2 * d));
  // turn in the wall's plane about the blob, then let the free end come off the wall
  const lift = (s: Sheet3D): Sheet3D => {
    const turnedSheet = move(s, 0, 0, swing, px, pv);
    const p = turnedSheet.mesh.position.slice();
    for (let i = 0; i < p.length; i += 3) p[i + 2] += 1.5 + Math.max(0, pv - p[i + 1]) * tip;
    return { ...turnedSheet, mesh: { ...turnedSheet.mesh, position: p } };
  };
  // (the dab drags as the weight comes on it, and the piece slides down under the arch)
  const q = a - 24 * (1 - Math.exp(-3 * d));
  const wall: Frame = { ...f.wall, o: [cx, f.u2[1] * q, t + f.u2[2] * q] };
  for (const s of art) out.push(sheet(lift(s), wall, key));
  const torn = jagged(-8, 8, 9);
  out.push(sheet(lift(cardPiece(x.card, 'torn-foot', strip(torn.map(([u]) => [u, 24] as P2), torn, -0.4, -0.02, () => [0.4, 0.4]))), wall, key));
}

function finish(card: Card, sheets: Sheet3D[], key: string, widthMm: number): Scene3D {
  let top = card.t;
  for (const s of sheets) for (let i = 2; i < s.mesh.position.length; i += 3) if (s.mesh.position[i] > top) top = s.mesh.position[i];
  return { ...card.full, version: key, widthMm, topMm: top, sheets, solids: [], inks: [], flatGlow: false };
}

/** The original flat card lying, the empty page open behind it. */
export function flatScene(x: Xmas, theta: number, key: string): Scene3D {
  const { card } = x;
  const { W, H, t } = card;
  const f = frames(theta, t);
  const out: Sheet3D[] = [];
  out.push(sheet(cardPiece(card, 'floor', rectStrip(0, W, -H, 0, -t, 0, (px, py) => [px / W, -py / H], 40)), f.floor, key));
  out.push(sheet(cardPiece(card, 'wall', rectStrip(0, W, 0, H, -t, 0, (px, py) => [px / W, 1 - py / H], 40)), f.wall, key));
  for (const s of card.full.sheets.slice(1)) out.push(sheet(s, f.floor, key));
  coverOn(out, x, f, key);
  return finish(card, out, key, W);
}

// ------------------------------------------------------------------------------------------------ the V-fold card

export interface Bday {
  card: Card;
  v: VPiece[];
  arts: Map<string, Sheet3D[]>;
  flat: string[];
  confetti: Sheet3D[];
}

/** Cake, balloons and greeting each become one V-fold piece: a card band (and stems) with the pieces glued on. */
export function bday(card: Card): Bday {
  const { W, H } = card;
  const parts = (card.project as unknown as { quick: { parts: { role: string; ids: string[] }[] } }).quick.parts;
  const of = (role: RegExp) => parts.filter((p) => role.test(p.role)).flatMap((p) => p.ids);
  const gather = (ids: string[]) => ids.flatMap((id) => card.alone(id));
  const plain = (id: string, x0: number, x1: number, y0: number, y1: number, color: [number, number, number]) =>
    cardPiece(card, id, rectStrip(x0, x1, y0, y1, 0.02, card.t, (px, py) => [0.3 + px / 900, 0.3 + py / 900], 4), color);
  const arts = new Map<string, Sheet3D[]>();
  const v: VPiece[] = [];
  const flat: string[] = [];
  const add = (p: VPiece, sheets: Sheet3D[]) => {
    if (!vFits(p, W, H)) { flat.push(p.id); return; }
    v.push(p);
    arts.set(p.id, sheets);
  };
  const fit = (a: Art, w: number, h: number) => Math.min(1.25, w / a.w, h / a.h);
  const scaled = (a: Art, k: number, dx: number, dy: number, dz: number) => a.sheets.map((s, i) => move(s, dx, dy, 0, 0, 0, k, dz + 0.02 * i));

  // balloons at the back: two of them on stems
  const layer = (id: string) => card.project.layers.find((l) => l.id === id)!;
  const things = parts.filter((p) => p.ids.some((id) => /^balloon/i.test(layer(id).name)));
  const balloons = things.slice(0, 2).map((p, i) => artOf(`balloon${i}`, gather(p.ids), W));
  const back: Sheet3D[] = [plain('back-band', -54, 54, 0, 13, [0.05, 0.16, 0.2])];
  balloons.forEach((b, i) => {
    const side = i ? 1 : -1;
    const k = Math.min(46 / b.w, 58 / b.h);
    const top = 112 - (i ? 9 : 0);
    back.push(plain(`stem${i}`, side * 31 - 2.2, side * 31 + 2.2, 6, top - b.h * k + 8, [0.45, 0.33, 0.2]));
    back.push(...scaled(b, k, side * 31, top - b.h * k, card.t + 0.1));
  });
  add({ id: 'balloons', y: 118, half: 55, h: 112 }, back);

  const cake = artOf('cake', gather(of(/^hero$/).filter((id) => /^cake/i.test(layer(id).name))), W);
  const ck = fit(cake, 86, 74);
  add({ id: 'cake', y: 140, half: 45, h: cake.h * ck + 8 }, [plain('cake-band', -43, 43, 0, 14, [0.6, 0.42, 0.12]), ...scaled(cake, ck, 0, 7, card.t + 0.1)]);

  // the stars are confetti: they stay flat, on both pages, where they were on the card
  const confetti = card.project.layers.filter((l) => /^star/i.test(l.name)).flatMap((l) => card.alone(l.id));
  // the greeting, one word to each half, on a zigzag band
  const letters = gather(of(/^words/)).map((s) => ({ s, b: bounds([s]) })).sort((a, b) => (Math.abs(a.b.y0 - b.b.y0) > 6 ? b.b.y0 - a.b.y0 : a.b.x0 - b.b.x0));
  const cut = Math.min(letters.length, 5);
  const word = (list: typeof letters, side: -1 | 1): Sheet3D[] => {
    if (!list.length) return [];
    const art = artOf('word', list.map((q) => q.s), W * 3);
    const k = Math.min(1.2, 50 / art.w, 17 / art.h);
    return art.sheets.map((s, i) => move(s, side * 29, 4.5, 0, 0, 0, k, card.t + 0.1 + 0.02 * i));
  };
  add({ id: 'words', y: 157, half: 57, h: 26 }, [plain('word-band', -57, 57, 0, 25, [0.78, 0.72, 0.58]), ...word(letters.slice(0, cut), -1), ...word(letters.slice(cut), 1)]);
  return { card, v, arts, flat, confetti };
}

export function bdayScene(b: Bday, theta: number, key: string): Scene3D {
  const { card } = b;
  const { W, H, t } = card;
  const out: Sheet3D[] = [];
  const left: Frame = { o: [W, 0, t], ex: [1, 0, 0], ey: [0, 1, 0], n: [0, 0, 1] };
  const right: Frame = { o: [W, 0, t], ex: [-Math.cos(theta), 0, Math.sin(theta)], ey: [0, 1, 0], n: [-Math.sin(theta), 0, -Math.cos(theta)] };
  out.push(sheet(cardPiece(card, 'left', rectStrip(-W, 0, -H, 0, -t, 0, (px, py) => [(px + W) / W, -py / H], 40)), left, key));
  out.push(sheet(cardPiece(card, 'right', rectStrip(0, W, -H, 0, -t, 0, (px, py) => [px / W, -py / H], 40)), right, key));
  b.confetti.forEach((s, i) => out.push(sheet(move(s, i % 2 ? -W : 0, 0), i % 2 ? left : right, key)));
  for (const p of b.v) {
    for (const side of [-1, 1] as const) {
      const v = vFrame(theta, W, p.y, side, t);
      const f: Frame = { o: v.o, ex: side < 0 ? [-v.g[0], -v.g[1], -v.g[2]] : v.g, ey: v.c, n: v.n };
      for (const s of b.arts.get(p.id)!) {
        const h = half(s.mesh, side);
        if (h.index.length) out.push(sheet({ ...s, mesh: h }, f, key, `${s.id}|${side}`));
      }
      // the glue tab along the foot, lying on its page
      const u: V3 = side < 0 ? [-1, 0, 0] : [-Math.cos(theta), 0, Math.sin(theta)];
      const n: V3 = side < 0 ? [0, 0, 1] : [-Math.sin(theta), 0, -Math.cos(theta)];
      const g: V3 = [Math.sin(ALPHA) * u[0], -Math.cos(ALPHA), Math.sin(ALPHA) * u[2]];
      const q: V3 = [n[1] * g[2] - n[2] * g[1], n[2] * g[0] - n[0] * g[2], n[0] * g[1] - n[1] * g[0]];
      const tab = cardPiece(card, `${p.id}-tab${side}`, rectStrip(5, p.half - 5, side < 0 ? 0 : -6, side < 0 ? 6 : 0, 0.02, 0.6 * t, () => [0.4, 0.4], 2), STRUT);
      out.push(sheet(tab, { o: v.o, ex: g, ey: q, n }, key));
    }
  }
  return finish(card, out, key, 2 * W);
}

/** A point by the free edge of the moving page, the way out of the card and the way along the page: where a finger takes hold. */
export function edge(kind: 'x' | 'b', theta: number, card: Card): { at: V3; out: V3; along: V3 } {
  const { W, H, t } = card;
  if (kind === 'x') {
    const f = frames(theta, t);
    return { at: parallelPoint(theta, W * 0.8, 0, H, t), out: [0, -f.n2[1], -f.n2[2]], along: f.u2 };
  }
  const along: V3 = [-Math.cos(theta), 0, Math.sin(theta)];
  return { at: [W + along[0] * W, -H * 0.74, t + along[2] * W], out: [Math.sin(theta), 0, Math.cos(theta)], along };
}

