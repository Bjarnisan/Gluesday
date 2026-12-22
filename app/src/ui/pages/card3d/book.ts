/**
 * A folded card as one sheet, posed: pure geometry. Four ordinary page scenes (scene3d of pageProject) become the two
 * panels of the folded sheet at any opening angle, lying, standing or turned over. No three.js, no DOM.
 *
 * Everything is worked out for a card that opens at the side, the "book frame": the open card's spine at x = Wc, the
 * resting panel (inside right, the back under it) on x Wc..2Wc, the swinging panel (inside left, the front under it) on
 * x 0..Wc, y from -Hc to 0, z up. A card that opens upwards is the same book turned a quarter turn: Wc is its page
 * height, Hc its page width, and the pages keep their own upright.
 */
import { SHEET, type FoldKind, type PageId } from '../../../model/pages';
import type { Leaf3D, Mesh3D, Scene3D, Sheet3D, Solid3D } from '../../../three/scene3d';

export interface Pose {
  /** Opening angle, radians: 0 = closed, PI = lying open flat. */
  theta: number;
  /** How far the free edge trails the hinge, radians (negative while opening). */
  lag: number;
  /** 0 = lying on the table, 1 = standing (side fold: on its bottom edge; top fold: as a tent). */
  stand: number;
  /** 0 = as it lies, 1 = the closed card turned over, the back up. */
  flip: number;
}

export interface Crease {
  /** Distance of the crease from the middle of the sheet, mm, towards the resting panel. */
  off: number;
  /** Its angle against the card's side, radians, in the book frame. */
  skew: number;
}

export interface Book {
  fold: FoldKind;
  /** The page as made, mm. */
  W: number;
  H: number;
  /** Thickness of the card, mm. */
  t: number;
  pages: Record<PageId, Scene3D>;
  /** The ground bow scene3d put under each page's pieces. */
  bow: (x: number, y: number) => number;
  crease: Crease;
}

export type V3 = [number, number, number];
/** A point and its normal, book frame or world. */
type Map3 = (x: number, y: number, z: number, nx: number, ny: number, nz: number, p: V3, n: V3) => void;

/** How much of the sheet the fold itself takes, mm: a scored card turns in a small round, so it never closes tight. */
const ROUND_MM = 0.8;
const STEP = 0.4;
/** The valley at the fold of the open card: its slope (radians) and how far it reaches, mm. */
const DIP = 0.13;
const DIP_MM = 3.5;

/** The page as the book frame sees it: its width (from the fold to the free edge) and its length along the fold. */
export const bookSize = (b: Pick<Book, 'fold' | 'W' | 'H'>): { Wc: number; Hc: number } => (b.fold === 'side' ? { Wc: b.W, Hc: b.H } : { Wc: b.H, Hc: b.W });

