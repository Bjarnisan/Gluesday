/**
 * "Really posted": the back of a postcard goes through the post and keeps every mark of it. Written by hand, a
 * stamp, the cancelling postmark, the sorting machine's orange barcode and roller marks, a bent corner and a thumb
 * print from the sack, then it lies on the mat at home in the morning light.
 */
import type { Film } from '../kit/film';
import { Layers, polyPath, type Paint } from '../kit/layers';
import { easeOut, easeInOut, lerp, phase, roughRect, smooth, tileNoise } from '../kit/math';
import { coirTile, fibreTile, mottleTile, patternOf, woodTile } from '../kit/paper';
import { loadFont } from '../kit/fonts';
import { barcode, barSpan, perforated, STAGES, stageAt } from './marks';

const W = 148, H = 105, CARD_H = 0.4;
const TILT = (-2.5 * Math.PI) / 180;
const INK = '#1f2c5c';
const at = (k: (typeof STAGES)[number]['key']) => STAGES.find((s) => s.key === k)!;

const MESSAGE = ['Dear Ruth,', 'Snow at last! The', 'children made this card', 'with far too much glue.', 'Merry Christmas,', 'love, Nora x'];
const ADDRESS = ['Ruth Lindqvist', '12 Larch Lane', 'Little Hollow', 'AB1 2CD'];
const STAMP = { x: 52, y: -29, w: 24, h: 29 };

class Posted implements Film {
  name = 'posted';
  title = 'Really posted';
  seconds = 14;
  stills = [2.0, 5.2, 7.2, 13.4];
  pxPerMm = 4.2;
  hmaxMm = 12;
  detailMm = 0.3;
  /** A key frame where the film cuts to the mat. */
  cuts = [at('delivered').from];
  private outline = roughRect(W, H, 0.1, 9);
  private paint: Record<string, Paint> = {};
  private desk: Layers | null = null;
  private mat: Layers | null = null;
  /** How high the card floats (dropping onto the mat). */
  private base = 0;
  private postmark: OffscreenCanvas | null = null;
  private bars = barcode('AB12CD-LH-2312');
  private cockle: OffscreenCanvas | null = null;
  private wearNoise: CanvasPattern | null = null;

