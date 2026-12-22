/**
 * The music box kit mounted on the card, painted on a 2D canvas: the punched strip that runs in through a slit cut in the
 * card, under it and out at the other side; the steel comb screwed to the card's edge; the rubber roller that pulls the
 * strip and the crank on its axle, the pin through the card. Everything is drawn in the mount's own frame: `u` outwards
 * from the card's edge, `v` along it. The card's skill shows in the fitting: how straight, screws or tape, how clean a cut.
 */
import { rng, type Hole } from './tune';

type Ctx = CanvasRenderingContext2D;

/** Where the teeth meet the strip, the roller's middle and the slit (all `u`). */
export const PLUCK_U = 96;
const ROLL_U = -62;
export const SLIT_U = -106;
const ROLL_R = 23;
/** Half the strip's width. */
const HALF = 100;
/** Film px of one slot along the strip. */
export const SLOT_PX = 40;
const rowV = (row: number): number => (7 - row) * 13;
const rootU = (row: number): number => -4 + row * 3.6;
const CRANK_V = -(HALF + 60);
const PLATE_U = -34;

/** The room the fitting takes on the card. */
export const FOOT = { u0: SLIT_U - 6, u1: 0, v0: CRANK_V - 48, v1: HALF + 20 };

export interface Mount {
  /** The point on the card's edge at the middle of the strip, film px. */
  x: number;
  y: number;
  /** Which way is outwards: 0 right, PI left, PI / 2 down. */
  angle: number;
  /** Length of the card under which the strip runs. */
  under: number;
}

/** How far the hand that fitted it was off. All 0 = exact. */
export interface Craft {
  /** The comb's tilt, radians. */
  crook: number;
  /** Pieces of tape in place of screws. */
  tape: 0 | 1 | 2;
  /** The cut of the slit, 0 clean .. 1 torn. */
  rough: number;
}

export function craftOf(skill: number): Craft {
  const at = Math.max(0, Math.min(3, Math.floor(skill * 4)));
  const k = Math.max(0, Math.min(1, skill * 4 - at));
  const ladder = (v: readonly number[]): number => v[at] + (v[at + 1] - v[at]) * k;
  return { crook: ladder([0.12, 0.065, 0.02, 0.005, 0]), tape: skill < 0.2 ? 2 : skill < 0.45 ? 1 : 0, rough: ladder([1, 0.6, 0.25, 0.05, 0]) };
}

export interface BoxPose {
  /** Strip position, slots. */
  s: number;
  holes: readonly Hole[];
  /** Tooth -> seconds since it was plucked. */
  teeth: ReadonlyMap<number, number>;
  craft: Craft;
}

const shadow = (g: Ctx, blur: number, x: number, y: number, a = 0.45): void => {
  g.shadowColor = `rgba(20,8,0,${a})`;
  g.shadowBlur = blur;
  g.shadowOffsetX = x;
  g.shadowOffsetY = y;
};

const enter = (g: Ctx, m: Mount): void => {
  g.save();
  g.translate(m.x, m.y);
  g.rotate(m.angle);
};

/** A crooked comb plucks a little early at one end: each row's holes are shifted to meet its own tooth. */
const tipShift = (row: number, c: Craft): number => -Math.sin(c.crook) * rowV(row);

