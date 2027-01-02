/**
 * A card that folds, in a final picture: standing, lying open, or shut. How it is folded is not decided here: the book of the 3D paper mode
 * says where every spot of every page is (ui/pages/card3d/book.ts, folded.ts), with the same crease, the same bend of the board, the same
 * spring.
 *
 * WAY OF WORKING. Each page is made as a card of its own, lying flat, with all that a photo knows about edges, beads of glue, wool and
 * tape: those all count on "up" being z. Only then its bodies are bent to where the book has them. So nothing had to learn to stand.
 *
 * ONE SHEET. A panel is one board with a page on either side (panel() below): two faces and one cut edge, no seam inside. Light that goes
 * through it passes both pages.
 *
 * AXES. The book has y up, the tracer y down: the change is made in stand() and nowhere else.
 */
import type { Beside } from '../../three/scene3d/photo';
import { straightEdge } from '../../crumple/record';
import { fbm2D } from '../../geometry/noise';
import { PAGE_IDS, type PageId } from '../../model/pages';
import type { Project } from '../../model/types';
import type { LightInfo, RenderInput } from '../../render/contracts';
import { panelSheet } from '../../sheet/card';
import type { SheetAtRest } from '../../sheet/sheet';
import { SceneBuilder, type Mesh3D, type Scene3D, type Sheet3D, type SheetTear } from '../../three/scene3d';
import { PEELS_ID } from '../../three/scene3d/build';
import { GAP_MM } from '../../three/scene3d/heightfield';
import type { Folds } from '../../three/scene3d/photo';
import { alongFold, asDrawn, behind, bookSize, CLOSE_MM, DENT_MM, dentSlope, ease, GIVES, heldAt, leafPanel, middleOf, runOut, liftOf, onPage, panelSpan, placedPages, putDown, slopeAt, type Book, type Move, type Map3, type V3 } from '../../ui/pages/card3d/book';
import { bookFrom, nominalTarget, opened, pageSize, reachOf } from '../../ui/pages/card3d/folded';
import { pageDents } from '../../ui/pages/card3d/dents';
import { ACROSS, beforeCrease, bendsAt, onTable, overFold } from '../../ui/pages/card3d/overFold';
import { foldShape } from '../../ui/pages/foldLine';
import { hashSeed } from '../../util/random';
import type { RtMaterial, RtMesh, RtScene, RtTexture } from '../scene';
import type { CardShot } from '../photo/camera';
import { glow, ROOM_SHARE, type Placed } from '../photo/light';
import { tearBand } from './bare';
import { moreOpened } from './creases';
import { curlOf, gluedOn, type Fire } from '../../three/scene3d/burntSheet';
import { footingOf, standsFirm } from './footing';
import { foldCreases, foldMark, onPaper, onPicture, staysOpen, wornAt } from './foldMark';
import { LIFE } from './life';
import { CREST_AT, CREST_WIDE, crestDim, crushedAt, FOLD_ROUND_MM } from './rims';
import { tearOf } from './tear';

export type { CardShot };

export type Pages<T> = Record<PageId, T>;
const pagesOf = <T>(f: (page: PageId) => T): Pages<T> => Object.fromEntries(PAGE_IDS.map((p) => [p, f(p)])) as Pages<T>;

// ------------------------------------------------------------------ the sheets
/** Lattice of a panel, mm: over the round of the fold, where the fold ends, and out on the panel; along the fold. A crumpled card needs more, and so do the marks along the inside of a fold. */
const ROUND_STEP = 0.05, ROUND_TO = 1.2, OUT_STEP = 2.5, ALONG = 3, CREASED = 0.6, MARKED = 0.09, CRUSHED = 0.4;
/** The two halves reach this far past the crease, into each other: with a hair of a gap light came through, a dotted line. */
const PAST = 0.02;

function columns(width: number, most: number): number[] {
  const out: number[] = [];
  let s = 0, step = ROUND_STEP;
  while (s < width - 0.5 * step) {
    out.push(s);
    if (s >= ROUND_TO) step = Math.min(most, step * 1.25);
    s += step;
  }
  out.push(width);
  return out;
}

/**
 * The page's side of its panel, in the coordinates of the page as it lies flat: its face, and, for the two pages that carry it, the cut
 * edge down to the page on the other side. It ends at the crease, where the other panel goes on.
 */
export function panel(b: Book, page: PageId, seed = 0): Mesh3D {
  const cut = (b.rims || b.burnt?.[page] || b.dents?.[page]) && cutPanel(b, page, seed);
  if (cut) return cut;
  const { Hc, Wc } = bookSize(b), { t, W, H } = b, { edgeX, outerX } = panelSpan(b, page), local = onPage(b, page), lift = liftOf(b, page);
  const creased = !!b.crumple && !b.crumple.gentle, ground = b.crumple?.ground[page] ?? (() => 0);
  const cols = columns(Wc, creased ? CREASED : OUT_STEP).map((c, i) => (i ? c : -PAST)), NY = Math.ceil(Hc / (b.mark && page.startsWith('inside') ? MARKED : creased ? CREASED : b.crush && page === 'front' ? CRUSHED : ALONG));
  const nx = cols.length, walls = page === 'front' || page === 'inside-right' ? 2 * (nx - 1) + NY : 0, count = nx * (NY + 1) + 4 * walls;
  const position = new Float32Array(3 * count), normal = new Float32Array(3 * count), uv = new Float32Array(2 * count);
  let at = 0;
  const put = (x: number, y: number, over: number, n: V3): void => {
    position.set([x, y, t + over + ground(x, y)], 3 * at);
    normal.set(n, 3 * at);
    const [px, py] = creased ? [x, y] : onPicture(b, page, x, y);
    uv.set([Math.min(1, Math.max(0, px / W)), Math.min(1, Math.max(0, -py / H))], 2 * at++);
  };
  const spot = (i: number, j: number): [number, number] => {
    const y = -Hc + (Hc * j) / NY, e = edgeX(y);
    return local(e + ((outerX - e) * cols[i]) / Wc, y);
  };
  for (let j = 0; j <= NY; j++) for (let i = 0; i < nx; i++) {
    const [x, y] = spot(i, j);
    // (a gentle bend is added when the page is bent, to everything alike)
    const [sx, sy] = creased ? slopeAt(lift.now!, x, y) : [0, 0], l = Math.hypot(sx, sy, 1);
    put(x, y, 0, [-sx / l, -sy / l, 1 / l]);
  }
  const wall: number[] = [], front: number[] = [];
  for (let j = 0; j < NY; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, c = a + nx;
    front.push(a, a + 1, c + 1, a, c + 1, c);
  }
  // (the tracer turns every triangle the way its normals look)
  if (walls) {
    const mid = local((edgeX(-Hc / 2) + outerX) / 2, -Hc / 2);
    const loop: [number, number][] = [];
    for (let i = 0; i < nx; i++) loop.push([i, 0]);
    for (let j = 1; j <= NY; j++) loop.push([nx - 1, j]);
    for (let i = nx - 2; i >= 0; i--) loop.push([i, NY]);
    for (let k = 0; k + 1 < loop.length; k++) {
      const p = spot(...loop[k]), q = spot(...loop[k + 1]), l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1e-6;
      let n: V3 = [(q[1] - p[1]) / l, -(q[0] - p[0]) / l, 0];
      if (n[0] * (p[0] - mid[0]) + n[1] * (p[1] - mid[1]) < 0) n = [-n[0], -n[1], 0];
      const a = at;
      put(...p, 0, n); put(...p, -t, n); put(...q, -t, n); put(...q, 0, n);
      wall.push(a, a + 1, a + 2, a, a + 2, a + 3);
    }
  }
  return {
    position, normal, uv, paperMm: uv, edgeMm: new Float32Array(0), index: Uint32Array.from(front.concat(wall)),
    groups: [{ part: 'front', start: 0, count: front.length }, { part: 'back', start: front.length, count: 0 }, { part: 'wall', start: front.length, count: wall.length }],
  };
}

