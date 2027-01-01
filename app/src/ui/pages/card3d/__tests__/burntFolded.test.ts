/**
 * A folded card with a hole burnt through one panel, lying open in 3D paper: the hole goes through that panel's both
 * pages (the burn tool writes the burn mirrored onto the page on the other side, burn/grid.ts), and each page's marks are
 * a film of its own.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { emptyGrid, encodeBurn, mirrorBurn } from '../../../../model/burn';
import { createProject } from '../../../../model/factory';
import { OPENING_VERSION, PAGE_IDS, pageProject, type FoldKind, type PageId } from '../../../../model/pages';
import type { Project } from '../../../../model/types';
import type { RenderInput } from '../../../../render/contracts';
import { CURL_MM } from '../../../../burn/look';
import { CHAR_FACE_MM, charredSide, CHAR_SIDE } from '../../../../three/material';
import { paperMaterialsForSheet } from '../../../../three/material/fromSheet';
import { buildScene3D, type Scene3D, type Sheet3D } from '../../../../three/scene3d';
import { BURNT_LEFT } from '../../../../three/scene3d/burntRim';
import { PAGE_BEHIND_ID, pageOfMarks, PEELS_ID } from '../../../../three/scene3d/build';
import { poseBook } from '../book';
import { bookFrom } from '../folded';

let renderInput: (p: Project) => RenderInput;
beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  const E = await import('../../../../engine/Engine');
  E.engine.builder.setWorkers(false);
  renderInput = (p) => E.engine.renderInput(p);
}, 120_000);

/** The page on the other face of the board, for both folds (burn/grid.ts BACK, export/fold.ts). */
const BEHIND: Record<FoldKind, Record<PageId, PageId>> = {
  side: { front: 'inside-left', 'inside-left': 'front', 'inside-right': 'back', back: 'inside-right' },
  top: { front: 'inside-left', 'inside-left': 'front', 'inside-right': 'back', back: 'inside-right' },
};
const LEAF: Record<PageId, string> = { front: 'card-front', 'inside-left': 'card-inside-left', 'inside-right': 'card', back: 'card-back' };

/**
 * A card burnt through `page` round (0.7, 0.35) of its width and height (or `at`), as the burn tool leaves it. `id`: the card's
 * (its edges follow it).
 */
function burnt(fold: FoldKind, page: PageId, shape?: 'heart', id?: string, at: [number, number] = [0.7, 0.35]): { p: Project; hole: [number, number]; r: number } {
  const base = createProject({ dpi: 100 });
  if (id) base.id = id;
  if (shape) base.background = { ...base.background, shape: { v: 1, kind: shape } };
  const { widthPx: w, heightPx: h } = base.canvas, cell = 4, gw = Math.ceil(w / cell), gh = Math.ceil(h / cell);
  const g = emptyGrid(0, 0, cell, gw, gh), cx = at[0] * w, cy = at[1] * h, r = 0.12 * w;
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++) {
      const d = Math.hypot((i + 0.5) * cell - cx, (j + 0.5) * cell - cy);
      g.gone[j * gw + i] = d < r ? 255 : 0;
      g.scorch[j * gw + i] = d < 1.5 * r ? 255 : 0;
    }
  const map = encodeBurn(g), other = BEHIND[fold][page];
  const face = { color: base.background.color, imageAssetId: null };
  const back = mirrorBurn(map, fold === 'side' ? w : h, fold === 'side' ? 'x' : 'y');
  const p: Project = { ...base, burn: map, opening: { v: OPENING_VERSION, fold, open: page, parked: { [other]: { face, layers: [], burn: back } } } };
  const mm = 25.4 / base.canvas.dpi;
  return { p, hole: [cx * mm, -cy * mm], r: r * mm };
}

function opened(p: Project, fold: FoldKind): Scene3D {
  const of = Object.fromEntries(PAGE_IDS.map((page) => [page, pageProject(p, page)])) as Record<PageId, Project>;
  const pages = Object.fromEntries(PAGE_IDS.map((page) => [page, buildScene3D(renderInput(of[page]), { flat: true })])) as Record<PageId, Scene3D>;
  return poseBook(bookFrom(of, fold, pages, null), { theta: Math.PI, lag: 0, stand: 0, flip: 0 }, `burnt|${fold}`).scene;
}

