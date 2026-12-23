/**
 * What is above the card: the match and its flame, smoke and loose ash. Drawn in screen px; positions in card mm.
 * The flame never flashes: its brightness is steady, only its shape sways, slowly (and not at all with reduced motion).
 */
import { hash, vnoise } from './noise';
import type { Sim } from './sim';

interface Flake { x: number; y: number; vx: number; vy: number; r: number; a: number; va: number; g: number; seed: number }
interface Puff { x: number; y: number; vx: number; vy: number; age: number; life: number; r: number; a: number }

export interface MatchState {
  x: number; // mm
  y: number;
  /** 0 = unlit, rising to 1 as it catches. */
  lit: number;
}

const dots = new Map<string, HTMLCanvasElement>();
/** A soft round spot: smooth alpha from the middle out (a canvas gradient this faint comes out as a grid of dots). */
function softDot(rgb: string): HTMLCanvasElement {
  let c = dots.get(rgb);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const img = g.createImageData(128, 128);
  const [r, gr, b] = rgb.split(',').map(Number);
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 128; x++) {
      const t = Math.max(0, 1 - Math.hypot(x - 63.5, y - 63.5) / 63.5);
      img.data.set([r, gr, b, Math.round(255 * t * t * (3 - 2 * t))], 4 * (y * 128 + x));
    }
  g.putImageData(img, 0, 0);
  dots.set(rgb, c);
  return c;
}

function spot(g: CanvasRenderingContext2D, rgb: string, x: number, y: number, rx: number, ry: number, a: number): void {
  if (a <= 0.003) return;
  const was = g.globalAlpha;
  g.globalAlpha = Math.min(1, a);
  g.drawImage(softDot(rgb), x - rx, y - ry, 2 * rx, 2 * ry);
  g.globalAlpha = was;
}

export class Overlay {
  private flakes: Flake[] = [];
  private puffs: Puff[] = [];
  private seen: Uint8Array | null = null;
  private n = 0;

  reset(): void {
    this.flakes = [];
    this.puffs = [];
    this.seen = null;
  }

  /** Smoke or ash is still about. */
  get busy(): boolean {
    return this.puffs.length > 0;
  }

  private rnd(): number {
    return hash(this.n++, 17, 3);
  }

  update(sim: Sim | null, cellMm: number, dt: number, wind: number, calm: boolean): void {
    const N = sim ? sim.w * sim.h : 0;
    if (sim && this.seen?.length !== N) this.seen = new Uint8Array(N);
    for (let i = 0; sim && this.seen && i < N; i++) {
      if (!this.seen[i] && (sim.gone(0, i) || sim.gone(1, i))) {
        this.seen[i] = 1;
        if (!calm && this.rnd() < 0.012 && this.flakes.length < 90)
          this.flakes.push({ x: (i % sim.w) * cellMm, y: Math.floor(i / sim.w) * cellMm, vx: (this.rnd() - 0.4) * 3, vy: (this.rnd() - 0.3) * 3, r: 0.35 + this.rnd() ** 2, a: this.rnd() * 7, va: (this.rnd() - 0.5) * 2, g: this.rnd(), seed: this.n });
      }
      if (sim.T[i] > 0.42 && (sim.ember[0][i] > 0.2 || sim.ember[1][i] > 0.2) && this.rnd() < (calm ? 0.0005 : 0.0022))
        this.puffs.push({ x: (i % sim.w) * cellMm, y: Math.floor(i / sim.w) * cellMm, vx: (this.rnd() - 0.5) * 3, vy: -9 - this.rnd() * 5, age: 0, life: 1.4 + this.rnd(), r: 0.8, a: 0.1 });
    }
    for (const p of this.puffs) {
      p.age += dt;
      p.vx += ((vnoise(p.y / 9, p.age * 2, 4) - 0.5) * 60 - wind * 12) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.r += 4.5 * dt;
    }
    this.puffs = this.puffs.filter((p) => p.age < p.life);
    for (const f of this.flakes) {
      f.vx += -wind * 22 * dt;
      f.vy += -wind * 7 * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.a += f.va * dt * (1 + wind * 3);
      const k = Math.exp(-(wind > 0 ? 0.8 : 5) * dt);
      f.vx *= k;
      f.vy *= k;
      f.va *= k;
    }
  }

  draw(g: CanvasRenderingContext2D, m: MatchState | null, origin: [number, number], ppm: number, time: number, calm: boolean): void {
    g.save();
    g.translate(origin[0], origin[1]);
    this.drawFlakes(g, ppm);
    this.drawSmoke(g, ppm);
    if (m) drawMatch(g, m.x * ppm, m.y * ppm, matchScale(ppm), m.lit, time, calm);
    g.restore();
  }

  private drawFlakes(g: CanvasRenderingContext2D, K: number): void {
    for (const f of this.flakes) {
      g.save();
      g.translate(f.x * K, f.y * K);
      g.beginPath();
      for (let i = 0; i < 11; i++) {
        const a = f.a + (i / 11) * Math.PI * 2, r = f.r * K * (0.3 + 0.9 * hash(f.seed, i, 2));
        g.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.65);
      }
      g.closePath();
      const v = f.g < 0.6 ? 24 + f.g * 40 : 90 + f.g * 55;
      g.shadowColor = 'rgba(0,0,0,0.3)';
      g.shadowOffsetX = 2;
      g.shadowOffsetY = 3;
      g.fillStyle = `rgb(${v},${v - 4},${v - 8})`;
      g.fill();
      g.restore();
    }
  }

  private drawSmoke(g: CanvasRenderingContext2D, K: number): void {
    for (const p of this.puffs) {
      const a = p.a * Math.min(1, p.age * 4) * (1 - p.age / p.life);
      spot(g, '150,145,140', p.x * K, p.y * K, p.r * K, p.r * K * 1.4, a);
    }
  }
}