  async prepare(L: Layers): Promise<void> {
    await Promise.all([loadFont('Lab Kalam'), loadFont('Lab Elite')]);
    const c = L.c.alb;
    const fib = fibreTile({ seed: 101, cloud: 0.16, fibres: 300, fibreStrength: 0.25 });
    this.paint = {
      card: { alb: patternOf(c, mottleTile(102, [240, 233, 216], 0.05), 0.25), hgt: CARD_H, det: patternOf(c, fib, 0.12), mat: 0 },
      stamp: { alb: patternOf(c, mottleTile(103, [248, 246, 240], 0.03), 0.25), det: patternOf(c, fib, 0.1, 40), mat: 0.12 },
    };
    const desk = new Layers(L.width, L.height, L.pxPerMm, L.hmaxMm);
    const all = new Path2D();
    all.rect(-400, -300, 800, 600);
    desk.fill(all, { alb: patternOf(desk.c.alb, woodTile(111, [172, 122, 80], false), 0.5, 4), hgt: 0, det: patternOf(desk.c.alb, woodTile(111, [0, 0, 0], true), 0.5, 4), mat: 0.18 });
    // the desk is made of boards
    for (let k = -4; k <= 4; k++) {
      const seam = new Path2D();
      seam.rect(-400, k * 78 - 0.4 + 20, 800, 0.8);
      desk.save();
      desk.rotate((4 * Math.PI) / 180);
      desk.fill(seam, { alb: 'rgb(70,46,30)', hgt: 0, det: -0.8 });
      desk.restore();
    }
    this.desk = desk;
    // the door mat it lands on at home
    const mat = new Layers(L.width, L.height, L.pxPerMm, L.hmaxMm);
    mat.fill(all, { alb: patternOf(mat.c.alb, coirTile(151, false), 0.26, 7), hgt: 0, det: patternOf(mat.c.alb, coirTile(151, true), 0.26, 7), mat: 0 });
    this.mat = mat;
    // the postmark, drawn once in its own canvas with uneven ink
    const S = 56, px = this.pxPerMm, pm = new OffscreenCanvas(Math.ceil(S * px), Math.ceil(S * 0.62 * px));
    const pc = pm.getContext('2d') as OffscreenCanvasRenderingContext2D;
    pc.setTransform(px, 0, 0, px, 14 * px, (S * 0.31) * px);
    pc.strokeStyle = pc.fillStyle = '#1b1b1f';
    pc.lineWidth = 0.55;
    pc.beginPath();
    pc.arc(0, 0, 11.5, 0, Math.PI * 2);
    pc.stroke();
    pc.beginPath();
    pc.arc(0, 0, 7.4, 0, Math.PI * 2);
    pc.stroke();
    pc.font = '3.1px "Lab Elite"';
    pc.textAlign = 'center';
    pc.textBaseline = 'middle';
    const ring = 'LITTLE HOLLOW  *  ';
    for (let i = 0; i < ring.length; i++) {
      const a = -Math.PI / 2 + ((i - ring.length / 2 + 4) / ring.length) * Math.PI * 2;
      pc.save();
      pc.translate(Math.cos(a) * 9.5, Math.sin(a) * 9.5);
      pc.rotate(a + Math.PI / 2);
      pc.fillText(ring[i], 0, 0);
      pc.restore();
    }
    pc.font = '3.0px "Lab Elite"';
    pc.fillText('23 XII', 0, -1.7);
    pc.fillText('2026', 0, 1.9);
    // the wavy cancelling lines run off to the right over the stamp
    pc.lineWidth = 0.6;
    for (let k = -2; k <= 2; k++) {
      pc.beginPath();
      for (let x = 13; x <= 40; x += 0.5) {
        const y = k * 2.6 + Math.sin(x * 0.55) * 0.9;
        x === 13 ? pc.moveTo(x, y) : pc.lineTo(x, y);
      }
      pc.stroke();
    }
    // a rubber stamp never inks evenly
    pc.setTransform(1, 0, 0, 1, 0, 0);
    pc.globalCompositeOperation = 'destination-in';
    const blot = new OffscreenCanvas(256, 256), bc = blot.getContext('2d') as OffscreenCanvasRenderingContext2D;
    const nz = tileNoise(122, 256, 10, 3), img = bc.createImageData(256, 256);
    for (let i = 0; i < nz.length; i++) img.data[i * 4 + 3] = Math.max(0, Math.min(255, (nz[i] - 0.2) * 4.5 * 255));
    bc.putImageData(img, 0, 0);
    const pat = pc.createPattern(blot, 'repeat');
    if (pat) {
      pc.fillStyle = pat;
      pc.fillRect(0, 0, pm.width, pm.height);
    }
    this.postmark = pm;
    // cockle: the slow waves a card gets from damp and handling
    this.cockle = fibreTile({ seed: 131, cloud: 0.5, fibres: 0, fibreStrength: 0 });
    const wn = fibreTile({ seed: 141, cloud: 0.9, fibres: 40, fibreStrength: 0.6, fibreLength: 30 });
    this.wearNoise = patternOf(c, wn, 0.18);
  }

