/**
 * Where the light of a photo comes from. The Light tab says which lamps there are, from which side they shine, how warm and how strong
 * (RigGpu); here each becomes a thing with a size, at a distance, in a room: a window with panes, a lamp shade, a flame. So light falls
 * off over the table and shadows are sharp where things touch, without a number for either.
 *
 * UNITS. As everywhere in the tracer: a white sheet at the middle of the card, under all of the light, shows about 1.
 */
import { AUTHOR_KEY_AZ } from '../../model/sceneData';
import type { EnvironmentId, LightKind, Project } from '../../model/types';
import { hexToRgb } from '../../render/util';
import type { RigGpu } from '../../render/contracts';
import { lampsFromRig, type EnvLamp } from '../../render/environment';
import { luminance, type RtLight, type RtRigLight, type V3 } from '../scene';

/** The room picture is drawn from in this many cells each way. */
export const SKY_CELLS = 128;
/** Share of the light on the card that comes from the room itself. Little, beside a window: that is what makes one side of
 * everything darker. (The live picture has about a half.) */
export const ROOM_SHARE = 0.13;
/** By day the light through the window is a little warm and what comes back from the room a little cool: shadows on white paper are
 * bluish. (Colours only: as bright as without.) */
const tint = (c: V3): V3 => c.map((x) => x / luminance(c)) as V3;
const windowTint = (k: number): V3 => tint([1 + 0.036 * k, 1, 1 - 0.068 * k]), roomTint = (k: number): V3 => tint([1 - 0.095 * k, 1, 1 + 0.173 * k]);
export const WINDOW_TINT = windowTint(1), ROOM_TINT = roomTint(1);
/**
 * In the evening nothing but the lamps lights the room, and what comes back from its walls, wood and curtains is warmer than they are. So shadows on white paper
 * are warm: red against blue 1.28 to 1.5 times that of the lit paper beside them. (A room without a colour filled them with something cooler than the lamp: 0.97.)
 */
export const WALLS: V3 = [1.12, 1, 0.74];
const BY_LAMP: readonly string[] = ['lamp', 'candle', 'fire', 'fairy'];
/** How a lamp's rectangle glows (RtLight.shape, glow()). */
export const SHAPE = { plain: 0, window: 1, round: 2, tree: 3, /** (flash.ts) */ flash: -1 } as const;

/**
 * The most light that may be lost over 150 mm of table, going away from the window (0.4 = the far side gets 40 % less). The one number
 * for "one side of the picture is darker": the window stands as far away as it takes, whatever its height. How the card bends comes on
 * top of it. OTHER: for lamps, candles and a fire. In 33 real photos of cards and sheets that lie, one side was 11 % darker than the other by day (middle; one in ten 28 %) and
 * 20 % by lamp (43 %), for a lamp stands near. Ours were 9 to 12 and 8, for this was 0.24 and 0.15: lamps 4 to 9 m away. What would go past MOST_DARKER is held back
 * photo by photo (places/limit.ts), so this need not be so low that the worst of them keeps within it.
 */
export const FALL_OFF = 0.38, FALL_OFF_OTHER = 0.55;
/**
 * The most by which one side of a bare white card may be darker than the other in the finished photo, lamps and bend together. Only here:
 * everywhere else the limit is 25 %. Real photos of a sheet by a window lose 13 to 30 % from side to side (more only right beside the window),
 * so this is the end of what is usual, and the dark corner is still white paper. (Measured by hand in finished pictures; see docs/RAYTRACING.md.) A photo with a shot number has a
 * limit of its own, as real ones do (places/limit.ts mostDarker: the owner said "as uneven as real photos are").
 */
export const MOST_DARKER = 0.3;