/** The swinging panel: the resting panel's frame in, the posed frame out (both the book frame). */
function swing(b: Book, pose: Pose): Map3 {
  const { t, crease } = b;
  const { Wc, Hc } = bookSize(b);
  const cs = Math.cos(crease.skew), sn = Math.sin(crease.skew);
  // the crease: through (Wc + off, -Hc / 2), along d; n points into the swinging panel
  const cx = Wc + crease.off, cy = -Hc / 2;
  const d = [sn, cs], n = [-cs, sn];
  const max = Wc * 1.25;
  const count = Math.ceil(max / STEP) + 2;
  // (tables: a moving card asks for hundreds of thousands of points a picture)
  const px = new Float64Array(count), pz = new Float64Array(count), pc = new Float64Array(count), ps = new Float64Array(count);
  const angle = (s: number): number => {
    const k = Math.min(1, s / ROUND_MM);
    // (open, the sheet dips into its fold: a scored crease never irons out)
    return Math.PI - (Math.PI - pose.theta) * k + pose.lag * Math.min(1.3, s / Wc) ** 2 - DIP * Math.exp(-s / DIP_MM) * (pose.theta / Math.PI) * k;
  };
  for (let i = 0; i < count; i++) {
    const at = angle(i * STEP);
    pc[i] = Math.cos(at);
    ps[i] = Math.sin(at);
    if (i) {
      const mid = angle((i - 0.5) * STEP);
      px[i] = px[i - 1] + Math.cos(mid) * STEP;
      pz[i] = pz[i - 1] + Math.sin(mid) * STEP;
    }
  }
  return (x, y, z, nx, ny, nz, p, q) => {
    const rx = x - cx, ry = y - cy;
    const along = rx * d[0] + ry * d[1];
    const a = rx * n[0] + ry * n[1];
    let X: number, Z: number, c: number, s: number;
    if (a <= 0) {
      // at or behind the crease: stays with the resting panel
      c = -1;
      s = 0;
      X = -a;
      Z = 0;
    } else {
      const u = Math.min(a, max) / STEP;
      const i = Math.floor(u), w = u - i;
      X = px[i] + (px[i + 1] - px[i]) * w;
      Z = pz[i] + (pz[i + 1] - pz[i]) * w;
      c = pc[i] + (pc[i + 1] - pc[i]) * w;
      s = ps[i] + (ps[i + 1] - ps[i]) * w;
    }
    const out = -(X + z * s);
    p[0] = cx + d[0] * along + n[0] * out;
    p[1] = cy + d[1] * along + n[1] * out;
    p[2] = t + Z - z * c;
    const na = nx * n[0] + ny * n[1], nd = nx * d[0] + ny * d[1];
    const mo = -(c * na + s * nz);
    q[0] = d[0] * nd + n[0] * mo;
    q[1] = d[1] * nd + n[1] * mo;
    q[2] = s * na - c * nz;
  };
}

/** Page coordinates (x, y, height above that page's face) -> the posed book frame. */
function placer(b: Book, page: PageId, move: Map3, pose: Pose): Map3 {
  const open = pose.theta / Math.PI;
  const { t, fold, W, H } = b;
  const { Wc } = bookSize(b);
  const tn: V3 = [0, 0, 0];
  const turned = SHEET[fold].turned.includes(page);
  return (ox, oy, h, onx, ony, nz, p, n) => {
    // as the page lies on the sheet, then the book frame's way up
    const px = turned ? W - ox : ox, py = turned ? -H - oy : oy;
    const pnx = turned ? -onx : onx, pny = turned ? -ony : ony;
    const top = fold === 'top';
    const x = top ? -py : px, y = top ? px - W : py;
    const nx = top ? -pny : pnx, ny = top ? pnx : pny;
    if (page === 'inside-right') {
      // the resting panel's side of the valley
      const fall = Math.exp(-Math.max(0, x - b.crease.off) / DIP_MM) * open;
      p[0] = Wc + x; p[1] = y; p[2] = t + h + DIP * DIP_MM * (1 - fall);
      const mx = nx - DIP * fall * nz, len = Math.sqrt(mx * mx + ny * ny + nz * nz) || 1;
      n[0] = mx / len; n[1] = ny / len; n[2] = nz / len;
    } else if (page === 'back') {
      // (the same sheet seen from below: it rises with the valley too)
      const fall = Math.exp(-Math.max(0, Wc - x - b.crease.off) / DIP_MM) * open;
      p[0] = Wc + (Wc - x); p[1] = y; p[2] = -h + DIP * DIP_MM * (1 - fall);
      const mx = -nx + DIP * fall * nz, len = Math.sqrt(mx * mx + ny * ny + nz * nz) || 1;
      n[0] = mx / len; n[1] = ny / len; n[2] = -nz / len;
    } else {
      // the swinging panel: inside left lies face up on it, the front face down under it
      const front = page === 'front';
      tn[0] = front ? -nx : nx; tn[1] = ny; tn[2] = front ? -nz : nz;
      move(front ? Wc - x : x, y, front ? -t - h : h, tn[0], tn[1], tn[2], p, n);
    }
  };
}

/** Turns (a, b) of a point by `r` about (oa, ob), in place. */
function spin(v: V3, i: 0 | 1 | 2, j: 0 | 1 | 2, oi: number, oj: number, r: number): void {
  const c = Math.cos(r), s = Math.sin(r), di = v[i] - oi, dj = v[j] - oj;
  v[i] = oi + di * c - dj * s;
  v[j] = oj + di * s + dj * c;
}