/** The two lines of a torn edge on a panel, which was drawn along to where the crease is. `seen`: asked by the spot of the picture, not of the paper. */
export function panelTear(b: Book, page: PageId, seen = false): SheetTear | undefined {
  const lines = b.rims?.[page].tear;
  return lines && { mm: lines.mm, field: (ch, u, v) => lines.field(ch, ...asDrawn(b, page, ...(seen ? onPaper(b, page, u, v) : [u, v] as [number, number]), PAST)) };
}

/** The other side of the same paper. */
const OVER: Pages<PageId> = { front: 'inside-left', 'inside-left': 'front', 'inside-right': 'back', back: 'inside-right' };
/** So close to the fold paper that was not torn is whole, mm; and what is left of a sheet at its thinnest, as a share. */
const WHOLE = 1, LEAST = 0.04;
/**
 * How much of the board stands on this page's side of a spot, 1 = all of it. The two pages of a leaf are one torn sheet: where the band
 * lies on one, the other goes to the edge and sinks a little (tear.ts), and they never meet.
 */
function shareOf(b: Book, page: PageId, seed: number): ((x: number, y: number) => number) | null {
  const over = OVER[page];
  const one = panelTear(b, page), two = panelTear(b, over);
  if (!one || !two) return null;
  const side = (t: SheetTear, on: PageId) => {
    const { share } = tearOf(t.field, t.mm, seed);
    return (x: number, y: number): number => {
      const v = share(x, y);
      if (v === 1) return 1;
      const near = runOut(b, on, x, y, b.crease);
      return near < WHOLE && tearBand(t, x, y).gap < 0.05 ? 1 : v;
    };
  };
  const here = side(one, page), there = side(two, over);
  return (x, y) => {
    const v = here(x, y);
    return v < 0.5 ? Math.max(v, 1 + LEAST - there(...behind(b, page, x, y))) : v;
  };
}

/** The same for a card with a shape, or a page that fire went through: its page's outline, all round but for the fold, and its holes. */
function cutPanel(b: Book, page: PageId, seed: number): Mesh3D | null {
  const { t, W, H } = b, lift = liftOf(b, page), creased = !!b.crumple && !b.crumple.gentle, ground = b.crumple?.ground[page] ?? (() => 0);
  const drawn = b.rims?.[page].tear, torn = drawn && tearOf(drawn.field, drawn.mm, seed), dent = b.dents?.[page];
  const fine = torn && dent ? { mm: Math.min(torn.fineMm, DENT_MM), at: (x: number, y: number) => torn.fine(x, y) || dent.near(x, y) } : torn ? { mm: torn.fineMm, at: torn.fine } : dent && { mm: DENT_MM, at: dent.near };
  const m = leafPanel(b, page, { first: ROUND_STEP, round: ROUND_TO, grow: 0.25, most: b.mark && page.startsWith('inside') ? 0.5 * CREASED : creased ? CREASED : OUT_STEP }, PAST, fine);
  if (!m) return null;
  const share = torn ? shareOf(b, page, seed) : null, under = share && shareOf(b, OVER[page], seed), E = 0.05;
  const walls = page === 'front' || page === 'inside-right' ? m.walls : new Uint32Array(0), n = m.xy.length / 2, count = n + 2 * walls.length;
  const position = new Float32Array(3 * count), normal = new Float32Array(3 * count), uv = new Float32Array(2 * count), index = new Uint32Array(m.index.length + 3 * walls.length);
  let at = 0;
  const put = (i: number, over: number, nx: number, ny: number, nz: number): void => {
    const x = m.xy[2 * i], y = m.xy[2 * i + 1];
    position.set([x, y, t + over + ground(x, y)], 3 * at);
    normal.set([nx, ny, nz], 3 * at);
    const [px, py] = creased ? [x, y] : onPicture(b, page, x, y);
    uv.set([Math.min(1, Math.max(0, px / W)), Math.min(1, Math.max(0, -py / H))], 2 * at++);
  };
  for (let i = 0; i < n; i++) {
    const x = m.xy[2 * i], y = m.xy[2 * i + 1];
    let [sx, sy] = creased ? slopeAt(lift.now!, x, y) : [0, 0], down = 0;
    if (share) {
      down = t * (share(x, y) - 1);
      sx += (t * (share(x + E, y) - share(x - E, y))) / (2 * E);
      sy += (t * (share(x, y + E) - share(x, y - E))) / (2 * E);
    }
    const l = Math.hypot(sx, sy, 1);
    put(i, down, -sx / l, -sy / l, 1 / l);
  }
  index.set(m.index);
  // (a torn board is as thick at its edge as both its pages have left it)
  const top = (i: number): number => (share ? t * (share(m.xy[2 * i], m.xy[2 * i + 1]) - 1) : 0);
  const low = (i: number): number => (under ? -t * under(...behind(b, page, m.xy[2 * i], m.xy[2 * i + 1])) : -t);
  for (let k = 0, w = m.index.length; k < walls.length; k += 2, w += 6) {
    // (the paper lies on the left of a wall)
    const i = walls[k], j = walls[k + 1], dx = m.xy[2 * j] - m.xy[2 * i], dy = m.xy[2 * j + 1] - m.xy[2 * i + 1], l = Math.hypot(dx, dy) || 1e-6, a = at;
    put(i, top(i), dy / l, -dx / l, 0); put(i, low(i), dy / l, -dx / l, 0); put(j, low(j), dy / l, -dx / l, 0); put(j, top(j), dy / l, -dx / l, 0);
    index.set([a, a + 1, a + 2, a, a + 2, a + 3], w);
  }
  return {
    position, normal, uv, paperMm: uv, edgeMm: new Float32Array(0), index,
    groups: [{ part: 'front', start: 0, count: m.index.length }, { part: 'back', start: m.index.length, count: 0 }, { part: 'wall', start: m.index.length, count: 3 * walls.length }],
  };
}