/** Lamps stand on or near the table, mm: closest and furthest, and how large they are for the softness that was set. */
const PLACE: Record<LightKind | 'flash', { near: number; far: number; size: number; tall: number; shape: number }> = {
  window: { near: 480, far: 1500, size: 0.36, tall: 1.35, shape: SHAPE.window }, // (near: see FALL_OFF)
  softbox: { near: 800, far: 1400, size: 0.7, tall: 1, shape: SHAPE.plain },
  lamp: { near: 450, far: 750, size: 0.55, tall: 0.8, shape: SHAPE.round },
  sun: { near: 1e6, far: 1e6, size: 1, tall: 1, shape: SHAPE.plain },
  candle: { near: 300, far: 450, size: 0.6, tall: 2.2, shape: SHAPE.round },
  fairy: { near: 900, far: 1300, size: 0.8, tall: 1.4, shape: SHAPE.round },
  fire: { near: 1200, far: 1800, size: 0.7, tall: 0.6, shape: SHAPE.round },
  flash: { near: 300, far: 600, size: 1, tall: 1, shape: SHAPE.plain },
};

/**
 * In a shot of the evening a lamp is as large as it looks from the card in a real room (half as wide as it is far away, before `hard` makes it smaller): a shade 25 cm wide at arm's length, a flame of 1 cm
 * at 40 cm, a fireplace across the rug. The fall-off of the light put it 4 to 9 m away then (FALL_OFF_OTHER; 1 to 3 m now), and with the size that goes with the Light tab's softness it was a point there, 1.1 degrees:
 * every shadow beside a piece was one flat dark tone with an edge narrower than a dot. By a window the same edge fades over 1 to 2 mm. (Measured with the letters of one card, 25 Dec: neither the
 * noise filter nor the curve nor how high the lamp hangs changes that edge, only this.) HARDER: how much smaller at the hardest; a window 0.7.
 * low: a lamp on the table beside the card shines on it from about 23 to 26 degrees (the shade some 35 cm up, 80 cm away; 26 to 31 before), so a shadow is up to twice as wide as its piece stands
 * high. It hung at 36 to 42 in every shot, for that is where the Light tab has it, and all shadows were narrow.
 */
const LOOKS: Partial<Record<LightKind | 'flash', { half: number; tall: number; low?: number }>> = { lamp: { half: 0.21, tall: 0.8, low: 22 }, candle: { half: 0.017, tall: 2.4 }, fire: { half: 0.2, tall: 0.6 } };
const HARDER = 0.5;

/** In a shot the tree lights are a tree in the room: how far off, half as wide as it is, how much taller than wide. (As far as the rig goes they are one bulb: that made a second hard shadow.) */
const TREE = { near: 1800, far: 2600, half: 450, tall: 1.5 };

/** As glow() in wgsl.ts, luminance only. */
export function glow(shape: number, a: number, b: number): number {
  // (the lights of a tree: as they light the card, falling to nothing at the rim. What mirrors them sees each by itself: wgsl.ts glowSeen)
  if (shape === SHAPE.tree) return Math.max(0, 1 - a * a - b * b);
  if (shape === SHAPE.round) return a * a + b * b > 1 ? 0 : 1 - 0.35 * (a * a + b * b);
  if (shape === SHAPE.window) {
    const cell = (x: number, n: number): number => {
      const f = ((x * 0.5 + 0.5) * n) % 1;
      return Math.min(f, 1 - f) / n;
    };
    if (Math.min(cell(a, 2), cell(b, 3) * 1.2) < 0.018) return 0.03;
    const t = Math.min(1, Math.max(0, (b + 0.75) / 1.1)), s = t * t * (3 - 2 * t);
    return 0.564 + (0.995 - 0.564) * s;
  }
  return 1;
}

const spots = new Map<string, Float64Array>();
/**
 * Where a lamp is asked how bright it is, N x N spots of it, three numbers each: a, b (-1..1 across and up) and its glow there. They go by its shape alone, and a shot asks the
 * same ones a hundred times. `askew`: each row a little further on.
 */