/** The pose of the whole card after the fold: standing up or turned over. Book frame in and out. */
function carry(b: Book, pose: Pose): (p: V3, n: V3) => void {
  const { Wc, Hc } = bookSize(b);
  const { stand, flip } = pose;
  return (p, n) => {
    if (flip > 0) {
      // turned over sideways, about the upright middle line of the closed card: a top fold stays at the top
      const [i, at] = b.fold === 'side' ? ([0, 1.5 * Wc] as const) : ([1, -Hc / 2] as const);
      spin(p, i, 2, at, b.t, Math.PI * flip);
      spin(n, i, 2, 0, 0, Math.PI * flip);
    }
    if (stand <= 0) return;
    if (b.fold === 'side') {
      // on its bottom edge
      spin(p, 1, 2, -Hc, 0, (stand * Math.PI) / 2);
      spin(n, 1, 2, 0, 0, (stand * Math.PI) / 2);
      p[1] += (Hc / 2) * stand;
    } else {
      // a tent: the fold on top, both free edges on the table
      const r = -(Math.PI - pose.theta / 2) * stand;
      spin(p, 0, 2, Wc, b.t, r);
      spin(n, 0, 2, 0, 0, r);
    }
  };
}

/** Book frame -> world (the top fold is the book turned a quarter turn). */
function world(b: Book, p: V3, n: V3): void {
  if (b.fold === 'side') return;
  const x = p[0], y = p[1], nx = n[0], ny = n[1];
  p[0] = y + b.W;
  p[1] = -x;
  n[0] = ny;
  n[1] = -nx;
}

/** What of a page's mesh never changes with the pose, worked out once: its height over the page and its flat coordinates. */
interface Flat { h: Float32Array; inkXY: Float32Array; onLeaf: Float32Array }
const flatOf = new WeakMap<Float32Array, Flat>();
function flat(src: Float32Array, lift: (x: number, y: number, z: number) => number, page: PageId): Flat {
  let made = flatOf.get(src);
  if (made) return made;
  // where each point lay on its own page: what ink is placed by (Mesh3D.inkXY), and what light through paper is worked out in (onLeaf)
  made = { h: new Float32Array(src.length / 3), inkXY: new Float32Array((src.length / 3) * 2), onLeaf: new Float32Array((src.length / 3) * 4) };
  const leaf = LEAF_ORDER.indexOf(page) + 1;
  for (let i = 0, k = 0; i < src.length; i += 3, k++) {
    made.h[k] = lift(src[i], src[i + 1], src[i + 2]);
    made.inkXY[2 * k] = src[i];
    made.inkXY[2 * k + 1] = src[i + 1];
    made.onLeaf[4 * k] = src[i];
    made.onLeaf[4 * k + 1] = src[i + 1];
    made.onLeaf[4 * k + 2] = leaf;
    made.onLeaf[4 * k + 3] = made.h[k];
  }
  flatOf.set(src, made);
  return made;
}

function mapped<M extends { position: Float32Array; normal: Float32Array }>(mesh: M, lift: (x: number, y: number, z: number) => number, f: Map3, page: PageId): M {
  const position = new Float32Array(mesh.position.length), normal = new Float32Array(mesh.normal.length);
  const p: V3 = [0, 0, 0], n: V3 = [0, 0, 0];
  const src = mesh.position, sn = mesh.normal;
  const { h, inkXY, onLeaf } = flat(src, lift, page);
  for (let i = 0, k = 0; i < src.length; i += 3, k++) {
    f(src[i], src[i + 1], h[k], sn[i], sn[i + 1], sn[i + 2], p, n);
    position[i] = p[0]; position[i + 1] = p[1]; position[i + 2] = p[2];
    normal[i] = n[0]; normal[i + 1] = n[1]; normal[i + 2] = n[2];
  }
  return { inkXY, onLeaf, ...mesh, position, normal };
}

/** A posed mesh moved once more. */
function turned<M extends { position: Float32Array; normal: Float32Array }>(mesh: M, f: Map3): M {
  const position = new Float32Array(mesh.position.length), normal = new Float32Array(mesh.normal.length);
  const p: V3 = [0, 0, 0], n: V3 = [0, 0, 0];
  const a = mesh.position, b = mesh.normal;
  for (let i = 0; i < a.length; i += 3) {
    f(a[i], a[i + 1], a[i + 2], b[i], b[i + 1], b[i + 2], p, n);
    position[i] = p[0]; position[i + 1] = p[1]; position[i + 2] = p[2];
    normal[i] = n[0]; normal[i + 1] = n[1]; normal[i + 2] = n[2];
  }
  return { ...mesh, position, normal };
}