/** How far the fire was from a spot of a panel that was drawn along to the crease: asked of the page as it was drawn. */
export const fireOn = (b: Book, page: PageId, fire: Fire): Fire => (b.rims || b.burnt?.[page] ? (x, y) => fire(...asDrawn(b, page, x, y, PAST)) : fire);

/**
 * The page's marks (burnt, spilt, torn off) on a panel with an outline of its own: the very face of that panel, a hair above it, so that they end where
 * the paper does. Near the fold it was drawn along to the crease, up to about 2 mm: each spot shows what was painted where it lay before.
 */
export function marksOn(b: Book, page: PageId, film: Sheet3D, face: Mesh3D): Sheet3D {
  const rect = film.material.decal?.rect;
  if (!rect || (!b.rims && !b.burnt?.[page])) return film;
  const { start, count } = face.groups[0], position = face.position.slice(), uv = new Float32Array((position.length / 3) * 2);
  for (let i = 0; i < uv.length / 2; i++) {
    const [x, y] = asDrawn(b, page, position[3 * i], position[3 * i + 1], PAST);
    position[3 * i + 2] += GAP_MM;
    uv[2 * i] = (x - rect[0]) / (rect[2] - rect[0]);
    uv[2 * i + 1] = (-y - rect[1]) / (rect[3] - rect[1]);
  }
  const index = face.index.slice(start, start + count);
  return { ...film, material: { ...film.material, drawnAt: (x, y) => asDrawn(b, page, x, y, PAST) }, mesh: { ...face, position, uv, index, groups: [{ part: 'front', start: 0, count }, { part: 'back', start: count, count: 0 }, { part: 'wall', start: count, count: 0 }] } };
}

export interface FoldedCard {
  book: Book;
  scenes: Pages<Scene3D>;
  inputs: Pages<RenderInput>;
}

/** How a panel lies: its own long bend, and the slow flat faces of a sheet that went through hands (life.ts kept). */
function* panelOf(p: Project): Generator<void, SheetAtRest | null> {
  const s = panelSheet(p), mm = 25.4 / p.canvas.dpi, slow = s && (yield* LIFE.kept(p, p.canvas.widthPx * mm, p.canvas.heightPx * mm))?.slow;
  return slow ? { ...s, height: (x, y) => s.height(x, y) + slow(x, -y) } : s;
}

/** The four pages of a folding card as flat scenes, their card replaced by the panels of the one sheet, in small parts. */
export function* foldedCard(project: Project, given: Pages<RenderInput>, light: LightInfo, beside?: Beside): Generator<void, FoldedCard> {
  const inputs = pagesOf((page) => ({ ...given[page], project: straightEdge(given[page].project) })), scenes = {} as Pages<Scene3D>;
  const heights = new Map<Project, Folds | null>();
  const size = pageSize(inputs.front.project), dents = pageDents(pagesOf((page) => inputs[page].project), project.opening!.fold, size.W, size.H);
  for (const page of PAGE_IDS) {
    const { project: p } = inputs[page];
    heights.set(p, yield* LIFE.folds(p));
    scenes[page] = yield* new SceneBuilder().buildSteps(inputs[page], { light, photo: LIFE, flat: true, dented: dents?.[page], beside });
  }
  const book: Book = { ...bookFrom(pagesOf((page) => inputs[page].project), project.opening!.fold, scenes, yield* panelOf(inputs.front.project), (p) => heights.get(p) ?? null, RUN_MM), fine: true }, shape = foldShape(inputs.front.project);
  book.mark = foldMark(shape, book.fold, bookSize(book).Hc, book.t, !!project.softFold);
  // (a crumpled fold has its own shape)
  if (project.rimmedAs && (!book.crumple || book.crumple.gentle)) book.crush = { round: FOLD_ROUND_MM, at: (along, s) => crushedAt(along, s, shape.seed, 0.35 + 0.65 * shape.wear) };
  for (const page of PAGE_IDS) {
    yield;
    const [card, ...rest] = scenes[page].sheets;
    const tear = panelTear(book, page, !book.crumple || !!book.crumple.gentle);
    const mesh = panel(book, page, hashSeed(project.id, 'card', 'tear')), { charred, burntEdge } = card.material, fire = charred && { charred: fireOn(book, page, charred), ...(burntEdge ? { burntEdge: fireOn(book, page, burntEdge) } : {}) };
    scenes[page] = { ...scenes[page], sheets: [{ ...card, tear, material: { ...card.material, ...(tear ? {} : { tornBandMm: 0 }), ...fire }, mesh, ...(page.startsWith('inside') ? { creases: foldCreases(book, page, shape, moreOpened(card.material.faceColor)) } : {}) }, ...rest.map((s) => (s.id === PEELS_ID ? marksOn(book, page, s, mesh) : s))] };
  }
  // (one board, one bend: what comes up on one page goes down on the other)
  for (const [page, over] of [['front', 'inside-left'], ['inside-right', 'back']] as const) {
    const [card, two] = [scenes[page].sheets[0], scenes[over].sheets[0]], fire = card.material.charred;
    if (!fire) continue;
    const curl = curlOf(fire, book.W, book.H, [...gluedOn(scenes[page]), ...gluedOn(scenes[over], (x, y) => behind(book, over, x, y))], false, `${scenes[page].version} ${scenes[over].version}`);
    card.material.curl = curl;
    two.material.curl = curl && { key: `under ${curl.key}`, at: (x, y) => -curl.at(...behind(book, over, x, y)) };
  }
  book.pages = scenes;
  return { book, scenes, inputs };
}

