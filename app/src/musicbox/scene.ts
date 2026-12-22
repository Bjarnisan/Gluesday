/**
 * The music box seen from above, painted on a 2D canvas (film px, 1280 x 896): the punched paper strip, the steel comb
 * whose teeth it plucks, the rubber roller that pulls the strip through, and the crank a hand turns on it.
 */
import type { Prop } from '../film/props';
import { rng, type Hole } from './tune';

type Ctx = CanvasRenderingContext2D;

export const PLUCK_X = 720;
/** Film px of one slot along the strip. */
export const SLOT_PX = 42;
const STRIP = { y0: 508, y1: 756 };
export const rowY = (row: number): number => 738 - row * 15.2;
const ROLLER = { x: 290, r: 52 };
const CRANK = { x: 290, y: 824, arm: 50 };
/** Teeth: the low ones longest. */
const rootX = (row: number): number => PLUCK_X - 190 + row * 8;

export interface BoxPose {
  /** Strip position, slots. */
  s: number;
  holes: readonly Hole[];
  /** Tooth -> seconds since it was plucked. */
  teeth: ReadonlyMap<number, number>;
  /** Names printed on the strip, at these slots. */
  marks: readonly { t: number; text: string }[];
}

const shadow = (g: Ctx, blur: number, x: number, y: number, a = 0.45): void => {
  g.shadowColor = `rgba(20,8,0,${a})`;
  g.shadowBlur = blur;
  g.shadowOffsetX = x;
  g.shadowOffsetY = y;
};

const across = (g: Ctx, x0: number, x1: number, stops: readonly (readonly [number, string])[]): CanvasGradient => {
  const gr = g.createLinearGradient(x0, 0, x1, 0);
  for (const [at, c] of stops) gr.addColorStop(at, c);
  return gr;
};

function strip(g: Ctx, p: BoxPose): void {
  const h = STRIP.y1 - STRIP.y0;
  g.save();
  shadow(g, 10, 3, 7);
  g.fillStyle = '#f2ead2';
  g.fillRect(-20, STRIP.y0, 1320, h);
  g.restore();
  const x = (t: number): number => PLUCK_X + (t - p.s) * SLOT_PX;
  const first = Math.floor(p.s - PLUCK_X / SLOT_PX) - 2, last = first + Math.ceil(1320 / SLOT_PX) + 4;
  // the printed lines, one for each tooth, and a bar line every eight slots
  g.lineWidth = 1;
  g.strokeStyle = 'rgba(90,70,60,0.45)';
  g.beginPath();
  for (let r = 0; r < 15; r++) (g.moveTo(-20, rowY(r)), g.lineTo(1300, rowY(r)));
  g.stroke();
  g.strokeStyle = 'rgba(165,45,45,0.55)';
  g.lineWidth = 1.5;
  for (let t = first; t < last; t++) {
    if (((t % 8) + 8) % 8) continue;
    g.beginPath();
    g.moveTo(x(t - 0.5), rowY(14));
    g.lineTo(x(t - 0.5), rowY(0));
    g.stroke();
  }
  // the paper's own flecks travel with it
  g.fillStyle = 'rgba(110,80,40,0.22)';
  for (let t = first; t < last; t++) {
    const r = rng(t * 131 + 7919);
    for (let i = 0; i < 9; i++) g.fillRect(x(t + r()), STRIP.y0 + r() * h, 1 + r() * 3, 1);
  }
  g.font = 'bold 13px Georgia, serif';
  g.fillStyle = 'rgba(120,40,40,0.8)';
  for (const m of p.marks) g.fillText(m.text, x(m.t), STRIP.y0 + 13);
  // the holes: table shows through, the punch crushes a ring of fibres round each, young hands tear them
  for (const hole of p.holes) {
    if (hole.t < first || hole.t > last) continue;
    const r = rng(Math.round(hole.t * 977) + hole.row * 31 + 1);
    const cx = x(hole.t), cy = rowY(hole.y);
    g.beginPath();
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * 2 * Math.PI, q = 7.2 * (1 + (r() - 0.5) * hole.ragged * 0.75);
      g[i ? 'lineTo' : 'moveTo'](cx + q * Math.cos(a), cy + q * Math.sin(a));
    }
    g.closePath();
    g.fillStyle = '#4a2f1d';
    g.fill();
    g.strokeStyle = 'rgba(95,70,45,0.75)';
    g.lineWidth = 2;
    g.stroke();
  }
}

