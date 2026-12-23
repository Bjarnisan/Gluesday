/**
 * The page a receiver opens: an envelope on a table that is shaken, turned over, torn along the top or opened at the seal,
 * and the card pulled out; then the card's pictures, to look at in peace and save. Built into one self-contained file
 * (envelopePlugin.ts, ../page.ts): it loads nothing from anywhere. Units are the card's long side = 148; the table is the
 * plane z = 0, +y is away from the reader.
 */
import { flapHalf, type EnvelopeConfig } from '../config';
import { mulberry32 } from '../../util/random';
import { grid, Renderer, type Draw, type Mesh, type V3 } from './gl';
import { noiseTexture, paintTable, solid } from './scenery';
import { DS, Tear } from './tear';
import { Holding, received, type Grab as Held, type Room } from '../../hands/received';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const load = (src: string) =>
  new Promise<HTMLImageElement>((done, fail) => {
    const img = new Image();
    img.onload = () => done(img);
    img.onerror = () => fail(new Error('a picture did not load'));
    img.src = src;
  });

// ------------------------------------------------------------------ the pictures, in peace
const figures = [...document.querySelectorAll<HTMLElement>('#pictures figure')];
let stop = () => {};

function show(k: number): void {
  figures.forEach((f, i) => (f.hidden = i !== k));
  el('tabs').querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === k)));
}

function viewCard(): void {
  stop();
  document.documentElement.classList.add('out');
  figures.forEach((f) => {
    const a = f.querySelector('a')!;
    a.href = f.querySelector('img')!.src;
    a.hidden = false;
  });
  const tabs = el('tabs');
  if (!tabs.childElementCount && figures.length > 1) {
    figures.forEach((f, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = f.querySelector('figcaption')!.textContent;
      b.addEventListener('click', () => show(i));
      tabs.appendChild(b);
    });
  }
  show(0);
  (tabs.querySelector('button') ?? figures[0].querySelector('a')!).focus();
}

el('again').addEventListener('click', () => location.reload());

