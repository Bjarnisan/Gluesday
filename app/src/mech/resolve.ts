/**
 * Reads the mechanisms from the card: what moves, what rides on it, how far it goes, and what would not work with real paper.
 * Pure: `Geo` says where the cut pieces are (geo.ts asks the engine; tests make their own).
 *
 * What a piece is stuck to: the topmost thing under its middle, as with real glue. If that belongs to a moving part the piece
 * rides along. Somebody can also say it outright (`moves.on`).
 */
import { pointInRings } from '../geometry/polygon';
import { groupIndex } from '../model/groups';
import type { ID, Layer, MechKind, Project, Vec2 } from '../model/types';
import { edgeHolds, pinBurnt } from './burnt';
import { STRING_MM, apply, frameToLocal, gain, hingeMm, inv, layerToCard, mul, scaling, shift, type Mat } from './frames';
import { FOOT_MM, STOP_MM, type Box } from './make';
import { MAIN_PART, MECH_NAMES, STILL_PARTS } from './tag';

export interface Geo {
  /** The cut outlines, canvas px: a list of rings (outside and holes) for each piece of the layer. Null: not cut yet. */
  rings(id: ID): Vec2[][][] | null;
}

export interface Carrier {
  mech: ID;
  part: string;
}

export interface Mech {
  id: ID;
  kind: MechKind;
  name: string;
  /** Frame (mm) of the mechanism at rest -> canvas px. flap: crease; pullup: the pocket's mouth; wheel: its pin; jack: the string. */
  frame: Mat;
  /** flap: from crease to free edge. pullup: from the mouth to the bottom of the pocket. wheel: radius. jack: length of an arm. */
  len: number;
  wid: number;
  /** How far the strip or the string goes, mm. */
  travel: number;
  /** Where the fingers go, in the frame. */
  hold: Vec2;
  /** Wheel: how many pictures it has, so that a click brings the next one. */
  stops: number;
  /** Pull-up: how far it is held up right now, mm. */
  up: number;
  /** The frame of each moving part (mm -> canvas px). */
  parts: Map<string, Mat>;
  /** Everything it can reach, canvas px. */
  reach: { x: number; y: number; r: number };
  /** Its own pieces and the ones that ride on it. */
  ids: ID[];
  seed: number;
  /** What would not work with real paper. */
  problems: string[];
}

export interface Resolved {
  mechs: Mech[];
  carrier: Map<ID, Carrier>;
}

const NONE: Resolved = { mechs: [], carrier: new Map() };
const inside = (rings: readonly (readonly Vec2[])[], x: number, y: number): boolean => pointInRings(x, y, rings);

export const boxOfRings = (pieces: readonly (readonly (readonly Vec2[])[])[] | null): Box | null => {
  let b: Box | null = null;
  for (const piece of pieces ?? [])
    for (const ring of piece)
      for (const [x, y] of ring) {
        if (!b) b = { x0: x, y0: y, x1: x, y1: y };
        else {
          if (x < b.x0) b.x0 = x;
          if (x > b.x1) b.x1 = x;
          if (y < b.y0) b.y0 = y;
          if (y > b.y1) b.y1 = y;
        }
      }
  return b;
};

/** Is it part of the picture (or only taken off for a moment)? */
export const isThere = (gi: ReturnType<typeof groupIndex>, l: Layer): boolean => gi.visible(l) || !!l.moves?.off;

const quote = (l: Layer): string => `“${l.name.length > 24 ? `${l.name.slice(0, 23)}…` : l.name}”`;

