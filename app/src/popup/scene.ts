/**
 * The pop-up card as a scene for the 3D paper renderer: the card's own paper and light, the pieces built as the app
 * builds them, laid where the solver puts them at any opening. Nothing is drawn here; the sheets of paper are only moved.
 */
import { fixings } from '../mech/tag';
import { getPaperType } from '../model/papers';
import { sidesOf } from '../model/paperSides';
import type { LightInfo, RenderInput } from '../render/contracts';
import { hash01 } from '../render/util';
import { follow, type Following, type Scene3D, type Sheet3D, type Solid3D } from '../three/scene3d';
import { hashSeed } from '../util/random';
import { place, slab, type Frame } from './mesh';
import { point, stripKey, STRUT_TAB, TAB, type Solution, type V3 } from './solver';
import type { Unit } from './units';

export interface SceneArt {
  /** The colour of each strip (sRGB 0..255), by `${piece} ${index}`. */
  colors: ReadonlyMap<string, readonly number[]>;
  /** The outside of the card: its front page and its back page. */
  cover?: { front?: ImageBitmap; back?: ImageBitmap };
  /** The pieces that a strip is glued onto, as printed: the end of the strip carries the same picture. */
  patches?: ReadonlyMap<string, ImageBitmap>;
}

export interface ScenePlan {
  solution: Solution;
  units: readonly Unit[];
  art: SceneArt;
  /** Layers of words that lie on the floor: how far down the card (mm) from where they were. */
  moved: ReadonlyMap<string, number>;
  /** A very young maker's slip: this piece hangs upside down on the wall. Only on screen. */
  wrong?: string | null;
}

const linear = (v: number): number => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** The same paper, from another place on the sheet: no two parts have the same clouds and fibres. */
export function cutElsewhere(m: Sheet3D['material'], card: string, part: string): Sheet3D['material'] {
  const at = (axis: string) => 400 * hash01(card, 'popup', part, axis);
  return { ...m, seed: hashSeed(card, 'popup', part), clouds: [m.clouds?.[0] ?? 1, at('x'), at('y')] };
}

export interface PopupScenes {
  (input: RenderInput, light: LightInfo, plan: ScenePlan, theta: number, version: string): Scene3D;
  /** Resolves when all the hot glue of the last one is there and settled. */
  settled(): Promise<void>;
  /** The card is put away: nothing more is worked out for it. */
  stop(): void;
}

/** What the hot glue of a pop-up goes by (SceneOptions.whose): on its wall it has not the pieces round it that stand. */
const WHOSE = 'popup';

/**
 * The wall and every piece made once: a turn of the card then only moves what is already made. They are there at once and their hot glue
 * follows; `came`: there is more of it, the card can be drawn again.
 */