// ------------------------------------------------------------------ the fold of a crumpled card
/** The creases come so close to the fold, and it gives way to them (GIVES), as on screen for a card with Project.creasedAs. */
const RUN_MM = CLOSE_MM;

/**
 * The card was folded first and crumpled later, so its fold is no longer straight: it goes where the creases that cross it push it. Along the
 * fold both panels are moved by one and the same way, D: there each of the two lies as high as its own creases want it, as nearly as both can
 * have their way. Off the fold a panel goes over from D to its own height. Null: a smooth card, whose fold stays as it was scored.
 */
function pushed(b: Book, theta: number, placed: (page: PageId) => Map3): ((page: PageId, x: number, y: number) => V3 | null) | null {
  const { crumple } = b;
  if (!crumple || crumple.gentle) return null;
  const { Hc } = bookSize(b), STEP = 0.5, count = Math.ceil(Hc / STEP) + 1, D: V3[] = [], p: V3 = [0, 0, 0], a: V3 = [0, 0, 0], c: V3 = [0, 0, 0];
  placed('front')(b.W / 2, -b.H / 2, 0, 0, 0, 1, p, a);
  placed('back')(b.W / 2, -b.H / 2, 0, 0, 0, 1, p, c);
  const dot = a[0] * c[0] + a[1] * c[1] + a[2] * c[2], EASY = 1.12, det = EASY * EASY - dot * dot, swung = (crumple.top * theta) / Math.PI;
  const one = panelSpan(b, 'front').edgeX, two = panelSpan(b, 'inside-right').edgeX, there = onPage(b, 'front'), other = onPage(b, 'inside-right');
  for (let i = 0; i < count; i++) {
    const y = -Math.min(Hc, i * STEP), u = crumple.ground.front(...there(one(y), y)) - swung, v = -crumple.ground['inside-right'](...other(two(y), y));
    const s = (GIVES * (EASY * u - dot * v)) / det, t = (GIVES * (EASY * v - dot * u)) / det;
    D.push([s * a[0] + t * c[0], s * a[1] + t * c[1], s * a[2] + t * c[2]]);
  }
  return (page, x, y) => {
    const w = 1 - ease(runOut(b, page, x, y, b.crease) / RUN_MM);
    if (w <= 0) return null;
    const at = Math.min(count - 1.001, Math.max(0, -alongFold(b, page, x, y) / STEP)), i = Math.floor(at), k = at - i;
    return [0, 1, 2].map((q) => w * (D[i][q] + (D[i + 1][q] - D[i][q]) * k)) as V3;
  };
}

// ------------------------------------------------------------------ how it stands
/** The table lies this much under z = 0 (photo/table.ts GAP_MM); the lowest spot of the card touches it. */
const TABLE_Z = -0.049;
/** No hand puts a card down twice at the same angle: so much more or less open, radians. */
const LOOSE = 0.09;
/**
 * The front is turned so far from the lamp: nearly square to it, as one holds a card one is proud of to the window, and the back page is left
 * in half shade (0.95 lit the back more than the front; -0.45 leaves the back in the dark). The camera stands so far beside the front, on the
 * side where the back page shows.
 */
const FROM_LAMP = 0.35, BESIDE = -0.4;
/** The wall of a pop-up is turned further: its pieces throw their shadows beside themselves, where one sees them. */
const WALL_FROM_LAMP = 0.75;

/**
 * No sheet was cut dead straight, and none stands on all of its edge: it touches the table at the fold and near its outer corner, and between them
 * there is a slit one looks through into the dark under the card. Without it a card seems to float. So high it is at its middle, mm: least, most;
 * and so far above the table nothing of the page is moved by it any more.
 */
const SLIT = [0.35, 0.95] as const, SLIT_FADES = 12;

const run = (m: Move, v: V3, p: V3, shift: boolean): void => {
  for (let i = 0; i < 3; i++) p[i] = m[i][0] * v[0] + m[i][1] * v[1] + m[i][2] * v[2] + (shift ? m[3][i] : 0);
};
const unit = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export { putDown };
export interface Stood {
  shot: CardShot;
  /** Room it takes on the table, mm (its corner is at 0, 0), and its highest point. */
  w: number;
  h: number;
  top: number;
  /** Its outline in the world: what a picture of it has to hold. */
  points: V3[];
  /** Middle of the front, and where a camera stands to see it, degrees round (absent: the card lies). */
  face: V3;
  /** The middle of each page and where it looks: front, back, and the two insides. */
  seen: [V3, V3][];
  yaw?: number;
  /** A spot of a page as it lies flat (canvas axes) to where it is now. */
  place: Pages<Map3>;
  /** ... of a piece that lies over the fold and leaves its page so many mm before it (Book.bridges). */
  over?: (page: PageId, bridge: number) => Map3;
}

/**
 * Nobody leaves a card standing on a knife's edge. A foot that was cut with a wobble touches with bits of itself only; where these are too close to
 * one line it is pressed down: what is within PRESSED mm of the table comes so much nearer to it (a share), and that is gone PRESS_FADES mm up.
 */
const PRESSED = 1.2, PRESS = 0.55, PRESS_FADES = 12;
const pressed = (z: number): number => (z <= 0 || z >= PRESS_FADES ? 0 : PRESS * Math.min(z, PRESSED) * (1 - ease(Math.max(0, z - PRESSED) / (PRESS_FADES - PRESSED))));
const needsPress = new WeakMap<FoldedCard, boolean>();

/** `lampAz`: where the main lamp stands, radians, canvas axes. */
export function stand(project: Project, card: FoldedCard, shot: CardShot, lampAz: number): Stood {
  const stood = (press: boolean): Stood => stoodAt(project, card, shot, lampAz, press);
  // (only a card with an outline of its own; the straight foot of any other gives way as a whole: legs.ts)
  if (!project.leggedAs || shot.pose !== 'standing' || !card.book.rests || !card.book.rims) return stood(false);
  const known = needsPress.get(card);
  if (known !== undefined) return stood(known);
  const at = stood(false), firm = standsFirm(footingOf(card.book, at.place));
  // (asked once, at the opening it is first seen with)
  needsPress.set(card, !firm);
  return firm ? at : stood(true);
}