export function spotsOf(shape: number, N: number, askew = false): Float64Array {
  const name = `${shape} ${N} ${askew}`;
  let all = spots.get(name);
  if (!all) {
    spots.set(name, (all = new Float64Array(3 * N * N)));
    for (let i = 0, k = 0; i < N; i++) for (let j = 0; j < N; j++, k += 3) {
      const a = (askew ? ((i + 0.5) / N + (j * 0.618) / N) % 1 : (i + 0.5) / N) * 2 - 1, b = (askew ? ((j + 0.5) / N + (i * 0.618) / N) % 1 : (j + 0.5) / N) * 2 - 1;
      all[k] = a; all[k + 1] = b; all[k + 2] = glow(shape, a, b);
    }
  }
  return all;
}

/** What a flat white sheet at p shows of a lamp of radiance 1. */
export function flatOf(l: Pick<RtLight, 'center' | 'u' | 'v' | 'dir' | 'shape'>, p: V3): number {
  const N = 48, area = 4 * Math.hypot(...l.u) * Math.hypot(...l.v), all = spotsOf(l.shape ?? 0, N), [cx, cy, cz] = l.center, [ux, uy, uz] = l.u, [vx, vy, vz] = l.v, [nx, ny, nz] = l.dir, [px, py, pz] = p;
  let e = 0;
  for (let k = 0; k < all.length; k += 3) {
    const a = all[k], b = all[k + 1], x = cx + ux * a + vx * b - px, y = cy + uy * a + vy * b - py, z = cz + uz * a + vz * b - pz, r2 = x * x + y * y + z * z;
    e += (all[k + 2] * Math.max(0, z) * Math.max(0, -(x * nx + y * ny + z * nz))) / (r2 * r2);
  }
  return (e * area) / (N * N) / Math.PI;
}

/** A lamp is seldom right above the table: what is set higher than 33 degrees comes down, more the higher it is. `high` as below. */
export const lowered = (elDeg: number, high = 0): number => (elDeg <= 33 ? elDeg : 33 + (elDeg - 33) * (0.25 + 0.75 * high));

/**
 * How high a window stands. `high` 1: just as high as the Light tab says, short shadows and an even white; 0: it shines along the table,
 * about 26 degrees, and every bend of the paper shows. Lower still, one side of the card goes dark (MOST_DARKER). Photos differ in this
 * from shot to shot (casual.ts lightOf); one that is asked for without a number of a shot keeps the height that was set.
 */
export const windowHeight = (elDeg: number, high = 1): number => (elDeg <= 23 ? elDeg : 23 + (elDeg - 23) * (0.1 + 0.9 * high));

/** What differs in the light from shot to shot. `loss`: how much of what may be lost across the card (FALL_OFF) is lost, 0..1. */
export interface ShotLight {
  high: number;
  loss: number;
  /** How hard the main light is, 0..1: smaller (a window further off, a bare bulb), lower, and less that fills from the wall across or from a studio's other lamps. It is what draws the
   *  dark line under every piece that does not lie quite flat: beside pieces on real cards a fifth of the edges are deep in shadow. */
  hard?: number;
  /** How much of its second light (places/second.ts) a shot has, times what it would have; 0: none at all. */
  second?: number;
  /** Share of the light that comes from the room, without a direction: ROOM_SHARE beside a window, 0.4 in the middle of a bright room. */
  room?: number;
  /** The same for the camera on its inside, if it is not INTO of `turn`. */
  into?: number;
  /** For a card that stands: how high the main lamp is, 0 to 1 as `high`, however hard it is. */
  steep?: number;
  /** For a card that stands: the share it would be if it lay. Its front is to stay as light as with that (shape/standing.ts exposed). */
  lying?: number;
  /** What is otherwise when the main light is no window but a lamp, a candle or a fire. */
  dusk?: Pick<ShotLight, 'hard' | 'high' | 'room' | 'lying'> & { loss?: number };
  /** The colours of window and room, times: 1 a warm window in a cool room, -1 the other way round (a grey sky, wood and lamps indoors). In
   *  the evening the lamp is what it is and only the room changes, 0 by default. */
  tint?: number;
  /** Only for a card that stands: how far the lamps go round it, radians. (One that lies has them where the Light tab says.) */
  turn?: number;
}