/** Where a sheet's face covers the table, seen from above, on a 1 mm grid over [x0, x1] x [y0, y1]. */
function cover(s: Sheet3D, [x0, y0, x1, y1]: number[]): { at(X: number, Y: number): boolean } {
  const w = Math.ceil(x1 - x0), h = Math.ceil(y1 - y0), on = new Uint8Array(w * h);
  const { position: p, index, groups } = s.mesh, face = groups?.[0] ?? { start: 0, count: index.length };
  for (let k = face.start; k < face.start + face.count; k += 3) {
    const [a, b, c] = [index[k], index[k + 1], index[k + 2]].map((v) => [p[3 * v], p[3 * v + 1]]);
    const d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(d) < 1e-9) continue;
    for (let j = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]) - y0)); j <= Math.min(h - 1, Math.ceil(Math.max(a[1], b[1], c[1]) - y0)); j++)
      for (let i = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]) - x0)); i <= Math.min(w - 1, Math.ceil(Math.max(a[0], b[0], c[0]) - x0)); i++) {
        const X = x0 + i + 0.5, Y = y0 + j + 0.5;
        const u = ((b[0] - X) * (c[1] - Y) - (c[0] - X) * (b[1] - Y)) / d, v = ((c[0] - X) * (a[1] - Y) - (a[0] - X) * (c[1] - Y)) / d;
        if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) on[j * w + i] = 1;
      }
  }
  return { at: (X, Y) => { const i = Math.floor(X - x0), j = Math.floor(Y - y0); return i >= 0 && j >= 0 && i < w && j < h && on[j * w + i] === 1; } };
}

/** The bounds of a sheet, world mm, `inset` in from them (the rim of a panel, drawn into the fold, is not what is looked at). */
function bounds(s: Sheet3D, inset = 3): number[] {
  const p = s.mesh.position, b = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 3) { b[0] = Math.min(b[0], p[i]); b[1] = Math.min(b[1], p[i + 1]); b[2] = Math.max(b[2], p[i]); b[3] = Math.max(b[3], p[i + 1]); }
  return [b[0] + inset, b[1] + inset, b[2] - inset, b[3] - inset];
}