/** A flat steel comb: cool grey, brushed along the teeth, a light upper edge on each tooth and a dark lower one. */
function comb(g: Ctx, p: BoxPose): void {
  const left = PLUCK_X - 262;
  const bend = (row: number): number => {
    const age = p.teeth.get(row);
    return age === undefined || age > 0.3 ? 0 : Math.cos(age * 2 * Math.PI * 9) * 5.5 * Math.exp(-age / 0.09);
  };
  const tooth = (row: number, dy: number): void => {
    const y = rowY(row), a = rootX(row);
    g.beginPath();
    g.moveTo(a, y - 6.4);
    g.lineTo(PLUCK_X - 9, y - 4 + dy);
    g.quadraticCurveTo(PLUCK_X + 2, y + dy, PLUCK_X - 9, y + 4 + dy);
    g.lineTo(a, y + 6.4);
    g.closePath();
  };
  const plate = (): void => {
    g.beginPath();
    g.moveTo(left, STRIP.y0 - 8);
    g.lineTo(rootX(14) + 2, STRIP.y0 - 8);
    for (let row = 14; row >= 0; row--) (g.lineTo(rootX(row) + 2, rowY(row) - 7.6), g.lineTo(rootX(row) + 2, rowY(row) + 7.6));
    g.lineTo(rootX(0) + 2, STRIP.y1 + 8);
    g.lineTo(left, STRIP.y1 + 8);
    g.closePath();
  };
  for (let row = 0; row < 15; row++) {
    const y = rowY(row), dy = bend(row);
    g.save();
    shadow(g, 5, 4, 7, 0.4);
    tooth(row, dy);
    g.fillStyle = '#8d949d';
    g.fill();
    g.restore();
    g.save();
    tooth(row, dy);
    g.clip();
    const gr = g.createLinearGradient(0, y - 6, 0, y + 6);
    for (const [at, c] of [[0, '#f4f7fa'], [0.3, '#b9c0c9'], [0.75, '#7d858f'], [1, '#4b525b']] as const) gr.addColorStop(at, c);
    g.fillStyle = gr;
    g.fillRect(rootX(row) - 4, y - 14, PLUCK_X - rootX(row) + 16, 28);
    g.restore();
    // a plucked tooth is seen twice while it shakes
    if (Math.abs(dy) > 1) {
      tooth(row, -dy);
      g.strokeStyle = 'rgba(230,235,242,0.5)';
      g.lineWidth = 1;
      g.stroke();
    }
    // the lead weights under the low teeth
    if (row < 6) {
      g.fillStyle = '#565b63';
      g.fillRect(PLUCK_X - 30, y - 3 + dy * 0.8, 13, 6);
    }
  }
  g.save();
  shadow(g, 8, 5, 8);
  plate();
  g.fillStyle = across(g, left, PLUCK_X - 60, [[0, '#6f7782'], [0.18, '#c9d0d8'], [0.3, '#eef1f5'], [0.45, '#a9b1bb'], [1, '#858e99']]);
  g.fill();
  g.restore();
  g.save();
  plate();
  g.clip();
  const r = rng(77);
  for (let i = 0; i < 420; i++) {
    g.strokeStyle = r() < 0.5 ? 'rgba(255,255,255,0.22)' : 'rgba(40,48,60,0.18)';
    g.lineWidth = 0.7;
    const x = left + r() * 200, y = STRIP.y0 - 8 + r() * 266;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 12 + r() * 70, y);
    g.stroke();
  }
  g.restore();
  for (const y of [STRIP.y0 + 18, STRIP.y1 - 18]) {
    g.save();
    shadow(g, 3, 1, 2);
    g.beginPath();
    g.arc(left + 26, y, 10, 0, 7);
    g.fillStyle = '#c9a44e';
    g.fill();
    g.restore();
    g.strokeStyle = '#6d5520';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(left + 20, y + 5);
    g.lineTo(left + 32, y - 5);
    g.stroke();
  }
}