/**
 * A card that stands is turned so that the light falls across its front (shape/standing.ts), whatever direction is set: all the ready lights
 * of the Light tab come from within 50 degrees of where it is usual. Who turns the light further than that wants it from elsewhere, from behind even.
 */
export const turnOf = (azimuthDeg: number): number => {
  const d = ((((azimuthDeg - AUTHOR_KEY_AZ) % 360) + 540) % 360) - 180;
  return (-Math.sign(d) * Math.max(0, Math.abs(d) - 50) * Math.PI) / 180;
};

/** "Room light" of the Light tab at which a shot is just as it came (casual.ts lightOf): what the card's style starts with, and in a room of another time of day than the style's what is usual there. */
export function usualRoomLight(lighting: Project['lighting'], style: Partial<Project['lighting']>): number {
  const evening = (l: Partial<Project['lighting']>): boolean => !!l.rig && EVENING_ROOMS.includes(l.rig.environmentId);
  return evening(lighting) === evening(style) && style.ambient !== undefined ? style.ambient : evening(lighting) ? 0.32 : 0.45;
}
/** And further to either side: more of the room and lighter shadows, or less and deeper ones. The room against the lamps changes by the same factor for every step. */
export function withRoomLight(light: ShotLight, set: number, usual: number): ShotLight {
  if (set === usual) return light;
  const k = Math.exp(3.2 * (set - usual)), by = (x: number | undefined): number | undefined => (x === undefined ? x : (x * k) / (1 - x + x * k));
  return { ...light, room: by(light.room), lying: by(light.lying), ...(light.dusk && { dusk: { ...light.dusk, room: by(light.dusk.room), lying: by(light.dusk.lying) } }) };
}

/** The colour of all light together on a white sheet at `at` (luminance 1): the lamps, and the room by its share. `warm`: keptWarmth. */
export function whiteAt(p: Placed, at: V3, warm: V3): V3 {
  const sum = [0, 0, 0];
  for (const l of p.lamps) { const f = flatOf(l, at); for (let c = 0; c < 3; c++) sum[c] += l.radiance[c] * f; }
  for (const l of p.suns) for (let c = 0; c < 3; c++) sum[c] += l.color[c];
  const own = Math.max(luminance(sum as V3), 1e-9), all = sum.map((x, c) => ((1 - p.room) * x) / own + p.room * p.shotTint[c] * warm[c]) as V3, y = luminance(all);
  return all.map((x) => x / y) as V3;
}

/**
 * The room gives `p.room` of the light instead of ROOM_SHARE. The picture of the room stays as it was made (it takes long); the lamps
 * change against it, each colour by itself. Returns what the camera has to take in more of each colour, so that white paper in the middle
 * stays as light as it was.
 */
export function shareOut(p: Placed): V3 {
  const usual = ROOM_SHARE / (1 - ROOM_SHARE), k = ((1 - p.room) / p.room) * usual;
  const by = p.shotTint.map((x, c) => x / p.roomTint[c]);
  for (const l of p.lamps) l.radiance = l.radiance.map((x, c) => (x * k) / by[c]) as V3;
  for (const l of p.suns) l.color = l.color.map((x, c) => (x * k) / by[c]) as V3;
  return by.map((x) => (x * (1 + usual)) / (k + usual)) as V3;
}

/**
 * With the camera to the inside of a card the lamp stands on the viewer's side (camera.ts `lit`, 130 degrees round), and goes only this share of `turn` further, 19 degrees
 * at most. Beyond that it comes to stand behind one of the pages: the table between them goes black, and the front of the card shows through.
 */
