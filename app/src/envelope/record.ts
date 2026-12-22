/** EXPERIMENT (envelope), film only, never in the sent page: frames of the canvas plus a drawn hand, encoded to WebM. */
import { writeWebm, type Chunk } from './webm';

const W = 1280, H = 720, FPS = 30;
const c = document.createElement('canvas');
c.width = W;
c.height = H;
const g = c.getContext('2d')!;
const chunks: Chunk[] = [];
const enc = new VideoEncoder({
  output: (e) => {
    const data = new Uint8Array(e.byteLength);
    e.copyTo(data);
    chunks.push({ data, timeMs: e.timestamp / 1000, key: e.type === 'key' });
  },
  error: (e) => console.error(e.message),
});
enc.configure({ codec: 'vp09.00.31.08', width: W, height: H, bitrate: 4_200_000, framerate: FPS });
let n = 0;

/** The reader's pointer: a small hand, open or closed, cut from white paper. */
function hand(x: number, y: number, closed: boolean): void {
  g.save();
  g.translate(x, y);
  g.rotate(-0.25);
  g.scale(1.25, 1.25);
  const shape = new Path2D();
  const fingers = closed ? [[-9, 2, 9], [-2, 0, 9], [5, 1, 9], [12, 4, 8]] : [[-10, -13, 22], [-2.5, -17, 26], [5, -15, 24], [12, -9, 19]];
  for (const [fx, fy, len] of fingers) shape.roundRect(fx - 3.6, fy, 7.2, len, 3.6);
  shape.roundRect(-13.6, 7, 29.2, 24, 9);
  shape.roundRect(-21, closed ? 12 : 8, 12, 8, 4);
  g.shadowColor = 'rgba(0,0,0,.45)';
  g.shadowBlur = 7;
  g.shadowOffsetX = 4;
  g.shadowOffsetY = 6;
  g.strokeStyle = '#4a3527';
  g.lineWidth = 2.4;
  g.stroke(shape);
  g.shadowColor = 'transparent';
  g.fillStyle = '#f6efe2';
  g.fill(shape);
  g.restore();
}

export function grab(p: [number, number], down: boolean): void {
  g.drawImage(document.getElementById('c') as HTMLCanvasElement, 0, 0, W, H);
  hand(p[0], p[1], down);
  const f = new VideoFrame(c, { timestamp: (n * 1e6) / FPS, duration: 1e6 / FPS });
  enc.encode(f, { keyFrame: n % 60 === 0 });
  f.close();
  n++;
}

export async function done(): Promise<string> {
  await enc.flush();
  const bytes = writeWebm(chunks, { width: W, height: H, codec: 'V_VP9', durationMs: (n * 1000) / FPS });
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
}
