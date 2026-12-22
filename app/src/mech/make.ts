/**
 * Puts a ready-made mechanism on the card: ordinary paper pieces with a tag (tag.ts), built the way the real ones are.
 * Pure: takes a project, gives the new pieces and their order. Measures in mm; `F` = the frame of the mechanism (frames.ts).
 *
 *  door      a flap with a scored strip glued down along one edge and a small lip to lift it by
 *  pull-up   a strip with a lip on top and a wide foot, behind a pocket that is glued along its sides and bottom. The foot is
 *            wider than the opening the two stops leave at the top, so it cannot be pulled right out
 *  jack      arms and legs hang behind the body on split pins; one string joins their short ends above the pins
 *  wheel     a disc with a toothed edge between the card and a cover with a window, on one split pin; it sticks out so a
 *            finger can reach it
 */
import { createShapeLayer, createTapeLayer } from '../model/factory';
import { createCraftLayer } from '../craftbox/model';
import { newGroupId } from '../model/groups';
import { relinearise } from '../model/groupsHeal';
import { SLIP_SD_LIMIT, taskSkill } from '../model/skillTasks';
import type { GroupSet } from '../model/groups';
import type { ID, Layer, MechKind, MoveTag, Project, ShapeLayer, Vec2 } from '../model/types';
import { Rng, newId, randomSeed } from '../util/random';
import { frameToLocal, hingeMm, type Side } from './frames';
import { MECH_NAMES } from './tag';

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface MakeArgs {
  kind: MechKind;
  /** The picked pieces it is made around, bottom to top (may be empty). */
  pick: readonly ID[];
  /** Where a piece is, canvas px. */
  boxOf: (id: ID) => Box | null;
  /** Without a pick: where it goes (canvas px); default the middle of the card. */
  at?: Vec2;
  /** The n-th paper colour. */
  color: (n: number) => string;
  /** 0 Daycare .. 1 God-like. */
  skill: number;
  /** A door over the picked pieces, or the picked piece itself as the door. */
  own?: boolean;
}

export type Made = { ok: true; layers: Layer[]; groups: GroupSet | undefined; ids: ID[]; id: ID; label: string } | { ok: false; reason: string };

/** Below this skill it is held together with tape. */
const TAPED_BELOW = 0.2;
/** Room around what is behind a door or in a pocket. */
const DOOR_MARGIN = 4;
export const STOP_MM = 3;
export const FOOT_MM = 8;
export const LIP_MM = 9;

const arc = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n: number): Vec2[] =>
  Array.from({ length: n + 1 }, (_, i): Vec2 => {
    const a = a0 + ((a1 - a0) * i) / n;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  });
const PI = Math.PI;
export const circlePts = (cx: number, cy: number, r: number, n = 48, ry = r): Vec2[] => arc(cx, cy, r, ry, 0, 2 * PI * (1 - 1 / n), n - 1);

/** The outline of a made door, in the frame of its hinge (x away from the crease, y along it), mm. */
export function doorOutline(len: number, wid: number, glue: number): Vec2[] {
  const g = Math.min(7, wid * 0.24);
  return [[-glue, -wid / 2], [len, -wid / 2], ...arc(len, 0, 4.2, g, -PI / 2, PI / 2, 10), [len, wid / 2], [-glue, wid / 2]];
}

/** The mm outline as a polygon layer's points (its own px, y down). */
const px = (pts: readonly Vec2[], k: number): Vec2[] => pts.map(([x, y]): Vec2 => [x * k, y * k]);

/** Gives a made door its outline for the edge it hangs from. */
export function shapeDoor(l: Pick<ShapeLayer, 'points' | 'width' | 'height' | 'moves'>, side: Side, k: number): void {
  const tag = l.moves!;
  const [x0, y0, x1, y1] = tag.box!;
  const flat = side === 'left' || side === 'right';
  const len = (flat ? x1 - x0 : y1 - y0) / k;
  const wid = (flat ? y1 - y0 : x1 - x0) / k;
  const glue = hingeMm(len);
  const m = frameToLocal(tag.box!, side, k);
  const map = ([x, y]: Vec2): Vec2 => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  l.points = doorOutline(len - glue, wid, glue).map(map);
  l.moves = { ...tag, side, at: map([len - glue + 1.5, 0]) };
}