/**
 * One slab of a panel, in page coordinates turned the book's way: heights h0..h1 (0 = the page's face), from the crease
 * (`edgeX(y)`) to the card's own side (`outerX`). `local`: back to the page's coordinates, for its picture.
 */
function slab(b: Book, page: PageId, h0: number, h1: number, edgeX: (y: number) => number, outerX: number): Mesh3D {
  const { Wc, Hc } = bookSize(b);
  const { W, H, fold } = b;
  // (the crease is straight and the panel bends one way only: fine across, near the fold; coarse along it)
  const lo = (y: number) => Math.min(edgeX(y), outerX), hi = (y: number) => Math.max(edgeX(y), outerX);
  const nv = 2 * (NX + 1) * (NY + 1) + 4 * 2 * (NX + NY + 2);
  const position = new Float32Array(3 * nv), normal = new Float32Array(3 * nv), uv = new Float32Array(2 * nv), paperMm = new Float32Array(2 * nv), edgeMm = new Float32Array(nv);
  const front: number[] = [], back: number[] = [], wall: number[] = [];
  let at = 0;
  // (positions are kept in the page's own coordinates: the placer turns them)
  const turned = SHEET[fold].turned.includes(page);
  const local = (x: number, y: number): [number, number] => {
    const [px, py] = fold === 'side' ? [x, y] : [y + W, -x];
    return turned ? [W - px, -H - py] : [px, py];
  };
  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, pu: number, pv: number) => {
    const [lx, ly] = local(x, y);
    position.set([lx, ly, z], 3 * at);
    const [mx, my] = fold === 'side' ? [nx, ny] : [ny, -nx];
    normal.set(turned ? [-mx, -my, nz] : [mx, my, nz], 3 * at);
    uv.set([Math.min(1, Math.max(0, lx / W)), Math.min(1, Math.max(0, -ly / H))], 2 * at);
    paperMm.set([pu, pv], 2 * at);
    edgeMm[at] = Math.max(0, Math.min(x, Wc - x, -y, Hc + y));
    return at++;
  };
  const xy = (i: number, j: number): [number, number] => {
    const y = -Hc + (Hc * j) / NY;
    // the columns run from the lower x to the higher (the faces wind that way) and crowd towards the crease
    const crease = edgeX(y), k = i / NX;
    return [outerX > crease ? crease + (outerX - crease) * k * k : outerX + (crease - outerX) * (1 - (1 - k) * (1 - k)), y];
  };
  for (const [z, nz, list] of [[h1, 1, front], [h0, -1, back]] as const) {
    const base = at;
    for (let j = 0; j <= NY; j++)
      for (let i = 0; i <= NX; i++) {
        const [x, y] = xy(i, j);
        // the card's grain runs along its long side
        if (Hc >= Wc) put(x, y, z, 0, 0, nz, y, -x);
        else put(x, y, z, 0, 0, nz, x, y);
      }
    const k = (i: number, j: number) => base + j * (NX + 1) + i;
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const q = [k(i, j), k(i + 1, j), k(i + 1, j + 1), k(i, j), k(i + 1, j + 1), k(i, j + 1)];
        list.push(...(nz > 0 ? q : [q[0], q[2], q[1], q[3], q[5], q[4]]));
      }
  }
  // walls, counter-clockwise round the face
  const loop: [number, number][] = [];
  for (let i = 0; i < NX; i++) loop.push(xy(i, 0));
  for (let j = 0; j < NY; j++) loop.push(xy(NX, j));
  for (let i = NX; i > 0; i--) loop.push(xy(i, NY));
  for (let j = NY; j > 0; j--) loop.push(xy(0, j));
  let run = 0;
  loop.forEach(([x, y], k) => {
    const [x1, y1] = loop[(k + 1) % loop.length];
    const len = Math.hypot(x1 - x, y1 - y) || 1e-6;
    const nx = (y1 - y) / len, ny = -(x1 - x) / len;
    const a = put(x, y, h1, nx, ny, 0, run, 0), c = put(x, y, h0, nx, ny, 0, run, h1 - h0);
    const d = put(x1, y1, h0, nx, ny, 0, run + len, h1 - h0), e = put(x1, y1, h1, nx, ny, 0, run + len, 0);
    wall.push(a, c, d, a, d, e);
    run += len;
  });
  const index = new Uint32Array([...front, ...back, ...wall]);
  return {
    position: position.subarray(0, 3 * at), normal: normal.subarray(0, 3 * at), uv: uv.subarray(0, 2 * at), paperMm: paperMm.subarray(0, 2 * at), edgeMm: edgeMm.subarray(0, at), index,
    groups: [{ part: 'front', start: 0, count: front.length }, { part: 'back', start: front.length, count: back.length }, { part: 'wall', start: front.length + back.length, count: wall.length }],
  };
}