export function resolveMechanisms(p: Project, geo: Geo): Resolved {
  if (!p.layers.some((l) => l.moves && !l.moves.on)) return NONE;
  const k = p.canvas.dpi / 25.4;
  const gi = groupIndex(p);
  const layers = p.layers.filter((l) => isThere(gi, l));
  const mechs: Mech[] = [];
  const byId = new Map<ID, Mech>();
  const own = (id: ID, part: string) => layers.find((l) => l.moves?.id === id && !l.moves.on && l.moves.part === part);

  for (const l of layers) {
    const t = l.moves;
    if (!t || t.on || t.part !== MAIN_PART[t.kind] || byId.has(t.id)) continue;
    const m = read(p, l, own, (id) => layers.find((q) => q.moves?.id === id && !q.moves.on && q.moves.part === 'string' && !!q.moves.at), k, geo);
    if (!m) continue;
    mechs.push(m);
    byId.set(m.id, m);
  }

  // --- what everything is stuck to -----------------------------------------------------------------------------------------
  const carrier = new Map<ID, Carrier>();
  const below: { l: Layer; rings: Vec2[][][]; box: Box }[] = [];
  for (const l of layers) {
    const rings = l.kind === 'glitter' ? null : geo.rings(l.id);
    const box = boxOfRings(rings);
    const t = l.moves;
    const m = t && byId.get(t.id);
    if (t && m && (m.parts.has(t.part) || STILL_PARTS.includes(t.part))) carrier.set(l.id, { mech: m.id, part: t.part });
    else if (box) {
      const cx = (box.x0 + box.x1) / 2;
      const cy = (box.y0 + box.y1) / 2;
      for (let i = below.length - 1; i >= 0; i--) {
        const q = below[i];
        if (cx < q.box.x0 || cx > q.box.x1 || cy < q.box.y0 || cy > q.box.y1) continue;
        if (!q.rings.some((r) => inside(r, cx, cy))) continue;
        const c = carrier.get(q.l.id);
        if (c) carrier.set(l.id, c);
        break;
      }
    }
    // (a door that is off for the moment holds nothing)
    if (rings && box && !t?.off) below.push({ l, rings, box });
  }
  for (const m of mechs) m.ids = layers.filter((l) => carrier.get(l.id)?.mech === m.id).map((l) => l.id);
  for (const m of mechs) if (m.kind === 'wheel') m.stops = pictures(m, carrier, below);
  for (const m of mechs) check(p, m, layers, carrier, below, k);
  return { mechs, carrier };
}

/** Does it move when the thing is used? */
export const rides = (r: Resolved, id: ID): boolean => {
  const c = r.carrier.get(id);
  return !!c && !STILL_PARTS.includes(c.part);
};

