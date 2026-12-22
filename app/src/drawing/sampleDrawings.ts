/**
 * EXPERIMENT (drawing becomes paper): child-like drawings MADE BY THE PROGRAM (not by a child), drawn pen stroke by pen
 * stroke and then "photographed": slightly grey paper on a wooden table, a little turned, with uneven light.
 */
export type Pt = [number, number];
type Tool = 'felt' | 'crayon' | 'pencil';
interface Pen {
  tool: Tool;
  color: string;
  w: number;
}

const rng = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

class Hand {
  private rand: () => number;
  constructor(private g: CanvasRenderingContext2D, seed: number) {
    this.rand = rng(seed);
  }
  /** Through the points, not quite straight. */
  line(pen: Pen, pts: Pt[], wobble = 7) {
    const out: Pt[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
      const len = Math.hypot(bx - ax, by - ay), steps = Math.max(2, Math.ceil(len / 2));
      const a1 = (this.rand() - 0.5) * 2 * wobble, a2 = (this.rand() - 0.5) * wobble;
      const nx = -(by - ay) / (len || 1), ny = (bx - ax) / (len || 1);
      for (let k = 0; k <= steps; k++) {
        const t = k / steps, off = Math.sin(t * Math.PI) * a1 + Math.sin(t * Math.PI * 3) * a2 * 0.5;
        out.push([ax + (bx - ax) * t + nx * off, ay + (by - ay) * t + ny * off]);
      }
    }
    this.stamp(pen, out);
  }
  /** A lumpy round thing that does not quite meet where it started. */
  round(pen: Pen, cx: number, cy: number, rx: number, ry = rx) {
    const p1 = this.rand() * 6, p2 = this.rand() * 6, start = this.rand() * 6;
    const n = Math.ceil((rx + ry) * 2);
    const pts: Pt[] = [];
    for (let i = 0; i <= n; i++) {
      const a = start + (i / n) * Math.PI * 2.04;
      const k = 1 + 0.05 * Math.sin(2 * a + p1) + 0.035 * Math.sin(3 * a + p2) + (i / n) * 0.025;
      pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
    }
    this.stamp(pen, pts);
  }
  /** Colouring in: back and forth inside a polygon. */
  scribble(pen: Pen, poly: Pt[], gap = pen.w * 0.8, lean = 0.5) {
    const c = Math.cos(lean), s = Math.sin(lean);
    const rot = poly.map(([x, y]) => [x * c + y * s, -x * s + y * c] as Pt);
    const ys = rot.map((p) => p[1]);
    const zig: Pt[] = [];
    let side = 0;
    for (let y = Math.min(...ys) + gap / 2; y < Math.max(...ys); y += gap) {
      const xs: number[] = [];
      for (let i = 0; i < rot.length; i++) {
        const [ax, ay] = rot[i], [bx, by] = rot[(i + 1) % rot.length];
        if (ay > y !== by > y) xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
      }
      if (xs.length < 2) continue;
      const x = (side++ % 2 ? Math.min(...xs) : Math.max(...xs)) + (this.rand() - 0.5) * 12;
      zig.push([x * c - y * s, x * s + y * c]);
    }
    this.line(pen, zig, 3);
  }
  dot(pen: Pen, x: number, y: number, r: number) {
    for (let k = r; k > 0; k -= pen.w * 0.4) this.round(pen, x, y, k);
    this.stamp(pen, [[x, y], [x + 1, y]]);
  }
  private stamp(pen: Pen, pts: Pt[]) {
    const g = this.g;
    g.save();
    g.globalCompositeOperation = 'multiply';
    if (pen.tool === 'felt') {
      g.strokeStyle = pen.color;
      g.lineCap = g.lineJoin = 'round';
      g.lineWidth = pen.w;
      g.globalAlpha = 0.9;
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
    } else {
      // wax and graphite catch only the tops of the paper grain
      g.fillStyle = pen.color;
      const solid = pen.tool === 'crayon';
      for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
        const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 1.6));
        for (let k = 0; k < steps; k++) {
          const x = ax + ((bx - ax) * k) / steps, y = ay + ((by - ay) * k) / steps;
          for (let j = 0; j < (solid ? pen.w * 1.3 : pen.w * 0.9); j++) {
            const a = this.rand() * 6.283, r = Math.sqrt(this.rand()) * (pen.w / 2);
            g.globalAlpha = solid ? 0.3 : 0.35;
            g.fillRect(x + Math.cos(a) * r, y + Math.sin(a) * r, 1.8, 1.8);
          }
        }
      }
    }
    g.restore();
  }
}

const felt = (color: string, w = 11): Pen => ({ tool: 'felt', color, w });
const wax = (color: string, w = 15): Pen => ({ tool: 'crayon', color, w });
const lead = (w = 7): Pen => ({ tool: 'pencil', color: '#3c3c42', w });

export const PAPER = { w: 1400, h: 990 };

