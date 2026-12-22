/**
 * EXPERIMENT (the card comes alive). The switch is this page: alive.html on the dev server (not a build input, nothing in the
 * app links to it). `?card=christmas|birthday`; scripts/alive-film.mjs drives window.__alive for the film and stills.
 */
import '../fonts/loadFonts';
import { engine } from '../engine/Engine';
import { setSeededRandom } from '../util/random';
import { writeWebm, type Chunk } from '../film/webm';
import { buildCard, type CardId } from './cards';
import { Camera, VH, VW, type Draw } from './gl';
import { deform, liftOf, type Body, type Pose, type V3 } from './motion';
import { cast, smooth, T, type Player } from './rules';
import { buildStage, type Actor, type Stage } from './stage';

const FPS = 12;

const canvasOf = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
};
const rnd = (n: number): number => {
  const v = Math.sin(n * 91.73 + 47.13) * 24634.6345;
  return v - Math.floor(v);
};

/** A wooden table top, drawn once. */
function wood(): HTMLCanvasElement {
  const [c, g] = canvasOf(1600, 1200);
  g.fillStyle = '#7b5536';
  g.fillRect(0, 0, c.width, c.height);
  for (let y = 0, i = 0; y < c.height; i++) {
    const h = 190 + rnd(i) * 90;
    g.fillStyle = `rgba(${rnd(i + 1) < 0.5 ? '40,20,8' : '180,132,84'},${0.08 + rnd(i + 2) * 0.12})`;
    g.fillRect(0, y, c.width, h);
    g.fillStyle = 'rgba(25,12,4,0.55)';
    g.fillRect(0, y, c.width, 2.5);
    y += h;
  }
  for (let i = 0; i < 3200; i++) {
    const x = rnd(i * 3) * 1600, y = rnd(i * 3 + 1) * 1200, len = 40 + rnd(i * 3 + 2) * 300;
    g.strokeStyle = rnd(i + 7) < 0.6 ? `rgba(40,20,8,${0.05 + rnd(i) * 0.12})` : `rgba(215,170,120,${0.04 + rnd(i) * 0.08})`;
    g.lineWidth = 0.6 + rnd(i + 3) * 1.8;
    g.beginPath();
    g.moveTo(x, y);
    g.bezierCurveTo(x + len * 0.3, y + (rnd(i) - 0.5) * 9, x + len * 0.7, y + (rnd(i + 1) - 0.5) * 9, x + len, y + (rnd(i + 2) - 0.5) * 6);
    g.stroke();
  }
  return c;
}

const quad = (x0: number, y0: number, x1: number, y1: number, z: number): { data: Float32Array; index: Uint32Array } => ({
  data: new Float32Array([x0, y0, z, 0, 0, 1, 0, 0, x1, y0, z, 0, 0, 1, 1, 0, x1, y1, z, 0, 0, 1, 1, 1, x0, y1, z, 0, 0, 1, 0, 1]),
  index: new Uint32Array([0, 1, 2, 0, 2, 3]),
});

interface Mesh {
  uv: Float32Array;
  mm: Float32Array;
  index: Uint32Array;
}
/** A fine grid over the piece's picture, only where there is paper. */
function meshOf(a: Actor, k: number): Mesh {
  const { width: W, height: H } = a.sprite;
  const d = a.sprite.getContext('2d')!.getImageData(0, 0, W, H).data;
  const cell = 1.3 * k;
  const nx = Math.max(4, Math.ceil(W / cell)), ny = Math.max(4, Math.ceil(H / cell));
  const uv = new Float32Array((nx + 1) * (ny + 1) * 2), mm = new Float32Array((nx + 1) * (ny + 1) * 2);
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      const n = j * (nx + 1) + i;
      uv[2 * n] = i / nx;
      uv[2 * n + 1] = j / ny;
      mm[2 * n] = (i / nx - 0.5) * (W / k);
      mm[2 * n + 1] = (j / ny - 0.5) * (H / k);
    }
  const index: number[] = [];
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      let paper = false;
      for (let y = Math.floor((j / ny) * H); y < Math.min(H, Math.ceil(((j + 1) / ny) * H) + 1) && !paper; y++)
        for (let x = Math.floor((i / nx) * W); x < Math.min(W, Math.ceil(((i + 1) / nx) * W) + 1); x++)
          if (d[(y * W + x) * 4 + 3] > 100) {
            paper = true;
            break;
          }
      if (!paper) continue;
      const a0 = j * (nx + 1) + i, b = a0 + 1, c = a0 + nx + 2, e = a0 + nx + 1;
      index.push(a0, b, c, a0, c, e);
    }
  return { uv, mm, index: new Uint32Array(index) };
}