function stoodAt(project: Project, card: FoldedCard, shot: CardShot, lampAz: number, press: boolean): Stood {
  const { book: b } = card, { W, H, fold } = b, { Wc, Hc } = bookSize(b), up = shot.pose === 'standing';
  const loose = up && shot.angle === undefined ? LOOSE * (2 * (hashSeed(project.id, 'put down') / 4294967296) - 1) : 0;
  const wide = shot.pose === 'open' && shot.angle === undefined && !shot.popup ? staysOpen(foldShape(project), b.t) : 0;
  const theta = opened(reachOf(project, b), (shot.angle ?? nominalTarget(shot.pose, fold)) + loose - wide);
  const placed = placedPages(b, { theta, lag: 0, stand: up ? 1 : 0, flip: 0 });
  const push = pushed(b, theta, placed), NONE: V3 = [0, 0, 0], OFF: V3 = [0, 0, 0], DIR: V3 = [0, 0, 0];
  const raw = pagesOf((page): Map3 => {
    const f = placed(page), lift = liftOf(b, page), { now, gentle } = lift;
    const { dent } = lift;
    return (x, y, z, nx, ny, nz, p, n) => {
      const h = lift(x, y, z);
      if (dent) {
        const [sx, sy] = dentSlope(dent, x, y), l = Math.hypot(nx, ny, nz) || 1;
        nx -= sx * nz; ny -= sy * nz;
        const k = l / (Math.hypot(nx, ny, nz) || 1);
        nx *= k; ny *= k; nz *= k;
      }
      if (now && gentle) {
        const [sx, sy] = slopeAt(now, x, y);
        f(x, y, h, nx - sx * nz, ny - sy * nz, nz, p, n);
        const l = 1 / (Math.hypot(n[0], n[1], n[2]) || 1);
        n[0] *= l; n[1] *= l; n[2] *= l;
      } else if (now) {
        const [, dx, dy] = now(x, y);
        f(x + dx, y + dy, h, nx, ny, nz, p, n);
        const g = push?.(page, x, y);
        if (!g) return;
        for (let i = 0; i < 3; i++) p[i] += g[i];
        // the surface leans with it: what the push grows by along the page is taken off the normal
        const m: V3 = [n[0], n[1], n[2]], E = 0.4;
        for (const [ex, ey] of [[1, 0], [0, 1]] as const) {
          const u = push!(page, x - E * ex, y - E * ey) ?? NONE, v = push!(page, x + E * ex, y + E * ey) ?? NONE;
          const grow = ((v[0] - u[0]) * m[0] + (v[1] - u[1]) * m[1] + (v[2] - u[2]) * m[2]) / (2 * E);
          f(x + dx, y + dy, h, ex, ey, 0, OFF, DIR);
          for (let i = 0; i < 3; i++) n[i] -= grow * DIR[i];
        }
        const l = 1 / (Math.hypot(n[0], n[1], n[2]) || 1);
        n[0] *= l; n[1] *= l; n[2] *= l;
      } else f(x, y, h, nx, ny, nz, p, n);
    };
  });
  // the board itself, both sides of it, spot by spot
  const spots: V3[] = [], rim = new Set<number>(), n: V3 = [0, 0, 0], ground = (page: PageId, x: number, y: number): number => b.crumple?.ground[page](x, y) ?? 0;
  for (const page of PAGE_IDS) {
    const { edgeX, outerX } = panelSpan(b, page), local = onPage(b, page), cut = b.rims && leafPanel(b, page, { first: 0.4, round: 0, grow: 0.2, most: 4 });
    if (cut) {
      const first = spots.length;
      for (let i = 0; i < cut.xy.length; i += 2) {
        const x = cut.xy[i], y = cut.xy[i + 1], p: V3 = [0, 0, 0];
        raw[page](x, y, b.t + ground(page, x, y), 0, 0, 1, p, n);
        spots.push(p);
      }
      for (const i of cut.walls) rim.add(first + i);
      continue;
    }
    for (let j = 0; j <= 40; j++) for (let i = 0; i <= 24; i++) {
      const y = -Hc + (Hc * j) / 40, e = edgeX(y), [x, py] = local(e + (outerX - e) * (i / 24) ** 2, y), p: V3 = [0, 0, 0];
      raw[page](x, py, b.t + ground(page, x, py), 0, 0, 1, p, n);
      spots.push(p);
    }
  }
  const rest = putDown(spots), q: V3 = [0, 0, 0];
  // turned about the upright, so that the light falls over the front from the side
  let spin = 0, yaw: number | undefined;
  if (up || shot.popup) {
    // (a pop-up: its back wall, seen from before the floor)
    const to: PageId = up ? 'front' : 'inside-left', p: V3 = [0, 0, 0], m: V3 = [0, 0, 0], [mx, my] = middleOf(b, to);
    raw[to](mx, my, b.t + ground(to, mx, my), 0, 0, 1, p, m);
    run(rest, m, q, false);
    const want = (up ? FROM_LAMP : WALL_FROM_LAMP) - lampAz;
    spin = want - Math.atan2(q[1], q[0]);
    // (an eye at azimuth e, y up, is the camera's yaw e + 90 degrees)
    yaw = ((want + (up ? BESIDE : 0)) * 180) / Math.PI + 90;
  }
  const c = Math.cos(spin), s = Math.sin(spin);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, top = 0;
  const moved = spots.map((v): V3 => {
    run(rest, v, q, true);
    const p: V3 = [c * q[0] - s * q[1], -(s * q[0] + c * q[1]), q[2]];
    x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); top = Math.max(top, p[2]);
    return p;
  });
  // the slit under each half: by where a spot is over the table, so whatever is stuck there goes with it (a crumpled card has its own,
  // and a card with a shape or a torn edge stands on its tips, with gaps of its own between them: lifted there, it would hang in the air)
  const halves = up && !rim.size && (!b.crumple || b.crumple.gentle) ? (['front', 'back'] as const).map((page) => {
    // (a card with its fold on top stands on the edges across from it)
    const { edgeX, outerX } = panelSpan(b, page), local = onPage(b, page), ends: [number, number][] = b.fold === 'top' ? [[outerX, 0], [outerX, -Hc]] : [[edgeX(-Hc), -Hc], [outerX, -Hc]];
    const [from, to] = ends.map(([e, along]): V3 => {
      const [x, y] = local(e, along), p: V3 = [0, 0, 0], m: V3 = [0, 0, 0];
      raw[page](x, y, b.t, 0, 0, 1, p, m);
      run(rest, p, m, true);
      return m;
    });
    const long = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1, dice = (k: string): number => hashSeed(`${project.id} ${page}`, k) / 4294967296;
    return { from, long, way: [(to[0] - from[0]) / long, (to[1] - from[1]) / long], high: SLIT[0] + (SLIT[1] - SLIT[0]) * dice('slit'), at: 0.38 + 0.24 * dice('slit at') };
  }) : [];
  const slit = ([x, y, z]: V3): number => {
    if (z >= SLIT_FADES) return 0;
    let near = Infinity, u = 0, high = 0, at = 0.5;
    for (const h of halves) {
      const dx = x - h.from[0], dy = y - h.from[1], v = Math.min(1, Math.max(0, (dx * h.way[0] + dy * h.way[1]) / h.long)), off = Math.hypot(dx - v * h.long * h.way[0], dy - v * h.long * h.way[1]);
      if (off < near) [near, u, high, at] = [off, v, h.high, h.at];
    }
    if (u <= 0 || u >= 1) return 0;
    const v = u < at ? (0.5 * u) / at : 0.5 + (0.5 * (u - at)) / (1 - at);
    return high * Math.sin(Math.PI * v) ** 2 * (1 - ease(Math.max(0, z) / SLIT_FADES));
  };
  const put = (f: Map3): Map3 => {
    const a: V3 = [0, 0, 0], m: V3 = [0, 0, 0], r: V3 = [0, 0, 0];
    return (x, y, z, nx, ny, nz, p, o) => {
      f(x, -y, z, nx, -ny, nz, a, m);
      run(rest, a, r, true);
      p[0] = c * r[0] - s * r[1] - x0; p[1] = -(s * r[0] + c * r[1]) - y0; p[2] = r[2] + TABLE_Z + slit(r) - (press ? pressed(r[2]) : 0);
      run(rest, m, r, false);
      o[0] = c * r[0] - s * r[1]; o[1] = -(s * r[0] + c * r[1]); o[2] = r[2];
    };
  }, place = pagesOf((page): Map3 => put(raw[page]));
  const face: V3 = [0, 0, 0], shown: PageId = shot.pose === 'open' ? 'inside-right' : 'front', [fx, fy] = middleOf(b, shown);
  place[shown](fx, -fy, b.t + ground(shown, fx, fy), 0, 0, 1, face, [0, 0, 0]);
  if (shot.popup) { const a: V3 = [0, 0, 0]; place['inside-left'](W / 2, 0.6 * H, b.t, 0, 0, 1, a, [0, 0, 0]); for (let i = 0; i < 3; i++) face[i] = (face[i] + a[i]) / 2; }
  const seen = (['front', 'back', 'inside-left', 'inside-right'] as const).map((page): [V3, V3] => { const p: V3 = [0, 0, 0], m: V3 = [0, 0, 1], [mx, my] = middleOf(b, page); place[page](mx, -my, b.t, 0, 0, 1, p, m); return [p, m]; });
  // (corners and the middle of the sides are enough to frame it; of a card with a shape its whole outline)
  const points = moved.filter((_, k) => { if (rim.size) return rim.has(k); const j = Math.floor(k / 25) % 41, i = k % 25; return j % 20 === 0 && (i === 0 || i === 24); }).map((p): V3 => [p[0] - x0, p[1] - y0, p[2] + TABLE_Z]);
  return { shot, w: x1 - x0, h: y1 - y0, top: top + TABLE_Z, points, face, seen, yaw, place, ...(b.bridges ? { over: (page, bridge) => onTable(b, page, !up, TABLE_Z, put(overFold(b, page, bridge, raw[page], raw[ACROSS[page]], b.t))) } : {}) };
}

