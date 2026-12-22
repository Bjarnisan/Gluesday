/** What is above the card: the match and its flame, smoke, loose ash flakes, and a paper label. */
import { MM_W, OUT_W } from './scene';
import { CELL, type Sim } from './sim';
import { hash, vnoise } from './noise';

const K = OUT_W / MM_W; // px per mm

interface Flake { x: number; y: number; vx: number; vy: number; r: number; a: number; va: number; g: number; seed: number }
interface Puff { x: number; y: number; vx: number; vy: number; age: number; life: number; r: number; a: number }

export interface Match { x: number; y: number; lit: boolean; visible: boolean }

export class Overlay {
  private flakes: Flake[] = [];
  private puffs: Puff[] = [];
  private seen: Uint8Array | null = null;
  /** places that still smoke after the flame is out */
  private wicks: { x: number; y: number; left: number }[] = [];
  private n = 0;

  reset(): void {
    this.flakes = [];
    this.puffs = [];
    this.seen = null;
    this.wicks = [];
  }

  private rnd(): number {
    return hash(this.n++, 17, 3);
  }

  update(sim: Sim, dt: number, wind: number, match: Match): void {
    const N = sim.w * sim.h;
    this.seen ??= new Uint8Array(N);
    for (const w of this.wicks) {
      w.left -= dt;
      if (this.rnd() < 0.3 * Math.min(1, w.left))
        this.puffs.push({ x: w.x, y: w.y, vx: (this.rnd() - 0.5) * 2 - wind * 3, vy: -12 - this.rnd() * 4, age: 0, life: 1.5, r: 0.6, a: 0.19 });
    }
    this.wicks = this.wicks.filter((w) => w.left > 0);
    for (let i = 0; i < N; i++) {
      if (wind > 0 && this.wicks.length < 14 && Math.max(sim.ember[0][i], sim.ember[1][i]) > 0.25 && this.rnd() < 0.02)
        this.wicks.push({ x: (i % sim.w) * CELL, y: Math.floor(i / sim.w) * CELL, left: 1.2 + this.rnd() * 1.5 });
      const x = (i % sim.w) * CELL, y = Math.floor(i / sim.w) * CELL;
      if (!this.seen[i] && (sim.gone(0, i) || sim.gone(1, i))) {
        this.seen[i] = 1;
        if (this.rnd() < 0.012 && this.flakes.length < 140)
          this.flakes.push({ x, y, vx: (this.rnd() - 0.4) * 3, vy: (this.rnd() - 0.3) * 3, r: 0.35 + this.rnd() ** 2 * 1.15, a: this.rnd() * 7, va: (this.rnd() - 0.5) * 2, g: this.rnd(), seed: this.n });
      }
      if (sim.T[i] > 0.42 && (sim.ember[0][i] > 0.2 || sim.ember[1][i] > 0.2) && this.rnd() < 0.0022)
        this.puffs.push({ x, y, vx: (this.rnd() - 0.5) * 3, vy: -9 - this.rnd() * 5, age: 0, life: 1.4 + this.rnd(), r: 0.8, a: 0.075 });
    }
    if (wind > 0 && match.visible && !match.lit && this.rnd() < 0.8)
      this.puffs.push({ x: match.x + 1, y: match.y + 1, vx: -8 - this.rnd() * 6, vy: -10, age: 0, life: 1.6, r: 1, a: 0.24 });
    for (const p of this.puffs) {
      p.age += dt;
      p.vx += ((vnoise(p.y / 9, p.age * 2, 4) - 0.5) * 60 - wind * 12) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.r += 4.5 * dt;
    }
    this.puffs = this.puffs.filter((p) => p.age < p.life);
    for (const f of this.flakes) {
      f.vx += -wind * 22 * dt * (1.4 - f.r / 3);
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

  private drawFlakes(g: CanvasRenderingContext2D): void {
    for (const f of this.flakes) {
      g.save();
      g.translate(f.x * K, f.y * K);
      const shape = (): void => {
        g.beginPath();
        for (let i = 0; i < 13; i++) {
          const a = f.a + (i / 13) * Math.PI * 2, r = f.r * K * (0.3 + 0.9 * hash(f.seed, i, 2));
          g.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.65);
        }
        g.closePath();
      };
      g.translate(3, 4);
      shape();
      g.fillStyle = 'rgba(0,0,0,0.16)';
      g.fill();
      g.translate(-3, -4);
      shape();
      const v = f.g < 0.6 ? 24 + f.g * 40 : 90 + f.g * 55;
      g.fillStyle = `rgb(${v},${v - 4},${v - 8})`;
      g.fill();
      g.restore();
    }
  }

  private drawSmoke(g: CanvasRenderingContext2D): void {
    for (const p of this.puffs) {
      const a = p.a * Math.min(1, p.age * 4) * (1 - p.age / p.life);
      const gr = g.createRadialGradient(p.x * K, p.y * K, 0, p.x * K, p.y * K, p.r * K);
      gr.addColorStop(0, `rgba(190,185,178,${a})`);
      gr.addColorStop(1, 'rgba(190,185,178,0)');
      g.fillStyle = gr;
      g.beginPath();
      g.ellipse(p.x * K, p.y * K, p.r * K, p.r * K * 1.4, 0, 0, Math.PI * 2);
      g.fill();
    }
  }

  /** A wooden match held from the lower right; the flame stands a little up-screen of its head. */
  private drawMatch(g: CanvasRenderingContext2D, m: Match, time: number): void {
    const hx = (m.x + 2.5) * K, hy = (m.y + 5) * K;
    const ang = 0.62, len = 1300, half = 1.25 * K;
    g.save();
    // shadow on the card below
    g.save();
    g.translate(hx + 34, hy + 46);
    g.rotate(ang);
    g.filter = 'blur(9px)';
    g.fillStyle = 'rgba(0,0,0,0.34)';
    g.fillRect(-6, -half, len, half * 2);
    g.restore();
    g.translate(hx, hy);
    g.rotate(ang);
    const wood = g.createLinearGradient(0, -half, 0, half);
    wood.addColorStop(0, '#e9c58c');
    wood.addColorStop(0.45, '#c99a5c');
    wood.addColorStop(1, '#6b4522');
    g.fillStyle = wood;
    g.fillRect(8, -half, len, half * 2);
    g.strokeStyle = 'rgba(90,55,25,0.28)';
    g.lineWidth = 1;
    for (let i = 0; i < 7; i++) {
      g.beginPath();
      for (let x = 30; x < len; x += 40) g.lineTo(x, (hash(i, 1, 9) - 0.5) * half * 1.7 + (vnoise(x / 90, i, 5) - 0.5) * 3);
      g.stroke();
    }
    // the burnt end of the stick
    const burnt = g.createLinearGradient(0, 0, 80, 0);
    burnt.addColorStop(0, 'rgba(20,12,8,1)');
    burnt.addColorStop(0.5, 'rgba(30,18,10,0.9)');
    burnt.addColorStop(1, 'rgba(60,35,15,0)');
    g.fillStyle = burnt;
    g.fillRect(2, -half * 0.92, 90, half * 1.84);
    // head
    g.beginPath();
    g.ellipse(6, 0, 3 * K * 0.66, half * 1.22, 0, 0, Math.PI * 2);
    const head = g.createRadialGradient(2, -4, 1, 6, 0, 2.2 * K);
    head.addColorStop(0, m.lit ? '#8a3a20' : '#4a3a34');
    head.addColorStop(1, '#120b09');
    g.fillStyle = head;
    g.fill();
    g.restore();
    if (!m.lit) return;

    // a small real flame: thin, see-through, blue at the foot, leaning as the air takes it
    g.save();
    g.globalCompositeOperation = 'screen';
    const bx = hx - 1, by = hy - 1;
    const flick = vnoise(time * 11, 0, 2), lean = (vnoise(time * 5, 3, 2) - 0.5) * 1.6 * K;
    const H = (8.5 + flick * 2.2) * K, W = 2.3 * K;
    const halo = g.createRadialGradient(bx, by - H * 0.35, 0, bx, by - H * 0.35, H * 1.9);
    halo.addColorStop(0, 'rgba(255,160,60,0.34)');
    halo.addColorStop(1, 'rgba(255,120,30,0)');
    g.fillStyle = halo;
    g.fillRect(bx - H * 2, by - H * 2.4, H * 4, H * 4);
    const drop = (w: number, h: number, dy: number, stops: [number, string][], blur: number): void => {
      g.filter = `blur(${blur}px)`;
      const gr = g.createLinearGradient(bx, by + dy, bx, by + dy - h);
      for (const [o, c] of stops) gr.addColorStop(o, c);
      g.fillStyle = gr;
      g.beginPath();
      g.moveTo(bx, by + dy);
      g.bezierCurveTo(bx + w * 1.25, by + dy, bx + w * 0.75 + lean * 0.3, by + dy - h * 0.55, bx + lean, by + dy - h);
      g.bezierCurveTo(bx - w * 0.45 + lean * 0.3, by + dy - h * 0.55, bx - w * 1.25, by + dy, bx, by + dy);
      g.fill();
    };
    g.globalCompositeOperation = 'source-over';
    drop(W, H, 3, [[0, 'rgba(70,90,230,0.55)'], [0.18, 'rgba(236,104,14,0.7)'], [0.6, 'rgba(255,150,28,0.92)'], [1, 'rgba(255,90,10,0)']], 2.2);
    drop(W * 0.55, H * 0.66, -2, [[0, 'rgba(255,190,90,0.2)'], [0.35, 'rgba(255,244,200,1)'], [1, 'rgba(255,220,120,0)']], 2);
    g.restore();
  }

  private label(g: CanvasRenderingContext2D, text: string): void {
    g.save();
    g.translate(44, 36);
    g.rotate(-0.025);
    g.font = '700 30px "Patrick Hand", "Comic Neue", cursive';
    const w = g.measureText(text).width + 42;
    g.shadowColor = 'rgba(0,0,0,0.5)';
    g.shadowBlur = 8;
    g.shadowOffsetY = 4;
    g.beginPath();
    for (let x = 0; x <= w; x += 9) g.lineTo(x, (hash(x, 1, 1) - 0.5) * 3);
    for (let x = w; x >= 0; x -= 9) g.lineTo(x, 46 + (hash(x, 2, 1) - 0.5) * 3);
    g.closePath();
    g.fillStyle = '#e9e1cc';
    g.fill();
    g.shadowColor = 'transparent';
    g.fillStyle = '#2b241c';
    g.textBaseline = 'middle';
    g.fillText(text, 21, 25);
    g.restore();
  }

  draw(g: CanvasRenderingContext2D, match: Match, time: number, view: [number, number, number], text: string): void {
    g.save();
    const [cx, cy, z] = view;
    g.translate(cx * K, cy * K);
    g.scale(z, z);
    g.translate(-cx * K, -cy * K);
    this.drawFlakes(g);
    this.drawSmoke(g);
    if (match.visible) this.drawMatch(g, match, time);
    g.restore();
    if (text) this.label(g, text);
  }
}