function sheet(p: Project, name: string, color: string, pts: readonly Vec2[], at: Vec2, k: number, moves: MoveTag): ShapeLayer {
  const l = createShapeLayer(p, 'polygon', color);
  l.name = name;
  l.points = px(pts, k);
  const xs = pts.map((q) => q[0]);
  const ys = pts.map((q) => q[1]);
  l.width = Math.max(1, Math.round((Math.max(...xs) - Math.min(...xs)) * k));
  l.height = Math.max(1, Math.round((Math.max(...ys) - Math.min(...ys)) * k));
  l.transform = { x: at[0], y: at[1], rotation: 0, scale: 1, flipX: false };
  l.elevationMm = 0;
  l.look = { paper: { type: 'cardstock', tint: null } };
  l.moves = moves;
  return l;
}

const boxTag = (x0: number, y0: number, x1: number, y1: number, k: number): MoveTag['box'] => [x0 * k, y0 * k, x1 * k, y1 * k];

const union = (boxes: readonly (Box | null)[]): Box | null => {
  const b = boxes.filter((x): x is Box => !!x);
  return b.length ? { x0: Math.min(...b.map((x) => x.x0)), y0: Math.min(...b.map((x) => x.y0)), x1: Math.max(...b.map((x) => x.x1)), y1: Math.max(...b.map((x) => x.y1)) } : null;
};

/** A hand puts the whole thing down a little beside the spot and a little crooked (as state/placeByHand does for one piece). */
function slip(layers: readonly Layer[], c: Vec2, skill: number, k: number, rng: Rng): void {
  const { posSdMm, rotSdDeg } = taskSkill(skill, 'place.piece').measures;
  const g = () => Math.max(-SLIP_SD_LIMIT, Math.min(SLIP_SD_LIMIT, rng.gauss()));
  if (!(posSdMm.value > 0) && !(rotSdDeg.value > 0)) return;
  const dx = g() * posSdMm.value * 0.5 * k;
  const dy = g() * posSdMm.value * 0.5 * k;
  const a = (g() * rotSdDeg.value * 0.5 * PI) / 180;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  for (const l of layers) {
    const x = l.transform.x - c[0];
    const y = l.transform.y - c[1];
    l.transform = { ...l.transform, x: c[0] + x * cos - y * sin + dx, y: c[1] + x * sin + y * cos + dy, rotation: l.transform.rotation + a };
  }
}

interface Plan {
  /** Below the picked pieces, above them. */
  under: Layer[];
  over: Layer[];
  /** How the picked pieces change. */
  moved?: Map<ID, (l: Layer) => Layer>;
  /** The picked pieces belong to the mechanism (else they stay as they are). */
  takes: boolean;
  label: string;
}

const nudge = (dx: number, dy: number, tag?: MoveTag) => (l: Layer): Layer => ({ ...l, transform: { ...l.transform, x: l.transform.x + dx, y: l.transform.y + dy }, ...(tag ? { moves: tag } : {}) });