  private written(L: Layers, t: number): void {
    const s = at('written');
    const c = L.c.alb;
    c.save();
    c.fillStyle = INK;
    c.globalAlpha = 0.9;
    c.font = '6.4px "Lab Kalam"';
    c.textBaseline = 'alphabetic';
    const lines: { text: string; x: number; y: number }[] = [
      ...MESSAGE.map((text, i) => ({ text, x: -66, y: -28 + i * 9.6 })),
      ...ADDRESS.map((text, i) => ({ text, x: 14, y: 6 + i * 9.4 })),
    ];
    const widths = lines.map((l) => c.measureText(l.text).width);
    const total = widths.reduce((a, b) => a + b, 0);
    let left = total * phase(t, s.from, s.to - 0.3);
    lines.forEach((l, i) => {
      if (left <= 0) return;
      const show = Math.min(widths[i], left);
      left -= widths[i];
      c.save();
      c.beginPath();
      c.rect(l.x - 1, l.y - 8, show + 1, 11);
      c.clip();
      c.fillText(l.text, l.x, l.y);
      c.restore();
    });
    c.restore();
  }

  private printed(L: Layers): void {
    const c = L.c.alb;
    c.save();
    c.fillStyle = c.strokeStyle = 'rgba(70,70,70,0.75)';
    c.font = '4px "Lab Elite"';
    c.fillText('P O S T C A R D', -66, -41);
    c.lineWidth = 0.25;
    c.beginPath();
    c.moveTo(6, -38);
    c.lineTo(6, 44);
    c.stroke();
    for (let i = 0; i < 4; i++) {
      c.beginPath();
      c.moveTo(12, 7.8 + i * 9.4);
      c.lineTo(68, 7.8 + i * 9.4);
      c.stroke();
    }
    c.strokeRect(STAMP.x - 14, STAMP.y - 16.5, 28, 33);
    c.font = '2.4px "Lab Elite"';
    c.fillText('PLACE', STAMP.x - 5, STAMP.y - 1.5);
    c.fillText('STAMP', STAMP.x - 5, STAMP.y + 2);
    c.restore();
  }

