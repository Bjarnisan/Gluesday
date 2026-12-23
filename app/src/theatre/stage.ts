/**
 * The shoebox theatre and one moment of its show: everything is a pure function of the play and the time (flakes and
 * confetti included), so a frame can be drawn in any order.
 */
import { flameAt } from '../candle/flame';
import { capsule, Builder, ribbon, sheet, slab, type Ring } from './geometry';
import { chain, KIND, mul, move, Renderer, rotX, rotY, rotZ, type Camera, type Item, type Lights, type Mat, type Mesh, type V3 } from './gl';
import type { Parts } from './parts';
import { curtainAt, poseAt, random, type Extra, type Play, type Track } from './play';
import { circle, hills, mix, painted, star } from './textures';
import { PAPER } from '../model/paperColours';

const PI = Math.PI;
const smooth = (x: number): number => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const TABLE = -30;
const FEET = [-118, -59, 0, 59, 118];
/** The paper gloves against the size they are drawn at. */
const GLOVE = 0.66;
const HEX = /^#[0-9a-f]{6}$/i;

interface ActorMesh {
  front: Item;
  back: Item;
  edge: Item;
  tab?: Item;
  /** The strip of tape on the back that holds its stick. */
  tape: Item;
  /** How high up the figure the tape is: the lowest place where there is paper behind the stick to tape it to. */
  held: number;
  w: number;
  h: number;
}

const apply = (m: Mat, p: V3): V3 => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
const scaleBy = (x: number, y: number, z = 1): Mat => new Float32Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);

function colourful(hex: string): boolean {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return Math.max(...c) - Math.min(...c) > 60;
}

/** Is the backdrop (nearly) bare white paper? Then it gets a sky of its own, the card laid over it. */
function mostlyWhite(img: HTMLCanvasElement): boolean {
  const c = document.createElement('canvas');
  c.width = 40;
  c.height = 40;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, 40, 40);
  const d = g.getImageData(0, 0, 40, 40).data;
  let white = 0;
  for (let i = 0; i < d.length; i += 4) if (Math.min(d[i], d[i + 1], d[i + 2]) > 205) white++;
  return white > 0.72 * 1600;
}

/** Strips of coloured paper with wavy scissor edges, one over the other, and a few paper stars. */
function paperSky(g: CanvasRenderingContext2D, w: number, h: number, winter: boolean, rnd: () => number): void {
  const bands = winter ? ['#4f6c94', '#6a88ac', '#8aa6c2', '#adc3d5', '#cddbe4'] : ['#6f9dc4', '#8db5d0', '#b3cfd8', '#e3d9c4', '#f1c9a5'];
  g.fillStyle = bands[0];
  g.fillRect(0, 0, w, h);
  for (let i = 1; i < bands.length; i++) {
    const y = h * (0.14 + i * 0.15);
    const phase = rnd() * 6;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w + 20; x += 20) g.lineTo(x, y + Math.sin(x / 190 + phase) * 26 + Math.sin(x / 67 + phase * 2) * 7 + (rnd() - 0.5) * 3);
    g.lineTo(w, h);
    g.closePath();
    g.shadowColor = 'rgba(20,25,45,0.35)';
    g.shadowBlur = 9;
    g.shadowOffsetY = -4;
    g.fillStyle = bands[i];
    g.fill();
    g.shadowColor = 'transparent';
  }
  for (let i = 0; i < (winter ? 16 : 0); i++) {
    g.fillStyle = i % 3 ? '#f2ecd8' : '#e6c15c';
    const ring = star(40 + rnd() * (w - 80), 30 + rnd() * h * 0.36, 8 + rnd() * 9, rnd());
    g.beginPath();
    ring.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.fill();
  }
}