/** The tallest thing on a page within `mm` of a distance from the spine. */
function heights(b: Book, page: PageId): Float32Array {
  const { Wc } = bookSize(b);
  const out = new Float32Array(Math.ceil(Wc) + 2);
  const s = b.pages[page];
  for (const mesh of [...s.sheets.slice(1).map((x) => x.mesh), ...s.solids.map((x) => x.mesh)]) {
    const p = mesh.position;
    for (let i = 0; i < p.length; i += 3) {
      const x = b.fold === 'side' ? p[i] : -p[i + 1];
      // inside left has the spine at its far side
      const a = Math.round(page === 'inside-left' ? Wc - x : x);
      if (a < 0 || a >= out.length) continue;
      const h = p[i + 2] - b.t - b.bow(p[i], p[i + 1]);
      if (h > out[a]) out[a] = h;
    }
  }
  return out;
}

/** The smallest angle the card closes to: what is glued inside keeps it open, and the crease springs back a little. */
export function restAngle(b: Book, springRad: number): number {
  const l = heights(b, 'inside-left'), r = heights(b, 'inside-right');
  let lift = 0;
  for (let a = 6; a < l.length; a++) {
    const rr = Math.max(r[a] ?? 0, r[a - 3] ?? 0, r[a + 3] ?? 0);
    const g = l[a] + rr;
    if (g > 0.15) lift = Math.max(lift, Math.atan(g / a));
  }
  return Math.min(0.2, lift + springRad);
}

/** The leaves in the order of the first four sheets. */
const LEAF_ORDER: PageId[] = ['inside-right', 'back', 'inside-left', 'front'];
const LEAF_OF: Record<PageId, string> = { 'inside-right': 'card', back: 'card-back', 'inside-left': 'card-inside-left', front: 'card-front' };

const restOf = new WeakMap<Float32Array, { rest: string; mesh: unknown; version: string }>();

const slabs = new WeakMap<Book, { id: string; page: PageId; mesh: Mesh3D }[]>();
function panels(b: Book): { id: string; page: PageId; mesh: Mesh3D }[] {
  let made = slabs.get(b);
  if (made) return made;
  const { t, crease } = b;
  const { Wc, Hc } = bookSize(b);
  // the crease in sheet terms: x from the spine, at height y
  const xc = (y: number) => crease.off + Math.tan(crease.skew) * (y + Hc / 2);
  made = [
    { id: 'card', page: 'inside-right' as PageId, mesh: slab(b, 'inside-right', -t / 2, 0, xc, Wc) },
    // (the back's own page runs the other way across: from the spine out to the side it is read from)
    { id: 'card-back', page: 'back' as PageId, mesh: slab(b, 'back', -t / 2, 0, (y) => Wc - xc(y), 0) },
    { id: 'card-inside-left', page: 'inside-left' as PageId, mesh: slab(b, 'inside-left', -t / 2, 0, (y) => Wc + xc(y), 0) },
    // (the front's own height runs outwards: from half the board out to its face)
    { id: 'card-front', page: 'front' as PageId, mesh: slab(b, 'front', -t / 2, 0, (y) => -xc(y), Wc) },
  ];
  slabs.set(b, made);
  return made;
}