export const INTO = 0.6;
/** How far the lamps go round a card that the camera looks into, radians, on top of `lit`. */
export const intoTurn = (l: Pick<ShotLight, 'turn' | 'into'>): number => l.into ?? (l.turn ?? 0) * INTO;
/** All lamps go round the upright through `mid`. */
export function turned(p: Placed, mid: V3, by: number): Placed {
  const c = Math.cos(by), s = Math.sin(by), r = ([x, y, z]: V3): V3 => [c * x - s * y, s * x + c * y, z];
  for (const l of p.lamps) {
    const q = r([l.center[0] - mid[0], l.center[1] - mid[1], l.center[2]]);
    l.center = [q[0] + mid[0], q[1] + mid[1], q[2]];
    l.u = r(l.u); l.v = r(l.v); l.dir = r(l.dir);
  }
  for (const l of p.suns) l.direction = r(l.direction);
  return p;
}

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

export interface Placed {
  lamps: RtLight[];
  suns: RtRigLight[];
  /** The main lamp as the rig has it. */
  key: EnvLamp | null;
  /** What a white sheet at the middle of the card shows of all of them. */
  white: number;
  /** Colour of the light that comes from the room itself: as its picture is made, and as it is to be in this shot (shareOut). */
  roomTint: V3;
  shotTint: V3;
  /** And its share. */
  room: number;
  lying?: number;
  /** How hard the light of the shot is (ShotLight). */
  hard?: number;
}

/** The share of its light that is lost over 150 mm of table round `mid`, going away from it. */
export function fallOff(l: RtLight, mid: V3): number {
  const x = l.center[0] - mid[0], y = l.center[1] - mid[1], q = 75 / Math.max(1e-6, Math.hypot(x, y));
  return 1 - flatOf(l, [mid[0] - x * q, mid[1] - y * q, mid[2]]) / Math.max(1e-12, flatOf(l, [mid[0] + x * q, mid[1] + y * q, mid[2]]));
}