export function buildShow(r: Renderer, parts: Parts, play: Play) {
  const rnd = random(play.seed ^ 0x5eed);
  const still: Item[] = [];
  const paper = '#d8cbb0';
  const accent = HEX.test(parts.accent) ? parts.accent : PAPER.red;
  const ground = HEX.test(parts.ground) ? parts.ground : '#dfe6ea';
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
    b.quad([-199, 0, 1], [199, 0, 1], [199, 0, -180], [-199, 0, -180], undefined, [0, 1, 0]);
    still.push(solid(b.build(), play.snow ? '#e9edf0' : mix(ground, '#6b4f36', 0.35), KIND.paper));
    // the slots the figures' sticks ride in
    const slots = new Builder();
    for (const z of [-43, -61]) slots.quad([-150, 0.15, z + 1.3], [150, 0.15, z + 1.3], [150, 0.15, z - 1.3], [-150, 0.15, z - 1.3], undefined, [0, 1, 0]);
    still.push(solid(slots.build(), '#4a3a2c', KIND.cardboard));
  }
  // the card's own face is the backdrop
  {
    const img = parts.backdrop;
    const c = document.createElement('canvas');
    c.width = 1488;
    c.height = 1000;
    const g = c.getContext('2d')!;
    const white = mostlyWhite(img);
    if (white) {
      paperSky(g, c.width, c.height, play.snow, random(play.seed ^ 3));
      g.globalCompositeOperation = 'multiply';
    }
    const k = Math.max(c.width / img.width, c.height / img.height);
    g.drawImage(img, (c.width - img.width * k) / 2, (c.height - img.height * k) / 2, img.width * k, img.height * k);
    const b = new Builder();
    b.quad([-199, 0, -179.4], [199, 0, -179.4], [199, 250, -179.4], [-199, 250, -179.4], [[0, 1], [1, 1], [1, 0], [0, 0]], [0, 0, 1]);
    still.push({ mesh: r.mesh(b.build()), tex: r.texture(c), color: '#eeeeee', kind: KIND.backdrop });
  }
  // hills and wings
  {
    const far = play.snow ? '#b9cbd8' : mix(ground, '#2f5d46', 0.45);
    const near = play.snow ? '#f1f3f2' : mix(ground, '#2f5d46', 0.62);
    still.push(...flat([hills(-199, 199, 0, 52, 1.6, rnd)], far, -156, 1.6, undefined, 3));
    still.push(...flat([hills(-199, 199, 0, 28, 2.4, rnd)], near, -124, 1.6, undefined, 4));
    const wing = mix(play.snow ? '#3d6150' : far, '#14202a', 0.2);
    for (const [z, inner, seedShift] of [[-132, 144, 0], [-72, 154, 1]] as const) {
      for (const side of [-1, 1]) {
        const pts: Ring = [[side * 199, 26]];
        // (a scalloped paper wing; open at the bottom, where the figures slide in)
        for (let i = 0; i <= 8; i++) pts.push([side * (inner + (i % 2 ? 9 : -2) + seedShift * 3 + rnd() * 3), 26 + i * 26]);
        pts.push([side * 199, 236]);
        still.push(...flat([pts], seedShift ? wing : mix(wing, far, 0.4), z, 1.6));
      }
    }
  }
  // the proscenium
  {
    const hole: Ring = [[-156, 3], [-156, 176]];
    const N = 9;
    for (let i = 0; i < N; i++)
      for (let j = 1; j <= 6; j++) {
        // the arch, in scallops
        const u = (i + j / 6) / N;
        hole.push([-156 + 312 * u, 176 + 34 * Math.sin(PI * u) ** 0.7 - 7 * Math.sin((PI * j) / 6)]);
      }
    hole.push([156, 3]);
    const outer: Ring = [[-197, TABLE], [197, TABLE], [197, 248]];
    for (let i = 1; i < 40; i++) {
      const u = i / 40;
      outer.push([197 - 394 * u, 248 + 26 * Math.sin(PI * u) + 3 * Math.abs(Math.sin(u * PI * 13))]);
    }
    outer.push([-197, 248]);
    still.push(...flat([outer, hole], frame, 5, 4, (g) => {
      g.strokeStyle = '#d8ad4a';
      g.lineWidth = 6;
      g.beginPath();
      hole.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
      g.lineWidth = 1.3;
      g.strokeStyle = 'rgba(255,240,200,0.6)';
      g.strokeRect(-190, -24, 380, 20);
      for (let i = 0; i < 13; i++) {
        g.fillStyle = i % 2 ? '#d8ad4a' : '#efe3c4';
        g.beginPath();
        circle(-180 + i * 30, -14, 3.6).forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.fill();
      }
    }));
    for (const s of [star(0, 242, 17), star(-148, 228, 10, 0.3), star(148, 228, 10, -0.3), star(-176, 196, 7, 0.1), star(176, 196, 7, -0.2)]) still.push(...flat([s], '#dcae45', 8.2, 1.6, undefined, 1));
  }
  // footlights: tealights on the table in front of the apron
  const flames: { core: Mesh; outer: Mesh; halo: Mesh }[] = [];
  {
    const cup = new Builder(), wax = new Builder(), wick = new Builder();
    const disc = (b: Builder, x: number, y: number, rad: number, hgt: number): void => {
      const ring = circle(x, 23, rad, 28);
      for (let i = 0; i < 28; i++) {
        const a = ring[i], c = ring[(i + 1) % 28];
        b.quad([a[0], y, a[1]], [c[0], y, c[1]], [c[0], y + hgt, c[1]], [a[0], y + hgt, a[1]], undefined, [((a[0] + c[0]) / 2 - x) / rad, 0, ((a[1] + c[1]) / 2 - 23) / rad]);
        for (const p of [[x, 23], a, c]) b.vert([p[0], y + hgt, p[1]], [0, 1, 0]);
      }
    };
    for (const x of FEET) {
      disc(cup, x, TABLE, 11.5, 9);
      disc(wax, x, TABLE + 9.1, 9.8, 0.7);
      capsule(wick, [x, TABLE + 10, 23], [x, TABLE + 14, 23], 0.6);
    }
    still.push(solid(cup.build(), '#a9a7a2', KIND.paper), solid(wax.build(), '#f1e7cc', KIND.paper), solid(wick.build(), '#1c1410', KIND.paper));
    /** A drop of flame turned about its own axis: round from every side. */
    const drop = (rad: number, hgt: number): Float32Array => {
      const b = new Builder();
      const H = 14, S = 18;
      const radius = (u: number): number => rad * Math.sin(PI * Math.pow(u, 0.62)) * (1 - u * 0.3);
      const pt = (i: number, j: number): [V3, V3] => {
        const u = i / H, a = (j / S) * PI * 2;
        const slope = (radius(Math.min(1, u + 0.04)) - radius(Math.max(0, u - 0.04))) / (0.08 * hgt);
        const n: V3 = [Math.cos(a), -slope, Math.sin(a)];
        const l = Math.hypot(...n);
        return [[radius(u) * Math.cos(a), u * hgt, radius(u) * Math.sin(a)], [n[0] / l, n[1] / l, n[2] / l]];
      };
      for (let i = 0; i < H; i++)
        for (let j = 0; j < S; j++) {
          const q = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]] as const;
          for (const k of [0, 1, 2, 0, 2, 3]) {
            const [p, n] = pt(q[k][0], q[k][1]);
            b.vert(p, n, 1, q[k][0] / H);
          }
        }
      return b.build();
    };
    const halo = new Builder();
    const unitRing = circle(0, 0, 1, 24);
    for (let i = 0; i < 24; i++) for (const p of [[0, 0], unitRing[i], unitRing[(i + 1) % 24]]) halo.vert([p[0], p[1], 0], [0, 0, 1], 0, 0.45);
    for (let i = 0; i < FEET.length; i++) flames.push({ core: r.mesh(drop(2.1, 11)), outer: r.mesh(drop(4.2, 19)), halo: r.mesh(halo.build()) });
  }
  // the yarn the curtain hangs on, two strands twisted
  const yarnAt = (x: number): number => 205 - 5 * (1 - (x / 170) ** 2);
  {
    const b = new Builder();
    for (const phase of [0, PI])
      for (let i = 0; i < 150; i++) {
        const p = (k: number): V3 => {
          const x = -172 + (k / 150) * 344;
          return [x, yarnAt(x) + Math.sin(k * 0.9 + phase) * 1.1, -6 + Math.cos(k * 0.9 + phase) * 1.1];
        };
        capsule(b, p(i), p(i + 1), 1.3, 1.3, 6);
      }
    still.push(solid(b.build(), '#e3d3ac', KIND.crepe));
  }

  // --- the players ---
  const actors = new Map<string, ActorMesh>();
  for (const c of parts.cuts) {
    const { w, h } = c.thing;
    const letter = c.thing.role === 'letter';
    const s = sheet(c.rings, { x0: -w / 2, x1: w / 2, y0: 0, y1: h }, letter ? 1.4 : 2, letter ? 0.8 : 2.2);
    const blank = document.createElement('canvas');
    blank.width = c.image.width;
    blank.height = c.image.height;
    const g = blank.getContext('2d')!;
    g.drawImage(c.image, 0, 0);
    // the paper's own back: its grain, and the print showing faintly through, mirrored because it is seen from behind
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = c.dyed ?? paper;
    g.fillRect(0, 0, blank.width, blank.height);
    g.globalCompositeOperation = 'source-atop';
    // (little comes through coloured paper)
    g.globalAlpha = c.dyed ? 0.14 : 0.34;
    g.drawImage(c.image, 0, 0);
    const grain = random(play.seed ^ 31);
    for (let i = 0; i < 700; i++) {
      g.globalAlpha = 0.05 + 0.12 * grain();
      g.fillStyle = grain() < 0.5 ? '#fffaf0' : '#7d6a4c';
      g.save();
      g.translate(grain() * blank.width, grain() * blank.height);
      g.rotate(grain() * PI);
      g.fillRect(0, 0, blank.width * (0.01 + 0.04 * grain()), Math.max(1, blank.width * 0.004));
      g.restore();
    }
    g.globalAlpha = 1;
    const strip = new Builder();
    const at = tapePlace(c.rings, h);
    const tw = Math.min(24, at.wide * 0.8), low = at.y;
    strip.quad([tw / 2, low, -5.8], [-tw / 2, low + 2, -5.8], [-tw / 2, low + 11, -5.8], [tw / 2, low + 9, -5.8], undefined, [0, 0, -1]);
    const tape = solid(strip.build(), '#cfae6e', KIND.paper, { alpha: 0.9 });
    const am: ActorMesh = { front: { mesh: r.mesh(s.front), tex: r.texture(c.image) }, back: { mesh: r.mesh(s.back), tex: r.texture(blank) }, edge: { mesh: r.mesh(s.edge), color: '#f4efe4' }, tape, held: low, w, h };
    if (c.thing.role === 'tree' || c.thing.role === 'house') {
      const b = new Builder();
      slab(b, -Math.min(22, w * 0.3), Math.min(22, w * 0.3), 0, 1.6, -9, 9);
      am.tab = solid(b.build(), '#b08a5c', KIND.cardboard);
    }
    actors.set(c.thing.id, am);
  }
  const tracks = new Map(play.tracks.map((t) => [t.id, t] as const));

  // --- the things the play brings: each a painted card with its middle at the origin's height half ---
  const sleeveColour = mix(accent, '#2a3344', 0.55);
  /** A paper glove on a paper sleeve: fingertips at the origin, the arm running off to +x. */
  const gloveFlats = (): Item[] => {
    const hand: Ring = [[2, 6], [6, 11], [26, 12], [28, 20], [36, 23], [43, 18], [42, 13], [58, 15], [62, -15], [40, -17], [8, -12], [1, -7], [6, -3], [24, -2], [7, 0]];
    const lines = (g: CanvasRenderingContext2D): void => {
      g.strokeStyle = 'rgba(120,95,70,0.6)';
      g.lineWidth = 1.1;
      g.setLineDash([3, 2.4]);
      for (const y of [4, -5]) {
        g.beginPath();
        g.moveTo(5, y);
        g.lineTo(36, y + 1);
        g.stroke();
      }
    };
    const cuff: Ring = [[56, 18], [70, 19], [72, -19], [58, -18]];
    const sleeve: Ring = [[68, 16], [640, 40], [640, -46], [68, -16]];
    return [
      ...flat([sleeve], sleeveColour, -1, 2, (g) => {
        g.fillStyle = 'rgba(255,240,210,0.35)';
        for (let x = 80; x < 640; x += 22) g.fillRect(x, -60, 7, 120);
      }),
      ...flat([hand], '#efe3c8', 1.4, 2, lines, 1.2),
      ...flat([cuff], '#f6f1e4', 3, 2),
    ];
  };
  const extraItems = (e: Extra): Item[] => {
    const h = e.h, w = e.w;
    if (e.kind === 'glove') return gloveFlats();
    if (e.kind === 'cloud') {
      const ring: Ring = [];
      for (let i = 0; i < 80; i++) {
        const a = (i / 80) * PI * 2, lump = 1 + 0.16 * Math.abs(Math.sin(a * 4));
        ring.push([Math.cos(a) * (w / 2) * lump, h / 2 + Math.sin(a) * (h / 2) * (Math.sin(a) < 0 ? 0.6 : lump)]);
      }
      return flat([ring], '#d6dde6', 0, 2, undefined, 2);
    }
    if (e.kind === 'zed') {
      const z: Ring = [[-w / 2, h], [w / 2, h], [w / 2, h * 0.8], [-w * 0.14, h * 0.2], [w / 2, h * 0.2], [w / 2, 0], [-w / 2, 0], [-w / 2, h * 0.2], [w * 0.14, h * 0.8], [-w / 2, h * 0.8]];
      return flat([z], '#f2c94c', 0, 1.6);
    }
    if (e.kind === 'parcel') {
      const box: Ring = [[-w / 2, 0], [w / 2, 0], [w / 2, h * 0.8], [-w / 2, h * 0.8]];
      const bow: Ring = [[0, h * 0.8], [-13, h], [-16, h * 0.84], [0, h * 0.82], [16, h * 0.84], [13, h]];
      return [
        ...flat([box], '#b98e5a', 0, 6, (g) => {
          g.fillStyle = accent;
          g.fillRect(-4, 0, 8, h);
          g.fillRect(-w / 2, h * 0.36, w, 8);
        }),
        ...flat([bow], accent, 0.6, 2),
      ];
    }
    if (e.kind === 'hook') {
      const ring: Ring = [[-1.5, h], [1.5, h], [1.5, 2], [-2, -3], [-7, -2], [-8, 4], [-5, 4], [-4, 1], [-2, 0], [-1.5, 3]];
      return flat([ring], '#8b8f96', 0, 1.6);
    }
    const stick: Ring = [[-1.6, 0], [1.6, 0], [1.6, h], [-1.6, h]];
    return [...flat([stick], '#d9b27a', 0, 2), ...flat([circle(0, h + 2, 3.4)], '#b4302a', 0.4, 2.4)];
  };
  const extras = new Map(play.extras.map((e) => [e.id, { e, items: extraItems(e) }] as const));
  const cordGlove = play.mishaps.includes('sticks') ? gloveFlats() : [];

  // --- things remade every frame ---
  const dyn = (color: string, kind: number, more: Partial<Item> = {}): Item => ({ mesh: r.mesh(new Float32Array(0), true), color, kind, ...more });
  const curtain = dyn(crepe, KIND.crepe);
  const valance = dyn(mix(crepe, '#000000', 0.12), KIND.crepe);
  const sticks = dyn('#c79b62', KIND.cardboard);
  // (a thread that shows against what is behind it, and is all but invisible in a master's hands)
  const threads = dyn(play.snow || /^#[c-f]/i.test(ground) ? '#7a6648' : '#eee3c8', KIND.thread, { noShadow: true, alpha: lerp(0.16, 1, Math.min(1, play.clumsy * 1.4)) });
  const flakes = dyn('#ffffff', KIND.paper);
  const rain = dyn('#5d92c8', KIND.paper);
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

  return {
    camera(t: number, aspect: number, look: number): Camera {
      const push = smooth(t / play.duration);
      const sway = 62 * Math.sin((t / 15.5) * PI * 2.1 - 0.5) * (1 - 0.6 * smooth((t - play.confettiAt + 3) / 3)) + look * 190;
      // (narrow windows step back so that the box stays whole)
      const fovy = 2 * Math.atan(Math.tan(0.222) * Math.max(1, 1.7 / aspect));
      return { eye: [sway, 205, lerp(780, 718, push)], at: [sway * 0.12, 103, -50], fovy };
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
            const tie = Math.exp(-(((v - 0.66) / 0.16) ** 2)) * Math.min(1, open);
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
      const threadWidth = lerp(0.14, 1.25, play.clumsy);
      const thread = (to: V3): void => ribbon(threadB, [[to[0], 480, to[2]], to], threadWidth, eye);
      /** What is left of a thread that gave way: it springs up, curling. */
      const curl = (x: number, y: number, z: number, age: number): void => {
        const low = y + 40 * (1 - Math.exp(-age * 4));
        const pts: V3[] = [[x, 480, z]];
        for (let i = 0; i <= 16; i++) {
          const u = i / 16;
          pts.push([x + Math.sin(u * 17 + age * 7) * 8 * u * Math.exp(-age * 0.7), lerp(300, low, u), z]);
        }
        ribbon(threadB, pts, threadWidth * 1.1, eye);
      };
      const off = (tr: Track): boolean => (tr.from !== undefined && t < tr.from) || (tr.until !== undefined && t > tr.until);

      // --- the pieces ---
      for (const [id, a] of actors) {
        const tr = tracks.get(id);
        if (!tr) continue;
        const p = poseAt(tr, t, play.clumsy);
        // (not drawn once it is wholly behind the front: past the box it would peek out at the side)
        if (Math.abs(p.x) > 205 || p.y > 265 || (Math.abs(p.x) - a.w / 2 > 150 && Math.abs(p.x) + a.w / 2 > 196)) continue;
        const shiver = tr.held === 'thread' ? Math.sin(t * 2.1 + a.w) * 0.03 * (0.4 + play.clumsy) : 0;
        const m = chain(move(p.x, p.y, p.z), move(0, a.h / 2, 0), rotZ(p.roll + shiver), move(0, -a.h / 2, 0), rotX(p.pitch), rotY(p.yaw + shiver * 2));
        items.push({ ...a.front, model: m }, { ...a.back, model: m }, { ...a.edge, model: m });
        if (a.tab) items.push({ ...a.tab, model: move(tr.keys[0].x, 0, tr.keys[0].z) });
        if (tr.held === 'thread') {
          const two = tr.breaks !== undefined && tr.mended === undefined;
          const broken = tr.breaks !== undefined && t >= tr.breaks;
          const age = broken ? t - tr.breaks! : 0;
          const top = (u: number): V3 => apply(m, [u * a.w, a.h * 0.88, 0]);
          if (two) {
            const lost = top(0.22);
            thread(top(-0.22));
            if (!broken) thread(lost);
            else if (age < 3) curl(lost[0], lost[1] + 14, lost[2], age);
          } else if (!broken || age > (tr.mended ?? Infinity)) thread(top(0));
          else {
            const was = poseAt(tr, tr.breaks!, 0);
            curl(was.x, was.y + a.h, was.z, age);
          }
        }
        // the figure rides on a short stick that comes up out of the slot in the floor
        if (tr.held === 'slide' && Math.abs(p.x) < 165) {
          const top = apply(m, [0, a.held + Math.min(9, a.h * 0.08), -3]);
          items.push({ ...a.tape, model: m });
          // (the same side of the paper at both ends, whichever way the figure has turned)
          capsule(stickB, [p.x - p.roll * 4, -3, top[2]], top, 2.4, 2.4, 8);
        }
      }
      for (const [id, x] of extras) {
        const tr = tracks.get(id)!;
        if (off(tr)) continue;
        const p = poseAt(tr, t, play.clumsy);
        const size = x.e.kind === 'glove' ? GLOVE : 1;
        const m = chain(move(p.x, p.y, p.z), rotY(p.yaw), rotZ(p.roll), scaleBy(size, size));
        for (const it of x.items) items.push({ ...it, model: mul(m, it.model ?? move(0, 0, 0)) });
        if (tr.held === 'thread' && x.e.kind !== 'zed') thread(apply(m, [0, x.e.h * 0.9, 0]));
        if (x.e.kind === 'match') {
          const at = apply(m, [0, x.e.h + 6, 2]);
          items.push({ mesh: flames[0].outer, color: '#ff9a2e', kind: KIND.flame, glow: 2.4, model: mul(move(at[0], at[1], at[2]), scaleBy(0.8, 0.8)), noShadow: true, additive: true });
        }
      }
      // a curtain that sticks is worked by a cord from the side, in a clumsy house
      if (play.mishaps.includes('sticks') && t < 3.6) {
        const out = smooth((t - 3.1) / 0.45);
        const at: V3 = [186 + out * 120, 128 - 62 * open - out * 30, 16];
        ribbon(threadB, [[164, yarnAt(164), -5], [196, 158, 11], at], 1.8, eye);
        const m = chain(move(at[0] - 8, at[1], at[2]), rotZ(-0.2), scaleBy(GLOVE, GLOVE));
        for (const it of cordGlove) items.push({ ...it, model: mul(m, it.model ?? move(0, 0, 0)) });
      }
      items.push(fill(sticks, stickB), fill(threads, threadB));

      // --- snow, rain and applause ---
      const flake = (b: Builder, x: number, y: number, z: number, s: number, a: number, tip: number, long = 1): void => {
        const c = Math.cos(a) * s, n = Math.sin(a) * s, d = Math.cos(tip), e = Math.sin(tip);
        b.quad([x - c, y - n * d * long, z - n * e], [x + n, y - c * d * long, z - c * e], [x + c, y + n * d * long, z + n * e], [x - n, y + c * d * long, z + c * e], undefined, [0, -e, d]);
      };
      const snowB = new Builder(), rainB = new Builder(), bits = confetti.map(() => new Builder());
      const q = random(play.seed ^ 77);
      if (play.snow)
        for (let i = 0; i < 90; i++) {
          const x = -175 + 350 * q(), z = -165 + 145 * q(), speed = 13 + 14 * q(), start = q() * 260, size = 1.2 + 1.3 * q();
          const fallen = start - ((t * speed) % 260);
          flake(snowB, x + Math.sin(t * 1.3 + i) * 5, fallen < 0 ? fallen + 260 : fallen, z, size, i + t * (q() - 0.5) * 3, Math.sin(t * 2 + i) * 1.2);
        }
      for (const [n, e] of play.effects.entries()) {
        const age = t - e.t;
        if (age < 0) continue;
        const k = random(play.seed ^ (911 + n));
        if (e.kind === 'snow') {
          const shake = Math.max(0, age - 2.05);
          for (let i = 0; i < 850; i++) {
            const dx = (k() - 0.5) * (k() + k()) * 110, dz = (k() - 0.4) * 42, delay = k() * 0.7, size = 2.4 + 1.8 * k(), turn = k() * 6, tip = k(), vx = dx * (2 + 3 * k()), vy = 40 + 130 * k();
            const heap = Math.max(0, 1 - Math.abs(dx) / 52) * e.y * 0.56 * k() + 1;
            let x = e.x + dx, y = Math.max(heap, 285 + k() * 60 - Math.max(0, age - delay) * 330);
            const falling = y > heap + 1;
            if (shake > 0) {
              x = Math.max(-190, Math.min(190, x + vx * Math.min(shake, 0.7)));
              y = Math.max(1 + (i % 7) * 0.4, y + vy * shake - 260 * shake * shake);
            }
            flake(snowB, x, y, e.z + 6 + dz, size, turn, falling ? Math.sin(age * 9 + i) : -1.2 + tip);
          }
        } else if (e.kind === 'rain') {
          for (let i = 0; i < 90; i++) {
            const dx = (k() - 0.5) * 74, dz = (k() - 0.5) * 30, delay = k() * e.dur, speed = 250 + 90 * k();
            const u = age - delay;
            if (u < 0) continue;
            const y = e.y - u * speed;
            if (y > 2) flake(rainB, e.x + dx, y, e.z + dz, 1.9, 0, 0, 3.6);
            else if (u < e.y / speed + 0.5) flake(rainB, e.x + dx, 0.6 + (i % 5) * 0.1, e.z + dz, 2, i, -PI / 2);
          }
        } else {
          for (let i = 0; i < 130; i++) {
            const a = k() * PI * 2, up = k(), speed = 40 + 210 * k(), size = 1.8 + 1.8 * k();
            const s = (1 - Math.exp(-age * 3)) / 3;
            const y = e.y + (up - 0.25) * speed * s - 55 * Math.max(0, age - 0.3) ** 1.5;
            flake(bits[i % bits.length], e.x + Math.cos(a) * speed * s, Math.max(0.7, y), e.z + Math.sin(a) * speed * s * 0.5, size, i + age * 5, y > 0.7 ? age * 8 + i : -PI / 2);
          }
        }
      }
      if (t > play.confettiAt) {
        const age = t - play.confettiAt;
        const k = random(play.seed ^ 4242);
        for (let i = 0; i < 380; i++) {
          // most rains down from all over the top; some is thrown in from the sides, at every strength and angle
          const thrown = i % 4 === 0;
          const a = k(), b = k(), c = k(), d = k(), delay = thrown ? a * 0.5 : a * 1.6, s = 1.8 + 1.8 * k();
          const u = age - delay;
          if (u <= 0) continue;
          let x: number, y: number, z: number;
          if (thrown) {
            const side = i % 8 ? 1 : -1, ang = 0.5 + 0.9 * b, sp = 120 + 520 * c;
            const e = (1 - Math.exp(-u * 2)) / 2;
            x = side * 230 - side * Math.cos(ang) * sp * e;
            y = TABLE + Math.sin(ang) * sp * e * 1.2 - 62 * Math.max(0, u - 0.5);
            z = 55 - 130 * d * e * 1.6;
          } else {
            x = -235 + 470 * b;
            z = -70 + 150 * d;
            y = 285 + 60 * c - u * (85 + 70 * b);
          }
          x += Math.sin(u * 5 + i) * 5;
          const floor = (z > 9 || Math.abs(x) > 195 ? TABLE + 0.6 : 0.6) + (i % 7) * 0.12;
          const down = y <= floor;
          flake(bits[i % bits.length], x, down ? floor : y, z, s, i * 1.7 + (down ? 0 : u * 6), down ? -PI / 2 : u * 9 + i);
        }
      }
      items.push(fill(flakes, snowB), fill(rain, rainB));
      bits.forEach((b, i) => items.push(fill(confetti[i], b)));

      // --- light: the stubs are lit one by one, the room lamp turns down a little for the show ---
      const feet = FEET.map((x, i) => {
        let lit = smooth((t - 0.12 - i * 0.13) / 0.25);
        if (play.dark && play.dark.i === i) lit *= 1 - smooth((t - play.dark.t0) / 0.12) * (1 - smooth((t - play.dark.t0 - 1.3) / 0.25));
        const f = flameAt(t * 1.7 + i * 2.3);
        const k = lit * (1 + (f.k - 1) * 2.4);
        if (lit > 0.02) {
          const wind = Math.sin(t * 6 + i * 3) * 0.05 + f.lean * 0.07;
          const tall = lit * (0.85 + 0.15 * Math.sin(t * 11 + i * 1.9) * Math.sin(t * 5.3 + i)) * (1 + (f.k - 1) * 3);
          const base = chain(move(x, TABLE + 11.8, 23), rotZ(wind));
          items.push(
            { mesh: flames[i].outer, color: '#ff8a1e', kind: KIND.flame, glow: 2.2, alpha: 0.85, model: mul(base, scaleBy(lit, tall, lit)), noShadow: true, additive: true },
            { mesh: flames[i].core, color: '#ffe9ae', kind: KIND.flame, glow: 2.6, alpha: 0.9, model: mul(base, scaleBy(lit, tall * 0.9, lit)), noShadow: true, additive: true },
            ...[[9, 0.08], [17, 0.04], [30, 0.016]].map(([s, al]): Item => ({
              mesh: flames[i].halo, color: '#ff9c40', kind: KIND.thread, alpha: al * k, additive: true, noShadow: true,
              model: mul(move(x, TABLE + 19, 24 + s * 0.01), scaleBy(s, s)),
            })),
          );
        }
        return { at: [x, 4, 31] as V3, k };
      });
      // (see-through things last)
      items.sort((a, b) => Number(!!a.additive) - Number(!!b.additive));
      return { items, lights: { feet, lamp: lerp(0.3, 0.92, smooth(t / 2.4)) } };
    },
  };
}

/** The lowest height from 0.12 h up where the paper reaches across the middle far enough to take a strip of tape. */
function tapePlace(rings: Ring[], h: number): { y: number; wide: number } {
  for (let y = h * 0.12; y < h * 0.7; y += 2) {
    let wide = 0;
    // (as much paper as there is on both sides of the middle, at the strip's bottom and top edges)
    for (const ring of rings) {
      const reach = [y + 1, y + 10].map((at) => {
        const xs: number[] = [];
        ring.forEach(([x0, y0], i) => {
          const [x1, y1] = ring[(i + 1) % ring.length];
          if (y0 > at !== y1 > at) xs.push(x0 + ((at - y0) / (y1 - y0)) * (x1 - x0));
        });
        xs.sort((a, b) => a - b);
        for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i] < 0 && xs[i + 1] > 0) return 2 * Math.min(-xs[i], xs[i + 1]);
        return 0;
      });
      wide = Math.max(wide, Math.min(...reach));
    }
    if (wide >= 9) return { y, wide };
  }
  return { y: h * 0.12, wide: 12 };
}