export interface Posed {
  scene: Scene3D;
  /** The card's own bounds in the world, mm (for the eye to aim at). */
  min: V3;
  max: V3;
  /** The swinging panel's free edge, world, from one end to the other. */
  edge: V3[];
}

/** How far the standing card is turned about the vertical through `pivot`, radians. */
export interface Turn {
  angle: number;
  pivot: [number, number];
}

const EDGE_POINTS = 9;
/** A face of the sheet: columns across, rows along the fold. */
const NX = 44, NY = 16;
/** The vertex in the middle of a face (its front is made first). */
export const FACE_MID = (NY / 2) * (NX + 1) + NX / 2;
/** The first sheets of a posed card: the four faces of the folded sheet. */
export const LEAVES = 4;

/** The swinging panel's free edge, world, from one end to the other (lying: standing also lifts it, see poseBook). */
export function freeEdge(b: Book, pose: Pose): V3[] {
  const { Hc } = bookSize(b);
  const move = swing(b, pose), after = carry(b, pose);
  const n: V3 = [0, 0, 0];
  return Array.from({ length: EDGE_POINTS }, (_, i) => {
    const p: V3 = [0, 0, 0];
    move(0, -Hc + (Hc * i) / (EDGE_POINTS - 1), -b.t / 2, 0, 0, 1, p, n);
    after(p, n);
    world(b, p, n);
    return p;
  });
}

/**
 * The free edge where `poseBook` puts it, standing too (rested on the table, turned to the lamp), without building the
 * card: what a hand on the edge is matched against. The card's lowest point is at one of its sides' ends.
 */
export function edgeIn(b: Book, pose: Pose, turn?: Turn): V3[] {
  const edge = freeEdge(b, pose);
  if (pose.stand <= 0 && pose.flip <= 0) return edge;
  const { Wc, Hc } = bookSize(b);
  const after = carry(b, pose);
  const n: V3 = [0, 0, 1];
  let low = Math.min(...edge.map((p) => p[2]));
  // the spine and the resting side
  for (const x of [Wc, 2 * Wc])
    for (const y of [-Hc, 0]) {
      const p: V3 = [x, y, 0];
      after(p, n);
      world(b, p, n);
      low = Math.min(low, p[2]);
    }
  for (const p of edge) {
    p[2] -= low;
    if (turn) spin(p, 0, 1, turn.pivot[0], turn.pivot[1], turn.angle * pose.stand);
  }
  return edge;
}

