/**
 * EXPERIMENT (envelope): the card arrives as post. This is the whole page: an envelope on a table that you shake, turn over,
 * tear open and pull the card out of. Built into one self-contained HTML file by scripts/envelope.mjs; the app does not use it.
 * Units are mm; the table is the plane z = 0, +y is away from the reader.
 */
import { grid, Renderer, type Draw, type Mesh, type V3 } from './gl';
import { FLAP, H, W, STYLES, flapHalf, noiseTexture, paintEnvelope, paintNote, paintTable, solid } from './paint';
import { DS, Tear } from './tear';
import { mulberry32 } from '../util/random';

declare global {
  interface Window {
    __POST: { level: keyof typeof STYLES; card: string };
    __env: unknown;
  }
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const CW = 105, CH = 148;
const rnd = mulberry32(1234);

function boot(card: HTMLCanvasElement): void {
  const style = STYLES[window.__POST.level];
  const skill = style.skill;
  const master = skill > 0.8;
  const cv = document.getElementById('c') as HTMLCanvasElement;
  const rd = new Renderer(cv, noiseTexture());
  const art = paintEnvelope(style, card);
  const tex = {
    front: rd.texture(art.front), inner: rd.texture(art.inner), outer: rd.texture(art.outer), gloss: rd.texture(art.gloss),
    flapOut: rd.texture(art.flapOut), flapIn: rd.texture(art.flapIn), card: rd.texture(card), cardBack: rd.texture(solid('#f1ece0', 4)),
    table: rd.texture(paintTable()), wax: rd.texture(solid('#8e1622', 9)),
  };
  const notes = new Map<string, WebGLTexture>();
  const note = (t: string) => notes.get(t) ?? (notes.set(t, rd.texture(paintNote(t))), notes.get(t)!);
  const colours = ['#f4c542', '#f8dd7a', '#d8323c', '#c9d3dc', '#2f9e6e', '#e8a92c'];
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
  const env = { x: 4, y: -30, rot: skill < 0.3 ? 0.07 : -0.045, vx: 0, vy: 0, tx: 4, ty: -30, trot: 0, phi: 0, phiT: 0 };
  env.trot = env.rot;
  const tear = new Tear(style.seed, W, H / 2, skill);
  /** What is inside, loose: offset from its place (shaking). */
  const loose = { x: 0, y: 0, vx: 0, vy: 0 };
  const post = {
    mode: 'in' as 'in' | 'free' | 'landing' | 'down',
    d: 0, raw: 0, popped: false, pop: 0, theta: 0.3,
    x: 0, y: 0, z: 1, zv: 0, a: -Math.PI / 2, psi: 0, slope: 0,
  };
  const flap = { beta: 0, target: 0, cracked: !master };
  const cam = { y: 0, half: 112 };
  let time = 0;
  type Grab = null | { kind: 'tear' | 'card' | 'body' | 'flap' | 'cardfree'; x: number; y: number; t: number; moved: number; tip: number; ex: number; ey: number; want: number; d: number; b: number };
  let grab: Grab = null;
  const hand = { x: 0, y: 0, px: 0, py: 0, speed: 0, sx: 0, sy: 0 };
  let snagged = skill < 0.3 ? 1 : 0;

  // ---------------------------------------------------------------- envelope space
  const crook = (1 - skill) ** 2 * 3.2;
  const warp = (x: number, y: number): [number, number] => [
    x + crook * ((y / H) * 1.7 + 0.5 * Math.sin(y / 17 + 2)),
    y + crook * ((x / W) * 1.1 * (y < 0 ? 1 : -0.4) + 0.45 * Math.sin(x / 23 + style.seed) + 0.25 * Math.sin(x / 7)),
  ];
  const toWorld = (lx: number, ly: number, lz: number): V3 => {
    const c = Math.cos(env.phi), s = Math.sin(env.phi);
    const x = lx * c + lz * s;
    const z = -lx * s + lz * c + s * (W / 2) + ((1 - c) / 2) * 3.2;
    const cr = Math.cos(env.rot), sr = Math.sin(env.rot);
    return [env.x + x * cr - ly * sr, env.y + x * sr + ly * cr, z];
  };
  const toLocal = (x: number, y: number): [number, number] => {
    const cr = Math.cos(env.rot), sr = Math.sin(env.rot);
    const dx = x - env.x, dy = y - env.y;
    return [(dx * cr + dy * sr) * (env.phi > 1.6 ? -1 : 1), -dx * sr + dy * cr];
  };
  const inCard = () => (post.mode === 'in' ? 1 - smooth(10, 70, post.d) : 0);
  /** Height of the front sheet: air at the edges, the card and the thick thing inside push it up. */
  const zFront = (x: number, y: number, top: number): number => {
    let z = 1.25 + 1.5 * clamp((W / 2 - Math.abs(x)) / 9, 0, 1) * clamp((H / 2 - Math.abs(y)) / 9, 0, 1);
    const k = inCard();
    if (k > 0) {
      z += 0.7 * k * smooth(0, 2.5, CH / 2 - Math.abs(x - loose.x)) * smooth(0, 2.5, CW / 2 - Math.abs(y - loose.y));
      // (the thick thing inside: something round and flat, like a big button or a chocolate coin)
      const dx = x + 60 - clamp(loose.x * 3, -15, 17), dy = y + 18 - clamp(loose.y * 3, -12, 12);
      z += k * (2.9 * smooth(13.5, 8.5, Math.hypot(dx, dy)) - 0.6 * smooth(6, 3.5, Math.hypot(dx, dy)));
    }
    if (top < H / 2) z += 2.6 * Math.exp(-(top - y) / 8) * smooth(0, 14, W / 2 - Math.abs(x));
    return z;
  };

  // ---------------------------------------------------------------- sheets
  const N = tear.n;
  const colX = (i: number) => -W / 2 + (i * (W / (N - 1)));
  const sheet = (front: boolean): Mesh => {
    // the open mouth gapes: from a smoothed tear line, or every fibre would make its own ridge
    const soft = new Float32Array(N);
    for (let i = 0, sum = 0, n = 0; i < N + 24; i++) {
      if (i < N) ((sum += i < tear.tip ? tear.y[i] : H / 2), n++);
      if (i >= 49) ((sum -= i - 49 < tear.tip ? tear.y[i - 49] : H / 2), n--);
      if (i >= 24) soft[i - 24] = sum / n;
    }
    return grid(N - 1, 30, (i, j) => {
      const x = colX(i), torn = i < tear.tip;
      let top = H / 2;
      if (torn) top = front ? tear.y[i] : Math.min(H / 2 - 0.6, tear.y[i] + 1.7 + 0.5 * Math.sin(i / 23));
      const y = -H / 2 + (top + H / 2) * (j / 30);
      const [wx, wy] = warp(x, y);
      return {
        p: toWorld(wx, wy, front ? zFront(x, y, torn ? soft[i] : H) : 0.4),
        u: i / (N - 1), v: (y + H / 2) / H,
        d: torn ? top - y : 999, g: torn ? tear.gap[front ? i : (i + 131) % N] : 0,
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
      const d = (j / 30) * FLAP, x = ((i / 40) * 2 - 1) * flapHalf(d);
      return { p: flapPoint(x, d, 0), u: x / W + 0.5, v: 1 - d / FLAP };
    });
  const SEAL_D = FLAP - 9;
  /** Half a wax seal, split along a jagged line: `side` -1 = towards the hinge (goes with the flap), 1 = stays behind. */
  const sealMesh = (side: -1 | 1): Mesh =>
    grid(48, 16, (i, j) => {
      const th = (i / 48) * Math.PI, r = j / 16;
      const R = 11.5 * (1 + 0.05 * Math.sin(th * 4 * side + 1) + 0.025 * Math.sin(th * 9 + side));
      const x = Math.cos(th) * r * R;
      let dd = side * Math.sin(th) * r * R;
      const jag = 1.6 * Math.sin(x * 0.75) + 0.9 * Math.sin(x * 1.9 + 1);
      dd += jag * Math.max(0, 1 - Math.abs(dd) / 6);
      // a poured rim, a flat pressed middle and a raised star
      const px = x, py = side * Math.sin(th) * r * R, pr = Math.hypot(px, py), pa = Math.atan2(py, px);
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

  // ---------------------------------------------------------------- glitter and wax crumbs
  type Flake = { x: number; y: number; z: number; vx: number; vy: number; vz: number; a: number; spin: number; nx: number; ny: number; s: number; c: number; rest: boolean };
  const flakes: Flake[] = [];
  const flake = (x: number, y: number, z: number, spread: number, up: number, c = Math.floor(rnd() * colours.length), s = 0.45 + rnd() * 0.55): void => {
    if (flakes.length > 1400) return;
    flakes.push({ x, y, z, vx: (rnd() - 0.5) * spread, vy: (rnd() - 0.5) * spread, vz: rnd() * up, a: rnd() * 7, spin: (rnd() - 0.5) * 14, nx: (rnd() - 0.5) * 0.7, ny: (rnd() - 0.5) * 0.7, s, c, rest: false });
  };
  // what has already leaked out at one corner
  for (let i = 0; i < 90; i++) {
    const r = rnd() * rnd() * 30, a = -1.9 + rnd() * 2.6;
    const [x, y] = toWorld(W / 2 - 3 + Math.cos(a) * r, -H / 2 + 4 + Math.sin(a) * r, 0);
    flake(x, y, 0.3 + (i % 5) * 0.05, 0, 0);
    flakes[flakes.length - 1].rest = true;
  }
  function fall(dt: number): void {
    for (const f of flakes) {
      if (f.rest) continue;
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

  // ---------------------------------------------------------------- the table and the note
  const table = grid(1, 1, (i, j) => ({ p: [-420 + 840 * i, -420 + 840 * j, 0], u: i, v: j }));
  const slip = (): Mesh => {
    const [cx, cy] = [0, -104];
    return grid(1, 1, (i, j) => ({ p: [cx - 75 + 150 * i, cy - 8 + 16 * j + (i - 0.5) * 1.2, 0.5], u: i, v: j }));
  };
  const hint = (): string => {
    if (post.mode !== 'in') return post.mode === 'down' ? 'THERE IT IS!' : 'PUT IT DOWN';
    if (env.phi > 1.6) return !flap.cracked ? 'PULL THE SEAL UPWARDS' : flap.beta < 2.5 ? 'OPEN THE FLAP' : 'PULL THE CARD OUT';
    if (tear.done) return 'PULL THE CARD OUT';
    return master ? 'TEAR IT, OR CLICK TO TURN IT OVER' : 'PULL FROM THE TOP LEFT CORNER';
  };

  // ---------------------------------------------------------------- hand
  const pointer = (type: 'down' | 'move' | 'up', px: number, py: number): void => {
    const k = cv.width / cv.clientWidth;
    hand.sx = px * k;
    hand.sy = py * k;
    const w = rd.pick(hand.sx, hand.sy, 4);
    hand.x = w[0];
    hand.y = w[1];
    if (type === 'down') {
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
        if (flap.beta < 2.5 && Math.abs(lx) < 34 && Math.abs(ly - tipY) < 22) g.kind = 'flap';
        else if (flap.beta >= 2.5 && ly > 5 && ly < H / 2 + 20) g.kind = 'card';
        else if (!on) return;
      } else if (!on) return;
      else if (!tear.done && ly > H / 2 - 26 && (tear.tip === 0 ? lx < -W / 2 + 40 : Math.abs(lx - tipX) < 45)) {
        g.kind = 'tear';
        if (!tear.tip) tear.start(H / 2 - 9 + clamp(ly - (H / 2 - 9), -4, 4) * 0.4);
        g.want = tear.y[Math.max(0, tear.tip - 1)];
      } else if (tear.done && ly > H / 2 - 44) g.kind = 'card';
      grab = g;
      hand.px = hand.x;
      hand.py = hand.y;
    } else if (type === 'up' && grab) {
      if (grab.kind === 'body' && grab.moved < 4 && time - grab.t < 0.4) env.phiT = env.phiT ? 0 : Math.PI;
      if (grab.kind === 'flap') flap.target = flap.beta > 1.1 ? Math.PI : flap.cracked && master ? 0.35 : 0;
      if (grab.kind === 'card' && post.mode === 'in' && !post.popped) post.raw = post.d;
      if (grab.kind === 'cardfree') post.mode = 'landing';
      if (grab.kind === 'tear' && tear.done) for (const n of chain) ((n.px = n.x - 4.2), (n.py = n.y - 2.2));
      grab = null;
    }
    cv.style.cursor = grab ? 'grabbing' : 'grab';
  };
  for (const [ev, t] of [['pointerdown', 'down'], ['pointermove', 'move'], ['pointerup', 'up'], ['pointercancel', 'up']] as const) {
    cv.addEventListener(ev, (e) => {
      if (t === 'down') cv.setPointerCapture(e.pointerId);
      pointer(t, e.offsetX, e.offsetY);
    });
  }

  // ---------------------------------------------------------------- one step
  function step(dt: number): void {
    time += dt;
    const w = rd.pick(hand.sx, hand.sy, 4);
    hand.x = w[0];
    hand.y = w[1];
    const mx = hand.x - hand.px, my = hand.y - hand.py;
    hand.speed += (Math.hypot(mx, my) / dt - hand.speed) * 0.25;
    hand.px = hand.x;
    hand.py = hand.y;
    const g = grab;
    if (g) g.moved = Math.max(g.moved, Math.hypot(hand.x - g.x, hand.y - g.y));
    if (g?.kind === 'body' && g.moved >= 4) {
      env.tx = g.ex + hand.x - g.x;
      env.ty = g.ey + hand.y - g.y;
    }
    if (g?.kind === 'tear' && !tear.done) {
      let s = g.tip + (hand.x - g.x) * 1.12;
      // Daycare: the tear runs into the tape, stops, and then gives way all at once
      if (snagged && s > 58) {
        if (s < 82) s = 58;
        else {
          snagged = 0;
          hand.speed = 620;
          for (let i = 0; i < 14; i++) flake(hand.x, hand.y, 8, 140, 50);
        }
      }
      const to = Math.min(Math.round(s / DS), tear.tip + Math.ceil((900 * dt) / DS));
      const before = tear.tip;
      tear.advance(to, g.want + (hand.y - g.y) * 0.8, hand.speed);
      if (tear.tip > before && rnd() < 0.25) {
        const p = toWorld(-W / 2 + tear.tip * DS, tear.y[tear.tip - 1], 4);
        flake(p[0], p[1], p[2], 30, 30);
      }
      // the envelope is dragged along a little
      env.tx = g.ex + (hand.x - g.x) * 0.05;
      env.ty = g.ey + clamp((hand.y - g.y) * 0.08, -5, 5);
    }
    if (g?.kind === 'flap') {
      const pull = (hand.y - g.y) * (1 + 0);
      if (!flap.cracked && pull > 11) {
        flap.cracked = true;
        const p = toWorld(0, H / 2 - SEAL_D, -3);
        for (let i = 0; i < 26; i++) flake(p[0] + (rnd() - 0.5) * 18, p[1] + (rnd() - 0.5) * 5, p[2] + 2, 90, 60, 2, 0.5 + rnd() * 0.9);
      }
      flap.target = flap.cracked ? clamp(g.b + (pull - 6) / 36, 0, Math.PI) : clamp(pull / 160, 0, 0.07);
    }
    if (g?.kind === 'card' && post.mode === 'in') {
      post.raw = Math.max(0, g.d + (hand.y - g.y));
      post.a = -Math.PI / 2 + clamp((hand.x - g.x) * 0.0016, -0.09, 0.09);
      env.tx = g.ex + (post.popped ? 0 : Math.max(0, post.raw - 46) * 0.04 * Math.sin(time * 47));
      env.ty = g.ey + (post.popped ? 0 : Math.max(0, post.raw - 46) * 0.22);
    }
    if (post.mode === 'in') {
      const catches = !post.popped && env.phi < 1.6 && !(skill > 0.8 && tear.yank < 260);
      let goal = post.raw;
      // (no snag: nothing strains and nothing bends for it)
      if (!catches && goal > 46) post.popped = true;
      if (catches && goal > 46) {
        if (goal > 76) {
          post.popped = true;
          post.pop = time;
          env.vy -= 190;
          const spread = tear.done ? 1 : 0;
          for (let i = 0; i < 180 * spread; i++) {
            const p = toWorld((rnd() - 0.5) * W * 0.8, mouth() - rnd() * 6, 6);
            flake(p[0], p[1], p[2] + rnd() * 25, 190, 190);
          }
        } else goal = 46 + (goal - 46) * 0.1;
      }
      post.d += (goal - post.d) * (1 - Math.exp(-dt * (time - post.pop < 0.4 ? 14 : 30)));
      const strain = post.popped ? 0 : Math.max(0, post.raw - 46);
      post.theta += ((0.2 + strain * 0.02 + smooth(0, 90, post.d) * 0.12) - post.theta) * (1 - Math.exp(-dt * 12));
      if (post.d > CH / 2 + mouth() + 3) {
        // clear of the envelope
        const c = toWorld(loose.x, post.d, 0.9);
        post.x = c[0];
        post.y = c[1];
        post.z = c[2] + Math.tan(post.theta) * Math.max(0, post.d - mouth() - 14);
        post.slope = Math.tan(post.theta);
        post.psi = env.phi;
        post.a = (env.phi > 1.6 ? Math.PI / 2 : -Math.PI / 2) + env.rot;
        post.mode = g?.kind === 'card' ? 'free' : 'landing';
        if (g) {
          g.kind = 'cardfree';
          g.ex = post.x - hand.x;
          g.ey = post.y - hand.y;
        }
      }
    } else {
      const k = 1 - Math.exp(-dt * 7);
      if (post.mode === 'free' && g) {
        post.x += (hand.x + g.ex * 0.6 - post.x) * k * 1.6;
        post.y += (hand.y + g.ey * 0.6 - post.y) * k * 1.6;
        post.z += (34 - post.z) * k;
        post.slope += (0.16 - post.slope) * k;
      } else {
        post.x += (6 - post.x) * k * 0.7;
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
      let da = -0.035 - post.a;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      post.a += da * k * 0.8;
      post.psi *= 1 - k;
      env.tx = -132;
      env.ty = -44;
      env.trot = 0.17;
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
    if (post.mode === 'in' && shake > 70 && rnd() < shake * dt * 0.09) {
      const p = toWorld(W / 2 - rnd() * 5, -H / 2 + rnd() * 5, 2);
      flake(p[0], p[1], p[2] + 3, 60, 40);
    }
    strip(dt);
    fall(dt);
    const out = post.mode === 'in' ? smooth(10, 100, post.d) : 0;
    cam.y += (out * 36 - cam.y) * (1 - Math.exp(-dt * 4));
    cam.half += (112 + out * 24 - cam.half) * (1 - Math.exp(-dt * 4));
  }

  // ---------------------------------------------------------------- draw
  function draw(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(cv.clientWidth * dpr), h = Math.round(cv.clientHeight * dpr);
    if (cv.width !== w || cv.height !== h) ((cv.width = w), (cv.height = h));
    rd.camera([0, cam.y, 0], Math.max(cam.half, (175 * h) / w));
    const mm: [number, number] = [W, H];
    const list: Draw[] = [
      { mesh: table, front: tex.table, mm: [840, 840], grain: 0.25, shine: 0.05 },
      { mesh: slip(), front: note(hint()), mm: [150, 16] },
      { mesh: flapMesh(), front: tex.flapOut, back: tex.flapIn, mm: [W, FLAP] },
      { mesh: sheet(false), front: tex.inner, back: tex.outer, mm },
      { mesh: cardMesh(), front: tex.card, back: tex.cardBack, mm: [CW, CH], grain: 0.7 },
      { mesh: sheet(true), front: tex.front, back: tex.inner, gloss: tex.gloss, mm, grain: skill < 0.3 ? 1.3 : 1 },
    ];
    const s = stripMesh();
    if (s) list.push({ mesh: s, front: tex.front, back: tex.inner, gloss: tex.gloss, mm });
    if (master) list.push({ mesh: sealMesh(-1), front: tex.wax, mm: [40, 40], shine: 0.5, grain: 0.3 }, { mesh: sealMesh(1), front: tex.wax, mm: [40, 40], shine: 0.5, grain: 0.3 });
    list.push({ mesh: flakeMesh(), front: paletteTex, mm: [8, 8], shine: 1.6, grain: 0 });
    rd.render(list);
  }

  let manual = false, last = performance.now();
  const frame = (now: number) => {
    if (manual) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    for (let i = 0, n = Math.max(1, Math.ceil(dt * 90)); i < n; i++) step(dt / n || 1 / 90);
    draw();
    requestAnimationFrame(frame);
  };
  draw();
  requestAnimationFrame(frame);

  window.__env = {
    manual: () => (manual = true),
    frame: (dt: number) => (step(dt / 2), step(dt / 2), draw()),
    pointer,
    /** Canvas CSS pixel of an envelope point (mm from its middle), or of a world point. */
    local: (x: number, y: number) => {
      const p = rd.project(toWorld(x, y, 4));
      return [(p[0] * cv.clientWidth) / cv.width, (p[1] * cv.clientHeight) / cv.height];
    },
    world: (x: number, y: number) => {
      const p = rd.project([x, y, 4]);
      return [(p[0] * cv.clientWidth) / cv.width, (p[1] * cv.clientHeight) / cv.height];
    },
    state: () => ({ tip: tear.tip, n: tear.n, d: post.d, mode: post.mode, popped: post.popped, phi: env.phi, beta: flap.beta, cracked: flap.cracked, yank: tear.yank }),
  };
}

const img = new Image();
img.onload = () => {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  c.getContext('2d')!.drawImage(img, 0, 0);
  boot(c);
};
img.src = window.__POST.card;
