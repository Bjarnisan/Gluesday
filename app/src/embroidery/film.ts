/** The 13 seconds: pricking, sewing (close at first, then away), the finished card, turned over. */
import { writeWebm, type Chunk } from '../film/webm';
import type { StitchRenderer, View } from './gl';
import type { Plan } from './plan';
import { done, pricking, sewing } from './sewing';

export const FPS = 30;
const PRICK = 2.4;
const SEW_END = 10;
const FLIP = 10.9;
const TURNED = 12;
export const DURATION = 14;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const blend = (a: View, b: View, t: number): View => ({ cx: lerp(a.cx, b.cx, t), cy: lerp(a.cy, b.cy, t), mm: a.mm * (b.mm / a.mm) ** t });

/** Stitch start times: the first few slow enough to watch, then faster and faster. */
function times(n: number): number[] {
  const slow = [0.9, 0.75, 0.55, 0.4];
  const rest = SEW_END - PRICK - slow.reduce((a, b) => a + b, 0);
  const w = Array.from({ length: Math.max(0, n - slow.length) }, (_, i) => 1 / (1 + Math.min(i, 24) * 0.09));
  const sum = w.reduce((a, b) => a + b, 0);
  const d = [...slow.slice(0, n), ...w.map((v) => (v / sum) * rest)];
  const out = [PRICK];
  for (const v of d) out.push(out[out.length - 1] + v);
  return out;
}

export function filmFrames(r: StitchRenderer, plan: Plan, out: HTMLCanvasElement): (t: number) => void {
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  const full: View = { cx: plan.w / 2, cy: plan.h / 2, mm: 134 };
  const starts = times(plan.stitches.length);
  const first = plan.stitches[0];
  const near: View = { cx: (first.a[0] + first.b[0]) / 2 + 3, cy: (first.a[1] + first.b[1]) / 2, mm: 34 };
  const scratch = [0, 1].map(() => Object.assign(document.createElement('canvas'), { width: r.canvas.width, height: r.canvas.height }));
  let turning = false;

  return (t: number) => {
    if (t < FLIP || t >= TURNED) {
      if (t < PRICK) {
        const k = t / PRICK;
        const n = plan.holes.length;
        // the first holes one at a time, then the rest in a flurry
        const x = k < 0.4 ? (k / 0.4) * 5 : 5 + ((k - 0.4) / 0.55) ** 1.3 * (n - 5);
        const i = Math.floor(x);
        const view = blend(near, { ...full, mm: 112 }, ease(clamp((k - 0.3) / 0.45)));
        const back = ease(clamp((t - PRICK + 0.45) / 0.45));
        r.draw(plan, { view: blend(view, near, back), side: 'front', time: t, ...(i >= n ? { holes: n, stitches: 0 } : pricking(plan, i, x - i)) });
      } else if (t < SEW_END) {
        let i = 0;
        while (i + 1 < plan.stitches.length && starts[i + 1] <= t) i++;
        const u = clamp((t - starts[i]) / (starts[i + 1] - starts[i]));
        const away = ease(clamp((t - starts[2]) / 2.6));
        r.draw(plan, { view: blend(near, full, away), side: 'front', holes: plan.holes.length, time: t, ...sewing(plan, i, u) });
      } else if (t < FLIP) {
        r.draw(plan, { ...done(plan, blend(full, { ...full, mm: 134 }, ease((t - SEW_END) / (FLIP - SEW_END)))), time: t });
      } else {
        const k = ease(clamp((t - TURNED) / (DURATION - TURNED)));
        r.draw(plan, done(plan, blend({ ...full, mm: 134 }, { cx: plan.w * 0.5, cy: plan.h * 0.5, mm: 130 }, k), 'back'));
      }
      ctx.drawImage(r.canvas, 0, 0, out.width, out.height);
      return;
    }
    // turning over: both faces rendered once, then swung about the card's upright axis
    const view: View = { ...full, mm: 134 };
    if (!turning) {
      turning = true;
      for (const [i, side] of (['front', 'back'] as const).entries()) {
        r.draw(plan, done(plan, view, side), 1);
        const c = scratch[i].getContext('2d')!;
        c.clearRect(0, 0, scratch[i].width, scratch[i].height);
        c.drawImage(r.canvas, 0, 0);
      }
    }
    r.draw(plan, done(plan, view), 2);
    ctx.drawImage(r.canvas, 0, 0, out.width, out.height);
    const k = (t - FLIP) / (TURNED - FLIP);
    const a = ease(clamp(k)) * Math.PI;
    const face = a < Math.PI / 2 ? scratch[0] : scratch[1];
    const pxmm = out.width / view.mm;
    const cw = plan.w * pxmm, ch = plan.h * pxmm;
    const sx = face.width / out.width;
    const cos = Math.abs(Math.cos(a)), sin = Math.sin(a);
    const lift = sin * 40;
    // its shadow stays on the table and softens as the card rises
    ctx.save();
    ctx.filter = `blur(${4 + sin * 22}px)`;
    ctx.fillStyle = `rgba(0,0,0,${0.45 - sin * 0.15})`;
    ctx.fillRect(out.width / 2 - (cw / 2) * Math.max(cos, 0.03) + 10 + sin * 40, out.height / 2 - ch / 2 + 12 + sin * 30, cw * Math.max(cos, 0.03), ch);
    ctx.restore();
    const slices = 160;
    for (let i = 0; i < slices; i++) {
      const u = i / slices - 0.5, u2 = (i + 1) / slices - 0.5;
      // the face seen is always drawn the right way round
      const depth = (v: number) => 1 / (1 + v * sin * (a < Math.PI / 2 ? 0.32 : -0.32));
      // whole pixels, edge to edge: overlapping slices show as stripes
      const x0 = Math.round(out.width / 2 + u * cw * cos * depth(u)), x1 = Math.round(out.width / 2 + u2 * cw * cos * depth(u2));
      if (x1 <= x0) continue;
      const h = ch * depth((u + u2) / 2);
      const src = (out.width / 2 + u * cw) * sx;
      ctx.drawImage(face, src, ((out.height - ch) / 2) * sx, (cw / slices) * sx, ch * sx, x0, out.height / 2 - h / 2 - lift, x1 - x0, h);
      const dark = sin * (a < Math.PI / 2 ? 0.4 + u * 0.25 : 0.3 - u * 0.25);
      ctx.fillStyle = `rgba(20,14,10,${Math.max(0, dark)})`;
      ctx.fillRect(x0, out.height / 2 - h / 2 - lift, x1 - x0, h);
    }
  };
}

export async function encodeFilm(out: HTMLCanvasElement, frame: (t: number) => void, bitrate = 2_900_000): Promise<Uint8Array> {
  const chunks: Chunk[] = [];
  let failed: Error | null = null;
  const enc = new VideoEncoder({
    output: (c) => {
      const data = new Uint8Array(c.byteLength);
      c.copyTo(data);
      chunks.push({ data, timeMs: c.timestamp / 1000, key: c.type === 'key' });
    },
    error: (e) => (failed = e),
  });
  enc.configure({ codec: 'vp09.00.31.08', width: out.width, height: out.height, bitrate, framerate: FPS });
  const n = Math.round(DURATION * FPS);
  for (let i = 0; i < n; i++) {
    frame(i / FPS);
    const v = new VideoFrame(out, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
    enc.encode(v, { keyFrame: i % 90 === 0 });
    v.close();
    while (enc.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 2));
  }
  await enc.flush();
  enc.close();
  if (failed) throw failed;
  return writeWebm(chunks, { width: out.width, height: out.height, codec: 'V_VP9', durationMs: DURATION * 1000 });
}
