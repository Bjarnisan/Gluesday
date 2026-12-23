/**
 * The show (loaded the first time the card comes alive): the lamp goes out, the pieces walk, the lamp comes on and they
 * hurry to stick themselves down. It draws on a canvas of its own over the desk view and never touches the card: what is
 * kept afterwards is the change (plan.ts), made by the caller once everything has landed. The whole walk is worked out
 * before the first frame; after it (END) nothing is drawn until the person is back.
 */
import { watchGpu } from '../gpu/loss';
import { engine } from '../engine/Engine';
import { Camera, type Draw } from './gl';
import { deform, home, liftOf, type Pose, type V3 } from './motion';
import type { Change } from './plan';
import { cast, END, LAMP_OUT, smooth, type Player } from './rules';
import { separate, type Disc } from './separate';
import { buildStage, type Actor, type Stage } from './stage';
import type { Project } from '../model/types';

const FPS = 12;
const DARK = 0.6;

export interface Show {
  /** Lamp on: everything hurries to where it is stuck down again. Resolves once it has landed (false: it was taken away). */
  settle(): Promise<boolean>;
  /** Fades the pictures off the card underneath and frees everything. */
  leave(): Promise<void>;
  /** Gone at once. */
  vanish(): void;
}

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
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const turnless = (a: number): number => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

interface Mesh {
  uv: Float32Array;
  mm: Float32Array;
  index: Uint32Array;
  /** Every few outline points: where the piece can touch the card. */
  rim: Pt2[];
}
type Pt2 = [number, number];

/** A fine grid over the piece's picture, only where there is paper. */
function meshOf(a: Actor, k: number): Mesh {
  const { width: W, height: H } = a.sprite;
  const d = a.sprite.getContext('2d')!.getImageData(0, 0, W, H).data;
  // (finer than the paper's bends, coarser for big sheets: every vertex is moved by hand each frame)
  const cell = Math.max(1.6 * k, Math.sqrt((W * H) / 1400));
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
  const all = a.rings.flat();
  const step = Math.max(1, Math.floor(all.length / 60));
  return { uv, mm, index: new Uint32Array(index), rim: [[0, 0], ...all.filter((_, i) => i % step === 0)] };
}

interface Placed {
  pose: Pose;
  player: Player;
  off: Pt2;
  lift: number;
}
function point(q: Placed, u: number, v: number, w = 0): V3 {
  const [x, y, z] = deform(q.player.body, q.pose, u + q.off[0], v + q.off[1], w);
  return [x + q.pose.x, y + q.pose.y, z + q.lift];
}

interface Str {
  player: Player;
  u: number;
  v: number;
  max: number;
  from: V3;
  /** The frame it gave way on (Infinity: it held). */
  broke: number;
}

const desk = (): HTMLElement | null => document.querySelector('[data-testid="viewport"]');

/** null: it could not be shown (no desk on screen, no WebGL, or `stillWanted` said no). */
export async function openShow(project: Project, change: Change, stillWanted: () => boolean): Promise<Show | null> {
  const vp = desk();
  if (!vp) return null;
  const dpr = (): number => Math.min(1.5, window.devicePixelRatio || 1);
  const scale = Math.min(1, Math.max(0.15, engine.getView().zoom * dpr()));
  const stage: Stage | null = await buildStage(project, change, scale, stillWanted);
  if (!stage || !stillWanted() || !vp.isConnected) return null;
  return play(vp, stage, project, dpr);
}