/** The rig's lamps as things round the table. `mid` = the middle of the card's face, mm. */
export function placeLamps(rig: RigGpu, mid: V3, asked: ShotLight = { high: 1, loss: 1 }): Placed {
  const lamps: RtLight[] = [], suns: RtRigLight[] = [];
  const seen = lampsFromRig(rig, mid);
  // an old card has one lamp without a kind, at no distance: it lies by a window
  if (rig.classic && seen[0]) seen[0] = { ...seen[0], kind: 'window', half: Math.max(seen[0].half, 0.35) };
  let white = 0;
  const day = seen[0]?.kind === 'window', shot: ShotLight = day ? asked : { ...asked, ...asked.dusk }, hard = shot.hard ?? 0;
  // what a white sheet shows of each. In a shot the wall across and a studio's other lamps give less, the more the harder it is, and the main light gives what
  // they lose: the sheet stays as light as it was. (Three soft lamps overhead shine under every piece: of the edges on a real card 40 % are darker than half,
  // with them 6 %, without 27 %)
  const flats = seen.map((l, i) => { const k = i > 0 && l.kind === 'window' ? 0.35 : 1; return [0, 1, 2].map((c) => rig.col[4 * i + c] * k) as V3; });
  // the flash of a camera look is for the other views: a photo has its own (flash.ts). The others give what it gave
  const own = flats.reduce((a, f, i) => a + (seen[i].kind === 'flash' ? luminance(f) : 0), 0), others = flats.reduce((a, f) => a + luminance(f), 0) - own;
  if (own) flats.forEach((f, i) => (flats[i] = f.map((x) => (seen[i].kind === 'flash' ? 0 : others > 1e-4 ? (x * (own + others)) / others : x)) as V3));
  if (own && others <= 1e-4) white = own; // (the only light: the room stays as light as it was with it)
  let lost = 0;
  if (shot.hard !== undefined && seen[0]?.kind !== 'flash') seen.forEach((l, i) => {
    // (a lamp that is on by day is weak beside the sky: by snow light an orange one gave a fifth of all light, and the table was brown)
    const indoors = day && l.kind !== 'window' && l.kind !== 'softbox' && l.kind !== 'sun' && l.kind !== 'flash';
    if (!i || (l.kind !== 'window' && l.kind !== 'softbox' && !indoors)) return;
    const less = indoors ? 0.9 : l.kind === 'window' ? 0.7 * hard : 0.6 + 0.34 * hard;
    lost += less * luminance(flats[i]);
    flats[i] = flats[i].map((x) => x * (1 - less)) as V3;
  });
  if (lost && luminance(flats[0]) > 1e-4) flats[0] = flats[0].map((x) => x * (1 + lost / luminance(flats[0]))) as V3;
  seen.forEach((l, i) => {
    // a second "window" is the light that comes back from the room on the other side: a wall, and the room here gives part of it itself
    const wall = i > 0 && l.kind === 'window';
    const flat = flats[i];
    if (luminance(flat) < 1e-4) return;
    white += luminance(flat);
    if (l.kind === 'sun') {
      suns.push({ position: null, direction: l.dir, color: flat, radius: Math.sin(0.0047), falloff: null });
      return;
    }
    const k = PLACE[l.kind], looks = shot.hard !== undefined ? LOOKS[l.kind] : undefined, az = Math.atan2(l.dir[1], l.dir[0]), set = (Math.asin(clamp(l.dir[2], 0.05, 1)) * 180) / Math.PI;
    const height = shot.steep ?? shot.high * (1 - hard), el = ((l.kind === 'flash' ? set : l.kind === 'window' && !wall ? windowHeight(set, height) : looks?.low && !wall ? Math.min(set, looks.low + Math.max(0, set - looks.low) * (0.04 + 0.08 * height)) : lowered(set, wall ? 0 : height)) * Math.PI) / 180;
    const p = rig.pos.subarray(4 * i, 4 * i + 4);
    const far = p[3] > 0.5 ? Math.hypot(p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]) : 1e9;
    const to: V3 = [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)];
    const right: V3 = [-Math.sin(az), Math.cos(az), 0];
    // a window stands upright in its wall, a lamp looks at the card
    const tree = l.kind === 'fairy' && shot.hard !== undefined, upright = l.kind === 'window' || l.kind === 'fire' || tree;
    const dir: V3 = upright ? [-Math.cos(az), -Math.sin(az), 0] : [-to[0], -to[1], -to[2]];
    const up: V3 = upright ? [0, 0, 1] : [-Math.sin(el) * Math.cos(az), -Math.sin(el) * Math.sin(az), Math.cos(el)];
    const at = (D: number): RtLight => {
      const r = tree ? TREE.half : looks ? D * looks.half * (1 - HARDER * hard) : D * Math.tan(clamp(l.half, 0.012, 0.6)) * k.size * (l.kind === 'flash' || wall ? 1 : 1 - 0.7 * hard);
      // (a window that would reach below the table is cut off there)
      const tall = upright ? Math.min(r * (tree ? TREE.tall : k.tall), to[2] * D * 0.92) : r * (looks?.tall ?? k.tall);
      return { center: [mid[0] + to[0] * D, mid[1] + to[1] * D, mid[2] + to[2] * D], u: right.map((x) => x * r) as V3, v: up.map((x) => x * tall) as V3, dir, radiance: [0, 0, 0], shape: wall ? SHAPE.plain : tree ? SHAPE.tree : k.shape, ...(l.kind === 'flash' ? { flash: true } : {}) };
    };
    let near = wall ? 1200 : tree ? TREE.near : k.near;
    const furthest = tree ? TREE.far : k.far;
    const most = (l.kind === 'window' ? FALL_OFF : FALL_OFF_OTHER) * shot.loss;
    if (l.kind !== 'flash' && !wall && !(tree && i) && fallOff(at(clamp(far, near, Math.max(near, furthest))), mid) > most) for (let a = near, b = 9000, n = 0; n < 12; n++) fallOff(at((near = (a + b) / 2)), mid) > most ? (a = near) : (b = near);
    const lamp = at(clamp(far, near, Math.max(near, furthest)));
    const g = Math.max(1e-9, flatOf(lamp, mid));
    lamp.radiance = flat.map((x, c) => (x / g) * (l.kind === 'window' && day ? (wall ? roomTint(shot.tint ?? 1) : windowTint(shot.tint ?? 1))[c] : 1)) as V3;
    const own = luminance(lamp.radiance) / luminance(flat.map((x) => x / g) as V3); // (a lamp that has a colour already: as bright as it was)
    lamp.radiance = lamp.radiance.map((x) => x / own) as V3;
    lamps.push(lamp);
  });
  const all = flats.reduce<V3>((a, f) => a.map((x, c) => x + f[c]) as V3, [1e-9, 1e-9, 1e-9]), evening = shot.hard !== undefined && BY_LAMP.includes(seen[0]?.kind);
  return { lamps, suns, key: seen[0] ?? null, white, roomTint: day ? ROOM_TINT : [1, 1, 1], shotTint: evening ? tint(all.map((x, c) => x * WALLS[c] * roomTint(0.4 * (shot.tint ?? 0))[c]) as V3) : roomTint(shot.tint ?? (day ? 1 : 0)), room: shot.room ?? ROOM_SHARE, lying: shot.lying, hard: shot.hard };
}