function house(h: Hand) {
  const red = wax('#d62a22'), brown = wax('#8a4a20'), blue = wax('#1d55c8', 12), yellow = wax('#f2bc00'), green = wax('#2f9438');
  h.line(red, [[388, 462], [398, 786], [832, 802], [846, 452], [386, 461]], 9);
  h.line(red, [[388, 462], [628, 232], [846, 452]], 9);
  h.line(blue, [[450, 532], [566, 526], [574, 640], [456, 648], [448, 530]], 4);
  h.line(blue, [[508, 530], [514, 644]], 3);
  h.line(blue, [[452, 590], [570, 584]], 3);
  h.scribble(brown, [[664, 610], [762, 606], [772, 790], [668, 786]], 11, 0.35);
  h.dot(wax('#f2bc00', 9), 746, 704, 10);
  h.scribble(yellow, Array.from({ length: 14 }, (_, i) => [1128 + 88 * Math.cos((i / 14) * 6.283), 214 + 82 * Math.sin((i / 14) * 6.283)] as Pt), 11, -0.6);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.283 + 0.3, r = 162 + (i % 3) * 22;
    h.line(yellow, [[1128 + 90 * Math.cos(a), 214 + 84 * Math.sin(a)], [1128 + r * Math.cos(a), 214 + r * 0.9 * Math.sin(a)]], 5);
  }
  h.scribble(green, [[90, 832], [380, 800], [700, 826], [1010, 796], [1310, 820], [1316, 900], [900, 912], [500, 896], [96, 908]], 14, 1.25);
  h.line(blue, [[178, 190], [210, 168], [244, 192], [278, 170], [308, 196]], 3);
}

function cat(h: Hand) {
  const or = felt('#f07a12', 13), black = felt('#1d1a1c', 8), pink = felt('#e8468c', 9);
  h.round(or, 800, 575, 285, 158);
  h.round(or, 440, 388, 152, 140);
  h.line(or, [[330, 292], [318, 168], [424, 250]], 5);
  h.line(or, [[466, 248], [560, 160], [556, 294]], 5);
  // five legs, because
  for (const [x, foot] of [[590, 560], [700, 690], [806, 822], [912, 920], [1010, 1052]]) h.line(or, [[x, 704 + Math.abs(x - 800) * -0.04], [foot, 860]], 8);
  h.line(or, [[1076, 540], [1190, 470], [1196, 340], [1128, 300], [1100, 352]], 12);
  h.dot(felt('#178a3c', 9), 390, 362, 27);
  h.dot(felt('#178a3c', 9), 494, 356, 27);
  h.dot(pink, 444, 418, 14);
  h.line(black, [[392, 452], [420, 478], [446, 456], [474, 480], [502, 450]], 3);
  for (const [a, b] of [[[372, 420], [238, 392]], [[370, 444], [236, 456]], [[520, 416], [652, 380]], [[524, 440], [660, 448]]] as [Pt, Pt][]) h.line(black, [a, b], 4);
  h.line(felt('#1d55c8', 12), [[120, 900], [330, 886], [640, 906], [900, 884], [1290, 896]], 10);
}

function person(h: Hand) {
  const vio = felt('#7a35b0', 12), red = felt('#dd2430', 12), blue = felt('#1e62cc', 10), brown = felt('#96551c', 10);
  h.round(vio, 520, 400, 185, 196);
  h.line(vio, [[338, 396], [150, 372]], 9);
  h.line(vio, [[705, 398], [884, 350]], 9);
  for (const [x, y] of [[104, 330], [96, 376], [108, 420]]) h.line(vio, [[150, 372], [x, y]], 2);
  for (const [x, y] of [[920, 300], [936, 350], [922, 396]]) h.line(vio, [[884, 350], [x, y]], 2);
  h.line(vio, [[466, 592], [430, 838], [372, 846]], 7);
  h.line(vio, [[578, 590], [610, 842], [672, 838]], 7);
  h.dot(blue, 455, 352, 30);
  h.dot(blue, 586, 346, 34);
  h.line(red, [[438, 462], [478, 512], [540, 522], [600, 490], [622, 446]], 6);
  for (let i = 0; i < 7; i++) h.line(brown, [[402 + i * 40, 228 - Math.sin((i / 6) * 3.14) * 20], [368 + i * 51 + (i % 2) * 16, 116 + (i % 3) * 18]], 8);
  h.scribble(felt('#dd2430', 16), [[1150, 300], [1190, 236], [1250, 232], [1268, 296], [1222, 372], [1146, 452], [1076, 366], [1040, 290], [1054, 232], [1112, 232]], 10, 0.5);
}