// ------------------------------------------------------------------ the envelope
async function boot(): Promise<void> {
  const cfg = JSON.parse(el('config').textContent!) as EnvelopeConfig;
  const { w: W, h: H, flap: FLAP, long, short, skill } = cfg;
  const CW = cfg.portrait ? short : long, CH = cfg.portrait ? long : short;
  /** Turn of the card while it is in the envelope: its long side along the envelope's. */
  const A0 = cfg.portrait ? -Math.PI / 2 : 0;
  const master = skill > 0.8;
  const rnd = mulberry32(1234);
  const cv = el<HTMLCanvasElement>('c');
  const picture = (id: string) => document.querySelector<HTMLImageElement>(`#${id} img`);
  const [front, outer, inner, flapOut, flapIn] = await Promise.all([cfg.tex.front, cfg.tex.outer, cfg.tex.inner, cfg.tex.flapOut, cfg.tex.flapIn].map(load));
  const cardImg = picture('p-front')!;
  await cardImg.decode();
  const backImg = picture('p-back');
  await backImg?.decode();
  const small = Math.min(innerWidth, innerHeight) < 600;
  const rd = new Renderer(cv, noiseTexture(), small ? 1024 : 2048);
  const tex = {
    front: rd.texture(front), inner: rd.texture(inner), outer: rd.texture(outer), flapOut: rd.texture(flapOut), flapIn: rd.texture(flapIn),
    card: rd.texture(cardImg), cardBack: rd.texture(backImg ?? solid('#f1ece0', 4)), table: rd.texture(paintTable()), wax: rd.texture(solid('#8e1622', 9)),
  };
  // what comes loose: glitter if the card has any, else wax crumbs and paper fibres
  const colours = cfg.glitter ? ['#f4c542', '#f8dd7a', '#d8323c', '#c9d3dc', '#2f9e6e', '#e8a92c', cfg.paper] : ['#8e1622', '#8e1622', '#8e1622', cfg.paper, cfg.paper, cfg.paper, cfg.paper];
  const palette = document.createElement('canvas');
  palette.width = 8 * colours.length;
  palette.height = 8;
  colours.forEach((c, i) => {
    const g = palette.getContext('2d')!;
    g.fillStyle = c;
    g.fillRect(i * 8, 0, 8, 8);
  });
  const paletteTex = rd.texture(palette);

  // ---------------------------------------------------------------- state
  const tilt = skill >= 1 ? 0 : (1 - skill) ** 2 * 0.09 + 0.012;
  const env = { x: 0, y: -6, rot: -tilt, vx: 0, vy: 0, tx: 0, ty: -6, trot: -tilt, phi: 0, phiT: 0 };
  const tear = new Tear(cfg.seed, W, H / 2, skill);
  /** What is inside, loose: offset from its place (shaking). */
  const loose = { x: 0, y: 0, vx: 0, vy: 0 };
  const post = { mode: 'in' as 'in' | 'free' | 'landing' | 'down', d: 0, raw: 0, popped: false, pop: 0, theta: 0.3, x: 0, y: 0, z: 1, zv: 0, a: A0, psi: 0, slope: 0, at: 0 };
  const flap = { beta: 0, target: 0, cracked: false };
  const cam = { y: 0, half: 0 };
  let time = 0;
  /** Drawing stops a few seconds after the last thing moved (a phone's battery). */
  let awake = 6;
  type Grab = null | { kind: 'tear' | 'card' | 'body' | 'flap' | 'cardfree'; x: number; y: number; t: number; moved: number; tip: number; ex: number; ey: number; want: number; d: number; b: number };
  let grab: Grab = null;
  const hand = { x: 0, y: 0, px: 0, py: 0, speed: 0, sx: 0, sy: 0 };
  /** A step done for you (the buttons under the table). */
  let auto: null | { kind: 'tear' | 'seal' | 'pull' | 'shake'; t: number } = null;
  let snagged = skill < 0.13 ? 1 : 0;

  // ---------------------------------------------------------------- envelope space
  const crook = (1 - skill) ** 2 * 3.2;
  const warp = (x: number, y: number): [number, number] => [
    x + crook * ((y / H) * 1.7 + 0.5 * Math.sin(y / 17 + 2)),
    y + crook * ((x / W) * 1.1 * (y < 0 ? 1 : -0.4) + 0.45 * Math.sin(x / 23 + cfg.seed) + 0.25 * Math.sin(x / 7)),
  ];
  const pose = { phi: NaN, rot: NaN, c: 1, s: 0, cr: 1, sr: 0 };
  const toWorld = (lx: number, ly: number, lz: number): V3 => {
    if (pose.phi !== env.phi || pose.rot !== env.rot) Object.assign(pose, { phi: env.phi, rot: env.rot, c: Math.cos(env.phi), s: Math.sin(env.phi), cr: Math.cos(env.rot), sr: Math.sin(env.rot) });
    const { c, s, cr, sr } = pose;
    const x = lx * c + lz * s;
    const z = -lx * s + lz * c + s * (W / 2) + ((1 - c) / 2) * 3.2;
    return [env.x + x * cr - ly * sr, env.y + x * sr + ly * cr, z];
  };
  const toLocal = (x: number, y: number): [number, number] => {
    const cr = Math.cos(env.rot), sr = Math.sin(env.rot);
    const dx = x - env.x, dy = y - env.y;
    return [(dx * cr + dy * sr) * (env.phi > 1.6 ? -1 : 1), -dx * sr + dy * cr];
  };
  const inCard = () => (post.mode === 'in' ? 1 - smooth(10, 70, post.d) : 0);
  /** Height of the front sheet: air at the edges, and the card inside pushes it up. */
  const zFront = (x: number, y: number, top: number): number => {
    let z = 1.25 + 1.5 * clamp((W / 2 - Math.abs(x)) / 9, 0, 1) * clamp((H / 2 - Math.abs(y)) / 9, 0, 1);
    const k = inCard();
    if (k > 0) z += 0.9 * k * smooth(0, 2.5, long / 2 - Math.abs(x - loose.x)) * smooth(0, 2.5, short / 2 - Math.abs(y - loose.y));
    if (top < H / 2) z += 2.6 * Math.exp(-(top - y) / 8) * smooth(0, 14, W / 2 - Math.abs(x));
    return z;
  };

  // ---------------------------------------------------------------- sheets
  const N = tear.n;
  const colX = (i: number) => -W / 2 + (i * (W / (N - 1)));
  const rows = small ? 16 : 30, stride = small ? 2 : 1;
  const sheet = (isFront: boolean): Mesh => {
    // the open mouth gapes: from a smoothed tear line, or every fibre would make its own ridge
    const soft = new Float32Array(N);
    for (let i = 0, sum = 0, n = 0; i < N + 24; i++) {
      if (i < N) ((sum += i < tear.tip ? tear.y[i] : H / 2), n++);
      if (i >= 49) ((sum -= i - 49 < tear.tip ? tear.y[i - 49] : H / 2), n--);
      if (i >= 24) soft[i - 24] = sum / n;
    }
    return grid(Math.ceil((N - 1) / stride), rows, (at, j) => {
      const i = Math.min(N - 1, at * stride);
      const x = colX(i), torn = i < tear.tip;
      let top = H / 2;
      if (torn) top = isFront ? tear.y[i] : Math.min(H / 2 - 0.6, tear.y[i] + 1.7 + 0.5 * Math.sin(i / 23));
      const y = -H / 2 + (top + H / 2) * (j / rows);
      const [wx, wy] = warp(x, y);
      return {
        p: toWorld(wx, wy, isFront ? zFront(x, y, torn ? soft[i] : H) : 0.4),
        u: i / (N - 1), v: (y + H / 2) / H,
        d: torn ? top - y : 999, g: torn ? tear.gap[isFront ? i : (i + 131) % N] : 0,
      };
    });
  };

  // ---------------------------------------------------------------- the strip that comes off
  const SEG = 6;
  const chain: { x: number; y: number; z: number; px: number; py: number; pz: number }[] = [];
  const STRIP_Y = H / 2 - 6;
  let stripLoose = false;
  const rest = (s: number): V3 => {
    const x = -W / 2 + s;
    const [wx, wy] = warp(x, STRIP_Y);
    return toWorld(wx, wy, zFront(x, STRIP_Y, H) + 0.2);
  };
  function strip(dt: number): void {
    const len = Math.min(tear.tip * DS, W);
    while (chain.length * SEG <= len && tear.tip > 4) {
      const [x, y, z] = rest(chain.length * SEG);
      chain.push({ x, y, z: z + 0.5, px: x, py: y, pz: z });
    }
    if (!chain.length) return;
    if (tear.done) stripLoose = true;
    const held = grab?.kind === 'tear';
    const hk = held ? clamp(Math.floor((len - 42) / SEG), 0, chain.length - 1) : -1;
    for (const n of chain) {
      const vx = (n.x - n.px) * 0.9, vy = (n.y - n.py) * 0.9, vz = (n.z - n.pz) * 0.9;
      n.px = n.x;
      n.py = n.y;
      n.pz = n.z;
      n.x += vx;
      n.y += vy;
      n.z += vz - 900 * dt * dt;
    }
    for (let it = 0; it < 14; it++) {
      if (hk >= 0 && len > 14) {
        const n = chain[hk];
        n.x += (hand.x - 4 - n.x) * 0.3;
        n.y += (hand.y + 2 - n.y) * 0.3;
        n.z += (30 - n.z) * 0.2;
      }
      for (const step of [1, 2]) {
        for (let k = 0; k + step < chain.length; k++) {
          const a = chain[k], b = chain[k + step];
          const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.hypot(dx, dy, dz) || 1;
          if (step === 2 && l > SEG * 1.8) continue;
          const f = ((l - SEG * step * (step === 2 ? 0.92 : 1)) / l) * (step === 2 ? 0.12 : 0.5);
          a.x += dx * f;
          a.y += dy * f;
          a.z += dz * f;
          b.x -= dx * f;
          b.y -= dy * f;
          b.z -= dz * f;
        }
      }
      if (!stripLoose) {
        for (let k = chain.length - 1; k >= 0 && k * SEG > len - 9; k--) {
          const [x, y, z] = rest(k * SEG);
          Object.assign(chain[k], { x, y, z });
        }
      }
      for (const n of chain) {
        const [lx, ly] = toLocal(n.x, n.y);
        const floor = Math.abs(lx) < W / 2 && Math.abs(ly) < H / 2 ? 4.6 : 0.8;
        if (n.z < floor) {
          n.z = floor;
          n.px += (n.x - n.px) * 0.3;
          n.py += (n.y - n.py) * 0.3;
        }
      }
    }
  }
  function stripMesh(): Mesh | null {
    if (chain.length < 2) return null;
    const cols = Math.min(tear.tip, N);
    const len = (cols - 1) * DS;
    // width direction, carried along the strip from the end that is still attached
    const ws: V3[] = new Array(chain.length);
    let w: V3 = [-Math.sin(env.rot), Math.cos(env.rot), 0];
    for (let k = chain.length - 1; k >= 0; k--) {
      const a = chain[Math.max(0, k - 1)], b = chain[Math.min(chain.length - 1, k + 1)];
      let tx = b.x - a.x, ty = b.y - a.y, tz = b.z - a.z;
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;
      const dot = w[0] * tx + w[1] * ty + w[2] * tz;
      let v: V3 = [w[0] - tx * dot, w[1] - ty * dot, w[2] - tz * dot];
      // torn strips curl: a slow twist towards the free end
      const tw = smooth(8, 60, len - k * SEG) * 0.035;
      v[2] *= 0.8;
      const c: V3 = [ty * v[2] - tz * v[1], tz * v[0] - tx * v[2], tx * v[1] - ty * v[0]];
      v = [v[0] + c[0] * tw, v[1] + c[1] * tw, v[2] + c[2] * tw];
      const vl = Math.hypot(...v) || 1;
      w = [v[0] / vl, v[1] / vl, v[2] / vl];
      ws[k] = w;
    }
    return grid(cols - 1, 8, (i, j) => {
      const s = i * DS;
      const f = clamp(s / SEG, 0, chain.length - 1.001), k = Math.floor(f), t = f - k;
      const p = (q: number) => chain[clamp(q, 0, chain.length - 1)];
      const cr = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      const P = p(k - 1), Q = p(k), R = p(k + 1), S = p(k + 2);
      let c: V3 = [cr(P.x, Q.x, R.x, S.x), cr(P.y, Q.y, R.y, S.y), cr(P.z, Q.z, R.z, S.z)];
      if (k >= chain.length - 2 && !stripLoose) c = rest(s);
      const wk = ws[k], wk1 = ws[Math.min(chain.length - 1, k + 1)];
      const y = tear.y[i] + (H / 2 - tear.y[i]) * (j / 8);
      const off = y - STRIP_Y;
      return {
        p: [c[0] + off * (wk[0] * (1 - t) + wk1[0] * t), c[1] + off * (wk[1] * (1 - t) + wk1[1] * t), Math.max(0.5, c[2] + off * (wk[2] * (1 - t) + wk1[2] * t))],
        u: i / (N - 1), v: (y + H / 2) / H, d: y - tear.y[i], g: tear.gap[(i + 57) % N] * 0.75,
      };
    });
  }

  // ---------------------------------------------------------------- flap and seal
  const flapPoint = (x: number, d: number, out: number): V3 => {
    const b = flap.beta;
    const [wx, wy] = warp(x, H / 2 - d * Math.cos(b));
    return toWorld(wx, wy, -0.25 - d * Math.sin(b) - out);
  };
  const flapMesh = (): Mesh =>
    grid(40, 30, (i, j) => {
      const d = (j / 30) * FLAP, x = ((i / 40) * 2 - 1) * flapHalf(d, W, FLAP);
      return { p: flapPoint(x, d, 0), u: x / W + 0.5, v: 1 - d / FLAP };
    });
  const SEAL_D = FLAP - 9;
  /** How badly the wax was poured: a young hand pours a big crooked blob, a God-like one a true circle. */
  const slop = (1 - skill) ** 1.5;
  /** Half a wax seal, split along a jagged line: `side` -1 = towards the hinge (goes with the flap), 1 = stays behind. */
  const sealMesh = (side: -1 | 1): Mesh =>
    grid(48, 16, (i, j) => {
      const th = (i / 48) * Math.PI, r = j / 16;
      const R = (11.5 + 1.5 * slop) * (1 + slop * (0.2 * Math.sin(th * 3 * side + cfg.seed) + 0.09 * Math.sin(th * 7 + side)));
      const x = Math.cos(th) * r * R;
      let dd = side * Math.sin(th) * r * R;
      const jag = 1.6 * Math.sin(x * 0.75) + 0.9 * Math.sin(x * 1.9 + 1);
      dd += jag * Math.max(0, 1 - Math.abs(dd) / 6);
      // a poured rim, a flat pressed middle and a raised star (the stamp sits off centre when the hand was not steady)
      const px = x - 3 * slop, py = side * Math.sin(th) * r * R + 2 * slop, pr = Math.hypot(px, py), pa = Math.atan2(py, px);
      const star = 5.6 * (0.62 + 0.38 * Math.abs(Math.cos(pa * 2.5 + Math.PI / 4)) ** 3);
      const dome = 0.3 + 2.7 * Math.sqrt(Math.max(0, 1 - r ** 6)) - 1.2 * smooth(8.6, 7.4, pr) + 0.9 * smooth(star + 0.5, star - 0.7, pr);
      const follows = side < 0 || !flap.cracked;
      const d = SEAL_D + dd;
      const p = follows ? flapPoint(x, d, dome) : toWorld(x, H / 2 - d, 0.2 - dome);
      return { p, u: 0.5 + x / 40, v: 0.5 + dd / 40 };
    });

  // ---------------------------------------------------------------- the card
  const mouth = (): number => (env.phi > 1.6 ? H / 2 - 2 : tear.tip > N / 2 ? tear.y[N >> 1] : H / 2);
  const cardMesh = (): Mesh =>
    grid(36, 50, (i, j) => {
      const a = (i / 36) * CW - CW / 2, b = (j / 50) * CH - CH / 2;
      const ca = Math.cos(post.a), sa = Math.sin(post.a);
      let p: V3;
      if (post.mode === 'in') {
        const x = a * ca - b * sa + loose.x * (1 - smooth(0, 30, post.d)), y = a * sa + b * ca + post.d + loose.y * (1 - smooth(0, 30, post.d));
        const out = y - mouth();
        p = toWorld(x, y, 0.9);
        if (out > 0 && post.d > 1) {
          p[2] += Math.tan(post.theta) * (Math.hypot(out, 16) - 16) + (post.popped ? 0 : Math.sin(x / 18) * Math.min(1, out / 25) * Math.max(0, post.raw - 46) * 0.12);
          p[0] += 0.0006 * out * x;
        }
        if (env.phi < 1.6) p[2] = Math.max(p[2], 0.9);
      } else {
        const bx = a * Math.cos(post.psi), bz = -a * Math.sin(post.psi);
        const x = bx * ca - b * sa, y = bx * sa + b * ca;
        p = [post.x + x, post.y + y, post.z + bz + y * post.slope + (a / CW) ** 2 * 1.6];
      }
      return { p, u: i / 36, v: j / 50 };
    });

  // ---------------------------------------------------------------- glitter, fibres and wax crumbs
  type Flake = { x: number; y: number; z: number; vx: number; vy: number; vz: number; a: number; spin: number; nx: number; ny: number; s: number; c: number; rest: boolean };
  const flakes: Flake[] = [];
  const flake = (x: number, y: number, z: number, spread: number, up: number, c = Math.floor(rnd() * 6), s = 0.45 + rnd() * 0.55): void => {
    if (flakes.length > 700) return;
    flakes.push({ x, y, z, vx: (rnd() - 0.5) * spread, vy: (rnd() - 0.5) * spread, vz: rnd() * up, a: rnd() * 7, spin: (rnd() - 0.5) * 14, nx: (rnd() - 0.5) * 0.7, ny: (rnd() - 0.5) * 0.7, s, c, rest: false });
  };
  if (cfg.glitter) {
    // what has already leaked out at one corner
    for (let i = 0; i < 90; i++) {
      const r = rnd() * rnd() * 30, a = -1.9 + rnd() * 2.6;
      const [x, y] = toWorld(W / 2 - 3 + Math.cos(a) * r, -H / 2 + 4 + Math.sin(a) * r, 0);
      flake(x, y, 0.3 + (i % 5) * 0.05, 0, 0);
      flakes[flakes.length - 1].rest = true;
    }
  }
  function fall(dt: number): void {
    for (const f of flakes) {
      if (f.rest) continue;
      awake = Math.max(awake, time + 0.5);
      f.vz -= 420 * dt;
      const drag = Math.exp(-2.6 * dt);
      f.vx = f.vx * drag + Math.sin(f.a * 2) * 60 * dt;
      f.vy *= drag;
      f.vz *= Math.exp(-3.2 * dt);
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.z += f.vz * dt;
      f.a += f.spin * dt;
      const [lx, ly] = toLocal(f.x, f.y);
      const floor = Math.abs(lx) < W / 2 && Math.abs(ly) < H / 2 && post.mode === 'in' ? 4.2 : post.mode === 'down' && Math.abs(f.x - post.x) < CW / 2 && Math.abs(f.y - post.y) < CH / 2 ? post.z + 1.3 : 0.3;
      if (f.z <= floor) {
        f.z = floor;
        f.rest = true;
      }
    }
  }
  const flakeMesh = (): Mesh => {
    const data = new Float32Array(flakes.length * 60), index = new Uint32Array(flakes.length * 12);
    flakes.forEach((f, i) => {
      const tumble = f.rest ? 0 : Math.sin(f.a * 1.7);
      const nx = f.nx + tumble, ny = f.ny + (f.rest ? 0 : Math.cos(f.a * 1.3) * 0.8), l = Math.hypot(nx, ny, 1);
      for (let k = 0; k < 6; k++) {
        const t = f.a + (k * Math.PI) / 3, dx = Math.cos(t) * f.s, dy = Math.sin(t) * f.s;
        data.set([f.x + dx, f.y + dy, f.z - (dx * nx + dy * ny) * 0.6, nx / l, ny / l, 1 / l, (f.c + 0.5) / colours.length, 0.5, 999, 0], (i * 6 + k) * 10);
      }
      index.set([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5].map((k) => k + i * 6), i * 12);
    });
    return { data, index };
  };

  const table = grid(1, 1, (i, j) => ({ p: [-600 + 1200 * i, -600 + 1200 * j, 0], u: i, v: j }));

  // ---------------------------------------------------------------- words and buttons
  const opened = () => tear.done || (flap.cracked && flap.beta > 2.5);
  const words = (): string => {
    if (post.mode !== 'in') return 'Here is your card.';
    if (opened()) return 'Pull the card out of the envelope.';
    if (env.phiT) return !flap.cracked ? 'Pull the seal upwards to crack it.' : 'Lift the flap.';
    if (tear.tip) return 'Keep pulling to the right.';
    return 'Tear it open from the top left corner, or tap it to turn it over to the seal.';
  };
  type Act = 'tear' | 'seal' | 'pull' | 'turn' | 'shake' | 'open';
  const buttons = new Map<Act, HTMLButtonElement>();
  const LABELS: [Act, string][] = [['tear', 'Tear it open'], ['seal', 'Crack the seal'], ['pull', 'Take out the card'], ['turn', 'Turn it over'], ['shake', 'Shake it'], ['open', 'Open the envelope']];
  for (const [id, label] of LABELS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', () => act(id));
    buttons.set(id, b);
    el('acts').appendChild(b);
  }
  function act(id: Act): void {
    awake = time + 6;
    if (id === 'open') return viewCard();
    if (auto) return;
    if (id === 'turn') env.phiT = env.phiT ? 0 : Math.PI;
    else {
      if (id === 'tear') env.phiT = 0;
      if (id === 'seal') env.phiT = Math.PI;
      if (id === 'pull') env.phiT = tear.done ? 0 : Math.PI;
      auto = { kind: id, t: 0 };
    }
    kick();
  }
  let said = '';
  function talk(): void {
    const text = reduced ? 'An envelope for you.' : words();
    if (text !== said) el('hint').textContent = said = text;
    const sealed = post.mode === 'in' && !opened();
    const want: Partial<Record<Act, boolean>> = reduced ? { open: true } : { tear: sealed, seal: sealed, pull: post.mode === 'in' && opened(), turn: post.mode === 'in', shake: sealed };
    let lost = false;
    for (const [id, b] of buttons) {
      if (!want[id] && !b.hidden && document.activeElement === b) lost = true;
      b.hidden = !want[id];
    }
    // the button that had the keyboard is gone: the next step takes it over
    if (lost) [...buttons.values()].find((b) => !b.hidden)?.focus();
  }

  // ---------------------------------------------------------------- the hand
  const pointer = (type: 'down' | 'move' | 'up', px: number, py: number): void => {
    if (reduced) return;
    awake = time + 6;
    const k = cv.width / cv.clientWidth;
    hand.sx = px * k;
    hand.sy = py * k;
    const w = rd.pick(hand.sx, hand.sy, 4);
    hand.x = w[0];
    hand.y = w[1];
    if (type === 'down') {
      auto = null;
      const [lx, ly] = toLocal(hand.x, hand.y);
      const g: NonNullable<Grab> = { kind: 'body', x: hand.x, y: hand.y, t: time, moved: 0, tip: tear.tip * DS, ex: env.x, ey: env.y, want: 0, d: post.d, b: flap.beta };
      const on = Math.abs(lx) < W / 2 + 6 && Math.abs(ly) < H / 2 + 8;
      const tipX = -W / 2 + tear.tip * DS;
      if (post.mode !== 'in') {
        if (Math.hypot(hand.x - post.x, hand.y - post.y) < 85) {
          g.kind = 'cardfree';
          post.mode = 'free';
          g.ex = post.x - hand.x;
          g.ey = post.y - hand.y;
        } else return;
      } else if (env.phi > 1.6) {
        const tipY = H / 2 - SEAL_D * Math.cos(flap.beta);
        if (flap.beta < 2.5 && Math.abs(lx) < 34 && Math.abs(ly - tipY) < 24) g.kind = 'flap';
        else if (flap.beta >= 2.5 && on) g.kind = 'card';
        else if (!on) return;
      } else if (!on) return;
      else if (!tear.done && ly > H / 2 - 30 && (tear.tip === 0 ? lx < -W / 2 + 46 : Math.abs(lx - tipX) < 48)) {
        g.kind = 'tear';
        if (!tear.tip) tear.start(H / 2 - 9 + clamp(ly - (H / 2 - 9), -4, 4) * 0.4);
        g.want = tear.y[Math.max(0, tear.tip - 1)];
      } else if (tear.done) g.kind = 'card';
      grab = g;
      hand.px = hand.x;
      hand.py = hand.y;
    } else if (type === 'up' && grab) {
      if (grab.kind === 'body' && grab.moved < 4 && time - grab.t < 0.4) env.phiT = env.phiT ? 0 : Math.PI;
      if (grab.kind === 'flap') flap.target = flap.cracked ? (flap.beta > 0.9 ? Math.PI : 0.35) : 0;
      if (grab.kind === 'card' && post.mode === 'in' && !post.popped) post.raw = post.d;
      if (grab.kind === 'cardfree') post.mode = 'landing';
      // put down, it slides back to the middle of the table (and into view)
      if (grab.kind === 'body') ((env.tx = 0), (env.ty = -6));
      if (grab.kind === 'tear' && tear.done) for (const n of chain) ((n.px = n.x - 4.2), (n.py = n.y - 2.2));
      grab = null;
    }
    cv.style.cursor = grab ? 'grabbing' : 'grab';
  };
  for (const [ev, t] of [['pointerdown', 'down'], ['pointermove', 'move'], ['pointerup', 'up'], ['pointercancel', 'up']] as const) {
    cv.addEventListener(ev, (e) => {
      if (t === 'down') {
        cv.setPointerCapture(e.pointerId);
        kick();
      }
      pointer(t, e.offsetX, e.offsetY);
    });
  }
  // the keyboard: arrows shake, space / T turns it over, Enter does the next thing
  cv.addEventListener('keydown', (e) => {
    if (reduced) {
      if (e.key === 'Enter' || e.key === ' ') (e.preventDefault(), viewCard());
      return;
    }
    const push: Record<string, [number, number]> = { ArrowLeft: [-260, 0], ArrowRight: [260, 0], ArrowUp: [0, 220], ArrowDown: [0, -220] };
    if (push[e.key]) {
      env.vx += push[e.key][0];
      env.vy += push[e.key][1];
    } else if (e.key === 't' || e.key === ' ') act('turn');
    else if (e.key === 'Enter') act(post.mode === 'in' && opened() ? 'pull' : env.phiT ? 'seal' : 'tear');
    else return;
    awake = time + 6;
    e.preventDefault();
    kick();
  });

  // ---------------------------------------------------------------- the buttons' hand
  function doAuto(dt: number): void {
    if (!auto) return;
    auto.t += dt;
    awake = time + 4;
    if (auto.kind === 'shake') {
      env.vx += Math.sin(auto.t * 34) * 2600 * dt;
      env.vy += Math.cos(auto.t * 29) * 1100 * dt;
      if (auto.t > 0.9) auto = null;
    } else if (auto.kind === 'tear') {
      if (auto.t < 0.25) return;
      if (!tear.tip) tear.start(H / 2 - 9);
      tear.advance(tear.tip + Math.ceil((130 * dt) / DS), H / 2 - 9, 120);
      if (rnd() < 0.35) {
        const p = toWorld(-W / 2 + tear.tip * DS, tear.y[tear.tip - 1], 4);
        flake(p[0], p[1], p[2], 30, 30, 6);
      }
      if (tear.done) {
        for (const n of chain) ((n.px = n.x - 3), (n.py = n.y - 2.6));
        auto = null;
      }
    } else if (auto.kind === 'seal') {
      if (auto.t > 0.8 && !flap.cracked) crack();
      if (auto.t > 1.25) flap.target = Math.PI;
      if (auto.t > 1.8) auto = null;
    } else {
      post.popped = true;
      if (auto.t > 0.45) post.raw += 95 * dt;
      if (post.mode !== 'in') auto = null;
    }
  }
  function crack(): void {
    flap.cracked = true;
    const p = toWorld(0, H / 2 - SEAL_D, -3);
    for (let i = 0; i < 26; i++) flake(p[0] + (rnd() - 0.5) * 18, p[1] + (rnd() - 0.5) * 5, p[2] + 2, 90, 60, 2, 0.5 + rnd() * 0.9);
  }

  // ---------------------------------------------------------------- one step
  function step(dt: number): void {
    time += dt;
    doAuto(dt);
    const w = rd.pick(hand.sx, hand.sy, 4);
    hand.x = w[0];
    hand.y = w[1];
    const mx = hand.x - hand.px, my = hand.y - hand.py;
    hand.speed += (Math.hypot(mx, my) / dt - hand.speed) * 0.25;
    hand.px = hand.x;
    hand.py = hand.y;
    const g = grab;
    if (g) {
      g.moved = Math.max(g.moved, Math.hypot(hand.x - g.x, hand.y - g.y));
      awake = time + 4;
    }
    if (g?.kind === 'body' && g.moved >= 4) {
      env.tx = clamp(g.ex + hand.x - g.x, -60, 60);
      env.ty = clamp(g.ey + hand.y - g.y, -70, 60);
    }
    if (g?.kind === 'tear' && !tear.done) {
      let s = g.tip + (hand.x - g.x) * 1.12;
      // Daycare: the tear runs into the tape, stops, and then gives way all at once
      if (snagged && s > 58) {
        if (s < 82) s = 58;
        else {
          snagged = 0;
          hand.speed = 620;
          for (let i = 0; i < 14; i++) flake(hand.x, hand.y, 8, 140, 50, 6);
        }
      }
      const to = Math.min(Math.round(s / DS), tear.tip + Math.ceil((900 * dt) / DS));
      const before = tear.tip;
      tear.advance(to, g.want + (hand.y - g.y) * 0.8, hand.speed);
      if (tear.tip > before && rnd() < 0.25) {
        const p = toWorld(-W / 2 + tear.tip * DS, tear.y[tear.tip - 1], 4);
        flake(p[0], p[1], p[2], 30, 30, 6);
      }
      // the envelope is dragged along a little
      env.tx = g.ex + (hand.x - g.x) * 0.05;
      env.ty = g.ey + clamp((hand.y - g.y) * 0.08, -5, 5);
    }
    if (g?.kind === 'flap') {
      const pull = hand.y - g.y;
      if (!flap.cracked && pull > 11) crack();
      flap.target = flap.cracked ? clamp(g.b + (pull - 6) / 36, 0, Math.PI) : clamp(pull / 160, 0, 0.07);
    }
    if (g?.kind === 'card' && post.mode === 'in') {
      post.raw = Math.max(0, g.d + (hand.y - g.y));
      post.a = A0 + clamp((hand.x - g.x) * 0.0016, -0.09, 0.09);
      env.tx = g.ex + (post.popped ? 0 : Math.max(0, post.raw - 46) * 0.04 * Math.sin(time * 47));
      env.ty = g.ey + (post.popped ? 0 : Math.max(0, post.raw - 46) * 0.22);
    }
    if (post.mode === 'in') {
      // a young hand packed it tight: it catches, then comes with a jerk
      const catches = !post.popped && env.phi < 1.6 && !(master && tear.yank < 260);
      let goal = post.raw;
      if (!catches && goal > 46) post.popped = true;
      if (catches && goal > 46) {
        if (goal > 76) {
          post.popped = true;
          post.pop = time;
          env.vy -= 190;
          for (let i = 0; i < 180 && cfg.glitter; i++) {
            const p = toWorld((rnd() - 0.5) * W * 0.8, mouth() - rnd() * 6, 6);
            flake(p[0], p[1], p[2] + rnd() * 25, 190, 190);
          }
        } else goal = 46 + (goal - 46) * 0.1;
      }
      post.d += (goal - post.d) * (1 - Math.exp(-dt * (time - post.pop < 0.4 ? 14 : 30)));
      const strain = post.popped ? 0 : Math.max(0, post.raw - 46);
      post.theta += (0.2 + strain * 0.02 + smooth(0, 90, post.d) * 0.12 - post.theta) * (1 - Math.exp(-dt * 12));
      if (post.d > short / 2 + mouth() + 3) {
        // clear of the envelope
        const c = toWorld(loose.x, post.d, 0.9);
        post.x = c[0];
        post.y = c[1];
        post.z = c[2] + Math.tan(post.theta) * Math.max(0, post.d - mouth() - 14);
        post.slope = Math.tan(post.theta);
        post.psi = env.phi;
        post.a = (env.phi > 1.6 ? -A0 : A0) + env.rot;
        post.mode = g?.kind === 'card' ? 'free' : 'landing';
        post.at = time;
        if (g) {
          g.kind = 'cardfree';
          g.ex = post.x - hand.x;
          g.ey = post.y - hand.y;
        }
      }
    } else {
      awake = time + 2;
      const k = 1 - Math.exp(-dt * 7);
      if (post.mode === 'free' && g) {
        post.x += (hand.x + g.ex * 0.6 - post.x) * k * 1.6;
        post.y += (hand.y + g.ey * 0.6 - post.y) * k * 1.6;
        post.z += (34 - post.z) * k;
        post.slope += (0.16 - post.slope) * k;
        post.at = time;
      } else {
        post.x += (0 - post.x) * k * 0.7;
        post.y += (-2 - post.y) * k * 0.7;
        post.zv -= 520 * dt;
        post.z += post.zv * dt;
        post.slope *= Math.exp(-dt * 5);
        if (post.z < 1.2) {
          if (post.zv < -40) {
            post.slope = -post.zv * 0.0005;
            for (const f of flakes) if (f.rest && Math.hypot(f.x - post.x, f.y - post.y) < 90) ((f.rest = false), (f.vz = 40 + rnd() * 50), (f.vx = (f.x - post.x) * 0.9), (f.vy = (f.y - post.y) * 0.7));
          }
          post.z = 1.2;
          post.zv = post.zv < -70 ? -post.zv * 0.22 : 0;
          if (!post.zv) post.mode = 'down';
        }
      }
      // turn upright, face up
      let da = (skill >= 1 ? 0 : -0.035) - post.a;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      post.a += da * k * 0.8;
      post.psi *= 1 - k;
      env.tx = -70;
      env.ty = -H * 1.2;
      env.trot = 0.17;
      // it lies there a moment, then it is yours to look at
      if (time - post.at > 1.7) viewCard();
    }
    // envelope on its springs
    const ox = env.vx, oy = env.vy;
    env.vx += ((env.tx - env.x) * 190 - env.vx * 21) * dt;
    env.vy += ((env.ty - env.y) * 190 - env.vy * 21) * dt;
    env.x += env.vx * dt;
    env.y += env.vy * dt;
    env.rot += (env.trot + env.vx * 0.00035 - env.rot) * (1 - Math.exp(-dt * 9));
    env.phi += (env.phiT - env.phi) * (1 - Math.exp(-dt * 7));
    flap.beta += (flap.target - flap.beta) * (1 - Math.exp(-dt * 9));
    // what is inside keeps going when the envelope stops
    loose.vx += -(env.vx - ox) * 0.55 - (loose.x * 260 + loose.vx * 9) * dt;
    loose.vy += -(env.vy - oy) * 0.55 - (loose.y * 260 + loose.vy * 9) * dt;
    loose.x = clamp(loose.x + loose.vx * dt, -7, 7);
    loose.y = clamp(loose.y + loose.vy * dt, -4, 4);
    const shake = Math.hypot(env.vx, env.vy);
    if (cfg.glitter && post.mode === 'in' && shake > 70 && rnd() < shake * dt * 0.09) {
      const p = toWorld(W / 2 - rnd() * 5, -H / 2 + rnd() * 5, 2);
      flake(p[0], p[1], p[2] + 3, 60, 40);
    }
    strip(dt);
    fall(dt);
    const out = post.mode === 'in' ? smooth(10, 100, post.d) : 0;
    cam.y += (out * 36 - cam.y) * (1 - Math.exp(-dt * 4));
  }

  // ---------------------------------------------------------------- draw
  function draw(): void {
    const dpr = Math.min(small ? 1.5 : 2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(cv.clientWidth * dpr)), h = Math.max(1, Math.round(cv.clientHeight * dpr));
    if (cv.width !== w || cv.height !== h) ((cv.width = w), (cv.height = h));
    // the whole envelope in view, on a wide screen and on a phone held upright
    const out = post.mode === 'in' ? smooth(10, 100, post.d) : 0;
    const half = Math.max(H * 0.92 + out * 24, ((W / 2 + 7) * h) / w);
    cam.half += (half - cam.half) * (cam.half ? 0.15 : 1);
    rd.camera([0, cam.y, 0], cam.half);
    const mm: [number, number] = [W, H];
    const list: Draw[] = [
      { mesh: table, front: tex.table, mm: [1200, 1200], grain: 0.25, shine: 0.05 },
      { mesh: flapMesh(), front: tex.flapOut, back: tex.flapIn, mm: [W, FLAP], grain: 0.5 },
      { mesh: sheet(false), front: tex.inner, back: tex.outer, mm, grain: 0.5 },
      { mesh: cardMesh(), front: tex.card, back: tex.cardBack, mm: [CW, CH], grain: 0.2 },
      { mesh: sheet(true), front: tex.front, back: tex.inner, mm, grain: 0.5 },
    ];
    const s = stripMesh();
    if (s) list.push({ mesh: s, front: tex.front, back: tex.inner, mm, grain: 0.5 });
    list.push({ mesh: sealMesh(-1), front: tex.wax, mm: [40, 40], shine: 0.5, grain: 0.3 }, { mesh: sealMesh(1), front: tex.wax, mm: [40, 40], shine: 0.5, grain: 0.3 });
    list.push({ mesh: flakeMesh(), front: paletteTex, mm: [8, 8], shine: cfg.glitter ? 1.6 : 0.1, grain: 0 });
    rd.render(list);
  }

  // ---------------------------------------------------------------- hands, when the maker shows them
  const paintHand = cfg.hands && !reduced ? await received(cfg.hands).catch(() => null) : null;
  const holding = paintHand && new Holding(cfg.hands!.left, paintHand);
  const hc = document.createElement('canvas');
  hc.id = 'hands';
  hc.setAttribute('aria-hidden', 'true');
  if (holding) el('stage').insertBefore(hc, cv.nextSibling);
  /** What each hand does now: where it has hold of the paper, and a point of the paper further in. */
  function busyHands(): { lead: [V3, V3 | null] | null; other: [V3, V3 | null] | null } {
    const kind = grab ? (grab.kind === 'body' && grab.moved < 4 ? null : grab.kind) : (auto?.kind ?? null);
    const flip = env.phi > 1.6 ? -1 : 1, m = cfg.hands!.left ? -1 : 1;
    /** A place at the left or right edge of the envelope as it is seen. */
    const side = (s: number, y: number): [V3, V3] => [toWorld(s * flip * (W / 2 - 2), y, 2), toWorld(s * flip * (W / 4), y, 2)];
    if (kind === 'tear') {
      const n = chain[clamp(Math.floor((tear.tip * DS - 42) / SEG), 0, Math.max(0, chain.length - 1))], x = -W / 2 + tear.tip * DS;
      return { lead: [n && tear.tip * DS > 14 ? [n.x, n.y, n.z] : toWorld(x + 4, H / 2 - 5, 3), null], other: [toWorld(-m * W * 0.3, -H / 2 + 5, 2), toWorld(-m * W * 0.3, 0, 2)] };
    }
    if (kind === 'flap' || kind === 'seal') return { lead: [flapPoint(0, FLAP - 3, 1), flapPoint(0, FLAP * 0.3, 1)], other: side(-m, -H * 0.2) };
    if (kind === 'card' || kind === 'pull') {
      if (post.mode !== 'in') return { lead: null, other: null };
      // at the side of what sticks out already
      const top = short / 2 + post.d, out = Math.max(0, top - mouth()), y = top - Math.min(12, out * 0.5), rise = Math.max(0, y - mouth());
      const p = (x: number): V3 => { const q = toWorld(x, y, 0.9); q[2] += Math.tan(post.theta) * (Math.hypot(rise, 16) - 16); return q; };
      return { lead: [p(m * flip * (long / 2 - 3)), p(m * flip * (long / 4))], other: side(-m, -H * 0.2) };
    }
    if (kind === 'cardfree') return { lead: [[post.x + m * (CW / 2 - 3) * Math.cos(post.a), post.y + m * (CW / 2) * Math.sin(post.a), post.z], [post.x, post.y, post.z]], other: null };
    if (kind === 'shake' || kind === 'body') return { lead: side(m, -H * 0.12), other: kind === 'shake' ? side(-m, -H * 0.12) : null };
    return { lead: null, other: null };
  }
  function drawHands(now: number): void {
    if (!holding) return;
    const dpr = cv.width / Math.max(1, cv.clientWidth), ask = busyHands();
    const held = (q: [V3, V3 | null] | null): Held | null => {
      if (!q) return null;
      const at = rd.project(q[0]), to = q[1] && rd.project(q[1]);
      return { at, into: to ? [to[0] - at[0], to[1] - at[1]] : undefined, aimed: !!grab };
    };
    holding.want('lead', held(ask.lead), now, dpr);
    holding.want('other', held(ask.other), now, dpr);
    const none = holding.over(now);
    if (none && hc.width <= 1) return;
    // (a pixel large while there is nothing to draw)
    const [w, h] = none ? [1, 1] : [cv.width, cv.height];
    if (hc.width !== w || hc.height !== h) ((hc.width = w), (hc.height = h));
    hc.style.height = `${cv.clientHeight}px`;
    const x = hc.getContext('2d')!;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, w, h);
    if (none) return;
    awake = Math.max(awake, time + 0.3);
    const a = rd.project([-50, 0, 0]), b = rd.project([50, 0, 0]);
    const room: Room = { w, h, dpr, mm: Math.hypot(b[0] - a[0], b[1] - a[1]) / 100, most: 0.34 };
    holding.draw(x, room, now);
  }

  let running = false, last = 0, over = false;
  const frame = (now: number) => {
    if (over) return;
    const dt = Math.max(1 / 240, Math.min(0.05, (now - last) / 1000));
    last = now;
    // (few sub-steps: on a slow phone more of them would only make it slower)
    for (let i = 0, n = Math.max(1, Math.min(3, Math.ceil(dt * 75))); i < n && !over; i++) step(dt / n);
    if (over) return;
    talk();
    draw();
    drawHands(now);
    running = time < awake;
    if (running) requestAnimationFrame(frame);
  };
  function kick(): void {
    if (running || over) return;
    running = true;
    last = performance.now();
    requestAnimationFrame(frame);
  }
  stop = () => (over = true);
  addEventListener('resize', () => ((awake = time + 1), kick()));
  cv.addEventListener('webglcontextlost', () => viewCard());
  talk();
  draw();
  document.documentElement.classList.add('ready');
  kick();
}

// no WebGL, or a picture that would not load: the card without its envelope is better than nothing
boot().catch((e) => {
  console.warn(e);
  viewCard();
});