describe.each(['side', 'top'] as const)('%s fold, burnt through the front panel, lying open in 3D paper', (fold) => {
  let scene: Scene3D;
  let hole: [number, number], r: number;
  beforeAll(() => {
    const made = burnt(fold, 'front');
    ({ hole, r } = made);
    scene = opened(made.p, fold);
  }, 120_000);
  const leaf = (page: PageId) => scene.sheets.find((s) => s.id === LEAF[page])!;

  it('has the hole through both pages of the panel, and the other panel whole', () => {
    const front = leaf('front'), back = leaf(BEHIND[fold].front), box = bounds(front);
    // where the hole is on the open card: the place on the front's panel the front's own hole centre went to (both pages agree on it)
    const missing = (s: Sheet3D) => {
      const c = cover(s, box), out: [number, number][] = [];
      for (let Y = box[1] + 0.5; Y < box[3]; Y += 1) for (let X = box[0] + 0.5; X < box[2]; X += 1) if (!c.at(X, Y)) out.push([X, Y]);
      return out;
    };
    const a = missing(front), b = missing(back), want = Math.PI * r * r;
    expect(a.length, 'front: the hole').toBeGreaterThan(0.7 * want);
    expect(a.length, 'front: only the hole').toBeLessThan(1.3 * want);
    expect(b.length, `${BEHIND[fold].front}: the hole`).toBeGreaterThan(0.7 * want);
    expect(b.length, `${BEHIND[fold].front}: only the hole`).toBeLessThan(1.3 * want);
    for (const page of PAGE_IDS.filter((q) => q !== 'front' && q !== BEHIND[fold].front)) {
      const s = leaf(page), c = cover(s, bounds(s)), [x0, y0, x1, y1] = bounds(s);
      let gaps = 0;
      for (let Y = y0 + 0.5; Y < y1; Y += 1) for (let X = x0 + 0.5; X < x1; X += 1) if (!c.at(X, Y)) gaps++;
      expect(gaps, `${page}: whole`).toBe(0);
    }
    void hole;
  });

  it('front and back agree: the hole is in the same place on both faces of the panel', () => {
    const front = leaf('front'), back = leaf(BEHIND[fold].front), box = bounds(front);
    const cf = cover(front, box), cb = cover(back, box);
    let either = 0, differ = 0;
    for (let Y = box[1] + 0.5; Y < box[3]; Y += 1)
      for (let X = box[0] + 0.5; X < box[2]; X += 1) {
        const f = !cf.at(X, Y), b = !cb.at(X, Y);
        if (f || b) either++;
        if (f !== b) differ++;
      }
    expect(either).toBeGreaterThan(0);
    // (the edge of a hole is drawn on a 0.8 mm lattice, a hair different on each face)
    expect(differ / either).toBeLessThan(0.15);
  });

  it('each page has a marks film of its own, on its own side of the board', () => {
    const ids = scene.sheets.map((s) => s.id);
    expect(new Set(ids).size, ids.join()).toBe(ids.length);
    const films = scene.sheets.filter((s) => pageOfMarks(s.id));
    expect(films.map((s) => pageOfMarks(s.id)).sort()).toEqual(['front', BEHIND[fold].front].sort());
    // lying open the outside faces the table: the front's film lies under the board, its back page's over it
    const z = (s: Sheet3D, part?: number) => {
      const { position: p, index, groups } = s.mesh, g = part === undefined ? { start: 0, count: index.length } : groups![part];
      let sum = 0;
      for (let k = g.start; k < g.start + g.count; k++) sum += p[3 * index[k] + 2];
      return sum / g.count;
    };
    const under = z(leaf('front'), 0), over = z(leaf(BEHIND[fold].front), 0);
    expect(under).toBeLessThan(over);
    for (const s of films) {
      const own = pageOfMarks(s.id) === 'front' ? under : over, other = pageOfMarks(s.id) === 'front' ? over : under;
      expect(Math.abs(z(s) - own), s.id).toBeLessThan(Math.abs(z(s) - other));
    }
  });
});

/** How far (cells of 1 mm, square rings) from this cell to the nearest one where `c` changes; 99 when not within `most`. */
function toEdge(c: { at(X: number, Y: number): boolean }, X: number, Y: number, most = 3): number {
  const v = c.at(X, Y);
  for (let d = 1; d <= most; d++)
    for (let j = -d; j <= d; j++) for (let i = -d; i <= d; i++) if (Math.max(Math.abs(i), Math.abs(j)) === d && c.at(X + i, Y + j) !== v) return d;
  return 99;
}

/** Cards of their own (the outline follows the card's id): 2, 4 and 19 drew the marks 3 mm past the paper before the film was drawn along. */
const HEART_IDS = ['p_heart0', 'p_heart2', 'p_heart4', 'p_heart19'];