/** How much of a lamp's own colour a camera leaves in the picture when it balances the white by itself: candlelight stays warm. */
const KEPT = 0.3;

/** rgb to multiply the picture with (its brightness stays): 1, 1, 1 when the camera took no colour away. `kept`: more of it beside a flash, for the camera goes by that. */
export function keptWarmth(rig: Pick<RigGpu, 'col' | 'emit' | 'classic'>, kept = KEPT): V3 {
  if (rig.classic) return [1, 1, 1];
  const own = [rig.emit[0], rig.emit[1], rig.emit[2]] as V3, seen = [rig.col[0], rig.col[1], rig.col[2]] as V3;
  const a = luminance(own), b = luminance(seen);
  if (a < 1e-5 || b < 1e-5) return [1, 1, 1];
  const t = own.map((x, c) => clamp(((x / a) * b) / Math.max(1e-5, seen[c]), 0.1, 4) ** kept) as V3, l = luminance(t);
  return t.map((x) => x / l) as V3;
}

/** Rooms in which it is evening (model/sceneData.ts ENVIRONMENTS). A lamp in the kitchen or over a scanner says nothing about the hour. */
const EVENING_ROOMS: readonly EnvironmentId[] = ['warm-evening', 'christmas-evening', 'fireside', 'candles'];
/**
 * A camera makes a white card white, by day and by candlelight, and then a photo taken in the evening does not feel like one. So with these
 * as the main lamp it stops short of that, by so many stops: one sees that it is evening, and still sees all of the card.
 */
export const EVENING: Partial<Record<LightKind | 'flash', number>> = { lamp: 0.42, fairy: 0.45, candle: 0.5, fire: 0.5 };
/**
 * What the light is multiplied with after the camera has set itself: evening, and on top of it the card's own Exposure. By day, untouched: 1.
 * A dark card is not made much darker still, as a camera would not: dark letters on it have to be seen.
 */
export function exposureOf(key: Pick<EnvLamp, 'kind'> | null, { lighting: { rig }, background }: Pick<Project, 'lighting' | 'background'>): number {
  const evening = key && (key.kind !== 'lamp' || (rig && EVENING_ROOMS.includes(rig.environmentId))) ? EVENING[key.kind] ?? 0 : 0;
  const t = background.imageAssetId ? 1 : clamp((luminance(hexToRgb(background.color).map((v) => v ** 2.2) as V3) - 0.02) / 0.23, 0, 1);
  return 2 ** (clamp(rig?.exposureEv ?? 0, -1, 1) - evening * (0.35 + 0.65 * t));
}

