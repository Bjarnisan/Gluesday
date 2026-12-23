/**
 * "Plant the card": a card of seed paper is laid on soil, dusted with soil and watered, and the seeds in the paper
 * germinate. Swelling seeds, white root tips, pale hooks that rise and open into green cotyledons that lean to the sun.
 */
import type { Film } from '../kit/film';
import { Layers, polyPath, grey, type Paint } from '../kit/layers';
import { easeOut, lerp, phase, roughRect, rng, range, noise1, smooth } from '../kit/math';
import { fibreTile, mottleTile, patternOf } from '../kit/paper';
import { loadFont } from '../kit/fonts';
import { placeSeeds, plantAt, type Seed } from './seeds';

const W = 148, H = 105, CARD_H = 0.9;
const TILT = (4 * Math.PI) / 180;
const SUN_AZ = 138;
/** The paper is wet through from about here. */
const WET_AT = 3.4;

export const T = { fall: [0, 0.75], dust: [1.1, 2.3], water: [2.5, 4.6], end: 14 } as const;

interface Drop {
  x: number;
  y: number;
  at: number;
  r: number;
  wobble: (x: number) => number;
}
interface Crumb {
  x: number;
  y: number;
  at: number;
  rx: number;
  ry: number;
  a: number;
  col: string;
}

const lerpAngle = (a: number, b: number, t: number): number => {
  let d = ((b - a + Math.PI) % (2 * Math.PI)) - Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
};
const mixRgb = (a: [number, number, number], b: [number, number, number], t: number): string => `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], t))).join(',')})`;

class Sprout implements Film {
  name = 'sprout';
  title = 'Plant the card';
  seconds = T.end;
  stills = [0.9, 3.6, 7.6, 13.2];
  pxPerMm = 4.2;
  hmaxMm = 20;
  detailMm = 0.8;
  private outline = roughRect(W, H, 1.1, 41, 0.8);
  private seeds: Seed[] = placeSeeds({ seed: 5, w: W, h: H, count: 36, margin: 7, spacing: 8.5, germinate: 0.8, from: 5.0, to: 8.2, toLight: (-SUN_AZ * Math.PI) / 180 - TILT });
  private drops: Drop[] = [];
  private crumbs: Crumb[] = [];
  private paint: Record<string, Paint> = {};
  private soil: Layers | null = null;
  private wet: OffscreenCanvas | null = null;
  private tint: OffscreenCanvas | null = null;

  async prepare(L: Layers): Promise<void> {
    await loadFont('Lab Caveat');
    const c = L.c.alb;
    this.paint = {
      paper: {
        alb: patternOf(c, mottleTile(51, [234, 226, 207], 0.07, { count: 70, colours: ['#d9879b', '#e6c45a', '#86a865', '#7d98c4', '#9d7b5b'], size: [1.2, 4.5] }), 0.22),
        hgt: CARD_H,
        det: patternOf(c, fibreTile({ seed: 52, cloud: 0.07, fibres: 260, fibreStrength: 0.12, fibreLength: 30 }), 0.12),
        mat: 0,
      },
    };
    // soil: dark crumbly earth, drawn once
    const soil = new Layers(L.width, L.height, L.pxPerMm, L.hmaxMm);
    const all = new Path2D();
    all.rect(-400, -300, 800, 600);
    const clods = fibreTile({ seed: 61, cloud: 0.55, fibres: 90, fibreStrength: 0.35, fibreLength: 10 });
    soil.fill(all, { alb: patternOf(soil.c.alb, mottleTile(62, [88, 64, 45], 0.3, { count: 160, colours: ['#a88e70', '#3a2a1e', '#6b5038', '#c2b29a'], size: [0.6, 1.8] }), 0.16), hgt: 0.2, det: patternOf(soil.c.alb, clods, 0.16), mat: 0 });
    const r = rng(63);
    for (let k = 0; k < 2600; k++) {
      const x = range(r, -160, 160), y = range(r, -90, 90), s = range(r, 0.3, 1.6) ** 1.3;
      const p = new Path2D();
      p.ellipse(x, y, s, s * range(r, 0.5, 0.9), r() * 3, 0, Math.PI * 2);
      const g = soil.c.det.createRadialGradient(x, y, 0, x, y, s);
      g.addColorStop(0, grey(0.5 + range(r, 0.25, 0.5)));
      g.addColorStop(1, grey(0.5));
      const shade = range(r, 0.6, 1.25);
      soil.fill(p, { alb: `rgb(${Math.round(84 * shade)},${Math.round(60 * shade)},${Math.round(42 * shade)})`, det: g });
    }
    this.soil = soil;
    this.wet = new OffscreenCanvas(L.width, L.height);
    this.tint = new OffscreenCanvas(L.width, L.height);
    // watering: drops land on and around the card, each wets a patch that spreads like water in paper (sqrt of time)
    const rd = rng(71);
    for (let k = 0; k < 12; k++) {
      const onCard = k < 10;
      this.drops.push({
        x: onCard ? range(rd, -W * 0.42, W * 0.42) : range(rd, -W * 0.7, W * 0.7),
        y: onCard ? range(rd, -H * 0.4, H * 0.4) : (rd() < 0.5 ? -1 : 1) * range(rd, H * 0.55, H * 0.75),
        at: range(rd, T.water[0], T.water[1] - 0.8),
        r: onCard ? range(rd, 22, 36) : range(rd, 9, 14),
        wobble: noise1(80 + k, 12),
      });
    }
    this.drops.sort((a, b) => a.at - b.at);
    const rc = rng(91);
    const cols = ['#5c412d', '#6e5038', '#4a3424', '#7d6046', '#3c2b1f'];
    for (let k = 0; k < 260; k++) {
      const s = range(rc, 0.25, 1.0);
      this.crumbs.push({ x: range(rc, -W * 0.55, W * 0.55), y: range(rc, -H * 0.55, H * 0.55), at: range(rc, T.dust[0], T.dust[1]), rx: s, ry: s * range(rc, 0.5, 0.95), a: rc() * 3, col: cols[Math.floor(rc() * cols.length)] });
    }
  }