describe.each(['side', 'top'] as const)('%s fold, a heart burnt through the front, lying open in 3D paper', (fold) => {
  let scenes: [string, Scene3D][];
  beforeAll(() => {
    scenes = HEART_IDS.map((id) => [id, opened(burnt(fold, 'front', 'heart', id).p, fold)]);
  }, 120_000);
  const leaf = (scene: Scene3D, page: PageId) => scene.sheets.find((s) => s.id === LEAF[page])!;

  it('the two pages of each panel have one outline: where they differ, it is within a cell of both', () => {
    for (const [id, scene] of scenes)
      for (const page of ['front', 'back'] as const) {
        const a = leaf(scene, page), b = leaf(scene, BEHIND[fold][page]), box = bounds(a, -3), ca = cover(a, box), cb = cover(b, box);
        // (each face's outline falls on the 1 mm lattice a hair differently; a band sticking out of one would lie further off)
        let off = 0;
        for (let Y = box[1] + 0.5; Y < box[3]; Y += 1)
          for (let X = box[0] + 0.5; X < box[2]; X += 1) if (ca.at(X, Y) !== cb.at(X, Y) && (toEdge(ca, X, Y) > 1 || toEdge(cb, X, Y) > 1)) off++;
        expect(off, `${id}: ${page} and ${BEHIND[fold][page]}`).toBe(0);
      }
  });

  it("each page's marks lie on its own panel, into the fold too: none more than a cell beyond it", () => {
    for (const [id, scene] of scenes) {
      const films = scene.sheets.filter((s) => pageOfMarks(s.id));
      expect(films.length, id).toBe(2);
      for (const film of films) {
        const panel = leaf(scene, pageOfMarks(film.id)!), box = bounds(film, -4), f = cover(film, box), c = cover(panel, box);
        let on = 0, beyond = 0;
        for (let Y = box[1] + 0.5; Y < box[3]; Y += 1)
          for (let X = box[0] + 0.5; X < box[2]; X += 1) {
            if (!f.at(X, Y)) continue;
            on++;
            if (!c.at(X, Y) && toEdge(c, X, Y) > 1) beyond++;
          }
        expect(on, `${id}: ${film.id}`).toBeGreaterThan(1000);
        expect(beyond, `${id}: ${film.id} beyond its panel`).toBe(0);
      }
    }
  });
});

/** [x, y, edgeMm] of every vertex of a sheet's sides (world mm). */
function sides(s: Sheet3D): [number, number, number][] {
  const { position: p, index, groups, edgeMm } = s.mesh, g = groups!.find((q) => q.part === 'wall')!, seen = new Set<number>(), out: [number, number, number][] = [];
  for (let k = g.start; k < g.start + g.count; k++) {
    const v = index[k];
    if (!seen.has(v)) seen.add(v), out.push([p[3 * v], p[3 * v + 1], edgeMm[v]]);
  }
  return out;
}

