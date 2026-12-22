/** EXPERIMENT (time machine): puts the aged card where its life happened, and draws the year and the slider. */
import { MAGNET, clipPath } from './aging';
import { mulberry, noiseField, smooth } from './noise';
import type { Story, StoryId } from './stories';

const drops = new Map<string, OffscreenCanvas>();

/** The surface the card lies on. */
export function backdrop(id: StoryId | 'new', w: number, h: number): OffscreenCanvas {
  const key = `${id}:${w}x${h}`;
  let c = drops.get(key);
  if (c) return c;
  c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d')!;
  const img = g.createImageData(w, h);
  const big = noiseField(w, h, 190, 31), mid = noiseField(w, h, 9, 32), fine = noiseField(w, h, 1.6, 33), peb = noiseField(w, h, 4.3, 35);
  const streak = noiseField(w, 2200, 70, 34);
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      let r: number, gr: number, b: number;
      if (id === 'fridge') {
        const v = 214 + (big[i] - 0.5) * 8 + (mid[i] - 0.5) * 3 - (x / w) * 30;
        const sun = smooth(1.05, 0.2, x / w + (y / h) * 0.55) * 24;
        r = v + sun; gr = v + 1 + sun * 0.92; b = v - 1 + sun * 0.66;
      } else if (id === 'shoebox') {
        const v = (mid[i] - 0.5) * 22 + (fine[i] - 0.5) * 20 + (big[i] - 0.5) * 26;
        r = 120 + v; gr = 94 + v * 0.9; b = 66 + v * 0.7;
      } else if (id === 'wallet') {
        const pebble = (peb[i] - 0.5) * 17 + (mid[i] - 0.5) * 13 + (fine[i] - 0.5) * 10 + (big[i] - 0.5) * 30;
        r = 64 + pebble; gr = 42 + pebble * 0.75; b = 30 + pebble * 0.6;
      } else {
        const s = streak[Math.min(2199, Math.round(y * 9 + big[i] * 60) % 2200) * w + Math.round(x * 0.12)];
        const v = (s - 0.5) * 56 + (mid[i] - 0.5) * 8 + (fine[i] - 0.5) * 9;
        r = 148 + v; gr = 105 + v * 0.8; b = 68 + v * 0.55;
      }
      const vig = 1 - 0.28 * Math.pow(Math.hypot(x / w - 0.42, y / h - 0.4), 2);
      img.data[i * 4] = r * vig; img.data[i * 4 + 1] = gr * vig; img.data[i * 4 + 2] = b * vig; img.data[i * 4 + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  drops.set(key, c);
  return c;
}

/**
 * Draws the card with its own worn outline and its hardware. (x, y, w) is where the card goes; `pxmm` is output px per mm,
 * `cardW` the card canvas width.
 */
export function drawCard(g: OffscreenCanvasRenderingContext2D, card: ImageBitmap, x: number, y: number, pxmm: number, story: Story, t: number, cardPxmm: number, magnetOff = 0) {
  const w = card.width, h = card.height;
  const wear = story.wear * (1 - Math.exp(-t / 14));
  const rad = (0.6 + 6.5 * wear + 1.6 * smooth(5, 50, t)) * pxmm;
  const r = mulberry(story.id.length + 7);
  const path = new Path2D();
  // four soft corners and edges that are no longer quite straight
  const radii = [rad * 1.15, rad * 0.8, rad * 1.3, rad];
  const ragged = (0.12 + 0.55 * wear + 0.18 * smooth(10, 50, t)) * pxmm;
  const pts: [number, number][] = [];
  const corners: [number, number, number][] = [[w - radii[1], radii[1], -Math.PI / 2], [w - radii[2], h - radii[2], 0], [radii[3], h - radii[3], Math.PI / 2], [radii[0], radii[0], Math.PI]];
  corners.forEach(([cx, cy, a0], c) => {
    const rr = radii[(c + 1) % 4];
    for (let k = 0; k <= 8; k++) pts.push([cx + Math.cos(a0 + (k / 8) * (Math.PI / 2)) * rr, cy + Math.sin(a0 + (k / 8) * (Math.PI / 2)) * rr]);
    const [nx, ny, na] = corners[(c + 1) % 4];
    const nr = radii[(c + 2) % 4];
    const from = pts[pts.length - 1], to: [number, number] = [nx + Math.cos(na) * nr, ny + Math.sin(na) * nr];
    for (let k = 1; k < 24; k++) {
      const u = k / 24, j = (r() - 0.5) * 2 * ragged * Math.sin(u * Math.PI);
      pts.push([from[0] + (to[0] - from[0]) * u + (c % 2 ? 0 : j), from[1] + (to[1] - from[1]) * u + (c % 2 ? j : 0)]);
    }
  });
  pts.forEach(([px, py], i) => (i ? path.lineTo(x + px, y + py) : path.moveTo(x + px, y + py)));
  path.closePath();

  g.save();
  g.shadowColor = 'rgba(30,20,10,0.5)';
  g.shadowBlur = (story.id === 'fridge' ? 3.5 : 6) * pxmm;
  g.shadowOffsetX = 1.6 * pxmm;
  g.shadowOffsetY = 2.2 * pxmm;
  g.fillStyle = '#6a3a30';
  g.fill(path);
  g.restore();
  g.save();
  g.clip(path);
  g.drawImage(card, x, y);
  // the pale fibre of a worn edge
  g.strokeStyle = `rgba(232,218,190,${0.25 + 0.6 * wear})`;
  g.lineWidth = (0.35 + 1.1 * wear) * pxmm;
  g.stroke(path);
  g.restore();

  if (story.id === 'fridge' && magnetOff < 1) {
    const lift = smooth(0, 1, magnetOff);
    const cx = x + MAGNET.x * w + lift * lift * 70 * pxmm, cy = y + MAGNET.y * h - lift * lift * 25 * pxmm, R = MAGNET.rMm * pxmm * (1 + 0.25 * lift);
    g.save();
    g.shadowColor = 'rgba(20,10,5,0.55)';
    g.shadowBlur = 3 * pxmm;
    g.shadowOffsetX = (2 + 6 * lift) * pxmm;
    g.shadowOffsetY = (3 + 9 * lift) * pxmm;
    const gr = g.createRadialGradient(cx - R * 0.4, cy - R * 0.45, R * 0.1, cx, cy, R);
    gr.addColorStop(0, '#6fa8e8');
    gr.addColorStop(0.45, '#24599e');
    gr.addColorStop(1, '#10305c');
    g.fillStyle = gr;
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.fill();
    g.restore();
    g.fillStyle = 'rgba(255,255,255,0.65)';
    g.beginPath();
    g.ellipse(cx - R * 0.38, cy - R * 0.45, R * 0.24, R * 0.13, -0.7, 0, Math.PI * 2);
    g.fill();
  }
  if (story.id === 'shoebox') {
    const k = pxmm / cardPxmm;
    const rust = smooth(4, 35, t);
    const wire = clipPath(w / k, cardPxmm);
    g.save();
    g.translate(x, y);
    g.scale(k, k);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.shadowColor = 'rgba(30,15,5,0.5)';
    g.shadowBlur = 4;
    g.shadowOffsetX = 3;
    g.shadowOffsetY = 4;
    g.strokeStyle = `rgb(${150 - 20 * rust},${154 - 70 * rust},${160 - 115 * rust})`;
    g.lineWidth = 1.1 * cardPxmm;
    g.stroke(wire);
    g.shadowColor = 'transparent';
    g.translate(-0.7, -0.8);
    g.strokeStyle = `rgba(255,255,255,${0.65 - 0.45 * rust})`;
    g.lineWidth = 0.3 * cardPxmm;
    g.stroke(wire);
    g.restore();
  }
}

export function captionAt(story: Story, t: number): string {
  let s = '';
  for (const [at, text] of story.captions) if (t >= at) s = text;
  return s;
}

export const yearsLabel = (t: number) => (t < 0.08 ? 'just made' : t < 1 ? `${Math.max(1, Math.round(t * 12))} months` : Math.floor(t) === 1 ? '1 year' : `${Math.floor(t)} years`);

/** The time slider and the words beside the card. */
export function drawPanel(g: OffscreenCanvasRenderingContext2D, x: number, w: number, h: number, story: Story, t: number, caption?: string) {
  const light = story.id === 'fridge' || story.id === 'coffee' || story.id === 'shoebox';
  const ink = light ? '#2c2723' : '#f1e6d2';
  // a paper luggage tag carries the words, so they read on every surface
  g.save();
  g.shadowColor = 'rgba(20,10,0,0.35)';
  g.shadowBlur = 14;
  g.shadowOffsetY = 7;
  g.fillStyle = '#f3ecdb';
  g.translate(x + w / 2, h / 2);
  g.rotate(-0.012);
  g.beginPath();
  g.roundRect(-w / 2, -190, w, 380, 10);
  g.fill();
  g.restore();
  g.save();
  g.fillStyle = '#2c2723';
  g.textAlign = 'center';
  const cx = x + w / 2;
  g.font = '34px "Caveat"';
  g.fillStyle = '#7a6a58';
  g.fillText(story.title, cx, h / 2 - 130, w - 40);
  g.fillStyle = '#2c2723';
  g.font = '700 100px "Caveat"';
  g.fillText(yearsLabel(t), cx, h / 2 - 25, w - 30);
  g.font = '38px "Caveat"';
  g.fillStyle = '#8c3a2b';
  g.fillText(caption ?? captionAt(story, t), cx, h / 2 + 45, w - 40);
  const x0 = x + 44, x1 = x + w - 44, y = h / 2 + 120;
  g.strokeStyle = '#6b6258';
  g.lineWidth = 3;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x0, y);
  g.lineTo(x1, y);
  for (let k = 0; k <= 5; k++) {
    const px = x0 + ((x1 - x0) * k) / 5;
    g.moveTo(px, y - 8);
    g.lineTo(px, y + 8);
  }
  g.stroke();
  g.fillStyle = '#b02a30';
  g.beginPath();
  g.arc(x0 + ((x1 - x0) * t) / 50, y, 14, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#7a6a58';
  g.font = '28px "Caveat"';
  g.fillText('0', x0, y + 40);
  g.fillText('50 years', x1 - 24, y + 40);
  g.restore();
  void ink;
}