  private stamp(L: Layers, t: number): void {
    const s = at('stamped');
    const f = phase(t, s.from, s.from + 0.7);
    if (f <= 0) return;
    const lift = 9 * (1 - easeOut(f) ** 1.5);
    L.save();
    L.translate(STAMP.x + 6 * (1 - easeOut(f)), STAMP.y - 4 * (1 - easeOut(f)));
    L.rotate(0.025 + 0.25 * (1 - easeOut(f)));
    L.scale(1 + lift * 0.01);
    const out = polyPath(perforated(STAMP.w, STAMP.h, 1.6, 0.55));
    L.fill(out, { ...this.paint.stamp, hgt: this.base + CARD_H + 0.12 + lift, floor: lift > 0.2 ? this.base + lift : this.base });
    L.clip(out);
    // the picture printed on it: the bird on its night sky
    const c = L.c.alb;
    c.save();
    c.fillStyle = '#26386c';
    c.fillRect(-STAMP.w / 2 + 2.2, -STAMP.h / 2 + 2.2, STAMP.w - 4.4, STAMP.h - 4.4);
    c.fillStyle = '#f3ecd9';
    c.beginPath();
    c.arc(-4, -6, 3.6, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#26386c';
    c.beginPath();
    c.arc(-2.4, -7.2, 3.1, 0, Math.PI * 2);
    c.fill();
    // the red bird: body, head, tail, beak, and a darker wing
    c.fillStyle = '#d0352d';
    c.beginPath();
    c.ellipse(0.5, 3.2, 5.6, 3.6, -0.12, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.arc(5.2, -0.8, 2.5, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.moveTo(-3.8, 2.2);
    c.lineTo(-8.6, -0.6);
    c.lineTo(-7.8, 3.4);
    c.lineTo(-8.8, 6.6);
    c.lineTo(-3.4, 5.2);
    c.closePath();
    c.fill();
    c.fillStyle = '#e9b04a';
    c.beginPath();
    c.moveTo(7.4, -1.4);
    c.lineTo(9.8, -0.4);
    c.lineTo(7.5, 0.4);
    c.closePath();
    c.fill();
    c.fillStyle = '#9c2026';
    c.beginPath();
    c.moveTo(-2.2, 2.6);
    c.quadraticCurveTo(1.5, -1.2, 4.2, 2.4);
    c.quadraticCurveTo(1.2, 5.6, -2.2, 2.6);
    c.fill();
    c.fillStyle = '#111';
    c.beginPath();
    c.arc(5.9, -1.3, 0.45, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#f3ecd9';
    c.font = '5px "Lab Elite"';
    c.textAlign = 'right';
    c.fillText('25', STAMP.w / 2 - 3, STAMP.h / 2 - 3.6);
    c.font = '2.6px "Lab Elite"';
    c.textAlign = 'left';
    c.fillText('POST', -STAMP.w / 2 + 3.2, STAMP.h / 2 - 3.6);
    c.restore();
    L.restore();
  }

  private cancelled(L: Layers, t: number): void {
    const s = at('cancelled');
    const f = phase(t, s.from + 0.35, s.from + 0.42);
    if (f <= 0 || !this.postmark) return;
    const px = this.pxPerMm, w = this.postmark.width / px, h = this.postmark.height / px;
    const x = STAMP.x - 27, y = STAMP.y - h / 2 + 3;
    L.save();
    L.translate(x, y);
    L.rotate(-0.06);
    const c = L.c.alb;
    c.save();
    c.globalAlpha = 0.86 * f;
    c.drawImage(this.postmark, 0, 0, w, h);
    c.restore();
    // the strike presses the paper; it springs back a little
    const press = 1 - 0.6 * smooth(phase(t, s.from + 0.42, s.from + 0.9));
    const d = L.c.det;
    d.save();
    d.globalCompositeOperation = 'multiply';
    d.globalAlpha = 0.35 * press;
    d.drawImage(this.postmark, 0, 0, w, h);
    d.restore();
    L.restore();
  }

  private sorted(L: Layers, t: number): void {
    const s = at('sorted');
    const sweep = easeInOut(phase(t, s.from + 0.3, s.from + 0.9));
    if (sweep <= 0) return;
    const c = L.c.alb;
    // grey marks from the rubber belts, at once
    c.save();
    c.globalAlpha = 0.07 * smooth(phase(t, s.from + 0.25, s.from + 0.45));
    c.fillStyle = '#3a3a3a';
    c.fillRect(-W / 2, -12, W, 3.2);
    c.fillRect(-W / 2, 22, W, 2.4);
    c.restore();
    // the orange four-state barcode along the bottom edge
    c.save();
    c.fillStyle = 'rgb(255,128,44)';
    c.globalAlpha = 0.85;
    c.filter = 'blur(0.6px)';
    const pitch = 1.32, x0 = -W / 2 + 12, y0 = H / 2 - 6.2;
    const n = Math.floor(this.bars.length * sweep);
    for (let i = 0; i < n; i++) {
      const [a, b] = barSpan(this.bars[i]);
      c.fillRect(x0 + i * pitch, y0 + a, 0.55, b - a);
    }
    c.restore();
  }

  private bag(L: Layers, t: number): void {
    const s = at('bag');
    const bend = easeOut(phase(t, s.from + 0.2, s.from + 1.3));
    const smudge = smooth(phase(t, s.from + 0.8, s.from + 1.8));
    const wave = smooth(phase(t, s.from, s.to));
    if (wave > 0 && this.cockle) {
      const d = L.c.det;
      d.save();
      d.globalCompositeOperation = 'overlay';
      d.globalAlpha = 0.5 * wave;
      d.drawImage(this.cockle, -W / 2, -H / 2, W, H);
      d.restore();
    }
    if (smudge > 0 && this.wearNoise) {
      // grime along the edges and a thumb print where it was held
      const c = L.c.alb;
      c.save();
      c.globalAlpha = 0.22 * smudge;
      c.strokeStyle = this.wearNoise;
      c.lineWidth = 3;
      c.stroke(polyPath(this.outline));
      c.globalAlpha = 0.14 * smudge;
      c.strokeStyle = '#4a4038';
      c.lineWidth = 0.32;
      for (let k = 0; k < 11; k++) {
        c.beginPath();
        c.ellipse(-62, 14, 2 + k * 0.62, 2.8 + k * 0.78, 0.35, 0.3 + k * 0.05, Math.PI * 2 - 0.2);
        c.stroke();
      }
      c.restore();
    }
    if (bend > 0) {
      // the corner that got bent up in the sack, with its crease
      const a: [number, number] = [W / 2 - 17, H / 2], b: [number, number] = [W / 2, H / 2 - 13];
      const tri = polyPath([a, [W / 2 + 1, H / 2 + 1], b]);
      const g = L.c.hgt.createLinearGradient((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, W / 2, H / 2);
      g.addColorStop(0, L.h(this.base + CARD_H, this.base));
      g.addColorStop(1, L.h(this.base + CARD_H + 2.6 * bend, this.base));
      L.fill(tri, { hgt: g });
      const crease = polyPath([a, b], false);
      L.stroke(crease, 0.45, { det: -0.6 * bend });
      L.stroke(crease, 0.2, { alb: 'rgba(255,255,255,0.6)', albAlpha: bend });
    }
  }

  draw(t: number, L: Layers): ReturnType<Film['draw']> {
    // at home: it drops through the letterbox onto the mat
    const home = at('delivered').from;
    const atHome = t >= home;
    const drop = phase(t, home, home + 0.7);
    const lift = atHome ? 9 * (1 - drop * drop) : 0;
    this.base = lift;
    const ground = atHome ? this.mat : this.desk;
    if (ground) L.copy(ground);
    L.save();
    if (atHome) {
      L.translate(lerp(-26, -8, easeOut(drop)), lerp(-30, 6, easeOut(drop)));
      L.rotate(lerp(0.32, 0.13, easeOut(drop)));
      L.scale(1 + lift * 0.008);
    } else L.rotate(TILT);
    L.fill(polyPath(this.outline), { ...this.paint.card, hgt: CARD_H + lift, floor: lift });
    L.save();
    L.clip(polyPath(this.outline));
    this.printed(L);
    this.written(L, t);
    this.sorted(L, t);
    L.restore();
    this.stamp(L, t);
    L.save();
    L.clip(polyPath(this.outline));
    this.cancelled(L, t);
    this.bag(L, t);
    L.restore();
    L.restore();
    // a desk lamp while it is written and posted, the morning window when it arrives
    const morning = smooth(phase(t, at('delivered').from - 0.3, at('delivered').from + 1.6));
    return {
      azimuth: lerp(122, 32, morning),
      elevation: lerp(34, 24, morning),
      key: [lerp(1.85, 1.6, morning), lerp(1.62, 1.62, morning), lerp(1.3, 1.72, morning)],
      ambient: [lerp(0.4, 0.42, morning), lerp(0.4, 0.46, morning), lerp(0.42, 0.55, morning)],
      exposure: 1.15,
      softness: 0.07,
    };
  }

  overlay(t: number, ctx: OffscreenCanvasRenderingContext2D, w: number, h: number): void {
    const s = stageAt(t);
    if (!s) return;
    const n = STAGES.indexOf(s) + 1;
    const a = Math.min(smooth(phase(t, s.from, s.from + 0.25)), 1 - smooth(phase(t, s.to - 0.25, s.to)));
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = '26px "Lab Elite"';
    ctx.fillStyle = 'rgba(20,16,12,0.55)';
    const text = `${n}  ${s.caption}`;
    const tw = ctx.measureText(text).width;
    ctx.fillRect(36, h - 74, tw + 32, 44);
    ctx.fillStyle = '#f4efe4';
    ctx.fillText(text, 52, h - 43);
    ctx.restore();
  }
}

export const film: Film = new Posted();