export function popupScenes(came: () => void = () => {}): PopupScenes {
  const made = new Map<string, Following>(), used = new Set<string>();
  const build = (key: string, all: RenderInput, light: LightInfo, layers: RenderInput['layers']): Scene3D => {
    const input = { ...all, layers };
    used.add(key);
    let part = made.get(key);
    if (part) return part.at(input);
    made.set(key, (part = follow(input, { light, flat: true, whose: WHOSE }, came)));
    return part.scene;
  };
  const kept = (input: RenderInput, keep: (layerId: string) => boolean): RenderInput['layers'] => input.layers.filter((l) => keep(l.layer.id));

  const pose = (input: RenderInput, light: LightInfo, plan: ScenePlan, theta: number, version: string): Scene3D => {
    used.clear();
    const { solution: s, units, art } = plan;
    const { project } = input;
    const ppm = project.canvas.dpi / 25.4;
    const W = project.canvas.widthPx / ppm, H = project.canvas.heightPx / ppm;
    const paper = getPaperType(project.background.paper.type);
    const t = project.background.paper.thicknessMm ?? paper.thicknessMm;
    const flatZ = (z: number) => z - t;

    const u2: V3 = [0, -Math.cos(theta), Math.sin(theta)];
    const n2: V3 = [0, -Math.sin(theta), -Math.cos(theta)];
    const at = (p: number, q: number): V3 => {
      const [x, y, z] = point(theta, 0, p, q);
      return [x, y, z + t];
    };
    const floor: Frame = { o: [0, 0, t], ex: [1, 0, 0], ey: [0, 1, 0], n: [0, 0, 1] };
    // shut, the paper of the pieces keeps a real card a little open: the wall rests on it
    const rest0 = (4 * t + 0.5) * Math.max(0, 1 - theta / 0.25);
    /** The wall page: (x, height above the fold). */
    const wall: Frame = { o: [0, 0, t + rest0], ex: [1, 0, 0], ey: u2, n: n2 };
    const layer = (a: number): Frame => ({ o: at(a, 0), ex: [1, 0, 0], ey: u2, n: n2 });
    const level = (b: number): Frame => ({ o: at(0, b), ex: [1, 0, 0], ey: [0, 1, 0], n: [0, 0, 1] });

    const standing = new Set(units.filter((u) => s.layers.some((l) => l.piece.id === u.id)).flatMap((u) => u.members));
    // (pins, eyes and string of a jumping jack stand with it)
    const pins = fixings(project.layers, standing);
    const rest = build(`wall ${[...standing].join()} / ${[...plan.moved.keys()].join()}`, input, light, kept(input, (id) => !standing.has(id) && !pins.has(id) && !plan.moved.has(id)));
    const onWall = (x: number, y: number, z: number): V3 => [x, y + H, flatZ(z)];
    const moved = (q: Sheet3D, f: Frame, how: (x: number, y: number, z: number) => V3, id = q.id, turn?: (x: number, y: number, z: number) => V3): Sheet3D => ({
      ...q, id, mesh: place(q.mesh, f, how, turn), meshVersion: `${version}|${id}`,
    });
    // the card first (the renderer takes its bounce light from it), then what stays on the wall, in the builder's order
    const sheets: Sheet3D[] = rest.sheets.map((q) => moved(q, wall, onWall));
    const solids: Solid3D[] = rest.solids.map((q) => ({ ...q, mesh: { ...q.mesh, ...placedSolid(q, wall, onWall) }, meshVersion: `${version}|${q.id}` }));
    const card = rest.sheets[0];
    const paperMaterial = card.material;
    const cutFrom = (id: string) => cutElsewhere(paperMaterial, project.id, id);
    sheets.push({ ...moved(card, floor, (x, y, z) => [x, y, flatZ(z)], 'floor'), materialVersion: `${card.materialVersion}|floor`, material: cutFrom('floor') });

    // the words that would be hidden, lying on the floor
    if (plan.moved.size) {
      const lying = build(`floor ${[...plan.moved].join()}`, input, light, kept(input, (id) => plan.moved.has(id)).map((l) => {
        const m = Float32Array.from(l.layerMatrix);
        m[7] += plan.moved.get(l.layer.id)! * ppm;
        return { ...l, layerMatrix: m, baseHeightMm: 0 };
      }));
      for (const q of lying.sheets.slice(1)) sheets.push(moved(q, floor, (x, y, z) => [x, y, flatZ(z)]));
    }

    /** A part of plain card, in a colour (coloured paper, as in the photo) or in the card's own. */
    const stock = (id: string, f: Frame, mesh: Sheet3D['mesh'], color?: readonly number[], picture: Sheet3D['material']['picture'] = null) => {
      const c = color ? ([linear(color[0]), linear(color[1]), linear(color[2])] as [number, number, number]) : paperMaterial.faceColor;
      const { core, back } = color ? sidesOf(getPaperType('construction'), c, false, () => c) : { core: paperMaterial.coreColor, back: paperMaterial.backColor };
      sheets.push({
        ...card, id, kind: 'card', mesh: place(mesh, f), meshVersion: `${version}|${id}`,
        materialVersion: `${card.materialVersion}|${id}|${color?.join() ?? ''}|${picture ? `${picture.image.width}` : ''}`,
        material: { ...cutFrom(id), faceColor: c, coreColor: core, backColor: back, picture },
      });
    };

    // the outside of the card: on the back of the wall, its top at the fold, and under the floor
    const outside = (id: string, f: Frame, image: ImageBitmap, uv: (x: number, y: number) => [number, number], y0: number, y1: number) =>
      stock(id, f, slab(0, W, y0, y1, 0.02, 0.06, uv, 24), undefined, { image, offset: [0, 0], scale: [1, 1] });
    const behind: Frame = { o: [W, -n2[1] * (t + 0.02), t + rest0 - n2[2] * (t + 0.02)], ex: [-1, 0, 0], ey: u2, n: [-0, -n2[1], -n2[2]] };
    if (art.cover?.front) outside('cover-front', behind, art.cover.front, (x, y) => [1 - x / W, y / H], 0, H);

    for (const l of s.layers) {
      const u = units.find((q) => q.id === l.piece.id)!;
      const fixed = pins.size ? fixings(project.layers, u.members) : pins;
      const unit = build(`piece ${u.members.join()}`, input, light, kept(input, (id) => u.members.includes(id) || fixed.has(id)));
      const own = unit.sheets.slice(1);
      const mid = (u.box.x0 + u.box.x1) / 2;
      const up = (y: number) => y + u.box.y1;
      const slipped = plan.wrong === u.id;
      if (slipped) {
        const top = Math.min(H - 4, 0.45 * H + l.piece.h);
        for (const q of own) sheets.push(moved(q, wall, (x, y, z) => [l.piece.cx - (x - mid), top - up(y), flatZ(z) + 0.6], `${q.id}|up`, (x, y, z) => [-x, -y, z]));
        continue;
      }
      const stands = (x: number, y: number, z: number): V3 => [l.piece.cx + x - mid, up(y), flatZ(z)];
      for (const q of own) sheets.push(moved(q, layer(l.a), stands));
      if (fixed.size) for (const q of unit.solids) solids.push({ ...q, mesh: { ...q.mesh, ...placedSolid(q, layer(l.a), stands) }, meshVersion: `${version}|${q.id}` });
      const color = art.colors.get(stripKey(u.id, 0));
      l.tabs.forEach(([a, b], i) => stock(`${u.id} tab ${i}`, floor, slab(l.piece.cx + a, l.piece.cx + b, -l.a, -l.a + TAB, 0.02, 0.6 * t), color));
      if (l.post) stock(`${u.id} post`, layer(l.a), slab(l.piece.cx + l.post.x0, l.piece.cx + l.post.x1, 0, l.post.v1, -t, -0.02));
      l.struts.forEach((q, i) => {
        const c = art.colors.get(stripKey(u.id, i));
        stock(`${u.id} strip ${i}`, level(q.b), slab(q.x0, q.x1, -l.a, -q.pBack, -t, 0), c);
        stock(`${u.id} strip ${i} front`, layer(l.a), slab(q.x0, q.x1, q.b - STRUT_TAB, q.b, -2 * t, -t), c);
        const h = q.back ? t : 0.02;
        // (an end on the front of a piece carries that piece's picture, so that it does not show)
        const on = q.back ? s.layers.find((o) => o.piece.id === q.back)!.piece : null;
        const patch = on && art.patches?.get(on.id);
        if (on && patch)
          stock(`${u.id} strip ${i} back`, layer(q.pBack), slab(q.x0, q.x1, q.b - STRUT_TAB, q.b, h, h + 0.6 * t, (x, v) => [(x - on.cx + on.w / 2) / on.w, (on.h - v) / on.h]), undefined, { image: patch, offset: [0, 0], scale: [1, 1] });
        else stock(`${u.id} strip ${i} back`, q.back ? layer(q.pBack) : wall, slab(q.x0, q.x1, q.b - STRUT_TAB, q.b, h, h + 0.6 * t), c);
      });
    }

    // (a part as it was with other pieces standing: the same glue may not be worked out for two of them at once)
    for (const [key, part] of made) if (part.glued && !used.has(key)) (part.stop(), made.delete(key));
    return {
      ...rest,
      version,
      widthMm: W,
      heightMm: H,
      // (framed for the open card, so that it does not jump while it opens)
      topMm: H,
      sheets,
      solids,
      flatGlow: false,
      camera: { ...rest.camera, target: [W / 2, -H * 0.45, H * 0.3] },
    };
  };
  return Object.assign(pose, {
    settled: async () => void (await Promise.all([...made.values()].map((part) => part.settled()))),
    stop: () => { for (const part of made.values()) part.stop(); made.clear(); },
  });
}

function placedSolid(q: Solid3D, f: Frame, how: (x: number, y: number, z: number) => V3): { position: Float32Array; normal: Float32Array } {
  const index = q.mesh.index;
  const out = place({ position: q.mesh.position, normal: q.mesh.normal, uv: new Float32Array(0), paperMm: new Float32Array(0), edgeMm: new Float32Array(0), index, groups: [] }, f, how);
  return { position: out.position, normal: out.normal };
}