/**
 * A front that stands towards the window gets more light than a sheet that lies, and one that leans away less: how much, against a white
 * sheet on the table. The camera is set by what it looks at from `eye`: the front, but the white of the other panel must not burn out either;
 * or the two insides, when one looks into the card.
 */
const SHARE = 0.88;
/** Inside, the two halves light each other. */
const BOUNCE = 1.35;
export function exposed(at: Stood, light: Placed, eye?: V3): number {
  if (at.yaw === undefined) return 1;
  const [front, back, left, right] = at.seen, to = ([p, n]: [V3, V3]): number => (eye ? [0, 1, 2].reduce((s, i) => s + (eye[i] - p[i]) * n[i], 0) : 1);
  const outside = to(front) > 0 || to(back) > to(left);
  const most = (room: number, on = ([p, n]: [V3, V3]): number => lit(p, n, { ...light, room })): number => outside ? Math.max(on(front), back[1][2] > -0.2 ? SHARE * on(back) : 0) : BOUNCE * Math.max(...[left, right].filter((x) => to(x) > 0).map(on), 0);
  // (more of the room's light makes the shadow behind it lighter, not its front darker)
  const was = most(light.lying ?? light.room);
  return (Math.min(2, Math.max(0.3, was)) * most(light.room)) / Math.max(1e-6, was);
}

function lit(p: V3, n: V3, light: Placed): number {
  const N = 24;
  let sum = 0;
  for (const l of light.lamps) {
    const area = 4 * Math.hypot(...l.u) * Math.hypot(...l.v), rad = 0.2126 * l.radiance[0] + 0.7152 * l.radiance[1] + 0.0722 * l.radiance[2];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const a = ((i + 0.5) / N) * 2 - 1, b = ((j + 0.5) / N) * 2 - 1, d = [0, 1, 2].map((k) => l.center[k] + l.u[k] * a + l.v[k] * b - p[k]), r2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
      const on = Math.max(0, d[0] * n[0] + d[1] * n[1] + d[2] * n[2]), off = Math.max(0, -(d[0] * l.dir[0] + d[1] * l.dir[1] + d[2] * l.dir[2]));
      sum += (rad * glow(l.shape ?? 0, a, b) * on * off * area) / (r2 * r2 * N * N * Math.PI);
    }
  }
  for (const s of light.suns) sum += (0.2126 * s.color[0] + 0.7152 * s.color[1] + 0.0722 * s.color[2]) * Math.max(0, s.direction[0] * n[0] + s.direction[1] * n[1] + s.direction[2] * n[2]) / Math.max(0.05, s.direction[2]);
  return (1 - light.room) * (sum / Math.max(1e-9, light.white)) + light.room * (0.5 + 0.5 * n[2]);
}

// ------------------------------------------------------------------ bending
/** Vertices between two stops. */
const STOP = 20000;