/** The strip from `u0` to `u1`. */
function strip(g: Ctx, p: BoxPose, u0: number, u1: number): void {
  g.save();
  g.beginPath();
  g.rect(u0, -HALF - 30, u1 - u0, 2 * HALF + 60);
  g.clip();
  g.save();
  shadow(g, 9, 6, 10, 0.4);
  g.fillStyle = '#f4ecd2';
  g.fillRect(u0 - 20, -HALF, u1 - u0 + 40, 2 * HALF);
  g.restore();
  const u = (t: number): number => PLUCK_U + (t - p.s) * SLOT_PX;
  const first = Math.floor(p.s + (u0 - PLUCK_U) / SLOT_PX) - 2, last = Math.ceil(p.s + (u1 - PLUCK_U) / SLOT_PX) + 2;
  g.lineWidth = 1;
  g.strokeStyle = 'rgba(90,70,60,0.45)';
  g.beginPath();
  for (let r = 0; r < 15; r++) (g.moveTo(u0, rowV(r)), g.lineTo(u1, rowV(r)));
  g.stroke();
  g.strokeStyle = 'rgba(165,45,45,0.55)';
  g.lineWidth = 1.5;
  g.fillStyle = 'rgba(110,80,40,0.22)';
  for (let t = first; t < last; t++) {
    if (!(((t % 8) + 8) % 8)) {
      g.beginPath();
      g.moveTo(u(t - 0.5), rowV(14));
      g.lineTo(u(t - 0.5), rowV(0));
      g.stroke();
    }
    const r = rng(t * 131 + 7919);
    for (let i = 0; i < 5; i++) g.fillRect(u(t + r()), -HALF + r() * 2 * HALF, 1 + r() * 3, 1);
  }
  // the holes: what lies under shows through, the punch crushes a ring of fibres round each, young hands tear them
  for (const hole of p.holes) {
    if (hole.t < first || hole.t > last) continue;
    const r = rng(Math.round(hole.t * 977) + hole.row * 31 + 1);
    const cu = u(hole.t) + tipShift(hole.row, p.craft), cv = rowV(hole.y);
    g.beginPath();
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * 2 * Math.PI, q = 5.6 * (1 + (r() - 0.5) * hole.ragged * 0.95);
      g[i ? 'lineTo' : 'moveTo'](cu + q * Math.cos(a), cv + q * Math.sin(a));
    }
    g.closePath();
    g.fillStyle = '#4a2f1d';
    g.fill();
    g.strokeStyle = 'rgba(95,70,45,0.75)';
    g.lineWidth = 1.6;
    g.stroke();
  }
  g.restore();
}

/** The strip as it lies under the card and comes out at the far side. Paint it before the card. */
export function paintUnder(g: Ctx, m: Mount, p: BoxPose): void {
  enter(g, m);
  strip(g, p, -m.under - 700, SLIT_U);
  g.restore();
}

/** The slit cut in the card: a dark slot, its lips as clean as the hand that cut it. */
function slit(g: Ctx, c: Craft): void {
  const r = rng(19);
  const lip = (side: number): [number, number][] =>
    Array.from({ length: 13 }, (_, i): [number, number] => {
      const v = -HALF - 9 + (i / 12) * (2 * HALF + 18);
      const end = i === 0 || i === 12;
      return [SLIT_U + Math.tan(c.crook) * v * 0.6 + (end ? 0 : side * 5) + (r() - 0.5) * 9 * c.rough, v];
    });
  const a = lip(-1), b = lip(1).reverse();
  g.beginPath();
  [...a, ...b].forEach(([u, v], i) => g[i ? 'lineTo' : 'moveTo'](u, v));
  g.closePath();
  g.fillStyle = 'rgba(35,20,10,0.88)';
  g.fill();
  g.strokeStyle = 'rgba(255,255,250,0.95)';
  g.lineWidth = 2.5;
  g.stroke();
}