describe('a hole burnt in a card, in 3D paper: every side of the paper within 0.4 mm of its edge is char, and the faces next to it', () => {
  /** The sides of a burnt sheet: those of its holes char all through, those of its own cut edge not at all. */
  const charred = (s: Sheet3D, name: string, curled = false) => {
    const box = bounds(s, 0), inner = bounds(s, 3), all = sides(s);
    const ofHoles = all.filter(([x, y]) => x > inner[0] && x < inner[2] && y > inner[1] && y < inner[3]);
    const own = all.filter(([x, y]) => Math.min(x - box[0], box[2] - x, y - box[1], box[3] - y) < 0.05);
    expect(ofHoles.length, `${name}: the sides of the hole`).toBeGreaterThan(20);
    expect(ofHoles.filter(([, , e]) => charredSide(e) < 1).length, `${name}: sides of the hole not all char`).toBe(0);
    expect(own.length, `${name}: its own cut edge`).toBeGreaterThan(20);
    expect(own.filter(([, , e]) => charredSide(e) > 0).length, `${name}: its own cut edge charred`).toBe(0);
    // the material draws them so: char, nothing lighter
    expect(s.material.charred, name).toBeTypeOf('function');
    const mats = paperMaterialsForSheet(s), c = (mats.wall.userData.paperUniforms as { pChar: { value: { r: number; g: number; b: number } } }).pChar.value;
    expect(mats.wall.defines?.P_CHAR, name).toBeDefined();
    expect(0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, name).toBeLessThanOrEqual(CHAR_SIDE.luma);
    // and so is its paper within CHAR_FACE_MM of the fire, both faces (the marks float a hair above it): none of it further off
    expect(mats.front.defines?.P_FIRE, name).toBeDefined();
    const { position: P, index, groups, nearFire } = s.mesh;
    expect(nearFire, `${name}: how near fire came`).toBeDefined();
    let rim = 0, off = 0;
    // (how far a point of the mesh lies from those: measured once, though several triangles meet in it)
    const from = (at: typeof all) => {
      const known = new Map<number, number>();
      return (v: number): number => {
        const had = known.get(v);
        if (had !== undefined) return had;
        const px = P[3 * v], py = P[3 * v + 1];
        let least = Infinity;
        for (const [x, y] of at) least = Math.min(least, (x - px) ** 2 + (y - py) ** 2);
        known.set(v, Math.sqrt(least));
        return Math.sqrt(least);
      };
    };
    const toHoles = from(ofHoles), toOwn = from(own);
    for (const g of groups!.filter((q) => q.part !== 'wall'))
      for (let k = g.start; k < g.start + g.count; k++) {
        const v = index[k], d = toHoles(v);
        if (d < 0.02) rim++, expect(1 - nearFire![v], `${name}: mm to the fire at its rim`).toBeLessThan(CHAR_FACE_MM - 0.05);
        // (the underside of a card that lies flat shows where its rim is bent up: it is char as far as that)
        if (d > (curled && g.part === 'back' ? CURL_MM + 1 : 1.5) && toOwn(v) > 1.5) off++, expect(nearFire![v], name).toBe(0);
      }
    expect(rim, `${name}: face points at the rim`).toBeGreaterThan(20);
    expect(off, `${name}: face points well away from it`).toBeGreaterThan(100);
    mats.dispose();
  };

  it('a card that does not fold: a hole in the middle, and one burnt in from its edge', () => {
    for (const at of [[0.55, 0.55], [1, 0.6]] as [number, number][]) {
      const { opening: _, ...flat } = burnt('side', 'front', undefined, 'p_burnside', at).p;
      const card = buildScene3D(renderInput(flat as Project)).sheets.find((s) => s.id === 'card')!;
      if (at[0] < 1) charred(card, `flat, hole at ${at}`, true);
      else {
        // (burnt in from the edge: the side the fire made is char, the card's own edge elsewhere is not)
        const all = sides(card), box = bounds(card, 0);
        const fire = all.filter(([x]) => x < box[2] - 0.4 && x > box[2] - 0.12 * (box[2] - box[0]) - 1);
        expect(fire.filter(([, y]) => y > box[1] + 1 && y < box[3] - 1).every(([, , e]) => charredSide(e) === 1), 'burnt in from the edge').toBe(true);
      }
    }
  });

  it('burnt paper is thin at the rim of the hole: a quarter of the sheet there, whole a millimetre or more in', () => {
    const { opening: _, ...flat } = burnt('side', 'front', undefined, 'p_burnside', [0.55, 0.55]).p;
    const card = buildScene3D(renderInput(flat as Project)).sheets.find((s) => s.id === 'card')!, { position: P, index, groups } = card.mesh;
    // (every point of the top face has one right under it, wherever the sheet bends; not along its own cut edge, which slants)
    const wall = groups.find((q) => q.part === 'wall')!, spot = (i: number) => `${P[3 * i]},${P[3 * i + 1]}`;
    const points = (part: 'front' | 'back') => { const g = groups.find((q) => q.part === part)!; return [...new Set(index.subarray(g.start, g.start + g.count))]; };
    const top = points('front'), under = new Map(points('back').map((i) => [spot(i), P[3 * i + 2]]));
    const thick = (i: number) => P[3 * i + 2] - under.get(spot(i))!, inner = bounds(card, 3);
    const within = (i: number) => P[3 * i] > inner[0] && P[3 * i] < inner[2] && P[3 * i + 1] > inner[1] && P[3 * i + 1] < inner[3];
    expect(top.filter((i) => within(i) && !under.has(spot(i))).length, 'points of the top with none below').toBe(0);
    const at = new Map<string, number>();
    for (const i of top) at.set(spot(i), i);
    const rim = new Set<number>();
    for (let k = wall.start; k < wall.start + wall.count; k++) {
      const i = at.get(spot(index[k]));
      if (i !== undefined && within(i)) rim.add(i);
    }
    let whole = 0;
    for (const i of top) if (within(i)) whole = Math.max(whole, thick(i));
    const away: number[] = [];
    for (const i of top) if (within(i) && [...rim].every((j) => Math.hypot(P[3 * j] - P[3 * i], P[3 * j + 1] - P[3 * i + 1]) > 2)) away.push(thick(i) / whole);
    expect(rim.size, 'points on the rim of the hole').toBeGreaterThan(20);
    for (const i of rim) expect(thick(i) / whole).toBeCloseTo(BURNT_LEFT, 2);
    expect(away.length).toBeGreaterThan(100);
    for (const t of away) expect(t).toBeCloseTo(1, 3);
  });

  it('the marks lie on the bent paper everywhere: no white comes up through them', () => {
    const { opening: _, ...flat } = burnt('side', 'front', undefined, 'p_burnside', [0.55, 0.55]).p, { sheets } = buildScene3D(renderInput(flat as Project));
    const [card, marks] = ['card', PEELS_ID].map((id) => sheets.find((s) => s.id === id)!), P = card.mesh.position, M = marks.mesh.position, front = card.mesh.groups[0], film = marks.mesh.groups[0], over = new Map<string, number>();
    const corners = (p: Float32Array, index: Uint32Array, k: number) => [0, 1, 2].map((c) => `${p[3 * index[k + c]].toFixed(2)},${p[3 * index[k + c] + 1].toFixed(2)}`).sort().join(' ');
    const height = (p: Float32Array, index: Uint32Array, k: number) => (p[3 * index[k] + 2] + p[3 * index[k + 1] + 2] + p[3 * index[k + 2] + 2]) / 3;
    for (let k = film.start; k < film.start + film.count; k += 3) over.set(corners(M, marks.mesh.index, k), height(M, marks.mesh.index, k));
    let bare = 0, least = Infinity;
    for (let k = front.start; k < front.start + front.count; k += 3) {
      const h = over.get(corners(P, card.mesh.index, k));
      if (h === undefined) bare++;
      else least = Math.min(least, h - height(P, card.mesh.index, k));
    }
    // (a few corners fall on either side of a hundredth of a millimetre)
    expect(bare / (front.count / 3)).toBeLessThan(0.1);
    expect(least).toBeGreaterThan(0);
  });

  it.each(['side', 'top'] as const)('%s fold, lying open: the hole through the front panel, on both its pages', (fold) => {
    const scene = opened(burnt(fold, 'front', undefined, 'p_burnside').p, fold);
    for (const page of ['front', BEHIND[fold].front] as const) charred(scene.sheets.find((s) => s.id === LEAF[page])!, `${fold}: ${page}`);
  });
});