/** The whole card at one pose. `key` names the pose (meshes are rebuilt when it changes). */
export function poseBook(b: Book, pose: Pose, key: string, turn?: Turn): Posed {
  const { W, H, t, fold } = b;
  const move = swing(b, pose);
  const after = carry(b, pose);
  const posed = (page: PageId): Map3 => {
    const f = placer(b, page, move, pose);
    return (x, y, z, nx, ny, nz, p, n) => {
      f(x, y, z, nx, ny, nz, p, n);
      after(p, n);
      world(b, p, n);
    };
  };
  const sheets: Sheet3D[] = [];
  const solids: Solid3D[] = [];
  const edge = freeEdge(b, pose);
  // The resting leaves (inside right, the back under it) do not move while the other swings; only their valley deepens. So
  // they are used again while the angle stays within a step: the same mesh and meshVersion, so nothing is made or sent anew.
  const rest = `${Math.round((pose.theta / Math.PI) * 24)}|${pose.stand}|${pose.flip}|${pose.stand ? pose.theta : ''}`;
  const keep = <M extends { position: Float32Array; normal: Float32Array }>(page: PageId, src: M, lift: (x: number, y: number, z: number) => number): { mesh: M; meshVersion: string } => {
    if (page !== 'inside-right' && page !== 'back') return { mesh: mapped(src, lift, posed(page), page), meshVersion: key };
    let had = restOf.get(src.position);
    if (!had || had.rest !== rest) restOf.set(src.position, (had = { rest, mesh: mapped(src, lift, posed(page), page), version: key }));
    return { mesh: had.mesh as M, meshVersion: had.version };
  };
  for (const s of panels(b)) {
    const src = b.pages[s.page].sheets[0];
    sheets.push({ ...src, id: s.id, ...keep(s.page, s.mesh, (_x, _y, z) => z), materialVersion: `${src.materialVersion}|${s.id}`, material: { ...src.material, thicknessMm: t } });
  }
  // Page by page. "Draw it after this many sheets" (foam pads, ink) counts the sheets of the page it came from: each
  // page's count is moved to where its sheets stand in the one list.
  const inks: Scene3D['inks'] = [];
  for (const page of ['inside-right', 'inside-left', 'front', 'back'] as PageId[]) {
    const s = b.pages[page];
    const before = sheets.length;
    const after = (n: number) => (n <= 1 ? LEAVES : before + n - 1);
    const lift = (x: number, y: number, z: number) => z - t - b.bow(x, y);
    for (const sheet of s.sheets.slice(1)) sheets.push({ ...sheet, ...keep(page, sheet.mesh, lift) });
    for (const solid of s.solids) solids.push({ ...solid, ...keep(page, solid.mesh, lift), above: solid.above === undefined ? undefined : after(solid.above) });
    // drawing and handwriting: on this page's own leaf
    for (const q of s.inks ?? []) inks.push({ ...q, sheet: q.sheet === 'card' ? LEAF_OF[page] : q.sheet, above: after(q.above) });
  }

  // standing or turned over, the card rests on the table; then it may be turned to the lamp
  let low = Infinity;
  for (let i = 0; i < LEAVES; i++) {
    const p = sheets[i].mesh.position;
    for (let k = 2; k < p.length; k += 3) low = Math.min(low, p[k]);
  }
  const raise = pose.stand > 0 || pose.flip > 0 ? -low : 0;
  const angle = turn ? turn.angle * pose.stand : 0;
  const shift: Map3 = (x, y, z, nx, ny, nz, p, n) => {
    p[0] = x; p[1] = y; p[2] = z + raise;
    n[0] = nx; n[1] = ny; n[2] = nz;
    if (angle && turn) {
      spin(p, 0, 1, turn.pivot[0], turn.pivot[1], angle);
      spin(n, 0, 1, 0, 0, angle);
    }
  };
  if (raise || angle) {
    // (which page it is on stays as it was noted the first time)
    for (const s of [...sheets, ...solids]) { s.mesh = turned(s.mesh, shift); s.meshVersion = key; }
    const n: V3 = [0, 0, 0];
    for (const p of edge) shift(p[0], p[1], p[2], 0, 0, 1, p, n);
  }

  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < LEAVES; i++) {
    const p = sheets[i].mesh.position;
    for (let k = 0; k < p.length; k++) {
      const a = k % 3;
      if (p[k] < min[a]) min[a] = p[k];
      if (p[k] > max[a]) max[a] = p[k];
    }
  }
  let topMm = t;
  for (const m of [...sheets, ...solids]) {
    const p = m.mesh.position;
    for (let k = 2; k < p.length; k += 3) if (p[k] > topMm) topMm = p[k];
  }

  // how each page lies in the world, at its middle
  const leaves = LEAF_ORDER.map((page): Leaf3D => {
    const place = posed(page);
    const p: V3 = [0, 0, 0];
    const toLeaf = [0, 1, 2].flatMap((axis) => {
      const n: V3 = [0, 0, 0];
      place(W / 2, -H / 2, 0, +(axis === 0), +(axis === 1), +(axis === 2), p, n);
      if (angle) spin(n, 0, 1, 0, 0, angle);
      return n;
    });
    return { key: b.pages[page].version, widthMm: W, heightMm: H, topMm: Math.max(0, b.pages[page].topMm - t), toLeaf };
  });
  const base = b.pages['inside-right'];
  const widthMm = fold === 'side' ? 2 * W : W, heightMm = fold === 'side' ? H : 2 * H;
  const scene: Scene3D = {
    ...base,
    version: `${base.version}|${key}`,
    widthMm,
    heightMm,
    topMm,
    sheets,
    solids,
    inks,
    leaves,
    // the lamps stood round one page: now round the open card
    lights: base.lights.map((l) => (l.position ? { ...l, position: [l.position[0] + (widthMm - W) / 2, l.position[1] - (heightMm - H) / 2, l.position[2]] } : l)),
    camera: { position: base.camera.position, target: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2] },
  };
  return { scene, min, max, edge };
}