function play(vp: HTMLElement, stage: Stage, project: Project, dpr: () => number): Show {
  const players = cast(stage);
  const { wMm, hMm, k } = stage;
  const byOrder = players.map((p) => meshOf(p.actor, k));
  const meshes = new Map(players.map((p, n) => [p, byOrder[n]] as const));

  const veil = document.createElement('div');
  veil.dataset.testid = 'alive-dark';
  veil.style.cssText = 'position:fixed;inset:0;background:#0a0e20;opacity:0;pointer-events:none;z-index:38';
  const canvas = document.createElement('canvas');
  canvas.dataset.testid = 'alive-stage';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;pointer-events:none;z-index:39;opacity:0;transition:opacity .35s';
  document.body.append(veil, canvas);

  const camera = new Camera(canvas);
  // (a restarted graphics card: the walk goes on unseen, over the card as it was, so that what it changes is still kept)
  watchGpu(canvas, () => (canvas.style.display = veil.style.display = 'none'));
  const [ground, gg] = canvasOf(stage.ground.width, stage.ground.height);
  const groundTex = camera.texture(stage.ground);
  const [white] = canvasOf(2, 2);
  const whiteTex = camera.texture(white);
  const texes = new Map(players.map((p) => [p, camera.texture(p.actor.sprite)] as const));

  /** Where a player is at time t, before anybody has to make room; a child rides on its parent until it is shaken off. */
  const raw = (p: Player, t: number): Placed => {
    const rides = !!p.parent && t < p.until!;
    const who = rides ? p.parent! : p;
    const pose = who.pose(t);
    const off: Pt2 = rides ? p.off! : [0, 0];
    const lift = liftOf(who.body, pose, meshes.get(who)!.rim) + (rides ? 0.45 : 0);
    return { pose, player: who, off, lift };
  };

  const last = Math.round(END * FPS);
  const frames: Disc[][] = Array.from({ length: last + 1 }, (_, f) =>
    players.map((p, i): Disc => {
      const q = raw(p, f / FPS);
      // (riding, in the air or a strip of tape: in nobody's way)
      const away = q.player !== p || q.pose.z > 9 || p.role === 'tape';
      const give = away || p.role === 'stuck' || p.role === 'taped' ? 0 : p.actor.loose;
      return { x: away ? 1e5 + i * 1e3 : q.pose.x, y: q.pose.y, rot: q.pose.rot, w: p.actor.w, h: p.actor.h, give };
    }),
  );
  const room = separate(frames);
  const index = new Map(players.map((p, i) => [p, i] as const));
  // a piece that has left its place walks over what lies on the card, never through it
  const top = Math.max(0, ...players.map((p) => p.pose(0).z)) + 0.7;
  const place = (p: Player, f: number): Placed => {
    const q = raw(p, f / FPS);
    const who = q.player;
    const [dx, dy] = room[f][index.get(who)!];
    const pose = { ...q.pose, x: q.pose.x + dx, y: q.pose.y + dy };
    const gone = Math.hypot(pose.x - who.actor.home[0], pose.y - who.actor.home[1]);
    const climb = Math.max(0, top + who.actor.order * 0.03 - q.lift) * smooth(gone / 8);
    return { ...q, pose, lift: q.lift + (who.role === 'tape' ? 0 : climb) };
  };

  const strings: Str[] = players.flatMap((p) => p.strings.map((s): Str => ({ player: p, ...s, from: [p.actor.home[0] + s.u, p.actor.home[1] + s.v, 0.1], broke: Infinity })));
  for (const s of strings)
    for (let f = 0; f <= last; f++) {
      if (s.player.until !== undefined && f / FPS < s.player.until) continue;
      if (Math.hypot(...sub(point(place(s.player, f), s.u, s.v), s.from)) > s.max) {
        s.broke = f;
        break;
      }
    }
  const prints = players.flatMap((p) => p.prints).sort((a, b) => a.t - b.t);

  let printed = 0;
  const paintGround = (t: number): void => {
    const n = prints.filter((q) => q.t <= t).length;
    if (n === printed) return;
    printed = n;
    gg.drawImage(stage.ground, 0, 0);
    for (const q of prints.slice(0, n)) {
      // a glue footprint: a thin glossy dab
      gg.save();
      gg.translate((q.x + wMm / 2) * k, (q.y + hMm / 2) * k);
      gg.globalCompositeOperation = 'multiply';
      gg.fillStyle = 'rgba(176,150,96,0.42)';
      gg.beginPath();
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const r = q.size * k * (0.55 + 0.6 * rnd(q.seed * 7 + i));
        gg.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.6);
      }
      gg.fill();
      gg.globalCompositeOperation = 'source-over';
      gg.fillStyle = 'rgba(255,253,240,0.65)';
      gg.beginPath();
      gg.arc(-q.size * k * 0.2, -q.size * k * 0.15, q.size * k * 0.16, 0, 7);
      gg.fill();
      gg.restore();
    }
    camera.texture(ground, groundTex);
  };
  gg.drawImage(stage.ground, 0, 0);

  const quad = (x0: number, y0: number, x1: number, y1: number, z: number): { data: Float32Array; index: Uint32Array } => ({
    data: new Float32Array([x0, y0, z, 0, 0, 1, 0, 0, x1, y0, z, 0, 0, 1, 1, 0, x1, y1, z, 0, 0, 1, 1, 1, x0, y1, z, 0, 0, 1, 0, 1]),
    index: new Uint32Array([0, 1, 2, 0, 2, 3]),
  });
  const ribbon = (pts: V3[], width: (i: number) => number): Draw => {
    const data = new Float32Array(pts.length * 16);
    pts.forEach((p, i) => {
      const next = pts[Math.min(pts.length - 1, i + 1)], prev = pts[Math.max(0, i - 1)];
      const side = unit(cross(sub(next, prev), [0, 0, 1]));
      const hw = width(i) / 2;
      data.set([p[0] + side[0] * hw, p[1] + side[1] * hw, p[2], 0, 0, 1, 0, 0], i * 16);
      data.set([p[0] - side[0] * hw, p[1] - side[1] * hw, p[2], 0, 0, 1, 1, 1], i * 16 + 8);
    });
    const idx: number[] = [];
    for (let i = 0; i + 1 < pts.length; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 3, 2 * i, 2 * i + 3, 2 * i + 2);
    return { data, index: new Uint32Array(idx), tex: whiteTex, mode: 3 };
  };
  /** A blob of glue where a thread is rooted. */
  const dab = (x: number, y: number, z: number, r: number): Draw => ribbon([-1, -0.6, 0, 0.6, 1].map((f): V3 => [x + f * r, y, z]), (i) => [0.5, 1.6, 2, 1.6, 0.5][i] * r * 0.8);

  const glueDraws = (f: number, placed: Map<Player, Placed>): Draw[] => {
    const out: Draw[] = [];
    const t = f / FPS;
    for (const s of strings) {
      const p = s.player;
      if (p.until !== undefined && t < p.until) continue;
      const end = point(placed.get(p)!, s.u, s.v);
      const thick = Math.min(1.8, 1.0 + Math.min(p.actor.w, p.actor.h) / 40);
      if (f < s.broke) {
        const gap = Math.hypot(...sub(end, s.from));
        if (gap < 0.8) continue;
        const sag = Math.min(end[2] * 0.6, 4) * (1 - gap / Math.max(s.max, gap * 1.3));
        const pts = Array.from({ length: 13 }, (_, i): V3 => {
          const u = i / 12;
          return [s.from[0] + (end[0] - s.from[0]) * u, s.from[1] + (end[1] - s.from[1]) * u, Math.max(0.15, s.from[2] + (end[2] - s.from[2]) * u - sag * 4 * u * (1 - u))];
        });
        const thin = Math.max(0.4, 1 - gap / 34);
        out.push(ribbon(pts, (i) => ((1.4 + 2.0 * Math.pow(Math.abs(i / 12 - 0.5) * 2, 4)) * thin + 0.5) * thick));
        out.push(dab(s.from[0], s.from[1], 0.25, 0.9 * thick));
      } else {
        // snapped: a curl of glue stays on the card, a tail hangs from the piece and draws back
        const age = (f - s.broke) / FPS;
        const dir = unit(sub(end, s.from));
        out.push(dab(s.from[0], s.from[1], 0.2, (0.45 + 0.5 * rnd(s.u * 7 + s.v)) * thick));
        out.push(ribbon(Array.from({ length: 7 }, (_, i): V3 => {
          const u = i / 6, len = 3 + 4 * Math.exp(-age * 5);
          return [s.from[0] + dir[0] * len * u + Math.sin(u * 4) * 0.8, s.from[1] + dir[1] * len * u, 0.3 + Math.max(0, 2 * u * Math.exp(-age * 6))];
        }), (i) => (2.3 - i * 0.3) * thick));
        const tail = 1.5 + 8 * Math.exp(-age * 2.6);
        if (age < 2.5)
          out.push(ribbon(Array.from({ length: 6 }, (_, i): V3 => {
            const u = i / 5;
            return [end[0] - dir[0] * tail * u * 0.6 + Math.sin(age * 14 + u * 3) * u, end[1] - dir[1] * tail * u * 0.6 + tail * u * 0.4, Math.max(0.2, end[2] - tail * u)];
          }), (i) => (1.7 - i * 0.24) * thick));
      }
    }
    return out;
  };

  let gone = false;
  let timer = 0;
  let passes = 10;
  let measured = false;
  let lastDraw: () => void = () => {};

  const render = (placed: Map<Player, Placed>, extra: Draw[], lamp: number, lean: number): void => {
    const r = vp.getBoundingClientRect();
    const d = dpr();
    const w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d));
    if (canvas.width !== w || canvas.height !== h) (canvas.width = w), (canvas.height = h);
    Object.assign(canvas.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    const { zoom, panX, panY } = engine.getView();
    const { widthPx, heightPx, dpi } = project.canvas;
    const draws: Draw[] = [
      { ...quad(-wMm, -hMm, wMm, hMm, -0.6), tex: whiteTex, mode: 2 },
      { ...quad(-wMm / 2, -hMm / 2, wMm / 2, hMm / 2, 0), tex: groundTex, mode: 1 },
    ];
    for (const p of players) {
      const q = placed.get(p)!;
      const mesh = meshes.get(p)!;
      const count = mesh.mm.length / 2;
      const data = new Float32Array(count * 8);
      for (let i = 0; i < count; i++) {
        const u = mesh.mm[2 * i], v = mesh.mm[2 * i + 1];
        const at = point(q, u, v);
        const normal = unit(cross(sub(point(q, u + 0.35, v), point(q, u - 0.35, v)), sub(point(q, u, v + 0.35), point(q, u, v - 0.35))));
        data.set([...at, ...normal, mesh.uv[2 * i], mesh.uv[2 * i + 1]], i * 8);
      }
      draws.push({ data, index: mesh.index, tex: texes.get(p)!, mode: 0, back: p.actor.back });
    }
    draws.push(...extra);
    const shot = { lamp, lean, cx: (panX + (widthPx * zoom) / 2) * d, cy: (panY + (heightPx * zoom) / 2) * d, pxPerMm: zoom * d * (dpi / 25.4), passes };
    const started = performance.now();
    camera.shot(draws, shot, [-wMm, -hMm, wMm * 2, hMm * 2]);
    if (!measured) {
      // fewer points of light where the machine is slow, more where it has time to spare
      camera.wait();
      measured = true;
      passes = Math.max(3, Math.min(14, Math.round((passes * 55) / Math.max(1, performance.now() - started))));
    }
    veil.style.opacity = String(DARK * (1 - lamp));
  };

  const walkFrame = (f: number): void => {
    const t = f / FPS;
    paintGround(t);
    const placed = new Map(players.map((p) => [p, place(p, f)] as const));
    render(placed, glueDraws(f, placed), 1 - smooth(t / LAMP_OUT), smooth((t - 0.3) / 1.8));
  };

  let frame = 0;
  const started = performance.now();
  const tick = (): void => {
    if (gone) return;
    // by the clock, so that a slow machine skips rather than crawls
    frame = Math.min(last, Math.max(frame + 1, Math.floor(((performance.now() - started) / 1000) * FPS)));
    lastDraw = () => walkFrame(frame);
    lastDraw();
    canvas.style.opacity = '1';
    // past the end everything lies still: no timer, nothing drawn until the person is back
    if (frame < last) timer = window.setTimeout(tick, 1000 / FPS);
    else canvas.dataset.still = 'true';
  };
  tick();

  const redraw = (): void => {
    if (!gone) lastDraw();
  };
  window.addEventListener('resize', redraw);

  const vanish = (): void => {
    if (gone) return;
    gone = true;
    window.clearTimeout(timer);
    window.removeEventListener('resize', redraw);
    canvas.remove();
    veil.remove();
    camera.dispose();
  };

  return {
    settle() {
      window.clearTimeout(timer);
      delete canvas.dataset.still;
      const from = new Map(players.map((p) => [p, place(p, frame)] as const));
      const wasLamp = 1 - smooth(frame / FPS / LAMP_OUT), wasLean = smooth((frame / FPS - 0.3) / 1.8);
      const began = performance.now();
      const TOOK = 1.35;
      return new Promise<boolean>((resolve) => {
        const step = (): void => {
          if (gone) return resolve(false);
          const t = (performance.now() - began) / 1000;
          const placed = new Map<Player, Placed>();
          for (const p of players) {
            const a = from.get(p)!;
            // (one that still rode on another starts from where that one carried it)
            const at = a.player === p ? a.pose : { ...home(0, 0, 0), x: a.pose.x + a.off[0], y: a.pose.y + a.off[1], z: a.lift, rot: a.pose.rot };
            const e = p.end;
            const t0 = 0.1 + 0.04 * (p.actor.order % 6);
            const c = smooth((t - t0) / (p.actor.skill > 0.5 ? 0.65 : 0.9));
            const mix = (x: number, y: number): number => x + (y - x) * c;
            const far = Math.hypot(e.x - at.x, e.y - at.y);
            const pose: Pose = {
              x: mix(at.x, e.x),
              y: mix(at.y, e.y),
              z: mix(at.z, e.z) + (c < 1 ? Math.min(9, far * 0.25 + (p.role === 'tape' || p.role === 'stuck' ? 0 : 2)) * Math.abs(Math.sin(Math.PI * c * (far > 15 ? 2 : 1))) : 0),
              rot: e.rot + turnless(at.rot - e.rot) * (1 - c),
              pitch: turnless(at.pitch) * (1 - c),
              flip: turnless(at.flip) * (1 - c),
              roll: turnless(at.roll) * (1 - c),
              pivot: at.pivot,
              cup: at.cup * (1 - c),
              curls: c < 1 ? at.curls.map((u) => ({ ...u, max: u.max * (1 - c) })) : [],
              yaw: at.yaw * (1 - c),
              nod: at.nod * (1 - c),
            };
            const lift = liftOf(p.body, pose, meshes.get(p)!.rim);
            placed.set(p, { pose, player: p, off: [0, 0], lift });
          }
          if (t > 0.6 && printed) {
            gg.drawImage(stage.ground, 0, 0);
            camera.texture(ground, groundTex);
            printed = 0;
          }
          const done = t >= TOOK;
          lastDraw = () => render(placed, [], wasLamp + (1 - wasLamp) * smooth(t / 0.6), wasLean * (1 - smooth((t - 0.7) / 0.6)));
          lastDraw();
          if (done) resolve(true);
          else timer = window.setTimeout(step, 1000 / 24);
        };
        step();
      });
    },
    leave() {
      canvas.style.opacity = '0';
      return new Promise<void>((resolve) =>
        window.setTimeout(() => {
          vanish();
          resolve();
        }, 380),
      );
    },
    vanish,
  };
}