export function makeMechanism(p: Project, a: MakeArgs): Made {
  const k = p.canvas.dpi / 25.4;
  const W = p.canvas.widthPx / k;
  const H = p.canvas.heightPx / k;
  const id = newId('m_');
  const picked = p.layers.filter((l) => a.pick.includes(l.id) && l.kind !== 'glitter' && l.kind !== 'glue' && !(l.moves && !l.moves.on));
  const b = union(picked.map((l) => a.boxOf(l.id)));
  const box = b && { x0: b.x0 / k, y0: b.y0 / k, x1: b.x1 / k, y1: b.y1 / k };
  const at: Vec2 = a.at ? [a.at[0] / k, a.at[1] / k] : [W / 2, H / 2];
  const rng = new Rng(randomSeed());
  const plan = { flap, pullup, jack, wheel }[a.kind]();
  if (typeof plan === 'string') return { ok: false, reason: plan };

  const taken = new Set(plan.takes ? picked.map((l) => l.id) : []);
  const mine = plan.takes ? picked.map((l) => plan.moved?.get(l.id)?.(l) ?? l) : [];
  const block = [...plan.under, ...mine, ...plan.over];
  const top = plan.takes && picked.length ? p.layers.findIndex((l) => l.id === picked[picked.length - 1].id) : p.layers.length - 1;
  const layers = [...p.layers.slice(0, top + 1).filter((l) => !taken.has(l.id)), ...block, ...p.layers.slice(top + 1).filter((l) => !taken.has(l.id))];
  let groups = p.groups;
  if (block.length > 1) {
    const gid = newGroupId(p);
    const parent: Record<ID, ID> = { ...(p.groups?.parent ?? {}) };
    for (const l of block) parent[l.id] = gid;
    const list = [...(p.groups?.list ?? []), { id: gid, name: MECH_NAMES[a.kind], visible: true, locked: false }];
    const held = new Set(Object.values(parent));
    groups = { v: 1, list: list.filter((g) => held.has(g.id)), parent };
  }
  return { ok: true, layers: relinearise(layers, groups), groups, ids: block.map((l) => l.id), id, label: plan.label };

  function tag(part: string, extra: Partial<MoveTag> = {}): MoveTag {
    return { v: 1, id, kind: a.kind, part, ...extra };
  }

  /** At Daycare tape holds it, laid by the same hand. */
  function tape(x: number, y: number, deg: number, len: number, part: string): Layer[] {
    if (a.skill >= TAPED_BELOW) return [];
    const t = createTapeLayer(p, x * k, y * k, ((deg + rng.range(-14, 14)) * PI) / 180);
    t.lengthMm = len;
    t.widthMm = 12;
    t.laid = { v: 1, skill: a.skill };
    t.moves = tag(part, { on: true });
    return [t];
  }

  function flap(): Plan | string {
    if (a.own) {
      const one = picked.length === 1 ? picked[0] : null;
      if (!one || !box) return 'Pick one piece to open like a door.';
      const mirrored = !!one.transform.flipX;
      return { under: [], over: [], takes: true, label: 'Open it like a door', moved: new Map([[one.id, (l: Layer) => ({ ...l, moves: tag('door', { side: mirrored ? 'right' : 'left', box: localBox(l, a.boxOf(l.id)!) }) }) as Layer]]) };
    }
    const r = box ? { x0: box.x0 - DOOR_MARGIN, y0: box.y0 - DOOR_MARGIN, x1: box.x1 + DOOR_MARGIN, y1: box.y1 + DOOR_MARGIN } : { x0: at[0] - 19, y0: at[1] - 23, x1: at[0] + 19, y1: at[1] + 23 };
    if (r.x1 - r.x0 < 16) [r.x0, r.x1] = [(r.x0 + r.x1) / 2 - 8, (r.x0 + r.x1) / 2 + 8];
    if (r.y1 - r.y0 < 16) [r.y0, r.y1] = [(r.y0 + r.y1) / 2 - 8, (r.y0 + r.y1) / 2 + 8];
    // it hangs on the left, unless there is more card to glue it to on the right
    const side: Side = r.x0 < 5 && W - r.x1 > r.x0 ? 'right' : 'left';
    if (box) {
      const glue = hingeMm(r.x1 - r.x0);
      if (side === 'left') r.x0 -= glue;
      else r.x1 += glue;
    }
    const w = r.x1 - r.x0;
    const h = r.y1 - r.y0;
    const c: Vec2 = [((r.x0 + r.x1) / 2) * k, ((r.y0 + r.y1) / 2) * k];
    const door = sheet(p, 'Door', a.color(0), [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], c, k, tag('door', { side, box: boxTag(-w / 2, -h / 2, w / 2, h / 2, k) }));
    shapeDoor(door, side, k);
    const hx = side === 'left' ? r.x0 : r.x1;
    const over: Layer[] = [door, ...tape(hx, r.y0 + h * 0.24, 0, 15, 'still'), ...tape(hx, r.y0 + h * 0.8, 0, 13, 'still')];
    slip(over, c, a.skill, k, rng);
    return { under: [], over, takes: false, label: 'Add a door' };
  }

  function pullup(): Plan | string {
    const fw = box ? box.x1 - box.x0 : 30;
    const fh = box ? box.y1 - box.y0 : 30;
    const pw = Math.max(26, fw + 10);
    const ph = fh + FOOT_MM + STOP_MM + 10;
    if (pw > W - 2) return 'That is too wide to pull out of a pocket on this card. Make it narrower first.';
    if (ph + LIP_MM > H - 2) return 'That is too tall to hide in a pocket on this card. Make it smaller first.';
    // held up, the figure stands about where it is now; the pocket goes under it, as far as the card has room
    let mouth = box ? box.y1 + 2 : at[1] + 2;
    mouth = Math.max(LIP_MM + 1, Math.min(mouth, H - 2 - ph));
    const cx = Math.max(pw / 2 + 1, Math.min(W - pw / 2 - 1, box ? (box.x0 + box.x1) / 2 : at[0]));
    const o: Vec2 = [cx * k, mouth * k];
    const sw = Math.max(13, Math.min(30, fw * 0.5)) / 2;
    const foot = pw / 2 - 4;
    const bottom = ph - 3;
    const strip = sheet(
      p,
      'Pull-up strip',
      '#efe4c8',
      [...arc(0, -LIP_MM + 5, sw, 5, PI, 2 * PI, 12), [sw, bottom - FOOT_MM - 2], [foot, bottom - FOOT_MM], [foot, bottom], [-foot, bottom], [-foot, bottom - FOOT_MM], [-sw, bottom - FOOT_MM - 2]],
      o,
      k,
      tag('slider', { box: boxTag(-foot, -LIP_MM, foot, bottom, k), at: [0, (-LIP_MM + 4) * k] }),
    );
    const n = Math.min(8, sw * 0.8);
    const pocket = sheet(p, 'Pocket', a.color(0), [[-pw / 2, 0], [-n, 0], ...arc(0, 0, n, 4.5, PI, 0, 10), [n, 0], [pw / 2, 0], ...arc(pw / 2 - 2, ph - 2, 2, 2, 0, PI / 2, 4), ...arc(-pw / 2 + 2, ph - 2, 2, 2, PI / 2, PI, 4)], o, k, tag('pocket', { box: boxTag(-pw / 2, 0, pw / 2, ph, k) }));
    const over: Layer[] = [pocket, ...tape(cx - pw / 2, mouth + ph * 0.35, 90, 16, 'still'), ...tape(cx + pw / 2, mouth + ph * 0.6, 90, 18, 'still')];
    const under: Layer[] = [strip];
    if (!picked.length) {
      const star = createShapeLayer(p, 'star', a.color(1));
      star.width = star.height = Math.round(fw * k);
      star.transform = { x: o[0], y: o[1] + (3 + fh / 2) * k, rotation: 0, scale: 1, flipX: false };
      star.elevationMm = 0;
      star.moves = tag('slider', { on: true });
      under.push(star);
    }
    const dy = box ? (mouth + 3 - box.y0) * k : 0;
    const dx = box ? (cx - (box.x0 + box.x1) / 2) * k : 0;
    slip([...under, ...over], o, a.skill, k, rng);
    return { under, over, takes: true, label: 'Add a pull-up', moved: new Map(picked.map((l) => [l.id, nudge(dx, dy, tag('slider', { on: true }))])) };
  }

  function jack(): Plan | string {
    const own = picked.length > 0 && box;
    // the body: the picked pieces, or a gingerbread figure of the next colours
    const bw = own ? box.x1 - box.x0 : 26;
    const bh = own ? box.y1 - box.y0 : 48;
    if (own && Math.min(bw, bh) < 14) return 'That is too small for arms and legs on pins. Pick something bigger.';
    const cx = own ? (box.x0 + box.x1) / 2 : at[0];
    const top = own ? box.y0 : Math.max(4, at[1] - 40);
    const s = own ? Math.max(0.6, Math.min(1.7, bh / 48)) : 1;
    const c: Vec2 = [cx * k, (top + bh / 2) * k];
    const body: Layer[] = [];
    if (!own) {
      const torso = sheet(p, 'Body', a.color(0), [...arc(0, -13, 10.5, 11, 0.78 * PI, 2.22 * PI, 22), [12.5, 2], ...arc(9, 20, 4, 4, 0, PI / 2, 5), ...arc(-9, 20, 4, 4, PI / 2, PI, 5), [-12.5, 2]], c, k, tag('body', { box: boxTag(-13, -24, 13, 24, k) }));
      const eyes = createCraftLayer('eyes', c[0], c[1] - 15 * k, { sizeMm: 5 });
      eyes.moves = tag('body', { on: true });
      body.push(torso, eyes);
    }
    const under: Layer[] = [];
    const pins: Layer[] = [];
    // (a pin wants paper around it: well inside the body)
    const inset = own ? Math.min(6, bw * 0.2) : 4.5;
    for (const [part, dir, high] of [['legL', -1, false], ['legR', 1, false], ['armL', -1, true], ['armR', 1, true]] as const) {
      const w = (high ? 3.9 : 4.7) * s;
      const len = (high ? 25 : 29) * s;
      const x = cx + dir * (high ? bw / 2 - inset : Math.min(bw / 2 - inset, bw * 0.24));
      const y = own ? top + bh * (high ? 0.34 : 0.84) : top + (high ? 29 : 43);
      // the short end above the pin is where the string is tied
      const paw = circlePts(0, len, w * 1.35, 20);
      const pts: Vec2[] = high
        ? [...arc(0, -4 * s, w, w, PI, 2 * PI, 10), [w, len - w], ...paw.slice(18), ...paw.slice(0, 13), [-w, len - w]]
        : [...arc(0, -4 * s, w, w, PI, 2 * PI, 10), [w, len - w], [w + (dir > 0 ? 5 * s : 0), len - w * 0.6], [w + (dir > 0 ? 6 * s : 0), len + w * 0.8], [-w - (dir < 0 ? 6 * s : 0), len + w * 0.8], [-w - (dir < 0 ? 5 * s : 0), len - w * 0.6], [-w, len - w]];
      const limb = sheet(p, PART_LABEL[part], a.color(high ? 1 : 2), pts, [x * k, y * k], k, tag(part, { at: [0, 0], box: boxTag(-w, -4 * s - w, w, len + w, k) }));
      limb.transform.rotation = high ? -dir * 0.42 : -dir * 0.1;
      under.push(limb);
      const pin = createCraftLayer('pin', x * k, y * k, { sizeMm: 5 * Math.min(1.2, s) });
      pin.moves = tag('pin', { at: [0, 0] });
      pins.push(pin);
    }
    // the string comes down between the legs, with a bead to pull
    const y0 = top + bh * 0.5;
    const y1 = Math.min(H - 5, top + bh + 26 * s);
    const cord = createCraftLayer('yarn', cx * k, ((y0 + y1) / 2) * k, { yarn: 'cord', sizeMm: 1.1, color: '#e9dfc8', name: 'String', path: [[0, (-(y1 - y0) / 2) * k], [0.5 * k, 0], [0, ((y1 - y0) / 2) * k]] });
    cord.moves = tag('string');
    const bead = createCraftLayer('button', cx * k, y1 * k, { sizeMm: 7, color: '#c23b33', name: 'Bead' });
    bead.moves = tag('string', { at: [0, 0], on: undefined });
    under.unshift(cord, bead);
    const over = [...body, ...pins, ...tape(cx - bw * 0.3, top + bh * 0.62, 30, 14, 'body')];
    slip([...under, ...over], c, a.skill, k, rng);
    const main = own ? picked[0].id : null;
    return {
      under,
      over,
      takes: true,
      label: 'Add a jumping jack',
      moved: new Map(picked.map((l) => [l.id, (x: Layer) => ({ ...x, moves: l.id === main ? tag('body', { box: localBox(x, a.boxOf(x.id)!) }) : tag('body', { on: true }) }) as Layer])),
    };
  }

  function wheel(): Plan | string {
    const R = Math.min(26, W * 0.36, H * 0.3);
    const win = R * 0.34;
    const rad = R - win - 3.2;
    const cx = Math.max(R + 4, Math.min(W - R - 6, at[0]));
    const cy = Math.max(R + 4, Math.min(H - R - 4, at[1]));
    const o: Vec2 = [cx * k, cy * k];
    const disc = sheet(p, 'Wheel', '#f3ead2', Array.from({ length: 72 }, (_, i): Vec2 => {
      const q = ((i + 0.5) / 72) * 2 * PI;
      const r = i % 4 < 2 ? R : R - 2.2;
      return [r * Math.cos(q), r * Math.sin(q)];
    }), o, k, tag('disc', { at: [0, 0], box: boxTag(-R, -R, R, R, k) }));
    // the cover: glued to the card at the left and right of the wheel, which peeps out below for the finger
    const cw = R + 4;
    const low = R - 5;
    // (a closed slit runs from the top edge to the window, so that inside and outside are one outline)
    const hole = circlePts(0, -rad, win, 40).reverse();
    const high = -R - 3;
    const cover = sheet(p, 'Cover with a window', a.color(0), [[0.05, high], [cw, high], [cw, low], [-cw, low], [-cw, high], [-0.05, high], [-0.05, -rad - win], ...ring(hole, 9), [0.05, -rad - win]], o, k, tag('cover', { box: boxTag(-cw, high, cw, low, k) }));
    cover.look = { ...cover.look, cut: { tool: 'knife', fillHoles: false } };
    const pin = createCraftLayer('pin', o[0], o[1], { sizeMm: 5.5 });
    pin.moves = tag('pin', { at: [0, 0] });
    const under: Layer[] = [disc];
    const n = picked.length ? Math.max(3, picked.length) : 5;
    const spot = (i: number): Vec2 => {
      const q = -PI / 2 + (i / n) * 2 * PI;
      return [o[0] + rad * k * Math.cos(q), o[1] + rad * k * Math.sin(q)];
    };
    if (!picked.length)
      (['star', 'tree', 'heart', 'snowflake', 'ornament'] as const).forEach((shape, i) => {
        const l = createShapeLayer(p, shape, a.color(i + 1));
        l.width = l.height = Math.round(win * 1.4 * k);
        const [x, y] = spot(i);
        l.transform = { x, y, rotation: (i / n) * 2 * PI, scale: 1, flipX: false };
        l.elevationMm = 0;
        l.moves = tag('disc', { on: true });
        under.push(l);
      });
    const over = [cover, pin, ...tape(cx - cw, cy - 4, 90, 16, 'still'), ...tape(cx + cw, cy + 4, 90, 16, 'still')];
    slip([...under, ...over], o, a.skill, k, rng);
    const moved = new Map(
      picked.map((l, i) => {
        const q = a.boxOf(l.id);
        const [x, y] = spot(i);
        return [
          l.id,
          (z: Layer): Layer => {
            if (!q) return { ...z, moves: tag('disc', { on: true }) };
            const f = Math.min(1, (win * 1.7 * k) / Math.hypot(q.x1 - q.x0, q.y1 - q.y0));
            const turn = (i / n) * 2 * PI;
            const ox = (z.transform.x - (q.x0 + q.x1) / 2) * f;
            const oy = (z.transform.y - (q.y0 + q.y1) / 2) * f;
            return { ...z, moves: tag('disc', { on: true }), transform: { ...z.transform, scale: z.transform.scale * f, rotation: z.transform.rotation + turn, x: x + ox * Math.cos(turn) - oy * Math.sin(turn), y: y + ox * Math.sin(turn) + oy * Math.cos(turn) } };
          },
        ] as const;
      }),
    );
    return { under, over, takes: true, label: 'Add a wheel with a window', moved };
  }
}