/** A flat steel comb: cool grey, brushed along the teeth, a light upper edge on each tooth and a dark lower one. */
function comb(g: Ctx, p: BoxPose): void {
  const c = p.craft, top = -HALF - 16, bottom = HALF + 16;
  g.save();
  g.translate(PLUCK_U, 0);
  g.rotate(c.crook);
  g.translate(-PLUCK_U, 0);
  const bend = (row: number): number => {
    const age = p.teeth.get(row);
    return age === undefined || age > 0.3 ? 0 : Math.cos(age * 2 * Math.PI * 9) * 5 * Math.exp(-age / 0.09);
  };
  const tooth = (row: number, dv: number): void => {
    const v = rowV(row), a = rootU(row);
    g.beginPath();
    g.moveTo(a, v - 5.4);
    g.lineTo(PLUCK_U - 8, v - 3.4 + dv);
    g.quadraticCurveTo(PLUCK_U + 2, v + dv, PLUCK_U - 8, v + 3.4 + dv);
    g.lineTo(a, v + 5.4);
    g.closePath();
  };
  for (let row = 0; row < 15; row++) {
    const v = rowV(row), dv = bend(row);
    g.save();
    shadow(g, 4, 4, 7, 0.45);
    tooth(row, dv);
    g.fillStyle = '#8d949d';
    g.fill();
    g.restore();
    g.save();
    tooth(row, dv);
    g.clip();
    const gr = g.createLinearGradient(0, v - 5, 0, v + 5);
    for (const [at, col] of [[0, '#f6f9fc'], [0.3, '#bac1ca'], [0.75, '#7a828c'], [1, '#474e57']] as const) gr.addColorStop(at, col);
    g.fillStyle = gr;
    g.fillRect(rootU(row) - 4, v - 14, PLUCK_U - rootU(row) + 16, 28);
    g.restore();
    // a plucked tooth is seen twice while it shakes
    if (Math.abs(dv) > 1) {
      tooth(row, -dv);
      g.strokeStyle = 'rgba(230,235,242,0.55)';
      g.lineWidth = 1;
      g.stroke();
    }
    if (row < 6) {
      g.fillStyle = '#565b63';
      g.fillRect(PLUCK_U - 27, v - 2.6 + dv * 0.8, 11, 5.2);
    }
  }
  const plate = (): void => {
    g.beginPath();
    g.moveTo(PLATE_U, top);
    g.lineTo(rootU(14) + 3, top);
    for (let row = 14; row >= 0; row--) (g.lineTo(rootU(row) + 3, rowV(row) - 6.6), g.lineTo(rootU(row) + 3, rowV(row) + 6.6));
    g.lineTo(rootU(0) + 3, bottom);
    g.lineTo(PLATE_U, bottom);
    g.closePath();
  };
  g.save();
  shadow(g, 7, 5, 9);
  plate();
  const gr = g.createLinearGradient(PLATE_U, 0, rootU(14), 0);
  for (const [at, col] of [[0, '#6f7782'], [0.2, '#c9d0d8'], [0.33, '#f1f4f8'], [0.5, '#a9b1bb'], [1, '#858e99']] as const) gr.addColorStop(at, col);
  g.fillStyle = gr;
  g.fill();
  g.restore();
  g.save();
  plate();
  g.clip();
  const r = rng(77);
  for (let i = 0; i < 260; i++) {
    g.strokeStyle = r() < 0.5 ? 'rgba(255,255,255,0.24)' : 'rgba(40,48,60,0.2)';
    g.lineWidth = 0.7;
    const u = PLATE_U + r() * 90, v = top + r() * (bottom - top);
    g.beginPath();
    g.moveTo(u, v);
    g.lineTo(u + 8 + r() * 40, v);
    g.stroke();
  }
  g.restore();
  // fixed to the card: two screws, or a young hand's tape (and then a screw only where the tape ran out)
  [top + 8, bottom - 8].forEach((v, i) => {
    if (i < c.tape) {
      const rr = rng(5 + i);
      // (torn ends)
      const end = (x: number, from: number, to: number): [number, number][] => Array.from({ length: 6 }, (_, k): [number, number] => [x + (rr() - 0.5) * 7, from + ((to - from) * k) / 5]);
      g.save();
      g.translate(PLATE_U + 2, v + (i ? -4 : 4));
      g.rotate((i ? -1 : 1) * (0.25 + rr() * 0.3));
      g.beginPath();
      [...end(-42, -13, 13), ...end(44, 13, -13)].forEach(([x, y], k) => g[k ? 'lineTo' : 'moveTo'](x, y));
      g.closePath();
      g.fillStyle = 'rgba(214,190,130,0.84)';
      g.fill();
      g.strokeStyle = 'rgba(255,250,225,0.5)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(-36, -6);
      g.lineTo(38, -7);
      g.stroke();
      g.restore();
      return;
    }
    g.save();
    shadow(g, 3, 1, 2);
    g.beginPath();
    g.arc(PLATE_U + 14, v, 7.5, 0, 7);
    g.fillStyle = '#c9a44e';
    g.fill();
    g.restore();
    const a = -Math.PI / 4 + c.rough * (i ? 1.1 : -0.7);
    g.strokeStyle = '#6d5520';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(PLATE_U + 14 - 5 * Math.cos(a), v - 5 * Math.sin(a));
    g.lineTo(PLATE_U + 14 + 5 * Math.cos(a), v + 5 * Math.sin(a));
    g.stroke();
  });
  g.restore();
}