/** Where a page is, as a stiff board through `x`, `y` of it: world to the page as it lies flat, three rows of four (RtMaterial.leaf). */
export function leafAt(place: Map3, x: number, y: number, z: number): number[] {
  const p: V3 = [0, 0, 0], n: V3 = [0, 0, 0], e = 1, q: V3 = [0, 0, 0];
  place(x, y, z, 0, 0, 1, p, n);
  place(x + e, y, z, 0, 0, 1, q, [0, 0, 0]);
  const up = unit(n), a: V3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], d = a[0] * up[0] + a[1] * up[1] + a[2] * up[2];
  const right = unit([a[0] - d * up[0], a[1] - d * up[1], a[2] - d * up[2]]), down = cross(up, right);
  // (both frames have y down: the way round is the same)
  return [right, down, up].flatMap((r, k) => [...r, [x, y, z][k] - (r[0] * p[0] + r[1] * p[1] + r[2] * p[2])]);
}

/**
 * The axes of a page as a whole, once for a card as it stands: all that lies on it is worked out in them, and the tracer tells pages apart by which of these it is
 * (tracer.ts), so that a strip of tape and the board under it must name the very same.
 */
const axesOf = new WeakMap<Stood, Partial<Pages<number[]>>>();
function pageAxes(card: FoldedCard, at: Stood, page: PageId): number[] {
  const { W, H, t, crumple } = card.book, had = axesOf.get(at) ?? {};
  axesOf.set(at, had);
  return (had[page] ??= leafAt(at.place[page], W / 2, H / 2, t + (crumple?.ground[page](W / 2, -H / 2) ?? 0)));
}
/** The bodies of a page (fromScene3d, lying flat; the ground, its first, is left out) where the page is now. */
export function* bend(rt: RtScene, card: FoldedCard, at: Stood, page: PageId): Generator<void, void> {
  const place = at.place[page], { book: b } = card;
  const over = at.over && ((m: RtMesh): Over | null => {
    // (the board itself is called that, and the dust on it)
    const mm = m.layerId === 'card' ? 0 : bendsAt(b, page, m.layerId ?? m.body);
    return mm ? { place: at.over!(page, mm), past: (x, y) => beforeCrease(b, page, x, -y) < 0, leaf: pageAxes(card, at, ACROSS[page]) } : null;
  });
  yield* bendBy(rt, place, pageAxes(card, at, page), (x, y) => leafAt(place, x, y, b.t), over);
}
/** A body that lies over the fold: where its points are, which of them are on the other leaf, and the axes of that. */
interface Over { place: Map3; past(x: number, y: number): boolean; leaf: number[] }

/** Every body of a flat scene to where `place` has it. `own`: the leaf of its materials; `at`: of what stands stiff at a spot. */
export function* bendBy(rt: RtScene, place: Map3, own: number[], at: (x: number, y: number) => number[], over?: (m: RtMesh) => Over | null): Generator<void, void> {
  const p: V3 = [0, 0, 0], n: V3 = [0, 0, 0], done = new Map<Float32Array, [Float32Array, Float32Array]>();
  rt.materials = rt.materials.map((m) => ({ ...m, leaf: own }));
  let since = 0;
  /** What lies past the fold, as a body of its own with the same points: its paper, its grain and its light go by the leaf it is on. */
  const beyond: [RtMesh, RtMesh][] = [];
  for (const m of rt.meshes) {
    const { positions: P, normals: N } = m, across = P.length && rt.materials[m.material].matter !== 'wool' ? over?.(m) : null, to = across?.place ?? place;
    if (across) {
      const mine: number[] = [], far: number[] = [], I = m.indices;
      for (let i = 0; i < I.length; i += 3) {
        (across.past((P[3 * I[i]] + P[3 * I[i + 1]] + P[3 * I[i + 2]]) / 3, (P[3 * I[i] + 1] + P[3 * I[i + 1] + 1] + P[3 * I[i + 2] + 1]) / 3) ? far : mine).push(I[i], I[i + 1], I[i + 2]);
      }
      if (far.length) {
        const two: RtMesh = { ...m, indices: Uint32Array.from(far), material: rt.materials.push({ ...rt.materials[m.material], leaf: across.leaf }) - 1 };
        m.indices = Uint32Array.from(mine);
        beyond.push([m, two]);
      }
      yield;
    }
    if (rt.materials[m.material].matter === 'wool' && P.length) {
      // (a cloud looks its height up in a map of its own: it stands stiff where it was glued)
      const box = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i < P.length; i += 3) for (let c = 0; c < 2; c++) { box[c] = Math.min(box[c], P[i + c]); box[c + 2] = Math.max(box[c + 2], P[i + c]); }
      rt.materials[m.material] = { ...rt.materials[m.material], leaf: at((box[0] + box[2]) / 2, (box[1] + box[3]) / 2) };
    }
    // (faces of one sheet share their corners)
    const known = done.get(P);
    if (known && known[1].length === N.length) { [m.positions, m.normals] = known; continue; }
    const positions = new Float32Array(P.length), normals = new Float32Array(N.length);
    for (let i = 0; i < P.length; i += 3) {
      to(P[i], P[i + 1], P[i + 2], N[i], N[i + 1], N[i + 2], p, n);
      positions[i] = p[0]; positions[i + 1] = p[1]; positions[i + 2] = p[2];
      normals[i] = n[0]; normals[i + 1] = n[1]; normals[i + 2] = n[2];
      if (++since > STOP) { since = 0; yield; }
    }
    done.set(P, [positions, normals]);
    m.positions = positions;
    m.normals = normals;
  }
  for (const [m, two] of beyond) (two.positions = m.positions), (two.normals = m.normals), rt.meshes.push(two);
}

/** Several scenes as one: the first gives the ground, the light and the room. */
export function join(base: RtScene, parts: readonly RtScene[]): RtScene {
  const out: RtScene = { ...base, meshes: [base.meshes[0]], materials: [base.materials[0]], textures: [] }, tex = new Map<RtTexture, number>();
  const move = (from: RtScene, i: number | undefined): number | undefined => {
    if (i === undefined) return undefined;
    const t = from.textures[i];
    if (!tex.has(t)) tex.set(t, out.textures.push(t) - 1);
    return tex.get(t)!;
  };
  for (const s of parts) {
    const first = out.materials.length - 1;
    for (const m of s.materials.slice(1)) out.materials.push({ ...m, texture: move(s, m.texture), ...(m.skin ? { skin: { ...m.skin, texture: move(s, m.skin.texture)! } } : {}), ...(m.behind ? { behind: { ...m.behind, texture: move(s, m.behind.texture) } } : {}), ...(m.creases ? { creases: { ...m.creases, texture: move(s, m.creases.texture)! } } : {}), ...(m.grip ? { grip: { ...m.grip, on: m.grip.on + first } } : {}) });
    for (const m of s.meshes.slice(1)) out.meshes.push({ ...m, material: m.material + first });
  }
  return out;
}