  private ink(L: Layers): void {
    const c = L.c.alb;
    c.save();
    c.globalAlpha = 0.82;
    c.fillStyle = '#3f6b3a';
    c.strokeStyle = '#3f6b3a';
    c.font = '15px "Lab Caveat"';
    c.textAlign = 'center';
    c.fillText('plant me', 38, 36);
    c.font = '8px "Lab Caveat"';
    c.fillText('keep the soil moist', 38, 44);
    // a stamped sprig
    c.lineWidth = 0.7;
    c.beginPath();
    c.moveTo(-52, 38);
    c.quadraticCurveTo(-46, 18, -36, 8);
    c.stroke();
    for (let k = 0; k < 5; k++) {
      const u = 0.15 + k * 0.18, x = lerp(-52, -36, u) + 2 * Math.sin(u * 3), y = lerp(38, 8, u);
      for (const s of [-1, 1]) {
        c.save();
        c.translate(x, y);
        c.rotate(s * 0.9 - 0.5);
        c.beginPath();
        c.ellipse(0, -3.2, 1.5, 3.2, 0, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
    }
    c.restore();
  }

  private wetMask(t: number): number {
    const m = this.wet?.getContext('2d') as OffscreenCanvasRenderingContext2D | undefined;
    if (!m || !this.wet) return 0;
    m.setTransform(1, 0, 0, 1, 0, 0);
    m.clearRect(0, 0, this.wet.width, this.wet.height);
    m.setTransform(this.pxPerMm, 0, 0, this.pxPerMm, this.wet.width / 2, this.wet.height / 2);
    m.rotate(TILT);
    m.fillStyle = '#fff';
    // water creeps out with a soft front on soil, a firmer one in paper
    m.filter = 'blur(3px)';
    let any = 0;
    for (const d of this.drops) {
      const f = phase(t, d.at, d.at + 2.6);
      if (f <= 0) continue;
      any = 1;
      const rad = d.r * Math.sqrt(f) + 1.5;
      m.beginPath();
      for (let k = 0; k <= 48; k++) {
        const a = (k / 48) * Math.PI * 2, rr = rad * (1 + 0.16 * d.wobble((k / 48) * 12));
        k ? m.lineTo(d.x + Math.cos(a) * rr, d.y + Math.sin(a) * rr) : m.moveTo(d.x + Math.cos(a) * rr, d.y + Math.sin(a) * rr);
      }
      m.fill();
    }
    const soak = phase(t, WET_AT + 0.4, WET_AT + 2.2);
    if (soak > 0) {
      m.globalAlpha = soak;
      m.fill(polyPath(this.outline));
      m.globalAlpha = 1;
      any = 1;
    }
    m.filter = 'none';
    return any;
  }

  /** Darkens and glosses where the water has reached: card, crumbs and soil alike. */
  private applyWet(L: Layers, t: number): void {
    if (!this.wetMask(t) || !this.wet || !this.tint) return;
    const tc = this.tint.getContext('2d') as OffscreenCanvasRenderingContext2D;
    const paint = (col: string, target: OffscreenCanvasRenderingContext2D, op: GlobalCompositeOperation) => {
      tc.globalCompositeOperation = 'copy';
      tc.fillStyle = col;
      tc.fillRect(0, 0, this.tint!.width, this.tint!.height);
      tc.globalCompositeOperation = 'destination-in';
      tc.drawImage(this.wet!, 0, 0);
      target.save();
      target.setTransform(1, 0, 0, 1, 0, 0);
      target.globalCompositeOperation = op;
      target.drawImage(this.tint!, 0, 0);
      target.restore();
    };
    paint('rgb(206,186,156)', L.c.alb, 'multiply');
    paint(grey(lerp(0.42, 0.26, phase(t, 4.6, 7.5))), L.c.mat, 'lighten');
    // wet soil goes darker than wet paper
    const c = L.c.alb;
    c.save();
    c.rotate(TILT);
    const outside = new Path2D();
    outside.rect(-400, -300, 800, 600);
    outside.addPath(polyPath(this.outline));
    c.clip(outside, 'evenodd');
    c.setTransform(1, 0, 0, 1, 0, 0);
    tc.globalCompositeOperation = 'copy';
    tc.fillStyle = 'rgb(150,140,132)';
    tc.fillRect(0, 0, this.tint.width, this.tint.height);
    tc.globalCompositeOperation = 'destination-in';
    tc.drawImage(this.wet, 0, 0);
    c.globalCompositeOperation = 'multiply';
    c.globalAlpha = 0.38;
    c.drawImage(this.tint, 0, 0);
    c.restore();
  }

  private drawPlant(L: Layers, s: Seed, t: number): void {
    const sh = plantAt(s, t, WET_AT), g = s.sprouts;
    const ca = Math.cos(s.angle), sa = Math.sin(s.angle);
    // the root tip curls out of one end of the seed
    if (sh.root > 0) {
      const ex = s.x + ca * 1.2 * s.size, ey = s.y + sa * 1.2 * s.size;
      const p = new Path2D();
      p.moveTo(ex, ey);
      p.quadraticCurveTo(ex + ca * sh.root * 0.7, ey + sa * sh.root * 0.7, ex + ca * sh.root * 0.8 - sa * sh.root * 0.5, ey + sa * sh.root * 0.8 + ca * sh.root * 0.5);
      L.stroke(p, 0.5, { alb: 'rgb(242,238,222)', hgt: CARD_H + 0.25, det: 0.2 });
    }
    if (!g || sh.height <= 0) return;
    const lx = Math.cos(g.lean), ly = Math.sin(g.lean);
    const top: [number, number] = [s.x + lx * sh.height * 0.3, s.y + ly * sh.height * 0.3];
    // the stem, rising in steps of height (a hook before the leaves open)
    const N = 8, stemCol = mixRgb([236, 236, 205], [176, 204, 128], sh.green);
    for (let i = 0; i < N; i++) {
      const u0 = i / N, u1 = (i + 1) / N;
      const bow = (u: number) => Math.sin(u * Math.PI) * (1 - sh.open) * 1.6;
      const p = new Path2D();
      p.moveTo(lerp(s.x, top[0], u0) - ly * bow(u0), lerp(s.y, top[1], u0) + lx * bow(u0));
      p.lineTo(lerp(s.x, top[0], u1) - ly * bow(u1), lerp(s.y, top[1], u1) + lx * bow(u1));
      L.stroke(p, 0.85, { alb: stemCol, hgt: CARD_H + sh.height * u1, floor: CARD_H + sh.height * u0 - 0.3, det: 0 });
    }
    // two cotyledons: together and pale at first, then open and green
    const leafCol = mixRgb([222, 220, 150], [84, 148, 56], sh.green);
    const ribCol = mixRgb([236, 234, 190], [140, 190, 100], sh.green);
    for (const k of [0, 1]) {
      const dir = lerpAngle(g.lean + (k ? 0.12 : -0.12), g.axis + (k ? Math.PI : 0), sh.open);
      const len = sh.leaf, wid = len * 0.62;
      L.save();
      L.translate(top[0], top[1]);
      L.rotate(dir);
      const leaf = new Path2D();
      leaf.moveTo(0, 0);
      leaf.bezierCurveTo(len * 0.25, -wid * 0.75, len * 0.95, -wid * 0.95, len, -wid * 0.12);
      leaf.lineTo(len * 0.86, 0);
      leaf.lineTo(len, wid * 0.12);
      leaf.bezierCurveTo(len * 0.95, wid * 0.95, len * 0.25, wid * 0.75, 0, 0);
      const dome = L.c.det.createRadialGradient(len * 0.5, 0, 0, len * 0.5, 0, len * 0.6);
      dome.addColorStop(0, grey(0.5 + 0.28 * Math.min(1, len / 4)));
      dome.addColorStop(1, grey(0.5));
      L.fill(leaf, { alb: leafCol, hgt: CARD_H + sh.height + (k ? 0 : 0.25), floor: Math.max(CARD_H, CARD_H + sh.height - 1.3), det: dome, mat: 0.22 });
      const rib = new Path2D();
      rib.moveTo(0.3, 0);
      rib.lineTo(len * 0.75, 0);
      L.stroke(rib, 0.25, { alb: ribCol, albAlpha: 0.8 });
      if (k === 0 && sh.capOn) {
        const cap = new Path2D();
        cap.ellipse(len * 0.9, 0, 1.3 * s.size, 0.85 * s.size, 0, 0, Math.PI * 2);
        L.fill(cap, { alb: 'rgb(112,58,34)', hgt: CARD_H + sh.height + 0.5, floor: CARD_H + sh.height - 0.4, det: 0.3 });
      }
      L.restore();
    }
  }

  draw(t: number, L: Layers): ReturnType<Film['draw']> {
    if (this.soil) L.copy(this.soil);
    const fall = phase(t, T.fall[0], T.fall[1]);
    const lift = 13 * (1 - fall * fall);
    L.save();
    L.rotate(TILT + 0.05 * (1 - easeOut(fall)));
    L.scale(1 + lift * 0.006);
    const paper: Paint = { ...this.paint.paper, hgt: CARD_H + lift, floor: lift };
    L.fill(polyPath(this.outline), paper);
    L.save();
    L.clip(polyPath(this.outline));
    this.ink(L);
    // the seeds in the paper: they swell once wet and split when they germinate
    for (const s of this.seeds) {
      const sh = plantAt(s, t, WET_AT);
      const p = new Path2D();
      p.ellipse(s.x, s.y, 1.2 * s.size * sh.swell, 0.75 * s.size * sh.swell, s.angle, 0, Math.PI * 2);
      const dome = L.c.det.createRadialGradient(s.x, s.y, 0, s.x, s.y, 1.3 * s.size * sh.swell);
      dome.addColorStop(0, grey(0.5 + 0.38 * sh.swell));
      dome.addColorStop(1, grey(0.56));
      const tone = 0.85 + 0.3 * (s.size - 0.85) / 0.3;
      L.fill(p, { alb: `rgb(${Math.round(128 * tone)},${Math.round(66 * tone)},${Math.round(38 * tone)})`, hgt: CARD_H + lift + 0.15, floor: lift, det: dome });
      if (sh.root > 0) {
        const q = new Path2D();
        q.moveTo(s.x - Math.cos(s.angle) * 0.8 * s.size, s.y - Math.sin(s.angle) * 0.8 * s.size);
        q.lineTo(s.x + Math.cos(s.angle) * 1.1 * s.size, s.y + Math.sin(s.angle) * 1.1 * s.size);
        L.stroke(q, 0.35, { alb: 'rgb(236,226,196)' });
      }
    }
    L.restore();
    // a dusting of soil over the card
    for (const c of this.crumbs) {
      const f = phase(t, c.at - 0.22, c.at);
      if (f <= 0) continue;
      const p = new Path2D();
      p.ellipse(c.x, c.y, c.rx, c.ry, c.a, 0, Math.PI * 2);
      const on = Math.abs(c.x) < W / 2 - 1 && Math.abs(c.y) < H / 2 - 1;
      const up = 10 * (1 - f * f), base = (on ? CARD_H : 0.4) + 0.25;
      L.fill(p, { alb: c.col, hgt: base + up, floor: up > 0.3 ? base + up - 0.6 : 0, det: 0.35 });
    }
    L.restore();
    this.applyWet(L, t);
    // drops: a glossy bead for a moment where each lands
    L.save();
    L.rotate(TILT);
    for (const d of this.drops) {
      const f = phase(t, d.at, d.at + 0.55);
      if (f <= 0 || f >= 1) continue;
      const rr = 3.2 * (1 - f) + 0.5;
      const p = new Path2D();
      p.ellipse(d.x, d.y, rr, rr * 0.92, 0, 0, Math.PI * 2);
      const g = L.c.det.createRadialGradient(d.x, d.y, 0, d.x, d.y, rr);
      g.addColorStop(0, grey(0.5 + 0.45 * (1 - f)));
      g.addColorStop(1, grey(0.5));
      const on = Math.abs(d.x) < W / 2 && Math.abs(d.y) < H / 2;
      L.fill(p, { det: g, mat: 0.6, hgt: on ? CARD_H : 0.2 });
    }
    // the seedlings, lowest first so taller leaves lie over shorter ones
    const order = this.seeds.slice().sort((a, b) => plantAt(a, t, WET_AT).height - plantAt(b, t, WET_AT).height);
    for (const s of order) this.drawPlant(L, s, t);
    L.restore();
    const day = smooth(phase(t, 0, T.end));
    return {
      azimuth: lerp(SUN_AZ + 6, SUN_AZ - 14, day),
      elevation: lerp(44, 36, day),
      key: [1.95, 1.78, 1.5],
      ambient: [0.36, 0.42, 0.55],
      exposure: 1.2,
      softness: 0.06,
      steps: 56,
    };
  }
}

export const film: Film = new Sprout();