/** The rubber roller that grips the strip: its ridges roll exactly as far as the paper under it moves. */
function roller(g: Ctx, p: BoxPose): void {
  const u = ROLL_U, r = ROLL_R, v0 = -HALF - 7, v1 = HALF + 7;
  const turn = (-p.s * SLOT_PX) / r;
  const across = (stops: readonly (readonly [number, string])[], wide = r): CanvasGradient => {
    const gr = g.createLinearGradient(u - wide, 0, u + wide, 0);
    for (const [at, c] of stops) gr.addColorStop(at, c);
    return gr;
  };
  g.save();
  shadow(g, 9, 7, 9);
  g.fillStyle = across([[0, '#1c1a19'], [0.3, '#57504b'], [0.42, '#736a63'], [0.75, '#342f2c'], [1, '#141211']]);
  g.fillRect(u - r, v0, 2 * r, v1 - v0);
  g.restore();
  for (let i = 0; i < 14; i++) {
    const a = turn + (i * Math.PI) / 7;
    if (Math.cos(a) <= 0.05) continue;
    const at = u + r * Math.sin(a), w = 4 * Math.cos(a);
    g.fillStyle = 'rgba(0,0,0,0.5)';
    g.fillRect(at - w / 2, v0, w, v1 - v0);
    g.fillStyle = 'rgba(255,240,225,0.18)';
    g.fillRect(at + w / 2, v0, w * 0.5, v1 - v0);
  }
  // brass end caps
  for (const v of [v0 - 11, v1]) {
    g.fillStyle = across([[0, '#6d5520'], [0.35, '#e8cd7c'], [0.6, '#b9933d'], [1, '#5a4518']], r + 3);
    g.fillRect(u - r - 3, v, 2 * r + 6, 11);
  }
}

/** The crank on the roller's axle: a cardboard cog, its split pin through the card, an arm and a red knob. */
function crank(g: Ctx, p: BoxPose): void {
  const a = (-p.s * SLOT_PX) / ROLL_R, x = ROLL_U, y = CRANK_V;
  const off = p.craft.rough * 3;
  g.save();
  shadow(g, 3, 3, 4);
  g.strokeStyle = '#aeb4bd';
  g.lineWidth = 8;
  g.beginPath();
  g.moveTo(x, -HALF - 18);
  g.lineTo(x, y);
  g.stroke();
  g.restore();
  g.save();
  shadow(g, 7, 5, 8);
  g.fillStyle = '#b98c58';
  g.beginPath();
  const r = rng(3);
  for (let i = 0; i < 40; i++) {
    const t = a + (i / 40) * 2 * Math.PI, q = (i % 4 < 2 ? 40 : 34) + (r() - 0.5) * 6 * p.craft.rough;
    g[i ? 'lineTo' : 'moveTo'](x + off * Math.cos(a) + q * Math.cos(t), y + off * Math.sin(a) + q * Math.sin(t));
  }
  g.closePath();
  g.fill();
  g.restore();
  const kx = x + 53 * Math.cos(a), ky = y + 53 * Math.sin(a);
  g.save();
  shadow(g, 6, 7, 11);
  g.lineCap = 'round';
  g.lineWidth = 15;
  g.strokeStyle = '#e3d6b8';
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(kx, ky);
  g.stroke();
  g.fillStyle = '#c8283a';
  g.beginPath();
  g.arc(kx, ky, 18, 0, 7);
  g.fill();
  g.restore();
  g.fillStyle = 'rgba(255,255,255,0.35)';
  g.beginPath();
  g.arc(kx - 5, ky - 5, 6, 0, 7);
  g.fill();
  // the split pin
  g.fillStyle = '#c9a44e';
  g.beginPath();
  g.arc(x, y, 9, 0, 7);
  g.fill();
  g.strokeStyle = '#6d5520';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x - 6, y);
  g.lineTo(x + 6, y);
  g.stroke();
}

/** What lies on top of the card. Paint it after the card. */
export function paintOver(g: Ctx, m: Mount, p: BoxPose): void {
  enter(g, m);
  slit(g, p.craft);
  strip(g, p, SLIT_U, 1600);
  // the strip dips into the slit
  const dip = g.createLinearGradient(SLIT_U, 0, SLIT_U + 24, 0);
  dip.addColorStop(0, 'rgba(40,22,8,0.6)');
  dip.addColorStop(1, 'rgba(40,22,8,0)');
  g.fillStyle = dip;
  g.fillRect(SLIT_U, -HALF, 24, 2 * HALF);
  roller(g, p);
  comb(g, p);
  crank(g, p);
  g.restore();
}