/** What the page on the other side of a page's board shows, for light that goes through (fromScene3d AdapterOptions.behind). */
export function otherSide(card: FoldedCard, page: PageId, picture: (page: PageId) => RtTexture | null): { color: V3; texture?: RtTexture; uv?: [number, number, number, number] } {
  const other = ({ front: 'inside-left', 'inside-left': 'front', 'inside-right': 'back', back: 'inside-right' } as const)[page], { W, H } = card.book;
  const its = card.scenes[other].sheets[0].material, texture = its.picture ? picture(other) : null, color = its.faceColor as V3;
  if (!texture) return { color };
  // from a spot of this page's own picture (or the page itself) to the page, over to the other side, and into the picture there
  const mine = card.scenes[page].sheets[0].material.picture ?? { offset: [0, 0], scale: [1, 1] }, a = behind(card.book, page, 0, 0), c = behind(card.book, page, W, -H);
  const from = [a[0] / W, -a[1] / H], to = [c[0] / W, -c[1] / H];
  const axis = (k: 0 | 1): [number, number] => { const s = ((to[k] - from[k]) * its.picture!.scale[k]) / mine.scale[k]; return [from[k] * its.picture!.scale[k] + its.picture!.offset[k] - mine.offset[k] * s, s]; };
  const [u, v] = [axis(0), axis(1)];
  return { color: [1, 1, 1], texture, uv: [u[0], v[0], u[1], v[1]] };
}

// ------------------------------------------------------------------ the fold itself
/** Dots of the picture of the fold: across it and along it, per mm; how much of the round it covers, mm. */
const LINE_PX = 40, LONG_PX = 14, LINE_MM = 1.1;

/**
 * On the outside of a fold the print breaks: the ink cannot stretch round it, and the bare fibres of the board show as a thin broken
 * white line. A sheet of one colour through and through only gets paler there. Null: nothing would be seen of it (white board).
 */
export function foldLine(project: Project, card: FoldedCard, page: 'front' | 'back'): { mesh: RtMesh; material: RtMaterial; tex: RtTexture } | null {
  const { book: b } = card, m = card.scenes[page].sheets[0].material, { Hc } = bookSize(b), shape = foldShape(card.inputs.front.project);
  const plain = !m.picture, through = m.paper.dyedThrough || !!m.ownColour, core = m.coreColor.map((c, i) => (through ? Math.min(0.92, 1.25 * m.faceColor[i] + 0.06) : c));
  // (white board shows no break; what was crushed there is duller than the face, on any board: rims.ts)
  const unseen = plain && Math.hypot(...core.map((c, i) => c - m.faceColor[i])) < 0.05, dulled = !!b.crush && page === 'front';
  if (unseen && !dulled) return null;
  const width = Math.round(LINE_MM * LINE_PX), height = Math.min(4000, Math.round(Hc * LONG_PX)), data = new Uint8Array(4 * width * height), seed = shape.seed, worn = wornAt(shape, b.fold, Hc);
  const enc = (v: number): number => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055), ink = core.map(enc);
  // (the round belongs to the panel that swings: the page on the resting one has only the end of it)
  const middle = b.crush ? CREST_AT : page === 'front' ? 0.4 : -0.4;
  for (let j = 0; j < height; j++) {
    const y = (j + 0.5) / LONG_PX, open = 0.34 + 1.1 * fbm2D(y, 3, seed, 7, 2) + 0.75 * fbm2D(y, 9, seed ^ 5, 0.9, 2);
    const c = middle + 0.12 * fbm2D(y, 0, seed ^ 9, 3, 2), half = (-0.02 + 0.17 * Math.max(0, open)) * (0.5 + 0.5 * shape.wear) * (0.35 + 1.3 * worn(-y));
    const dim = dulled ? crestDim(-y, seed) : 0;
    for (let i = 0; i < width; i++) {
      const s = (i + 0.5) / LINE_PX, fray = fbm2D(s * 2.2, y, seed ^ 21, 0.16, 2), d = Math.abs(s - c) - half * (1 + 1.1 * fray), k = unseen ? 0 : Math.min(1, Math.max(0, 0.5 - d / 0.05)) * (through ? 0.7 : 0.92) * (dulled ? 0.35 : 1), o = 4 * (j * width + i);
      // (black paint that only dims: what lies under keeps its own colour)
      const low = dim * Math.min(1, Math.max(0, (CREST_WIDE - Math.abs(s - CREST_AT)) / (CREST_WIDE / 2)));
      for (let q = 0; q < 3; q++) data[o + q] = ink[q] * k;
      data[o + 3] = 255 * (k + low * (1 - k));
    }
  }
  const { edgeX, outerX } = panelSpan(b, page), local = onPage(b, page), dir = Math.sign(outerX - edgeX(0)) || 1, NX = Math.round(LINE_MM / ROUND_STEP);
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (const [lo, hi] of heldAt(b, page)) {
    const NY = Math.ceil((hi - lo) / ALONG), first = positions.length / 3;
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
      const y = -(lo + ((hi - lo) * j) / NY), [x, py] = local(edgeX(y) + (dir * LINE_MM * i) / NX, y);
      positions.push(x, -py, b.t + 0.004 + (b.crumple?.ground[page](x, py) ?? 0));
      normals.push(0, 0, 1);
      uvs.push(i / NX, lo / Hc + ((hi - lo) / Hc) * (j / NY));
      if (i && j) { const a = first + j * (NX + 1) + i; indices.push(a - NX - 2, a - NX - 1, a, a - NX - 2, a, a - 1); }
    }
  }
  return {
    tex: { width, height, data },
    mesh: { positions: Float32Array.from(positions), normals: Float32Array.from(normals), uvs: Float32Array.from(uvs), indices: Uint32Array.from(indices), material: 0 },
    material: { color: [1, 1, 1], transmit: 0, thicknessMm: 0.01, roughness: 0.8, f0: 0, tooth: 0, film: { crop: [0, 0, 1, 1], shadow: false } },
  };
}

/** Lays that line on the outside of a page. */
export function addFold(rt: RtScene, project: Project, card: FoldedCard, page: PageId): void {
  const line = page === 'front' || page === 'back' ? foldLine(project, card, page) : null;
  if (!line) return;
  rt.meshes.push({ ...line.mesh, material: rt.materials.push({ ...line.material, texture: rt.textures.push(line.tex) - 1 }) - 1 });
}