/** NOT looked at while the reading of drawings was tuned: a car, a tree and a bird, pencil outlines coloured in. */
function heldOut(h: Hand) {
  const pencil = lead(8);
  h.scribble(wax('#2360c4', 17), [[246, 640], [252, 556], [760, 540], [792, 660], [252, 668]], 12, 0.2);
  h.line(pencil, [[232, 678], [238, 548], [342, 540], [398, 424], [620, 418], [690, 534], [792, 540], [806, 672], [232, 678]], 6);
  h.line(pencil, [[420, 448], [500, 446], [502, 530], [384, 532], [420, 448]], 3);
  h.line(pencil, [[532, 444], [606, 442], [656, 528], [534, 530], [532, 444]], 3);
  h.round(felt('#1c1a1c', 14), 352, 690, 66);
  h.round(felt('#1c1a1c', 14), 668, 692, 70);
  h.dot(felt('#1c1a1c', 9), 352, 690, 18);
  h.dot(felt('#1c1a1c', 9), 668, 692, 18);
  h.line(wax('#85461d', 26), [[1062, 812], [1054, 560]], 6);
  h.line(wax('#85461d', 26), [[1112, 812], [1108, 560]], 6);
  h.scribble(wax('#2c9140', 18), Array.from({ length: 16 }, (_, i) => [1082 + (170 + (i % 2) * 34) * Math.cos((i / 16) * 6.283), 400 + (176 + (i % 2) * 30) * Math.sin((i / 16) * 6.283)] as Pt), 13, 0.9);
  for (const [x, y] of [[1020, 360], [1140, 330], [1110, 470]]) h.dot(felt('#d91f2c', 10), x, y, 24);
  h.line(felt('#1c1a1c', 9), [[470, 210], [520, 176], [552, 214], [592, 172], [640, 204]], 4);
  h.line(felt('#1c1a1c', 9), [[700, 280], [732, 256], [754, 284], [784, 254], [814, 276]], 4);
  h.line(wax('#2c9140', 14), [[120, 850], [500, 830], [900, 848], [1300, 826]], 14);
}

export const DRAWINGS: Record<string, { draw: (h: Hand) => void; seed: number; turn: number; shadow: number; label: string }> = {
  house: { draw: house, seed: 11, turn: 0.018, shadow: 0.12, label: 'crayon' },
  cat: { draw: cat, seed: 23, turn: -0.022, shadow: 0.1, label: 'felt pen' },
  person: { draw: person, seed: 37, turn: 0.012, shadow: 0.36, label: 'felt pen, uneven shadow' },
  car: { draw: heldOut, seed: 59, turn: -0.014, shadow: 0.22, label: 'pencil, crayon, felt pen (not tuned on)' },
};

function noiseCanvas(w: number, h: number, seed: number, amp: number, base: number[]) {
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d')!;
  const d = g.createImageData(w, h), r = rng(seed);
  for (let i = 0; i < w * h; i++) {
    const n = (r() - 0.5) * amp;
    for (let k = 0; k < 3; k++) d.data[i * 4 + k] = base[k] + n;
    d.data[i * 4 + 3] = 255;
  }
  g.putImageData(d, 0, 0);
  return c;
}

/** The "photo": 1500 x 1090 px. */
export function photograph(name: string): HTMLCanvasElement {
  const spec = DRAWINGS[name];
  const paper = document.createElement('canvas');
  paper.width = PAPER.w;
  paper.height = PAPER.h;
  const pg = paper.getContext('2d')!;
  pg.drawImage(noiseCanvas(PAPER.w, PAPER.h, spec.seed, 11, [224, 222, 216]), 0, 0);
  spec.draw(new Hand(pg, spec.seed));
  const c = document.createElement('canvas');
  c.width = 1500;
  c.height = 1090;
  const g = c.getContext('2d')!;
  // a wooden table
  g.fillStyle = '#8a6240';
  g.fillRect(0, 0, c.width, c.height);
  const r = rng(5);
  for (let i = 0; i < 900; i++) {
    g.strokeStyle = r() < 0.5 ? 'rgba(60,34,18,0.16)' : 'rgba(196,152,108,0.13)';
    g.lineWidth = 1 + r() * 4;
    const y = r() * c.height, x = r() * c.width - 300;
    g.beginPath();
    g.moveTo(x, y);
    g.bezierCurveTo(x + 200, y + (r() - 0.5) * 18, x + 400, y + (r() - 0.5) * 18, x + 600, y + (r() - 0.5) * 10);
    g.stroke();
  }
  g.save();
  g.translate(c.width / 2, c.height / 2);
  g.rotate(spec.turn);
  g.shadowColor = 'rgba(30,16,6,0.45)';
  g.shadowBlur = 9;
  g.shadowOffsetY = 4;
  g.drawImage(paper, -PAPER.w / 2, -PAPER.h / 2);
  g.restore();
  // light from one side, and the shadow of whoever holds the phone
  const fall = g.createLinearGradient(0, 0, c.width, c.height);
  fall.addColorStop(0, 'rgba(255,240,215,0)');
  fall.addColorStop(1, `rgba(60,50,80,${spec.shadow * 0.6})`);
  g.fillStyle = fall;
  g.fillRect(0, 0, c.width, c.height);
  const sh = g.createRadialGradient(150, 1120, 120, 150, 1120, 900);
  sh.addColorStop(0, `rgba(30,24,44,${spec.shadow})`);
  sh.addColorStop(0.65, `rgba(30,24,44,${spec.shadow * 0.8})`);
  sh.addColorStop(1, 'rgba(30,24,44,0)');
  g.fillStyle = sh;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}