interface Placed {
  pose: Pose;
  body: Body;
  off: [number, number];
  lift: number;
}
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Where a player is at time t; a child rides on its parent until it is shaken off. */
function place(p: Player, t: number, dz: number): Placed {
  const rides = p.parent && t < p.until!;
  const who = rides ? p.parent! : p;
  const pose = who.pose(t);
  const off: [number, number] = rides ? p.off! : [0, 0];
  const lift = liftOf(who.body, pose, [[0, 0], ...who.actor.rings.flat().filter((_, i) => i % 3 === 0)]);
  return { pose, body: who.body, off, lift: lift + (rides ? dz : 0) };
}
function point(q: Placed, u: number, v: number, w = 0): V3 {
  const [x, y, z] = deform(q.body, q.pose, u + q.off[0], v + q.off[1], w);
  return [x + q.pose.x, y + q.pose.y, z + q.lift];
}

interface Str {
  player: Player;
  u: number;
  v: number;
  max: number;
  from: V3;
  broke: number;
}

async function load(id: CardId) {
  setSeededRandom(id === 'christmas' ? 4711 : 2026);
  const gl0 = document.createElement('canvas');
  gl0.width = gl0.height = 16;
  engine.attach(gl0);
  await document.fonts.ready;
  await engine.whenWarm();
  const project = await buildCard(id);
  const stage: Stage = await buildStage(project);
  const players = cast(stage);

  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const camera = new Camera(canvas);
  const [ground, gg] = canvasOf(stage.ground.width, stage.ground.height);
  const groundTex = camera.texture(stage.ground);
  const table = camera.texture(wood());
  const [white] = canvasOf(2, 2);
  const whiteTex = camera.texture(white);
  const meshes = players.map((p) => ({ mesh: meshOf(p.actor, stage.k), tex: camera.texture(p.actor.sprite) }));
  const strings: Str[] = players.flatMap((p) =>
    p.strings.map((s) => ({ player: p, ...s, from: [p.actor.home[0] + s.u, p.actor.home[1] + s.v, 0.1] as V3, broke: -1 })),
  );
  const prints = players.flatMap((p) => p.prints).sort((a, b) => a.t - b.t);
  const { wMm, hMm, k } = stage;

  const first = players.find((p) => p.role === 'tall') ?? players.find((p) => p.role === 'stuck') ?? players.find((p) => p.role === 'round' && !p.parent) ?? players[0];
  const hero = { x: first.actor.home[0] + 4, y: first.actor.home[1] + first.actor.h * 0.02, from: first.role === 'tall' ? 1.9 : 2.4, to: first.role === 'tall' ? 3.8 : 4.2 };
  let printed = -1;
  const paintGround = (t: number): void => {
    const n = prints.filter((q) => q.t <= t).length;
    if (n === printed) return;
    printed = n;
    gg.drawImage(stage.ground, 0, 0);
    for (const q of prints.slice(0, n)) {
      gg.save();
      gg.translate((q.x + wMm / 2) * k, (q.y + hMm / 2) * k);
      const blob = (scale: number, dx: number, dy: number): void => {
        gg.beginPath();
        const sides = q.bit ? 3 + Math.floor(rnd(q.seed) * 2) : 9;
        for (let i = 0; i < sides; i++) {
          const a = (i / sides) * Math.PI * 2 + rnd(q.seed + 4) * 6;
          const r = q.size * k * scale * (0.55 + 0.6 * rnd(q.seed * 7 + i));
          gg.lineTo(Math.cos(a) * r + dx, Math.sin(a) * r * (q.bit ? 1 : 0.6) + dy);
        }
        gg.closePath();
      };
      if (q.bit) {
        // a crumb of paper that came off
        const [r, g, b] = q.bit.map((v) => Math.round(v * 255));
        gg.shadowColor = 'rgba(30,18,8,0.45)';
        gg.shadowBlur = 2.5;
        gg.shadowOffsetX = 2;
        gg.shadowOffsetY = 2;
        gg.fillStyle = '#f1ece0';
        blob(1, 0, 0);
        gg.fill();
        gg.shadowColor = 'transparent';
        gg.fillStyle = `rgb(${r},${g},${b})`;
        blob(0.82, -0.6, -0.6);
        gg.fill();
      } else {
        // a glue footprint: a thin glossy dab
        gg.globalCompositeOperation = 'multiply';
        gg.fillStyle = 'rgba(176,150,96,0.42)';
        blob(1, 0, 0);
        gg.fill();
        gg.globalCompositeOperation = 'source-over';
        gg.fillStyle = 'rgba(255,253,240,0.65)';
        gg.beginPath();
        gg.arc(-q.size * k * 0.2, -q.size * k * 0.15, q.size * k * 0.16, 0, 7);
        gg.fill();
      }
      gg.restore();
    }
    camera.texture(ground, groundTex);
  };

  const lampAt = (t: number): number => {
    const f = Math.round((t - T.out) * FPS);
    if (t < T.out) return 1;
    if (f === 0) return 0;
    if (f === 1) return 0.55;
    const g = Math.round((t - T.on) * FPS);
    if (g < 0) return 0;
    return g === 1 || g === 3 ? 0.12 : 1;
  };

  const ribbon = (pts: V3[], w: (i: number) => number): Draw => {
    const data = new Float32Array(pts.length * 16);
    pts.forEach((p, i) => {
      const next = pts[Math.min(pts.length - 1, i + 1)], prev = pts[Math.max(0, i - 1)];
      const side = unit(cross(sub(next, prev), [0, 0, 1]));
      const hw = w(i) / 2;
      data.set([p[0] + side[0] * hw, p[1] + side[1] * hw, p[2], 0, 0, 1, 0, 0], i * 16);
      data.set([p[0] - side[0] * hw, p[1] - side[1] * hw, p[2], 0, 0, 1, 1, 1], i * 16 + 8);
    });
    const index: number[] = [];
    for (let i = 0; i + 1 < pts.length; i++) index.push(2 * i, 2 * i + 1, 2 * i + 3, 2 * i, 2 * i + 3, 2 * i + 2);
    return { data, index: new Uint32Array(index), tex: whiteTex, mode: 3 };
  };

  const draw = (t: number): void => {
    paintGround(t);
    const draws: Draw[] = [
      { ...quad(-330, -250, 330, 250, -1.2), tex: table, mode: 2 },
      { ...quad(-wMm / 2, -hMm / 2, wMm / 2, hMm / 2, 0), tex: groundTex, mode: 1 },
    ];
    const placed = new Map<Player, Placed>();
    players.forEach((p, n) => {
      const q = place(p, t, 0.45);
      placed.set(p, q);
      const { mesh, tex } = meshes[n];
      const count = mesh.mm.length / 2;
      const data = new Float32Array(count * 8);
      for (let i = 0; i < count; i++) {
        const u = mesh.mm[2 * i], v = mesh.mm[2 * i + 1];
        const at = point(q, u, v);
        const normal = unit(cross(sub(point(q, u + 0.35, v), point(q, u - 0.35, v)), sub(point(q, u, v + 0.35), point(q, u, v - 0.35))));
        data.set([...at, ...normal, mesh.uv[2 * i], mesh.uv[2 * i + 1]], i * 8);
      }
      draws.push({ data, index: mesh.index, tex, mode: 0 });
      if (p.role === 'taped') {
        // two strips of tape that hold its top corners to the card
        for (const s of [-1, 1]) {
          const cx = p.actor.home[0] + (s * p.actor.w) / 2.35, cy = p.actor.home[1] - p.actor.h / 2 + 3.5;
          const a = s * 0.75;
          const corner = (x: number, y: number): number[] => [cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a), 1.3, 0, 0, 1, 0, 0];
          draws.push({ data: new Float32Array([...corner(-9, -3.6), ...corner(9, -3.6), ...corner(9, 3.6), ...corner(-9, 3.6)]), index: new Uint32Array([0, 1, 2, 0, 2, 3]), tex: whiteTex, mode: 4 });
        }
      }
    });
    for (const s of strings) {
      const p = s.player;
      if (p.until !== undefined && t < p.until) continue;
      const q = placed.get(p)!;
      const end = point(q, s.u, s.v);
      const gap = Math.hypot(...sub(end, s.from));
      if (s.broke < 0 && gap > s.max && t < T.on) s.broke = t;
      if (s.broke < 0) {
        if (gap < 0.8 || t >= T.on) continue;
        const sag = Math.min(end[2] * 0.6, 4) * (1 - gap / Math.max(s.max, gap * 1.3));
        const pts = Array.from({ length: 11 }, (_, i): V3 => {
          const f = i / 10;
          return [s.from[0] + (end[0] - s.from[0]) * f, s.from[1] + (end[1] - s.from[1]) * f, Math.max(0.15, s.from[2] + (end[2] - s.from[2]) * f - sag * 4 * f * (1 - f))];
        });
        const thin = Math.max(0.3, 1 - gap / 26);
        draws.push(ribbon(pts, (i) => (0.55 + 2.2 * Math.pow(Math.abs(i / 10 - 0.5) * 2, 3)) * thin + 0.25));
      } else {
        // snapped: a curl of glue stays on the card, a tail hangs from the piece and draws back
        const age = t - s.broke;
        const dir = unit(sub(end, s.from));
        draws.push(ribbon(Array.from({ length: 7 }, (_, i): V3 => {
          const f = i / 6, len = 2.2 + 4 * Math.exp(-age * 5);
          return [s.from[0] + dir[0] * len * f + Math.sin(f * 4) * 0.5, s.from[1] + dir[1] * len * f, 0.2 + Math.max(0, 2 * f * Math.exp(-age * 6))];
        }), (i) => 1.3 - i * 0.18));
        const tail = 1.2 + 7 * Math.exp(-age * 3.2);
        if (age < 2.5 && t < T.on)
          draws.push(ribbon(Array.from({ length: 6 }, (_, i): V3 => {
            const f = i / 5;
            return [end[0] - dir[0] * tail * f * 0.6 + Math.sin(age * 14 + f * 3) * f, end[1] - dir[1] * tail * f * 0.6 + tail * f * 0.4, Math.max(0.2, end[2] - tail * f)];
          }), (i) => 0.9 - i * 0.13));
      }
    }
    // the camera leans in while the first piece works itself loose, so the glue strings can be seen to go
    const lean = smooth((t - hero.from) / 0.7) * (1 - smooth((t - hero.to) / 0.6));
    camera.shot(draws, { on: lampAt(t) }, (t * 61) % 7, { x: hero.x * lean, y: hero.y * lean, zoom: 1 + 0.95 * lean });
  };

  const snap = (): string => canvas.toDataURL('image/png');

  return {
    /** Stills at the asked times (every frame before them is stepped through, for the glue strings). */
    stills(times: number[]): string[] {
      const out: string[] = [];
      const want = times.map((t) => Math.round(t * FPS));
      for (let f = 0; f <= Math.max(...want); f++) {
        const hit = want.includes(f);
        if (hit) {
          draw(f / FPS);
          out.push(snap());
        } else {
          for (const s of strings) {
            if (s.broke >= 0 || f / FPS >= T.on || (s.player.until !== undefined && f / FPS < s.player.until)) continue;
            if (Math.hypot(...sub(point(place(s.player, f / FPS, 0.45), s.u, s.v), s.from)) > s.max) s.broke = f / FPS;
          }
        }
      }
      for (const s of strings) s.broke = -1;
      return out;
    },
    async film(): Promise<{ webm: string; frames: number; pair: string; ms: number }> {
      const started = performance.now();
      const chunks: Chunk[] = [];
      const enc = new VideoEncoder({
        output: (c) => {
          const data = new Uint8Array(c.byteLength);
          c.copyTo(data);
          chunks.push({ data, timeMs: c.timestamp / 1000, key: c.type === 'key' });
        },
        error: (e) => console.error(e),
      });
      enc.configure({ codec: 'vp09.00.31.08', width: VW, height: VH, bitrate: 4_000_000, framerate: FPS });
      const frames = Math.round(T.end * FPS);
      const [pair, pg] = canvasOf(VW * 2 + 24, VH + 70);
      pg.fillStyle = '#181310';
      pg.fillRect(0, 0, pair.width, pair.height);
      pg.fillStyle = '#f4efe2';
      pg.font = '34px Georgia, serif';
      for (let f = 0; f < frames; f++) {
        draw(f / FPS);
        if (f === 0) {
          pg.drawImage(canvas, 0, 70);
          pg.fillText('The card you made', 30, 46);
        }
        if (f === frames - 1) {
          pg.drawImage(canvas, VW + 24, 70);
          pg.fillText('The card you found', VW + 54, 46);
        }
        const vf = new VideoFrame(canvas, { timestamp: (f * 1e6) / FPS, duration: 1e6 / FPS });
        enc.encode(vf, { keyFrame: f % 36 === 0 });
        vf.close();
        while (enc.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 5));
      }
      await enc.flush();
      enc.close();
      const bytes = writeWebm(chunks, { width: VW, height: VH, codec: 'V_VP9', durationMs: (frames * 1000) / FPS });
      const webm = await new Promise<string>((res) => {
        const r = new FileReader();
        r.onload = () => res(r.result as string);
        r.readAsDataURL(new Blob([bytes as BlobPart]));
      });
      for (const s of strings) s.broke = -1;
      return { webm, frames, pair: pair.toDataURL('image/png'), ms: Math.round(performance.now() - started) };
    },
    roles: players.map((p) => `${p.actor.char ?? p.actor.kind}:${p.role}`),
  };
}

declare global {
  interface Window {
    __alive?: Awaited<ReturnType<typeof load>>;
    __aliveError?: string;
  }
}

load((new URLSearchParams(location.search).get('card') as CardId) ?? 'christmas')
  .then((a) => (window.__alive = a))
  .catch((e) => (window.__aliveError = `${e?.message}\n${e?.stack}`));