/** Never smaller than the eye can follow, whatever the zoom (px per mm of the match). */
const matchScale = (ppm: number): number => Math.max(ppm, 4.2);
/** How the match lies from its head on (rad), and how long it is, mm. */
const LIES = 0.62, LONG = 48;
/** Where somebody has the match: near its other end, px of the view. */
export function matchHeld(m: { x: number; y: number }, origin: readonly [number, number], ppm: number): [number, number] {
  const K = matchScale(ppm), far = (LONG - 7) * K;
  return [origin[0] + m.x * ppm + 1.8 * K + Math.cos(LIES) * far, origin[1] + m.y * ppm + 3.6 * K + Math.sin(LIES) * far];
}

/** A wooden match held from the lower right. (x, y) is where the flame touches; the head is just below it. */
function drawMatch(g: CanvasRenderingContext2D, x: number, y: number, K: number, lit: number, time: number, calm: boolean): void {
  const hx = x + 1.8 * K, hy = y + 3.6 * K;
  const len = LONG * K, half = 1.15 * K;
  g.save();
  g.translate(hx + 5 * K, hy + 7 * K);
  g.rotate(LIES);
  g.fillStyle = 'rgba(0,0,0,0.2)';
  g.shadowColor = 'rgba(0,0,0,0.25)';
  g.shadowBlur = 8;
  g.fillRect(0, -half, len, half * 2);
  g.restore();
  g.save();
  g.translate(hx, hy);
  g.rotate(LIES);
  const wood = g.createLinearGradient(0, -half, 0, half);
  wood.addColorStop(0, '#e9c58c');
  wood.addColorStop(0.45, '#c99a5c');
  wood.addColorStop(1, '#6b4522');
  g.fillStyle = wood;
  g.fillRect(K, -half, len, half * 2);
  if (lit > 0) {
    const char = g.createLinearGradient(0, 0, 12 * K, 0);
    char.addColorStop(0, '#140c08');
    char.addColorStop(0.55, 'rgba(30,18,10,0.9)');
    char.addColorStop(1, 'rgba(60,35,15,0)');
    g.fillStyle = char;
    g.fillRect(0, -half * 0.95, 12 * K, half * 1.9);
  }
  g.beginPath();
  g.ellipse(K, 0, 2.2 * K, half * 1.3, 0, 0, Math.PI * 2);
  g.fillStyle = lit > 0 ? '#3a1b12' : '#a3271f';
  g.fill();
  g.restore();
  if (lit <= 0) return;

  const bx = hx, by = hy - 0.3 * K;
  const sway = calm ? 0 : vnoise(time * 2.1, 3, 2) - 0.5;
  const H = (11 + (calm ? 0 : (vnoise(time * 2.4, 0, 2) - 0.5) * 1.6)) * K * (0.35 + 0.65 * lit), W = 3 * K * (0.4 + 0.6 * lit);
  const lean = sway * 2 * K;
  g.save();
  // warm light round the flame, on card and desk alike (nothing else is dimmed)
  spot(g, '255,150,40', bx, by - H * 0.3, H * 4.5, H * 4.5, 0.2 * lit);
  // a little dusk right behind the flame: it reads over white paper as well as over black
  spot(g, '110,45,20', bx, by - H * 0.5, H * 1.2, H * 1.3, 0.3 * lit);
  const drop = (w: number, h: number, dy: number, stops: [number, string][], blur: number, edge?: string): void => {
    g.filter = `blur(${blur}px)`;
    const gr = g.createLinearGradient(bx, by + dy, bx, by + dy - h);
    for (const [o, c] of stops) gr.addColorStop(o, c);
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(bx, by + dy);
    g.bezierCurveTo(bx + w * 1.25, by + dy, bx + w * 0.75 + lean * 0.3, by + dy - h * 0.55, bx + lean, by + dy - h);
    g.bezierCurveTo(bx - w * 0.45 + lean * 0.3, by + dy - h * 0.55, bx - w * 1.25, by + dy, bx, by + dy);
    g.fill();
    if (edge) {
      g.strokeStyle = edge;
      g.lineWidth = Math.max(1, 0.28 * K);
      g.stroke();
    }
  };
  drop(W, H, 0.6 * K, [[0, 'rgba(45,70,215,0.9)'], [0.16, 'rgba(225,85,8,0.95)'], [0.55, 'rgba(255,128,10,1)'], [1, 'rgba(220,60,5,0.6)']], 1.2, `rgba(165,45,0,${0.75 * lit})`);
  drop(W * 0.62, H * 0.72, -0.2 * K, [[0, 'rgba(255,150,40,0.3)'], [0.3, 'rgba(255,208,70,1)'], [1, 'rgba(255,190,40,0.1)']], 1.5);
  drop(W * 0.3, H * 0.42, -0.5 * K, [[0, 'rgba(255,230,170,0.2)'], [0.4, 'rgba(255,250,224,1)'], [1, 'rgba(255,240,180,0)']], 1.2);
  g.restore();
}