/** How far the room is turned so that its window side is where the main lamp is. */
export const roomYaw = (rig: RigGpu, key: EnvLamp | null): number => (rig.envOn > 0.5 || !key ? rig.envYawRad : Math.atan2(-key.dir[1], key.dir[0]) - (AUTHOR_KEY_AZ * Math.PI) / 180);

/** The room round the table as a light source. */
export interface Sky {
  size: number;
  /** Radiance, hemi-octahedral, 4 floats a texel. */
  data: Float32Array<ArrayBuffer>;
  /** SKY_CELLS x SKY_CELLS x (keep, other cell, chance, 0). */
  table: Float32Array<ArrayBuffer>;
}

/** What a white sheet that faces `n` shows of a room picture: rgb; one that lies: all of it. */
export function skyFlat(px: Float32Array, size: number, n?: V3): V3 {
  const up: V3 = [0, 0, 0];
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const sx = ((i + 0.5) / size) * 2 - 1, sy = ((j + 0.5) / size) * 2 - 1;
    const x = (sx + sy) / 2, y = (sx - sy) / 2, z = 1 - Math.abs(x) - Math.abs(y), l = Math.hypot(x, y, z);
    const w = (2 / (size * size * l ** 3)) * ((n ? Math.max(0, x * n[0] + y * n[1] + z * n[2]) : z) / l) / Math.PI; // solid angle of the texel, times the cosine, over pi
    for (let c = 0; c < 3; c++) up[c] += px[(j * size + i) * 4 + c] * w;
  }
  return up;
}

/** The room scaled so that it gives `share` of all the light on the card, and the table to draw directions from. */
export function makeSky(px: Float32Array, size: number, lampWhite: number, share = ROOM_SHARE): Sky {
  const k = ((share / (1 - share)) * lampWhite) / Math.max(1e-6, luminance(skyFlat(px, size)));
  const data = new Float32Array(px.length);
  for (let i = 0; i < px.length; i++) data[i] = i % 4 === 3 ? 1 : px[i] * k;
  return { size, data, table: aliasTable(data, size) };
}

/** Walker's alias table over the cells, by the light each sends (and a little of everything, so nothing is missed). */
export function aliasTable(data: Float32Array, size: number): Float32Array<ArrayBuffer> {
  const N = SKY_CELLS, n = N * N, s = size / N, p = new Float64Array(n);
  let sum = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let v = 0;
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
      const o = ((y * s + j) * size + x * s + i) * 4;
      v += luminance([data[o], data[o + 1], data[o + 2]]);
    }
    const sx = ((x + 0.5) / N) * 2 - 1, sy = ((y + 0.5) / N) * 2 - 1, a = (sx + sy) / 2, b = (sx - sy) / 2;
    sum += p[y * N + x] = v / Math.hypot(a, b, 1 - Math.abs(a) - Math.abs(b)) ** 3;
  }
  const mean = sum / n || 1;
  sum = 0;
  for (let i = 0; i < n; i++) sum += p[i] += 0.1 * mean;
  const out = new Float32Array(n * 4), small: number[] = [], large: number[] = [], q = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    out[4 * i + 2] = p[i] / sum;
    q[i] = (p[i] / sum) * n;
    (q[i] < 1 ? small : large).push(i);
  }
  while (small.length && large.length) {
    const a = small.pop()!, b = large[large.length - 1];
    out[4 * a] = q[a];
    out[4 * a + 1] = b;
    q[b] -= 1 - q[a];
    if (q[b] < 1) small.push(large.pop()!);
  }
  for (const i of [...small, ...large]) {
    out[4 * i] = 1;
    out[4 * i + 1] = i;
  }
  return out;
}