function read(p: Project, l: Layer, own: (id: ID, part: string) => Layer | undefined, beadOf: (id: ID) => Layer | undefined, k: number, geo: Geo): Mech | null {
  const t = l.moves!;
  const M = layerToCard(l);
  const box = t.box ?? null;
  const base = { id: t.id, kind: t.kind, name: MECH_NAMES[t.kind], stops: 1, up: 0, ids: [], seed: l.seed >>> 0, problems: [], travel: 0 };
  if (t.kind === 'flap') {
    if (!box) return null;
    const side = t.side ?? 'left';
    const local = frameToLocal(box, side, k);
    const frame = mul(M, local);
    const flat = side === 'left' || side === 'right';
    const full = (flat ? box[2] - box[0] : box[3] - box[1]) / k;
    const len = full - hingeMm(full);
    const wid = (flat ? box[3] - box[1] : box[2] - box[0]) / k;
    const hold: Vec2 = t.at ? apply(inv(local), t.at) : [len * 0.94, 0];
    const [x, y] = apply(frame, [0, 0]);
    // the fold burnt through: the door lies where it is
    if (!edgeHolds(p, [l], Array.from({ length: 24 }, (_, i) => apply(frame, [0.4, ((i + 0.5) / 24 - 0.5) * wid])))) return null;
    return { ...base, frame, len, wid, hold, parts: new Map([['door', frame]]), reach: { x, y, r: Math.hypot(len + 6, wid / 2) * gain(frame) * 1.12 } };
  }
  if (t.kind === 'pullup') {
    const s = own(t.id, 'slider');
    if (!box || !s?.moves?.box) return null;
    const frame = mul(M, mul(shift((box[0] + box[2]) / 2, box[1]), scaling(k)));
    const back = mul(inv(frame), layerToCard(s));
    const sb = s.moves.box;
    const up = (s.moves.up ?? 0) / k;
    const foot = apply(back, [(sb[0] + sb[2]) / 2, sb[3]]);
    const lip = apply(back, s.moves.at ?? [(sb[0] + sb[2]) / 2, sb[1] + 4 * k]);
    const len = (box[3] - box[1]) / k;
    const travel = Math.max(0, foot[1] + up - FOOT_MM - STOP_MM);
    const [x, y] = apply(frame, [0, 0]);
    // the pocket is what holds the strip: without its glued sides and bottom the strip just lies there
    const half = (box[2] - box[0]) / k / 2 - 1;
    const rim = [0.15, 0.35, 0.55, 0.75, 0.95].flatMap((t): Vec2[] => [apply(frame, [-half, t * len]), apply(frame, [half, t * len]), apply(frame, [(t - 0.55) * 2 * half, len - 1])]);
    if (!edgeHolds(p, [l], rim, 0.6)) return null;
    return { ...base, frame, len, wid: (box[2] - box[0]) / k, travel, up, hold: [lip[0], lip[1] + up], parts: new Map([['slider', frame]]), reach: { x, y, r: (len + travel + 20) * gain(frame) } };
  }
  if (t.kind === 'wheel') {
    if (!box) return null;
    const frame = mul(M, mul(shift(t.at?.[0] ?? (box[0] + box[2]) / 2, t.at?.[1] ?? (box[1] + box[3]) / 2), scaling(k)));
    const len = (box[2] - box[0]) / 2 / k;
    const [x, y] = apply(frame, [0, 0]);
    const s = gain(frame);
    if (pinBurnt(p, [l, own(t.id, 'cover')], [x, y], 4 * s)) return null;
    // the finger goes where the wheel sticks out furthest from under its cover
    const cover = own(t.id, 'cover');
    const cr = cover ? geo.rings(cover.id) : null;
    let best = -Infinity;
    let hold: Vec2 = [0, len - 1.5];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * 2 * Math.PI;
      let free = 0;
      for (let r = len; r > len * 0.5; r -= 0.5) {
        // (a finger is wider than a slit)
        const hidden = [-2.5, 0, 2.5].some((w) => cr?.some((q) => inside(q, x + (Math.cos(a) * r - Math.sin(a) * w) * s, y + (Math.sin(a) * r + Math.cos(a) * w) * s)));
        if (hidden) break;
        free += 0.5;
      }
      // (straight down is where a hand comes from)
      const v = free + Math.sin(a) * 0.4;
      if (v > best) {
        best = v;
        const q = apply(inv([frame[0], frame[1], frame[2], frame[3], 0, 0]), [Math.cos(a) * s * (len - Math.min(free, 4) / 2), Math.sin(a) * s * (len - Math.min(free, 4) / 2)]);
        hold = q;
      }
    }
    return { ...base, frame, len, wid: best, hold, parts: new Map([['disc', frame]]), reach: { x, y, r: (len + 4) * s } };
  }
  // the jumping jack
  const parts = new Map<string, Mat>();
  let len = 0;
  for (const part of ['armL', 'armR', 'legL', 'legR']) {
    const q = own(t.id, part);
    if (!q?.moves?.at) continue;
    const f = mul(layerToCard(q), mul(shift(q.moves.at[0], q.moves.at[1]), scaling(k)));
    // (the pin goes through the limb and the body: burnt out of either, the limb hangs on nothing and stays put)
    if (pinBurnt(p, [l, q], apply(f, [0, 0]), 4 * k)) continue;
    parts.set(part, f);
    if (q.moves.box) len = Math.max(len, ((q.moves.box[3] - q.moves.at[1]) / k) * (gain(f) / k));
  }
  if (!parts.size) return null;
  // (the bead is the string piece with a place to hold)
  const cord = own(t.id, 'string');
  const frame = mul(cord ? layerToCard(cord) : M, scaling(k));
  const bead = beadOf(t.id);
  parts.set('string', frame);
  const [x, y] = apply(M, box ? [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2] : [0, 0]);
  return { ...base, frame, len, wid: 0, travel: STRING_MM, hold: bead ? apply(inv(frame), [bead.transform.x, bead.transform.y]) : [0, 0], parts, reach: { x, y, r: (Math.max(len, 20) + 60) * k } };
}