/** The rubber roller that grips the strip: its ridges roll exactly as far as the paper under it moves. */
function roller(g: Ctx, s: number): void {
  const { x, r } = ROLLER, y0 = STRIP.y0 - 6, y1 = STRIP.y1 + 6;
  const turn = (-s * SLOT_PX) / r;
  g.save();
  shadow(g, 12, 9, 10);
  g.fillStyle = across(g, x - r, x + r, [[0, '#1c1a19'], [0.3, '#57504b'], [0.42, '#6e655e'], [0.75, '#342f2c'], [1, '#141211']]);
  g.fillRect(x - r, y0, 2 * r, y1 - y0);
  g.restore();
  for (let i = 0; i < 20; i++) {
    const a = turn + (i * Math.PI) / 10;
    if (Math.cos(a) <= 0.05) continue;
    const at = x + r * Math.sin(a), w = 5 * Math.cos(a);
    g.fillStyle = 'rgba(0,0,0,0.5)';
    g.fillRect(at - w / 2, y0, w, y1 - y0);
    g.fillStyle = 'rgba(255,240,225,0.16)';
    g.fillRect(at + w / 2, y0, w * 0.5, y1 - y0);
  }
  // brass end caps on the axle
  for (const [y, h] of [[y0 - 16, 16], [y1, 16]]) {
    g.fillStyle = across(g, x - r - 4, x + r + 4, [[0, '#6d5520'], [0.35, '#e8cd7c'], [0.6, '#b9933d'], [1, '#5a4518']]);
    g.fillRect(x - r - 4, y, 2 * r + 8, h);
  }
  g.fillStyle = '#8c93a0';
  g.fillRect(x - 6, y1 + 16, 12, CRANK.y - y1 - 16);
}

function crank(g: Ctx, s: number, hand: Prop): void {
  const a = (-s * SLOT_PX) / ROLLER.r;
  const { x, y, arm } = CRANK;
  g.save();
  shadow(g, 8, 4, 6);
  g.fillStyle = '#b98c58';
  g.beginPath();
  for (let i = 0; i < 40; i++) {
    const t = a + (i / 40) * 2 * Math.PI, q = i % 4 < 2 ? 38 : 32;
    g[i ? 'lineTo' : 'moveTo'](x + q * Math.cos(t), y + q * Math.sin(t));
  }
  g.closePath();
  g.fill();
  g.restore();
  const kx = x + arm * Math.cos(a), ky = y + arm * Math.sin(a);
  g.save();
  shadow(g, 6, 5, 8);
  g.lineCap = 'round';
  g.lineWidth = 16;
  g.strokeStyle = '#d9dde3';
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(kx, ky);
  g.stroke();
  g.fillStyle = '#c8283a';
  g.beginPath();
  g.arc(kx, ky, 18, 0, 7);
  g.fill();
  g.restore();
  g.fillStyle = '#c9a44e';
  g.beginPath();
  g.arc(x, y, 8, 0, 7);
  g.fill();
  // the hand on the knob
  g.save();
  g.globalAlpha = 0.5;
  g.drawImage(hand.img, kx - hand.ox * 1.1, ky - hand.oy * 1.1, hand.w * 1.1, hand.h * 1.1);
  g.restore();
}

export function paintBox(g: Ctx, p: BoxPose, hand: Prop): void {
  strip(g, p);
  comb(g, p);
  roller(g, p.s);
  crank(g, p.s, hand);
}
