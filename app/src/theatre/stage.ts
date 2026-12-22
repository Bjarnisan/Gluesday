/**
 * The shoebox theatre and one moment of its show: everything is a pure function of the play and the time (flakes and
 * confetti included), so a frame can be drawn in any order.
 */
import { flameAt } from '../candle/flame';
import { capsule, Builder, ribbon, sheet, slab, type Ring } from './geometry';
import { chain, identity, KIND, mul, move, Renderer, rotX, rotY, rotZ, type Camera, type Item, type Lights, type Mat, type Mesh, type V3 } from './gl';
import type { Parts } from './parts';
import { curtainAt, poseAt, random, type Play, type Track } from './play';
import { circle, hills, mix, painted, star } from './textures';

const PI = Math.PI;
const smooth = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const TABLE = -30;
const FEET = [-118, -59, 0, 59, 118];

interface ActorMesh {
  front: Item;
  back: Item;
  edge: Item;
  tab?: Item;
  w: number;
  h: number;
  image: HTMLCanvasElement;
}

const apply = (m: Mat, p: V3): V3 => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];

function colourful(hex: string): boolean {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return Math.max(...c) - Math.min(...c) > 60;
}

export function buildShow(r: Renderer, parts: Parts, play: Play) {
  const rnd = random(play.seed ^ 0x5eed);
  const still: Item[] = [];
  const paper = '#efe7d8';
  const accent = /^#[0-9a-f]{6}$/i.test(parts.accent) ? parts.accent : '#c02a2a';
  const ground = /^#[0-9a-f]{6}$/i.test(parts.ground) ? parts.ground : '#dfe6ea';
  const red = (h: string): boolean => parseInt(h.slice(1, 3), 16) > 1.6 * Math.max(parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16));
  const crepe = red(ground) ? '#1d6443' : '#b0202b';
  const frame = colourful(ground) && !red(ground) ? mix(ground, '#101622', 0.35) : red(accent) ? '#254d68' : mix(accent, '#101622', 0.4);

  const solid = (data: Float32Array, color: string, kind: number, more: Partial<Item> = {}): Item => ({ mesh: r.mesh(data), color, kind, ...more });
  /** A painted card cut along rings, standing at z. */
  const flat = (rings: Ring[], fill: string, z: number, thick: number, paint?: (g: CanvasRenderingContext2D) => void, bow = 0): Item[] => {
    const xs = rings.flat().map((p) => p[0]), ys = rings.flat().map((p) => p[1]);
    const box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    const tex = r.texture(painted(box, rings, fill, paint));
    const s = sheet(rings, box, thick, bow);
    const model = move(0, 0, z);
    return [
      { mesh: r.mesh(s.front), tex, model },
      { mesh: r.mesh(s.edge), color: mix(fill, '#f2ece0', 0.65), model },
    ];
  };

  // --- the table and the box ---
  {
    const b = new Builder();
    slab(b, -900, 900, TABLE - 8, TABLE, -700, 500);
    still.push(solid(b.build(), '#5b3a24', KIND.wood, { noShadow: true }));
    const box = new Builder();
    slab(box, -200, 200, -7, -0.4, -184, 3); // floor
    slab(box, -211, -199, TABLE, 256, -184, 8); // left wall: its cut edge frames the front
    slab(box, 199, 211, TABLE, 256, -184, 8);
    slab(box, -200, 200, TABLE, 252, -186, -180); // back
    still.push(solid(box.build(), '#9d774e', KIND.cardboard));
  }
  // the floor: a sheet of paper, snow where the card speaks of winter
  {
    const b = new Builder();
    b.quad([-186, 0, 1], [186, 0, 1], [186, 0, -180], [-186, 0, -180], undefined, [0, 1, 0]);
    still.push(solid(b.build(), play.snow ? '#e9edf0' : mix(ground, '#6b4f36', 0.35), KIND.paper));
  }
  // the card's own face is the backdrop
  {
    const img = parts.backdrop;
    const c = document.createElement('canvas');
    c.width = 1488;
    c.height = 1000;
    const g = c.getContext('2d')!;
    const k = Math.max(c.width / img.width, c.height / img.height);
    g.drawImage(img, (c.width - img.width * k) / 2, (c.height - img.height * k) / 2, img.width * k, img.height * k);
    const b = new Builder();
    b.quad([-186, 0, -179.4], [186, 0, -179.4], [186, 250, -179.4], [-186, 250, -179.4], [[0, 1], [1, 1], [1, 0], [0, 0]], [0, 0, 1]);
    still.push({ mesh: r.mesh(b.build()), tex: r.texture(c), color: play.snow ? '#cdd9ea' : '#e6e2da' });
  }
  // hills and wings
  {
    const far = play.snow ? '#b9cbd8' : mix(ground, '#2f5d46', 0.45);
    const near = play.snow ? '#f1f3f2' : mix(ground, '#2f5d46', 0.62);
    still.push(...flat([hills(-186, 186, 0, 56, 1.6, rnd)], far, -152, 1.6, undefined, 3));
    still.push(...flat([hills(-186, 186, 0, 30, 2.4, rnd)], near, -122, 1.6, undefined, 4));
    const wing = mix(play.snow ? '#3d6150' : far, '#14202a', 0.2);
    for (const [z, inner, seedShift] of [[-132, 138, 0], [-64, 150, 1]] as const) {
      for (const side of [-1, 1]) {
        const pts: Ring = [[side * 186, 26]];
        // (a scalloped paper wing; open at the bottom, where the sticks slide)
        for (let i = 0; i <= 8; i++) {
          const y = 26 + i * 26;
          pts.push([side * (inner + (i % 2 ? 9 : -2) + seedShift * 3 + rnd() * 3), y]);
        }
        pts.push([side * 186, 236]);
        still.push(...flat([pts], seedShift ? wing : mix(wing, far, 0.4), z, 1.6));
      }
    }
  }
  // the proscenium
  {
    const hole: Ring = [[-156, 3]];
    hole.push([-156, 176]);
    const N = 9;
    for (let i = 0; i < N; i++) {
      // the arch, in scallops
      for (let j = 1; j <= 6; j++) {
        const u = (i + j / 6) / N;
        const x = -156 + 312 * u;
        hole.push([x, 176 + 34 * Math.sin(PI * u) ** 0.7 - 7 * Math.sin((PI * j) / 6)]);
      }
    }
    hole.push([156, 3]);
    const outer: Ring = [[-197, TABLE], [197, TABLE], [197, 248]];
    for (let i = 1; i < 40; i++) {
      const u = i / 40;
      outer.push([197 - 394 * u, 248 + 26 * Math.sin(PI * u) + 3 * Math.abs(Math.sin(u * PI * 13))]);
    }
    outer.push([-197, 248]);
    still.push(...flat([outer, hole], frame, 5, 4, (g) => {
      // gold paper pasted on: a rule round the opening, stars, a skirt along the apron
      g.strokeStyle = '#d8ad4a';
      g.lineWidth = 6;
      g.beginPath();
      hole.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
      g.lineWidth = 1.3;
      g.strokeStyle = 'rgba(255,240,200,0.6)';
      g.strokeRect(-190, -24, 380, 20);
      const dot = (ring: Ring, fill: string): void => {
        g.fillStyle = fill;
        g.beginPath();
        ring.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.fill();
      };
      for (let i = 0; i < 13; i++) dot(circle(-180 + i * 30, -14, 3.6), i % 2 ? '#d8ad4a' : '#efe3c4');
    }));
    const gold: Ring[] = [star(0, 242, 17), star(-148, 228, 10, 0.3), star(148, 228, 10, -0.3), star(-176, 196, 7, 0.1), star(176, 196, 7, -0.2)];
    for (const s of gold) still.push(...flat([s], '#dcae45', 8.2, 1.6, undefined, 1));
  }
  // footlights: stubs of candle in front of the apron, on the table
  const disc = (b: Builder, x: number, y: number, r2: number, h2: number): void => {
    for (let i = 0; i < 28; i++) {
      const [a, c] = [circle(x, 23, r2, 28)[i], circle(x, 23, r2, 28)[(i + 1) % 28]];
      const nrm: V3 = [(a[0] + c[0]) / 2 - x, 0, (a[1] + c[1]) / 2 - 23];
      b.quad([a[0], y, a[1]], [c[0], y, c[1]], [c[0], y + h2, c[1]], [a[0], y + h2, a[1]], undefined, [nrm[0] / r2, 0, nrm[2] / r2]);
      for (const p of [[x, 23], a, c]) b.vert([p[0], y + h2, p[1]], [0, 1, 0]);
    }
  };
  const flames: { core: Mesh; outer: Mesh; halo: Mesh }[] = [];
  {
    const cup = new Builder(), wax = new Builder(), wick = new Builder();
    for (const x of FEET) {
      // a tealight: a shallow aluminium tin, wax in it
      disc(cup, x, TABLE, 11.5, 9);
      disc(wax, x, TABLE + 9.1, 9.8, 0.7);
      capsule(wick, [x, TABLE + 10, 23], [x, TABLE + 14, 23], 0.6);
    }
    still.push(solid(cup.build(), '#a9a7a2', KIND.paper), solid(wax.build(), '#f1e7cc', KIND.paper), solid(wick.build(), '#1c1410', KIND.paper));
    const drop = (rad: number, hgt: number): Float32Array => {
      const b = new Builder();
      const N = 14;
      for (let i = 0; i < N; i++) {
        const edge = (k: number): V3 => {
          const a = (k / N) * PI * 2;
          const y = Math.cos(a);
          return [rad * Math.sin(a) * (y > 0 ? 1 - y * 0.75 : 1), hgt * (y > 0 ? y * 0.75 : y * 0.25) + hgt * 0.25, 0];
        };
        for (const p of [[0, hgt * 0.25, 0] as V3, edge(i), edge(i + 1)]) b.vert(p, [0, 0, 1]);
      }
      return b.build();
    };
    const halo = new Builder();
    for (let i = 0; i < 24; i++) for (const p of [[0, 0, 0], circle(0, 0, 1, 24)[i], circle(0, 0, 1, 24)[(i + 1) % 24]] as number[][]) halo.vert([p[0], p[1], 0], [0, 0, 1]);
    for (let i = 0; i < FEET.length; i++) flames.push({ core: r.mesh(drop(1.8, 10)), outer: r.mesh(drop(3.6, 16)), halo: r.mesh(halo.build()) });
  }
  // the yarn the curtain hangs on, two strands twisted
  const yarnAt = (x: number): number => 205 - 5 * (1 - (x / 170) ** 2);
  {
    const b = new Builder();
    for (const phase of [0, PI]) {
      for (let i = 0; i < 150; i++) {
        const p = (k: number): V3 => {
          const x = -172 + (k / 150) * 344;
          return [x, yarnAt(x) + Math.sin(k * 0.9 + phase) * 1.1, -6 + Math.cos(k * 0.9 + phase) * 1.1];
        };
        capsule(b, p(i), p(i + 1), 1.3, 1.3, 6);
      }
    }
    still.push(solid(b.build(), '#e3d3ac', KIND.crepe));
  }

  // --- the players ---
  const actors = new Map<string, ActorMesh>();
  for (const c of parts.cuts) {
    const { w, h } = c.thing;
    const s = sheet(c.rings, { x0: -w / 2, x1: w / 2, y0: 0, y1: h }, c.thing.role === 'letter' ? 1.4 : 2, c.thing.role === 'letter' ? 0.8 : 2.2);
    const tex = r.texture(c.image);
    const blank = document.createElement('canvas');
    blank.width = c.image.width;
    blank.height = c.image.height;
    const g = blank.getContext('2d')!;
    g.drawImage(c.image, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = paper;
    g.fillRect(0, 0, blank.width, blank.height);
    // (the blank back: a strip of tape that holds the stick)
    g.globalCompositeOperation = 'source-atop';
    g.fillStyle = 'rgba(208,176,118,0.85)';
    g.translate(blank.width / 2, blank.height * 0.78);
    g.rotate(-0.12);
    g.fillRect(-blank.width * 0.16, -blank.height * 0.04, blank.width * 0.32, blank.height * 0.08);
    const am: ActorMesh = {
      front: { mesh: r.mesh(s.front), tex },
      back: { mesh: r.mesh(s.back), tex: r.texture(blank) },
      edge: { mesh: r.mesh(s.edge), color: '#f4efe4' },
      w, h, image: c.image,
    };
    if (c.thing.role === 'tree' || c.thing.role === 'house') {
      const b = new Builder();
      slab(b, -Math.min(22, w * 0.3), Math.min(22, w * 0.3), 0, 1.6, -9, 9);
      am.tab = solid(b.build(), '#b08a5c', KIND.cardboard);
    }
    actors.set(c.thing.id, am);
  }
  const tracks = new Map(play.tracks.map((t) => [t.id, t] as const));

  // --- a hand, never quite seen: it reaches in from outside, its fingertips at the origin ---
  const skin = new Builder(), sleeve = new Builder();
  {
    const f = (a: V3, b: V3, ra: number, rb = ra): void => capsule(skin, a, b, ra, rb, 14);
    f([2, 4, 6], [14, 9, 10], 4.6, 6); // thumb
    f([14, 9, 10], [30, 0, 8], 6, 8);
    f([0, -3, -1], [12, 1, -6], 4.4, 5.2); // forefinger, bent round the stick
    f([12, 1, -6], [27, -5, -5], 5.2, 6.4);
    f([9, -11, 0], [17, -8, -9], 4.6, 5.2);
    f([17, -8, -9], [31, -15, -6], 5.2, 6.4);
    f([15, -19, 2], [23, -17, -8], 4.4, 5);
    f([23, -17, -8], [36, -23, -4], 5, 6);
    f([28, -6, -1], [48, -20, 0], 11, 14);
    f([33, -17, -2], [50, -26, 0], 9, 13);
    f([48, -22, 0], [78, -42, 0], 13, 14);
    capsule(sleeve, [78, -42, 0], [170, -100, 0], 18, 24, 18);
    capsule(sleeve, [74, -39, 0], [83, -45, 0], 18.5, 18.5, 18);
  }
  const hand = solid(skin.build(), '#a9735a', KIND.skin);
  const cuff = solid(sleeve.build(), mix(accent, '#2a3344', 0.65), KIND.crepe);

  // --- things remade every frame ---
  const dyn = (color: string, kind: number, more: Partial<Item> = {}): Item => ({ mesh: r.mesh(new Float32Array(0), true), color, kind, ...more });
  const curtain = dyn(crepe, KIND.crepe);
  const valance = dyn(mix(crepe, '#000000', 0.12), KIND.crepe);
  const sticks = dyn('#c79b62', KIND.cardboard);
  const thin = play.clumsy;
  // (a thread that shows against what is behind it)
  const threads = dyn(play.snow || /^#[c-f]/i.test(ground) ? '#7a6648' : '#eee3c8', KIND.thread, { noShadow: true, alpha: lerp(0.16, 1, Math.min(1, thin * 1.4)) });
  const flakes = dyn('#ffffff', KIND.paper);
  const confetti = [accent, '#e8b23a', '#3f7fb5', '#f3efe4', '#2f8f5b'].map((c) => dyn(c, KIND.paper));
  const fill = (it: Item, b: Builder): Item => ((it.mesh = r.mesh(b.build(), true, it.mesh)), it);

  const clothAt = (b: Builder, nx: number, ny: number, at: (u: number, v: number) => V3): void => {
    const pts: V3[] = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) pts.push(at(i / nx, j / ny));
    const nrm: V3[] = pts.map((_, n) => {
      const i = n % (nx + 1), j = (n / (nx + 1)) | 0;
      const a = pts[j * (nx + 1) + Math.max(0, i - 1)], c = pts[j * (nx + 1) + Math.min(nx, i + 1)];
      const d = pts[Math.max(0, j - 1) * (nx + 1) + i], e = pts[Math.min(ny, j + 1) * (nx + 1) + i];
      const x: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], y: V3 = [e[0] - d[0], e[1] - d[1], e[2] - d[2]];
      const nn: V3 = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
      const l = Math.hypot(...nn) || 1;
      return [nn[0] / l, nn[1] / l, nn[2] / l];
    });
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const q = j * (nx + 1) + i;
        for (const n of [q, q + 1, q + nx + 2, q, q + nx + 2, q + nx + 1]) b.vert(pts[n], nrm[n]);
      }
  };

  {
    const b = new Builder();
    clothAt(b, 200, 6, (u, v) => {
      const x = -164 + 328 * u;
      const low = 16 + 9 * Math.abs(Math.sin(u * PI * 8));
      return [x, yarnAt(x) + 10 - v * (low + 10), -1.5 + 3.6 * Math.sin(u * PI * 46) * (0.35 + v * 0.65) + v * 1.5];
    });
    fill(valance, b);
  }

  const model = (tr: Track, a: ActorMesh, t: number) => {
    const p = poseAt(tr, t, play.clumsy);
    const shiver = tr.held === 'thread' ? Math.sin(t * 2.1 + a.w) * 0.03 * (0.4 + play.clumsy) : 0;
    const m = chain(move(p.x, p.y, p.z), move(0, a.h / 2, 0), rotZ(p.roll + shiver), move(0, -a.h / 2, 0), rotX(p.pitch), rotY(p.yaw + shiver * 2));
    return { p, m };
  };

  return {
    camera(t: number, aspect: number, look: number): Camera {
      const push = smooth(t / play.duration);
      const sway = 62 * Math.sin((t / play.duration) * PI * 2.1 - 0.5) + look * 190;
      const dist = lerp(780, 712, push);
      // (narrow windows step back so that the box stays whole)
      const fovy = 2 * Math.atan(Math.tan(0.222) * Math.max(1, 1.7 / aspect));
      return { eye: [sway, 205, dist], at: [sway * 0.12, 103, -50], fovy };
    },
    frame(t: number, eye: V3): { items: Item[]; lights: Lights } {
      const items: Item[] = [...still, valance];
      // --- curtain ---
      const open = curtainAt(play, t);
      const drop = play.curtainDrops !== undefined ? smooth((t - play.curtainDrops) / 0.4) : 0;
      {
        const b = new Builder();
        for (const side of [-1, 1]) {
          const fall = side === 1 ? drop : 0;
          clothAt(b, 90, 34, (u, v) => {
            const tie = Math.exp(-(((v - 0.66) / 0.16) ** 2));
            const wide = lerp(169, 46 * (1 - 0.5 * tie) + 12 * Math.max(0, v - 0.7), Math.min(1, open));
            const x = side * (167 - u * wide);
            const top = yarnAt(x) - 3;
            const sway = Math.sin(t * 9 - v * 5) * 2.4 * v * Math.max(0, 1 - Math.abs(open - 0.6) * 1.6);
            let y = lerp(top, 3, v);
            y *= 1 - fall * (0.25 + 0.68 * u * u) * (1 - 0.45 * v);
            const folds = Math.sin(u * PI * 15 + side) + 0.35 * Math.sin(u * PI * 37 + v * 4);
            const depth = lerp(4.5, 7.5, open) * (0.45 + 0.55 * Math.min(1, v * 3));
            return [x + sway - side * fall * 26 * u * (1 - v), y + (v > 0.999 ? Math.sin(u * 40) * 1.5 : 0), -13 + folds * depth + fall * 14 * u];
          });
        }
        items.push(fill(curtain, b));
      }
      const stickB = new Builder(), threadB = new Builder();
      const hands: Item[] = [];
      const reach = lerp(258, 226, play.clumsy);
      const addHand = (at: V3, side: number, wobble: number): void => {
        const m = chain(move(at[0], at[1], at[2]), new Float32Array([side, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), rotZ(wobble));
        hands.push({ ...hand, model: m }, { ...cuff, model: m });
      };
      const threadWidth = lerp(0.14, 1.25, play.clumsy);
      const thread = (to: V3, sag = 0): void => {
        const from: V3 = [to[0] - sag * 0.2, 470, to[2]];
        ribbon(threadB, [from, to], threadWidth, eye);
      };
      /** What is left of a thread that gave way: it springs up, curling. */
      const curl = (x: number, y: number, z: number, age: number): void => {
        const low = y + 40 * (1 - Math.exp(-age * 4));
        const pts: V3[] = [[x, 470, z]];
        for (let i = 0; i <= 16; i++) {
          const u = i / 16;
          pts.push([x + Math.sin(u * 17 + age * 7) * 8 * u * Math.exp(-age * 0.7), lerp(300, low, u), z]);
        }
        ribbon(threadB, pts, threadWidth * 1.1, eye);
      };

      // --- the pieces ---
      for (const [id, a] of actors) {
        const tr = tracks.get(id);
        if (!tr) continue;
        const { p, m } = model(tr, a, t);
        if (Math.abs(p.x) > 176 || p.y > 262) continue;
        items.push({ ...a.front, model: m }, { ...a.back, model: m }, { ...a.edge, model: m });
        if (a.tab) items.push({ ...a.tab, model: move(tr.keys[0].x, 0, tr.keys[0].z) });
        if (tr.held === 'thread') {
          const two = tr.breaks !== undefined && a.h < 46;
          const broken = tr.breaks !== undefined && t >= tr.breaks;
          const age = broken ? t - tr.breaks! : 0;
          const top = (u: number): V3 => apply(m, [u * a.w, a.h * 0.88, 0]);
          if (two) {
            const kept = top(-0.22), lost = top(0.22);
            thread(kept);
            if (!broken) thread(lost);
            else if (age < 3) curl(lost[0], lost[1] + 14, lost[2], age);
          } else {
            const at = top(0);
            // (a fallen star is tied on again as it goes back up)
            if (!broken || age > 2.3) thread(at);
            else curl(tr.keys.length > 1 ? poseAt(tr, tr.breaks!, 0).x : at[0], poseAt(tr, tr.breaks!, 0).y + a.h, poseAt(tr, tr.breaks!, 0).z, age);
          }
        }
        if (tr.held === 'stick' && Math.abs(p.x) < 172) {
          const from = apply(m, [0, a.h * 0.07, -3]);
          const nod = Math.sin(t * 7 + a.w) * 4 * play.clumsy;
          const to: V3 = [tr.side * reach, 9 + p.y * 0.4 + nod, p.z - 3];
          capsule(stickB, from, to, 2.3, 2.3, 8);
          addHand(to, tr.side, tr.side * (nod * 0.012 + 0.06 * Math.sin(t * 3 + a.h) * play.clumsy));
        }
      }
      // the cord that works the curtain, pulled from the side
      if (play.clumsy > 0.05 && t < play.curtain[play.curtain.length - 1].t + 0.45) {
        const out = smooth((t - play.curtain[play.curtain.length - 1].t) / 0.45);
        const at: V3 = [lerp(224, 256, 1 - play.clumsy) + out * 70, 128 - 62 * open - out * 30, 14];
        ribbon(threadB, [[164, yarnAt(164), -5], [199, 150, 10], at], Math.max(1.4, threadWidth * 2), eye);
        addHand(at, 1, -0.15);
      }
      items.push(fill(sticks, stickB), fill(threads, threadB), ...hands);

      // --- snow and applause ---
      const flake = (b: Builder, x: number, y: number, z: number, s: number, a: number, tip: number): void => {
        const c = Math.cos(a) * s, n = Math.sin(a) * s, d = Math.cos(tip), e = Math.sin(tip);
        b.quad([x - c, y - n * d, z - n * e], [x + n, y - c * d, z - c * e], [x + c, y + n * d, z + n * e], [x - n, y + c * d, z + c * e], undefined, [0, -e, d]);
      };
      {
        const b = new Builder();
        const q = random(play.seed ^ 77);
        if (play.snow)
          for (let i = 0; i < 90; i++) {
            const x = -175 + 350 * q(), z = -165 + 145 * q(), speed = 13 + 14 * q(), start = q() * 260, size = 1.2 + 1.3 * q();
            const fallen = start - ((t * speed) % 260);
            const y = fallen < 0 ? fallen + 260 : fallen;
            flake(b, x + Math.sin(t * 1.3 + i) * 5, y, z, size, i + t * (q() - 0.5) * 3, Math.sin(t * 2 + i) * 1.2);
          }
        if (play.blizzardAt !== undefined && t > play.blizzardAt) {
          const hero = play.tracks.find((k) => k.held === 'stick')!;
          const at = poseAt(hero, play.blizzardAt + 0.9, play.clumsy);
          const a = actors.get(hero.id)!;
          const age = t - play.blizzardAt;
          const shake = Math.max(0, age - 2.05);
          for (let i = 0; i < 850; i++) {
            const dx = (q() - 0.5) * (q() + q()) * a.w * 1.5, dz = (q() - 0.4) * 42, delay = q() * 0.7;
            const heap = Math.max(0, 1 - Math.abs(dx) / (a.w * 0.72)) * a.h * 0.56 * q() + 1;
            let x = at.x + dx, y = Math.max(heap, 285 + q() * 60 - Math.max(0, age - delay) * 330), z = at.z + 6 + dz;
            if (shake > 0) {
              const vx = dx * (2 + 3 * q()), vy = 40 + 130 * q();
              x = Math.max(-178, Math.min(178, x + vx * Math.min(shake, 0.7)));
              y = Math.max(1 + q() * 3, y + vy * shake - 260 * shake * shake);
            }
            flake(b, x, y, z, 2.4 + 1.8 * q(), q() * 6, y > heap + 1 ? Math.sin(age * 9 + i) : -1.2 + q());
          }
        }
        items.push(fill(flakes, b));
      }
      if (t > play.confettiAt) {
        const age = t - play.confettiAt;
        const bs = confetti.map(() => new Builder());
        const q = random(play.seed ^ 4242);
        for (let i = 0; i < 420; i++) {
          const from = i % 3, delay = q() * (from === 2 ? 1.2 : 0.25), s = 2 + 2 * q();
          const u = Math.max(0, age - delay);
          if (!u) {
            q(), q(), q(), q();
            continue;
          }
          let x: number, y: number, z: number;
          if (from === 2) {
            x = -200 + 400 * q();
            z = -90 + 150 * q();
            y = 300 + 40 * q() - u * (90 + 50 * q());
          } else {
            const side = from ? 1 : -1;
            const vx = -side * (60 + 200 * q()), vy = 260 + 190 * q(), vz = -40 - 80 * q();
            // (thrown from the two near corners; paper loses its speed quickly, then only drifts down)
            const e = (1 - Math.exp(-u * 2.2)) / 2.2;
            x = side * 215 + vx * e;
            y = TABLE + vy * e - 62 * Math.max(0, u - 0.5);
            z = 70 + vz * e * (0.5 + q());
          }
          x += Math.sin(u * 5 + i) * 5;
          const floor = z > 9 || Math.abs(x) > 190 ? TABLE + 0.6 + (i % 7) * 0.1 : 0.6 + (i % 7) * 0.1;
          const down = y <= floor;
          flake(bs[i % bs.length], x, down ? floor : y, z, s, i * 1.7 + (down ? 0 : u * 6), down ? -PI / 2 : u * 9 + i);
        }
        bs.forEach((b, i) => items.push(fill(confetti[i], b)));
      }

      // --- light: the stubs are lit one by one, the room lamp turns down a little for the show ---
      const feet = FEET.map((x, i) => {
        const lit = smooth((t - 0.12 - i * 0.13) / 0.25);
        const f = flameAt(t * 1.7 + i * 2.3);
        const k = lit * (1 + (f.k - 1) * 2.4);
        if (lit > 0) {
          const wind = Math.sin(t * 6 + i * 3) * 0.05 + f.lean * 0.06;
          const base = chain(move(x, TABLE + 11.5, 23), rotZ(wind));
          const big = mul(base, new Float32Array([lit, 0, 0, 0, 0, lit * (0.9 + 0.35 * f.k - 0.25), 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
          items.push(
            { mesh: flames[i].outer, color: '#ff9a2e', kind: KIND.flame, glow: 2.6, model: big, noShadow: true, alpha: 0.9 },
            { mesh: flames[i].core, color: '#fff0c4', kind: KIND.flame, glow: 3.4, model: mul(move(0, 0, 0.4), big), noShadow: true },
            ...[[9, 0.09], [17, 0.045], [30, 0.018]].map(([s, al]): Item => ({
              mesh: flames[i].halo, color: '#ff9c40', kind: KIND.flame, glow: 1, alpha: al * k, additive: true, noShadow: true,
              model: mul(move(x, TABLE + 17, 24 + s * 0.01), new Float32Array([s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])),
            })),
          );
        }
        return { at: [x, 4, 31] as V3, k };
      });
      // (see-through things last, far before near)
      items.sort((a, b) => Number(!!a.additive) - Number(!!b.additive));
      return { items, lights: { feet, lamp: lerp(0.3, 0.92, smooth(t / 2.4)) } };
    },
    identity,
  };
}