/** Pieces lying in the same direction from the pin are one picture. */
function pictures(m: Mech, carrier: ReadonlyMap<ID, Carrier>, all: readonly { l: Layer; box: Box }[]): number {
  const back = inv(m.frame);
  const at = all
    .filter((q) => carrier.get(q.l.id)?.part === 'disc' && carrier.get(q.l.id)?.mech === m.id && (!q.l.moves || q.l.moves.on))
    .map((q) => apply(back, [(q.box.x0 + q.box.x1) / 2, (q.box.y0 + q.box.y1) / 2]))
    .filter(([x, y]) => Math.hypot(x, y) > m.len * 0.2)
    .map(([x, y]) => Math.atan2(y, x))
    .sort((a, b) => a - b);
  const gaps = at.filter((a, i) => (i ? a - at[i - 1] : a + 2 * Math.PI - at[at.length - 1]) > 0.35).length;
  return Math.max(1, gaps);
}

const FAR = 1.6;

function check(p: Project, m: Mech, layers: readonly Layer[], carrier: ReadonlyMap<ID, Carrier>, all: readonly { l: Layer; rings: Vec2[][][]; box: Box }[], k: number): void {
  const say = (s: string) => {
    if (!m.problems.includes(s)) m.problems.push(s);
  };
  const W = p.canvas.widthPx;
  const H = p.canvas.heightPx;
  const onCard = ([x, y]: Vec2, slack = FAR * k) => x >= -slack && y >= -slack && x <= W + slack && y <= H + slack;
  const mine = all.filter((q) => m.ids.includes(q.l.id));
  const thick = (l: Layer): boolean => (l.kind === 'craft' && l.craft !== 'pin') || l.look.glue?.type === 'foam-pads' || l.elevationMm > 1.5;
  const flat = (l: Layer): string => (l.kind === 'craft' ? '' : ' Glue it flat, without foam pads.');
  const back = inv(m.frame);

  if (m.kind === 'flap') {
    if (!onCard(apply(m.frame, [0, -m.wid / 2])) || !onCard(apply(m.frame, [0, m.wid / 2]))) say('The door hangs from the edge of the card, or beyond it. The strip it is glued by needs card behind it.');
    const door = mine.find((q) => q.l.moves && !q.l.moves.on && q.l.moves.part === 'door');
    let held = 0;
    if (door) for (let y = -m.wid / 2 + 0.5; y < m.wid / 2; y++) if (door.rings.some((r) => inside(r, ...apply(m.frame, [0, y])))) held++;
    if (door && held < Math.min(8, m.wid * 0.4)) say(`${quote(door.l)} has hardly any paper where it folds, so it would tear off. Hang it from another edge, or hide it behind a door instead.`);
    const doorAt = layers.findIndex((l) => l.moves?.id === m.id && !l.moves.on && l.moves.part === 'door');
    for (const q of all) {
      if (carrier.get(q.l.id)?.part === 'door' || layers.indexOf(q.l) < doorAt) continue;
      let across = 0;
      let out = false;
      for (const ring of q.rings.flat())
        ring.forEach((c, i) => {
          const [x0, y0] = apply(back, c);
          const [x1, y1] = apply(back, ring[(i + 1) % ring.length]);
          const n = Math.min(200, Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 2)));
          for (let s = 0; s < n; s++) {
            const x = x0 + ((x1 - x0) * s) / n;
            if (x > 3 && x < m.len && Math.abs(y0 + ((y1 - y0) * s) / n) < m.wid / 2) across = Math.max(across, x);
            else out = true;
          }
        });
      // (tape over the crease is what holds a door at Daycare)
      if (across > 9 && out) say(`${quote(q.l)} is stuck across the door and holds it shut. Put it on the door, or beside it.`);
    }
  }
  if (m.kind === 'pullup') {
    for (const c of [[-m.wid / 2, 0], [m.wid / 2, 0], [-m.wid / 2, m.len], [m.wid / 2, m.len]] as Vec2[]) if (!onCard(apply(m.frame, c))) say('The pocket runs off the card. It has to be glued down along both sides and along the bottom.');
    if (m.travel < 8) say('There is hardly any room to pull. Make the pocket taller, or put the strip further down in it.');
    const pocketAt = layers.findIndex((l) => l.moves?.id === m.id && !l.moves.on && l.moves.part === 'pocket');
    for (const q of mine) {
      if (carrier.get(q.l.id)?.part !== 'slider' || (q.l.moves && !q.l.moves.on)) continue;
      const xs = q.rings.flat(2).map((c) => apply(back, c)[0]);
      if (Math.max(...xs) - Math.min(...xs) > m.wid - 3 || Math.max(...xs) > m.wid / 2 - 1 || Math.min(...xs) < -m.wid / 2 + 1) say(`${quote(q.l)} is wider than the pocket, or beside it, and catches on the glued sides.`);
      if (thick(q.l)) say(`${quote(q.l)} is too thick to slide into a paper pocket.${flat(q.l)}`);
      if (layers.indexOf(q.l) > pocketAt && !m.up) say(`${quote(q.l)} lies in front of the pocket, so it cannot slip down behind it. Send it backward.`);
    }
  }
  if (m.kind === 'wheel') {
    const cover = mine.find((q) => q.l.moves?.part === 'cover' && !q.l.moves.on);
    const [cx, cy] = apply(m.frame, [0, 0]);
    if (!onCard([cx, cy], -2 * k)) say('The pin has no card behind it. Move the wheel further onto the card.');
    if (cover && m.wid < 2) say('No finger can reach the wheel: it is quite hidden under its cover. Let its edge stick out.');
    if (cover && boxOfRings(cover.rings)!.x1 - boxOfRings(cover.rings)!.x0 < 2 * m.len * gain(m.frame) + 2 * k && boxOfRings(cover.rings)!.y1 - boxOfRings(cover.rings)!.y0 < 2 * m.len * gain(m.frame) + 2 * k) say('The wheel is as large as its cover, so there is nowhere left to glue the cover down.');
    if (cover && !cover.rings.some((r) => inside(r, cx, cy))) say('The window lies over the middle of the wheel. The pin has to go through the cover there.');
    if (cover) for (const q of mine) if (carrier.get(q.l.id)?.part === 'disc' && thick(q.l)) say(`${quote(q.l)} is too thick to turn under the cover.${flat(q.l)}`);
  }
  if (m.kind === 'jack') {
    const body = mine.filter((q) => carrier.get(q.l.id)?.part === 'body');
    for (const [part, name] of [['armL', 'left arm'], ['armR', 'right arm'], ['legL', 'left leg'], ['legR', 'right leg']] as const) {
      const f = m.parts.get(part);
      if (!f) continue;
      const [x, y] = apply(f, [0, 0]);
      const hit = (px: number, py: number) => body.some((q) => q.rings.some((r) => inside(r, px, py)));
      if (!hit(x, y)) say(`The pin of the ${name} misses the body, so nothing holds it.`);
      else if ([0, 1, 2, 3, 4, 5, 6, 7].filter((i) => hit(x + Math.cos((i * Math.PI) / 4) * 2.2 * k, y + Math.sin((i * Math.PI) / 4) * 2.2 * k)).length < 6) say(`The pin of the ${name} is so near the edge of the body that the paper tears there.`);
    }
    if (!mine.some((q) => q.l.moves?.part === 'string')) say('The string is gone. Without it nobody can make it jump.');
  }
}