const PART_LABEL = { armL: 'Left arm', armR: 'Right arm', legL: 'Left leg', legR: 'Right leg' } as const;

/** A closed ring started at the point `from`. */
const ring = (pts: readonly Vec2[], from: number): Vec2[] => [...pts.slice(from), ...pts.slice(0, from)];

/** A card box as the layer's own box at scale 1 (the box of a turned piece is a little roomy). */
export function localBox(l: Layer, b: Box): NonNullable<MoveTag['box']> {
  const t = l.transform;
  const sx = t.scale * (t.aspect ?? 1) * (t.flipX ? -1 : 1);
  const c = Math.cos(-t.rotation);
  const s = Math.sin(-t.rotation);
  const mx = (b.x0 + b.x1) / 2 - t.x;
  const my = (b.y0 + b.y1) / 2 - t.y;
  const lx = (mx * c - my * s) / sx;
  const ly = (mx * s + my * c) / t.scale;
  // the size of the unturned sheet whose turned box this is
  const C = Math.abs(c);
  const S = Math.abs(s);
  const w = b.x1 - b.x0;
  const h = b.y1 - b.y0;
  const det = C * C - S * S;
  const [lw, lh] = det > 0.35 ? [Math.max(w * 0.4, (w * C - h * S) / det), Math.max(h * 0.4, (h * C - w * S) / det)] : [w / (C + S), h / (C + S)];
  const hw = lw / 2 / Math.abs(sx);
  const hh = lh / 2 / Math.abs(t.scale);
  return [lx - hw, ly - hh, lx + hw, ly + hh];
}