describe('the page behind, as it is seen through the hole of a shut card (scene3d pageBehind)', () => {
  it('stays behind when the card is opened or stood up: through its hole one looks at what is really there, in a photo too', () => {
    vi.stubGlobal('OffscreenCanvas', class {
      getContext() {
        return { drawImage: () => {}, getImageData: (_x: number, _y: number, width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(4 * width * height) }) };
      }
    });
    try {
      const { p } = burnt('side', 'front'), of = Object.fromEntries(PAGE_IDS.map((page) => [page, pageProject(p, page)])) as Record<PageId, Project>;
      const pages = Object.fromEntries(PAGE_IDS.map((page) => [page, buildScene3D({ ...renderInput(of[page]), ...(page === 'front' ? { underImage: { width: 4, height: 6 } as ImageBitmap } : {}) }, { flat: true })])) as Record<PageId, Scene3D>;
      expect(pages.front.sheets.map((s) => s.id)).toContain(PAGE_BEHIND_ID);
      for (const pose of [{ theta: Math.PI, lag: 0, stand: 0, flip: 0 }, { theta: 1.9, lag: 0, stand: 1, flip: 0 }])
        expect(poseBook(bookFrom(of, 'side', pages, null), pose, `behind|${pose.stand}`).scene.sheets.map((s) => s.id).sort()).toEqual(['card', 'card#peels|front', 'card#peels|inside-left', 'card-back', 'card-front', 'card-inside-left']);
      // (a photo is made of the four pages as cards of their own, which know of no page behind)
      for (const page of PAGE_IDS) expect(renderInput(of[page]).underImage ?? null).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  }, 60_000);
});
