/**
 * EXPERIMENT (paper mill): the film. The table, the cards, the sheet on the felt, the star and the new card are
 * photographs by the normal renderer; the tub, its water, the stirring, the mould and the cut are composed here.
 */
import { engine } from '../engine/Engine';
import { createTextLayer } from '../model/factory';
import { makeProps, handShadow } from '../film/props';
import { writeWebm, type Chunk } from '../film/webm';
import { Tub, seeded, area, type Flake, type Pt, type RGB } from './pulp';
import { makeSheet, valueNoise, type Sheet } from './sheet';
import { HEAP_XMAS, TUB, keepsakes, throwIn, type Stock } from './heaps';
import { FELT, RES, canvas, card, cutFromSheet, look, mm, onFelt, shoot, swatch } from './shots';
import { Ripples, Water } from './water';

const W = 1280, H = 800, FPS = 24, SECONDS = 16.5;
/** Table scale (px per mm) and where the tub's inside begins. */
const S = 3, TX = 505, TY = 150, TW = TUB.w * S, TH = TUB.h * S;

type Ctx = CanvasRenderingContext2D;
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const ease = (v: number): number => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const span = (t: number, a: number, b: number): number => ease((t - a) / (b - a));

const trace = (g: Ctx | Path2D, ring: readonly Pt[], k = 1, dx = 0, dy = 0): void => {
  ring.forEach(([x, y], i) => (i ? g.lineTo(x * k + dx, y * k + dy) : g.moveTo(x * k + dx, y * k + dy)));
  g.closePath();
};

function shadowed(g: Ctx, lift: number, draw: () => void): void {
  g.save();
  g.shadowColor = `rgba(20,10,2,${0.5 - Math.min(0.2, lift * 0.004)})`;
  g.shadowBlur = 2 + lift * 0.35;
  g.shadowOffsetX = 1.5 + lift * 0.5;
  g.shadowOffsetY = 2 + lift * 0.7;
  draw();
  g.restore();
}

export async function film(gl: HTMLCanvasElement, stock: Stock, good: HTMLCanvasElement, bad: HTMLCanvasElement, q: URLSearchParams): Promise<void> {
  const [out, g] = canvas(W, H);
  document.getElementById('out')!.appendChild(out);
  const paperTop = await shoot(card('table', W / S + 140, H / S + 100, '#8d6c48', 'kraft'), S / (300 / 25.4));
  void gl;
  const rnd = seeded(91);
  const dapple = valueNoise(19);
  const props = await makeProps(engine, card('props', 90, 90, '#888888'), [], 2);
  const hand = handShadow();
  const ruler = await swatch('#b48958', 'cardboard');

  // ---------------- the scraps on the table ----------------
  const tub = new Tub(TUB.w, TUB.h, 11);
  const loose = new Tub(TUB.w, TUB.h, 12);
  const later = new Set(['petal', 'yarn', 'glitter', 'foil']);
  throwIn(loose, stock, HEAP_XMAS.filter((i) => i.from !== 'bad'), 12);
  keepsakes(loose, stock, [0, 0], [0, 0]);
  interface Scrap {
    f: Flake;
    /** On the table (px), where it drops in the tub (mm), when it moves. */
    from: Pt;
    to: Pt;
    at: number;
    high: boolean;
  }
  const scraps: Scrap[] = loose.flakes.map((f) => {
    const high = later.has(f.kind) || f.tex === stock.id.page;
    let from: Pt = [0, 0];
    for (let tries = 0; tries < 40; tries++) {
      from = [30 + rnd() * 440, 40 + rnd() * 730];
      if (!(from[0] < 300 && from[1] < 430) || f.keep) break;
    }
    if (f.keep === 'letter') from = [395, 250];
    if (f.keep === 'red') from = [360, 520];
    const to: Pt = [18 + rnd() * (TUB.w - 36), 16 + rnd() * (TUB.h - 32)];
    if (f.keep === 'letter') [to[0], to[1]] = [70, 60];
    const at = high ? 2.15 + rnd() * 0.75 : 0.75 + ((470 - from[0]) / 470) * 0.95 + rnd() * 0.15;
    return { f, from: high ? [TX + to[0] * S, TY + to[1] * S] : from, to, at, high };
  });
  const inTub = new Set<Flake>();
  const dropIn = (s: Scrap, rip: Ripples): void => {
    inTub.add(s.f);
    tub.flakes.push({ ...s.f, id: 1000 + tub.flakes.length, x: s.to[0], y: s.to[1], depth: s.f.keep ? 0 : rnd() * 0.3 });
    rip.poke(s.to[0] / TUB.w, s.to[1] / TUB.h, -0.5, 3);
  };

  // the failed card: two ragged halves
  const cardW = bad.width / RES, cardH = bad.height / RES;
  const tear: Pt[] = Array.from({ length: 22 }, (_, i) => [-cardW / 2 + (i / 21) * cardW, -6 + (i / 21) * 14 + (rnd() - 0.5) * 3.4]);
  const halves: { ring: Pt[]; my: number }[] = [
    { ring: [[-cardW / 2, -cardH / 2], [cardW / 2, -cardH / 2], ...[...tear].reverse()], my: -cardH / 4 },
    { ring: [...tear, [cardW / 2, cardH / 2], [-cardW / 2, cardH / 2]], my: cardH / 4 },
  ];

  const drawFlake = (c: Ctx, f: Flake, x: number, y: number, a: number, k: number, rim: boolean): void => {
    const img = stock.tex.list[f.tex] as HTMLCanvasElement;
    c.save();
    c.translate(x, y);
    c.rotate(a);
    if (f.kind === 'yarn') {
      c.strokeStyle = `rgb(${f.colour})`;
      c.lineWidth = 2.2;
      c.lineCap = 'round';
      const l = (f.ring[1][0] - f.ring[0][0]) * k;
      c.beginPath();
      c.moveTo(-l / 2, 0);
      c.bezierCurveTo(-l / 5, -l / 4, l / 6, l / 4, l / 2, -l / 12);
      c.stroke();
      c.lineWidth = 0.7;
      for (let i = 0; i < 14; i++) {
        const u = -l / 2 + (i / 13) * l;
        c.beginPath();
        c.moveTo(u, Math.sin(i * 1.7) * 3);
        c.lineTo(u + Math.cos(i * 2.3) * 6, Math.sin(i * 3.1) * 8);
        c.stroke();
      }
      c.restore();
      return;
    }
    const p = new Path2D();
    trace(p, f.ring, k);
    c.fillStyle = `rgb(${f.colour})`;
    c.fill(p);
    c.shadowColor = 'transparent';
    c.save();
    c.clip(p);
    c.drawImage(img, -f.u * k, -f.v * k, (img.width / RES) * k, (img.height / RES) * k);
    c.restore();
    if (rim) {
      // the white core shows at a cut edge
      c.strokeStyle = 'rgba(255,250,236,0.55)';
      c.lineWidth = f.kind === 'card' ? 1.3 : 0.7;
      c.stroke(p);
    }
    c.restore();
  };

  // ---------------- the tub ----------------
  const ripples = new Ripples(180, 129);
  const water = new Water(TW, TH, ripples);
  const [under, ug] = canvas(TW, TH);
  const [cloud, cg] = canvas(60, 43);
  const cloudData = cg.createImageData(60, 43);
  let ground: RGB = [236, 232, 220];
  let turned = 0;
  // clumps of pulp: pale and dark wisps, turned with the water
  const [clumps, mg] = canvas(900, 900);
  {
    const r = seeded(55);
    mg.lineCap = 'round';
    for (let i = 0; i < 5200; i++) {
      const x = r() * 900, y = r() * 900, a = Math.atan2(y - 450, x - 450) + 1.57 + (r() - 0.5) * 1.6, l = 5 + r() * r() * 26;
      mg.strokeStyle = r() < 0.55 ? `rgba(255,252,240,${0.2 + r() * 0.4})` : `rgba(112,98,80,${0.08 + r() * 0.24})`;
      mg.lineWidth = 0.7 + r() * r() * 5;
      mg.beginPath();
      mg.moveTo(x, y);
      mg.quadraticCurveTo(x + Math.cos(a + 0.6) * l * 0.6, y + Math.sin(a + 0.6) * l * 0.6, x + Math.cos(a) * l, y + Math.sin(a) * l);
      mg.stroke();
    }
  }

  function tubShell(c: Ctx): void {
    const rr = (x: number, y: number, w: number, h: number, r: number): void => {
      c.beginPath();
      c.roundRect(x, y, w, h, r);
    };
    shadowed(c, 26, () => {
      rr(TX - 30, TY - 30, TW + 60, TH + 60, 46);
      c.fillStyle = '#d9d6cc';
      c.fill();
    });
    // the rolled rim: light on the side of the window, a dark blue line as on old enamel
    const lip = c.createLinearGradient(TX - 30, TY - 30, TX + TW * 0.6, TY + TH);
    lip.addColorStop(0, '#fbfaf4');
    lip.addColorStop(0.45, '#e4e1d6');
    lip.addColorStop(1, '#b9b5a8');
    rr(TX - 30, TY - 30, TW + 60, TH + 60, 46);
    c.fillStyle = lip;
    c.fill();
    c.lineWidth = 5;
    c.strokeStyle = '#2c4763';
    rr(TX - 28, TY - 28, TW + 56, TH + 56, 44);
    c.stroke();
    const wall = c.createLinearGradient(TX, TY - 12, TX + TW * 0.3, TY + TH);
    wall.addColorStop(0, '#8f8b80');
    wall.addColorStop(1, '#f2efe6');
    rr(TX - 12, TY - 12, TW + 24, TH + 24, 30);
    c.fillStyle = wall;
    c.fill();
  }

  function drawUnder(t: number): void {
    ug.save();
    const floor = ug.createLinearGradient(0, 0, TW * 0.5, TH);
    floor.addColorStop(0, '#c4c3b8');
    floor.addColorStop(0.3, '#dedcd1');
    floor.addColorStop(1, '#d6d3c6');
    ug.fillStyle = floor;
    ug.fillRect(0, 0, TW, TH);
    // the pulp: how much lies where, and of what colour
    const n = new Float32Array(60 * 43), col = new Float32Array(60 * 43 * 3);
    for (const p of tub.fibres) {
      const i = Math.min(59, Math.max(0, Math.floor((p.x / TUB.w) * 60))), j = Math.min(42, Math.max(0, Math.floor((p.y / TUB.h) * 43)));
      const k = j * 60 + i;
      n[k]++;
      for (let c = 0; c < 3; c++) col[k * 3 + c] += p.colour[c];
    }
    const thick = clamp01(tub.fibres.length / 5200);
    ground = tub.dye();
    for (let k = 0; k < n.length; k++) {
      const near = [k, k - 1, k + 1, k - 60, k + 60].filter((i) => i >= 0 && i < n.length);
      const m = near.reduce((s, i) => s + n[i], 0);
      for (let c = 0; c < 3; c++) cloudData.data[k * 4 + c] = (m ? lerp(ground[c], near.reduce((s, i) => s + col[i * 3 + c], 0) / m, 0.45) : ground[c]) * 0.93;
      cloudData.data[k * 4 + 3] = 255 * Math.min(0.93, thick * 0.86 + (m / 5) * 0.05 * (0.3 + thick));
    }
    cg.putImageData(cloudData, 0, 0);
    const flakes = [...tub.flakes].sort((a, b) => b.depth - a.depth);
    const paint = (f: Flake): void => {
      const x = f.x * S, y = f.y * S;
      ug.globalAlpha = 1;
      drawFlake(ug, f, x, y, f.a, S, f.depth < 0.35);
    };
    for (const f of flakes) if (f.depth >= 0.35) paint(f);
    ug.globalAlpha = 1;
    ug.imageSmoothingQuality = 'high';
    ug.drawImage(cloud, 0, 0, TW, TH);
    ug.save();
    ug.globalAlpha = thick * 0.9;
    ug.translate(TW / 2, TH / 2);
    ug.scale(1, TH / TW);
    ug.rotate(turned);
    ug.drawImage(clumps, -450, -450);
    ug.restore();
    // loose fibres
    ug.lineCap = 'round';
    for (let i = 0; i < tub.fibres.length; i++) {
      const p = tub.fibres[i];
      const light = i % 5 === 0 ? 1.18 : i % 7 === 0 ? 0.8 : 1;
      ug.strokeStyle = `rgba(${p.colour.map((v) => Math.min(255, v * light) | 0)},${i % 3 ? 0.5 : 0.8})`;
      ug.lineWidth = 0.8 + (i % 4) * 0.25;
      const l = p.len * S * 0.9, x = p.x * S, y = p.y * S;
      ug.beginPath();
      ug.moveTo(x, y);
      ug.quadraticCurveTo(x + Math.cos(p.a + 0.7) * l * 0.6, y + Math.sin(p.a + 0.7) * l * 0.6, x + Math.cos(p.a) * l, y + Math.sin(p.a) * l);
      ug.stroke();
    }
    for (const f of flakes)
      if (f.depth < 0.35) {
        paint(f);
        // a soaked one lies half in the soup
        if (!f.keep && f.depth > 0.12 && f.kind !== 'yarn') {
          ug.save();
          ug.translate(f.x * S, f.y * S);
          ug.rotate(f.a);
          ug.beginPath();
          trace(ug, f.ring, S);
          ug.fillStyle = `rgba(${ground},${thick * f.depth * 1.6})`;
          ug.fill();
          ug.restore();
        }
      }
    const s = stickAt(t);
    if (s && s.down > 0.5) stick(ug, s.x * S, s.y * S, 0, 92, 0.75);
    ug.restore();
  }

  /** The stirring stick: where its tip is (mm) and whether it is in the water. */
  function stickAt(t: number): { x: number; y: number; vx: number; vy: number; down: number } | null {
    if (t < 3.05 || t > 7.5) return null;
    const turn = (u: number): number => 1.1 + (u - 3.2) * 2.2 + 1.5 * ease((u - 3.4) / 1.5) * (u - 3.4) * (u > 3.4 ? 0.55 : 0);
    const a = turn(t), da = (turn(t + 0.02) - turn(t - 0.02)) / 0.04;
    const rx = TUB.w * (0.27 + 0.05 * Math.sin(t * 2.1)), ry = TUB.h * 0.25;
    return { x: TUB.w / 2 + Math.cos(a) * rx, y: TUB.h / 2 + Math.sin(a) * ry, vx: -Math.sin(a) * rx * da, vy: Math.cos(a) * ry * da, down: span(t, 3.1, 3.45) * (1 - span(t, 7.0, 7.4)) };
  }

  function stick(c: Ctx, x: number, y: number, from: number, to: number, alpha: number): void {
    const ux = 0.66, uy = -0.75;
    const line = (dx: number, dy: number, width: number, style: string): void => {
      c.strokeStyle = style;
      c.lineWidth = width;
      c.beginPath();
      c.moveTo(x + ux * from + dx, y + uy * from + dy);
      c.lineTo(x + ux * to + dx, y + uy * to + dy);
      c.stroke();
    };
    c.save();
    c.globalAlpha = alpha;
    c.lineCap = 'round';
    line(0, 0, 25, '#7a5330');
    line(-2, -2, 19, '#b4854f');
    line(-5, -4, 7, '#d6ab72');
    for (let i = 0; i < 9; i++) line(-8 + i * 2, -6 + i * 1.7, 0.8, 'rgba(92,56,28,0.55)');
    c.restore();
  }

  // ---------------- simulation up to time t (frames are asked in order) ----------------
  let simT = 0;
  let frameRect = false;
  function simulate(t: number): void {
    const dt = 1 / 48;
    while (simT < t) {
      simT += dt;
      for (const s of scraps) if (!inTub.has(s.f) && simT >= s.at + 0.3) dropIn(s, ripples);
      if (simT >= 2.75 && halves.length) {
        halves.forEach((h, i) =>
          tub.flakes.push({ id: 5000 + i, kind: 'card', ring: h.ring.map(([x, y]) => [x, y - h.my] as Pt), x: TUB.w * (i ? 0.62 : 0.34), y: TUB.h * (i ? 0.62 : 0.4), a: i ? 0.5 : -0.7, vx: 0, vy: 0, spin: 0, tex: stock.id.bad, u: cardW / 2, v: cardH / 2 + h.my, colour: [228, 219, 198], worn: -0.3, depth: 0.05 }),
        );
        ripples.poke(0.34, 0.4, -1.2, 9);
        ripples.poke(0.62, 0.62, -1.2, 9);
        halves.length = 0;
      }
      const s = stickAt(simT);
      tub.stirrer = s && s.down > 0.5 ? s : null;
      if (tub.stirrer) {
        tub.swirl = Math.min(2.3, tub.swirl + dt * 1.1);
        ripples.poke(s!.x / TUB.w, s!.y / TUB.h, -0.16, 3);
      }
      turned += tub.swirl * dt * 0.8;
      if (!frameRect) tub.step(dt, simT < 3.4 ? 0.1 : 4.2);
      else tub.step(dt, 0.2);
      for (const f of tub.flakes)
        if (f.keep) {
          f.depth = 0;
          // the two keepsakes drift, without a sound, to where the sheet will be lifted
          const k = span(simT, 5.6, 8.4) * dt * 1.6;
          const [tx, ty] = f.keep === 'red' ? [TUB.w / 2 - 36, TUB.h / 2 + 2] : [TUB.w / 2 + 34, TUB.h / 2 + 14];
          f.x += (tx - f.x) * k;
          f.y += (ty - f.y) * k;
        }
      if (Math.floor(simT * 48) % 2 === 0) ripples.step();
    }
  }

  // ---------------- the table with tub and scraps (0 .. 10 s) ----------------
  const bigCard = (c: Ctx, img: HTMLCanvasElement, x: number, y: number, a: number, lift = 0): void => {
    const w = (img.width / RES) * S, h = (img.height / RES) * S;
    c.save();
    c.translate(x, y);
    c.rotate(a);
    shadowed(c, lift, () => c.drawImage(img, -w / 2, -h / 2, w, h));
    c.restore();
  };

  let sheet: Sheet | null = null;
  let wetSheet: HTMLCanvasElement, sheetPath: Path2D;
  const MW = 172, MH = 128;

  /** The mould: a wooden frame over a fine wire cloth. Centre at (0, 0), px. */
  function mould(c: Ctx, pulp: number, shine: number): void {
    const w = MW * S, h = MH * S, sw = 150 * S, sh = 106 * S;
    c.fillStyle = 'rgba(150,152,140,0.35)';
    c.fillRect(-sw / 2, -sh / 2, sw, sh);
    c.lineWidth = 0.8;
    c.strokeStyle = 'rgba(70,66,52,0.55)';
    for (let y = -sh / 2; y < sh / 2; y += 3.6) (c.beginPath(), c.moveTo(-sw / 2, y), c.lineTo(sw / 2, y), c.stroke());
    c.lineWidth = 1.6;
    for (let x = -sw / 2 + 18; x < sw / 2; x += 24 * S) (c.beginPath(), c.moveTo(x, -sh / 2), c.lineTo(x, sh / 2), c.stroke());
    if (sheet && pulp > 0) {
      c.save();
      c.globalAlpha = pulp;
      c.translate(-sw / 2, -sh / 2);
      c.save();
      c.clip(sheetPath);
      c.drawImage(wetSheet, 0, 0, sw, sh);
      if (shine > 0) {
        // water still standing on it: broken little mirrors along the wires, gone as it drains
        const r = seeded(63);
        c.lineCap = 'round';
        for (let i = 0; i < 240; i++) {
          // gathered in a few pools, not sprinkled evenly
          const [px, py] = ([[0.2, 0.22], [0.62, 0.46], [0.36, 0.78]] as const)[i % 3];
          const x = (px + (r() - 0.5) * r() * 0.55) * sw, y = (py + (r() - 0.5) * r() * 0.4) * sh;
          const len = (2 + r() * r() * 20) * shine;
          c.strokeStyle = `rgba(240,248,255,${(0.15 + r() * 0.5) * shine})`;
          c.lineWidth = 0.6 + r() * r() * 2.6;
          c.beginPath();
          c.moveTo(x, y);
          c.quadraticCurveTo(x + len / 2, y - 1.5 + r() * 3, x + len, y);
          c.stroke();
        }
        c.fillStyle = `rgba(190,205,215,${0.16 * shine})`;
        c.fillRect(0, 0, sw, sh);
      }
      c.restore();
      c.restore();
    }
    // the four battens, mitred
    const o = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], i = [[-sw / 2, -sh / 2], [sw / 2, -sh / 2], [sw / 2, sh / 2], [-sw / 2, sh / 2]];
    const tones = ['#c49362', '#8f6239', '#85592f', '#b98a58'];
    const grain = seeded(31);
    for (let k = 0; k < 4; k++) {
      const j = (k + 1) % 4;
      const p = new Path2D();
      trace(p, [o[k], o[j], i[j], i[k]] as Pt[]);
      c.fillStyle = tones[k];
      c.fill(p);
      c.save();
      c.clip(p);
      for (let n = 0; n < 34; n++) {
        const t = grain();
        const x = lerp(o[k][0], i[k][0], t), y = lerp(o[k][1], i[k][1], t);
        c.strokeStyle = grain() < 0.6 ? 'rgba(70,38,14,0.3)' : 'rgba(240,200,150,0.25)';
        c.lineWidth = 0.6 + grain();
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + (o[j][0] - o[k][0]) + grain() * 6, y + (o[j][1] - o[k][1]) + grain() * 6);
        c.stroke();
      }
      c.restore();
      c.strokeStyle = 'rgba(40,20,6,0.55)';
      c.lineWidth = 1;
      c.stroke(p);
    }
    c.fillStyle = '#4b463e';
    for (const [x, y] of o) (c.beginPath(), c.arc(x * 0.935, y * 0.91, 2.6, 0, 6.3), c.fill());
  }

  const drops = Array.from({ length: 90 }, () => ({ side: rnd() < 0.5 ? 0.3 : rnd(), along: rnd(), at: 8.95 + rnd() ** 1.6 * 1.05, out: 4 + rnd() * 20 }));

  function tableScene(t: number): void {
    simulate(t);
    g.drawImage(paperTop, -210, -150);
    // the finished card stays
    bigCard(g, good, 158, 222, -0.06);
    // the failed card waits, is lifted, torn and dropped in
    if (t < 1.9) bigCard(g, bad, 190, 640, 0.14);
    else if (t < 2.75) {
      const u = span(t, 1.9, 2.55), apart = span(t, 2.2, 2.5), fall = span(t, 2.5, 2.75);
      const cx = lerp(190, TX + TW * 0.45, u), cy = lerp(640, TY + TH * 0.55, u);
      halves.forEach((h, i) => {
        const side = i ? 1 : -1;
        const x = lerp(cx + side * apart * 46, TX + TUB.w * (i ? 0.62 : 0.34) * S, fall), y = lerp(cy + h.my * S + side * apart * 30, TY + TUB.h * (i ? 0.62 : 0.4) * S, fall);
        const a = lerp(0.14 + side * apart * 0.2, i ? 0.5 : -0.7, fall);
        const f: Flake = { id: 0, kind: 'card', ring: h.ring.map(([px, py]) => [px, py - h.my] as Pt), x: 0, y: 0, a: 0, vx: 0, vy: 0, spin: 0, tex: stock.id.bad, u: cardW / 2, v: cardH / 2 + h.my, colour: [228, 219, 198], worn: 0, depth: 0 };
        // (drawn after the tub below)
        pending.push(() => shadowed(g, 40 * (1 - fall) + 3, () => drawFlake(g, f, x, y, a, S, true)));
      });
    }
    tubShell(g);
    drawUnder(t);
    g.save();
    g.beginPath();
    g.roundRect(TX, TY, TW, TH, 22);
    g.clip();
    g.drawImage(water.draw(under, t), TX, TY);
    g.restore();

    mouldPhase(t);

    // the scraps still dry: swept by a strip of card, or dropped from above
    const sweep = lerp(-40, TX - 25, span(t, 0.7, 1.85));
    for (const s of scraps) {
      if (inTub.has(s.f)) continue;
      const u = clamp01((t - s.at) / 0.3);
      let [x, y] = s.from;
      let a = s.f.a, lift = 1;
      if (s.high) {
        if (t < s.at - 0.15) continue;
        lift = (1 - u) * 60;
        x -= (1 - u) * 14;
        y -= (1 - u) * 26;
      } else {
        if (sweep + 26 > x && t < s.at) {
          x = sweep + 26 + Math.sin(s.f.id * 7) * 10;
          a += (x - s.from[0]) * 0.008 * Math.sin(s.f.id);
        } else if (t >= s.at) x = Math.max(x, Math.min(TX - 20, sweep + 26));
        x = lerp(x, TX + s.to[0] * S, ease(u));
        y = lerp(y, TY + s.to[1] * S, ease(u));
        lift = 1 + Math.sin(u * Math.PI) * 34;
        a += u * Math.sin(s.f.id * 3) * 0.8;
      }
      shadowed(g, lift, () => drawFlake(g, s.f, x, y, a, S, true));
    }
    for (const p of pending.splice(0)) p();
    if (t > 0.45 && t < 2.35) {
      const away = span(t, 1.85, 2.35);
      const x = sweep - away * 500, y = 400 + away * 260;
      g.save();
      g.translate(x, y);
      g.rotate(0.06);
      shadowed(g, 12 + away * 30, () => {
        g.drawImage(ruler, 40, 20, 180, 500, -30, -310, 62, 620);
      });
      g.restore();
      g.globalAlpha = 0.34;
      g.drawImage(hand.img, x - 30 - hand.ox, y + 120 - hand.oy);
      g.globalAlpha = 1;
    }
    const s = stickAt(t);
    if (s) {
      const lift = (1 - s.down) * 90;
      const x = TX + s.x * S + lift * 0.5, y = TY + s.y * S - lift;
      g.save();
      g.shadowColor = 'rgba(30,20,8,0.34)';
      g.shadowBlur = 8 + lift * 0.2;
      g.shadowOffsetX = 4000;
      g.shadowOffsetY = 0;
      const off = 4000 / g.getTransform().a;
      g.strokeStyle = '#000';
      g.lineWidth = 22;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(TX + s.x * S + 64 + lift * 0.4 - off, TY + s.y * S - 46 + lift * 0.2);
      g.lineTo(TX + s.x * S + 640 - off, TY + s.y * S - 560);
      g.stroke();
      g.restore();
      stick(g, x, y, s.down > 0.5 ? 74 : 0, 900, 1);
    }
  }

  const pending: (() => void)[] = [];

  function pullSheet(): void {
    for (const f of tub.flakes)
      if (f.keep) [f.x, f.y, f.a] = f.keep === 'red' ? [TUB.w / 2 - 34, TUB.h / 2 + 2, f.a] : [TUB.w / 2 + 40, TUB.h / 2 + 18, -0.2];
    sheet = makeSheet(tub, stock.tex, { skill: 0.82, seed: 11 });
    const [w, wg] = canvas(sheet.colour.width, sheet.colour.height);
    wg.filter = 'brightness(0.74) saturate(1.3)';
    wg.drawImage(sheet.colour, 0, 0);
    wetSheet = w;
    sheetPath = new Path2D();
    trace(sheetPath, sheet.outline, S);
    frameRect = true;
  }

  function mouldPhase(t: number): void {
    if (t < 7.45) return;
    const cx = TX + TW / 2, cy = TY + TH / 2;
    // in from the right, dips on one edge, lies under, comes up level
    const come = span(t, 7.45, 8.05), dip = span(t, 8.0, 8.55), rise = span(t, 8.75, 9.55);
    if (t >= 8.7 && !sheet) pullSheet();
    const depth = dip * (1 - span(t, 8.72, 9.05));
    const x = lerp(cx + 640, cx, come), y = lerp(cy - 60, cy, come);
    const scale = lerp(lerp(1.1, 0.95, dip), 1.1, rise);
    if (t >= 9.02 && tub.flakes.length) {
      tub.flakes = tub.flakes.filter((f) => Math.abs(f.x - TUB.w / 2) > 78 || Math.abs(f.y - TUB.h / 2) > 56);
      tub.fibres = tub.fibres.filter((_, i) => i % 3 === 0);
    }
    if (depth > 0.05 && Math.floor(t * 24) % 2 === 0) for (const [dx, dy] of [[-0.3, -0.34], [0.3, -0.34], [0.3, 0.34], [-0.3, 0.34]]) ripples.poke(0.5 + dx, 0.5 + dy, (t < 8.7 ? -0.25 : 0.3) * (0.4 + rnd()), 4);
    const lift = 8 + rise * 34;
    g.save();
    g.translate(x, y);
    g.rotate(lerp(0.12, 0, come) + Math.sin(t * 9) * 0.006 * (1 - rise));
    g.scale(scale * (1 - Math.sin(dip * Math.PI) * 0.05), scale);
    if (depth < 0.5) {
      // the frame's shadow: a soft ring on whatever lies below
      g.save();
      g.shadowColor = 'rgba(25,16,6,0.4)';
      g.shadowBlur = 12 + lift * 0.3;
      g.shadowOffsetX = lift * 0.55 + 4000;
      const away = 4000 / Math.hypot(g.getTransform().a, g.getTransform().b);
      g.shadowOffsetY = lift * 0.9;
      g.strokeStyle = '#000';
      g.lineWidth = 11 * S;
      g.translate(-away * Math.cos(Math.atan2(g.getTransform().b, g.getTransform().a)), away * Math.sin(Math.atan2(g.getTransform().b, g.getTransform().a)));
      g.strokeRect((-MW * S) / 2 + 15, (-MH * S) / 2 + 15, MW * S - 30, MH * S - 30);
      g.restore();
    }
    mould(g, rise > 0 ? 1 : 0, 1 - span(t, 9.2, 10.2));
    g.restore();
    if (depth > 0.01) {
      // the soup closes over it
      g.save();
      g.beginPath();
      g.roundRect(TX, TY, TW, TH, 22);
      g.clip();
      g.globalAlpha = depth * 0.86;
      g.drawImage(water.canvas, TX, TY);
      g.restore();
    }
    // water running off and dripping
    for (const d of drops) {
      const u = (t - d.at) / 0.42;
      if (u < 0 || u > 1) continue;
      const w = MW * S * scale, h = MH * S * scale;
      const side = Math.floor(d.side * 4);
      const px = side < 2 ? x + (d.along - 0.5) * w : x + (side === 2 ? 1 : -1) * (w / 2 + d.out * u);
      const py = side < 2 ? y + (side === 0 ? 1 : -1) * (h / 2 + d.out * u) : y + (d.along - 0.5) * h;
      const r = 4.6 * (1 - u * 0.55);
      g.fillStyle = 'rgba(190,205,205,0.55)';
      g.beginPath();
      g.arc(px, py, r, 0, 6.3);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.9)';
      g.beginPath();
      g.arc(px - r * 0.35, py - r * 0.35, r * 0.3, 0, 6.3);
      g.fill();
      if (u > 0.85 && px > TX && px < TX + TW && py > TY && py < TY + TH) ripples.poke((px - TX) / TW, (py - TY) / TH, -0.25, 2);
    }
  }

  // ---------------- the sheet on the felt, the cut, the new card (10 .. 16.5 s) ----------------
  const F = 5.2; // px per mm on the felt
  const feltW = W / F, feltH = H / F;
  let flat: HTMLCanvasElement, buckled: HTMLCanvasElement, felt: HTMLCanvasElement, newCard: HTMLCanvasElement, empty: HTMLCanvasElement, close: HTMLCanvasElement;
  let star: Pt[], starAt: Pt, redAt: Pt;
  const CARD_W = 150, CARD_H = 108, STAR_ON_CARD: Pt = [52, 54];
  const mainGl = (): Promise<void> => Promise.resolve();

  async function photographs(): Promise<void> {
    const s = sheet!;
    flat = await onFelt('film_flat', s, { w: feltW, h: feltH, scale: F / (300 / 25.4) });
    buckled = await onFelt('film_bk', s, { w: feltW, h: feltH, scale: F / (300 / 25.4), buckle: 4.5 });
    felt = await shoot(card('film_felt', feltW, feltH, FELT, 'construction'), F / (300 / 25.4));
    const red = s.flecks.find((f) => f.keep === 'red')!;
    redAt = [red.x, red.y];
    starAt = [Math.min(s.w - 38, Math.max(38, red.x + 3)), Math.min(s.h - 36, Math.max(36, red.y + 6))];
    const r = seeded(5);
    star = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i / 10) * 6.2832, k = (i % 2 ? 14.5 : 31) * (0.95 + r() * 0.09);
      star.push([starAt[0] + Math.cos(a) * k, starAt[1] + Math.sin(a) * k]);
    }
    const make = (id: string, withStar: boolean) => {
      const p = card(id, CARD_W, CARD_H, '#efe6d0');
      if (withStar) cutFromSheet(p, `${id}_star`, s, star, starAt, STAR_ON_CARD[0], STAR_ON_CARD[1], 0.09);
      const text = createTextLayer(p, 'JOY');
      text.id = `${id}_joy`;
      text.transform = { ...text.transform, x: mm(108), y: mm(56), rotation: -0.04 };
      look(text, { cut: { skill: 0.8 } });
      p.layers.push(text);
      return p;
    };
    empty = await shoot(make('film_card0', false), 0.5);
    newCard = await shoot(make('film_card1', true), 0.5);
    close = await shoot(make('film_card1', true), 2);
    void mainGl;
  }

  /** A sheet point in film px on the felt (the sheet lies in the middle). */
  const onF = (p: Pt): Pt => [W / 2 + (p[0] - sheet!.w / 2) * F, H / 2 + (p[1] - sheet!.h / 2) * F];

  function scissors(x: number, y: number, a: number, open: number): void {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    g.scale(2.3, 2.3);
    g.translate(-30, 0);
    for (const [i, side] of [[0, -1], [1, 1]] as const) {
      const p = props.scissors[i];
      g.save();
      g.rotate(side * open);
      shadowed(g, 14, () => g.drawImage(p.img, -p.ox, -p.oy, p.w, p.h));
      g.restore();
    }
    g.fillStyle = '#5b5f68';
    g.beginPath();
    g.arc(0, 0, 4, 0, 6.3);
    g.fill();
    g.restore();
  }

  function feltScene(t: number): void {
    const s = sheet!;
    const dry = span(t, 10.2, 11.5), bend = span(t, 10.7, 11.45) * (1 - span(t, 11.65, 12.0));
    g.drawImage(flat, 0, 0, W, H);
    if (bend > 0) {
      g.globalAlpha = bend;
      g.drawImage(buckled, 0, 0, W, H);
      g.globalAlpha = 1;
    }
    const path = new Path2D();
    trace(path, s.outline.map(onF));
    if (dry < 1) {
      // still wet: darker where the water still stands, drying from the edges inwards in patches
      const [m, mc] = canvas(640, 400);
      const [hi, hc] = canvas(640, 400);
      const md = mc.createImageData(640, 400), hd = hc.createImageData(640, 400);
      for (let y = 0, i = 0; y < 400; y++)
        for (let x = 0; x < 640; x++, i += 4) {
          const far = Math.hypot((x - 320) / 248, (y - 200) / 168);
          // (turned grids: square noise must not show)
          const n = dapple((x + y * 0.6) / 50, (y - x * 0.6) / 50) * 0.62 + dapple((x - y * 1.7) / 19 + 30, (y + x * 1.7) / 19) * 0.28 + dapple(x / 5, y / 5 + 60) * 0.1;
          const wet = clamp01((n * 0.9 + (1.25 - far) * 0.55 - dry * 1.45) * 7 + 0.1);
          md.data.set([lerp(255, 166, wet), lerp(255, 160, wet), lerp(255, 145, wet), 255], i);
          const glint = dapple((x + y) / 17 + 11, (y - x * 0.4) / 7 + 3) * 0.7 + dapple(x / 4, y / 4) * 0.3;
          hd.data.set([226, 236, 248, clamp01((glint - 0.79) * 9) * wet * (1 - dry) * 95], i);
        }
      mc.putImageData(md, 0, 0);
      hc.putImageData(hd, 0, 0);
      g.save();
      g.clip(path);
      g.globalCompositeOperation = 'multiply';
      g.drawImage(m, 0, 0, W, H);
      g.globalCompositeOperation = 'source-over';
      g.drawImage(hi, 0, 0, W, H);
      g.restore();
    }
    if (t < 12.1) return;
    // the cut
    const ring = star.map(onF);
    const lens = ring.map((p, i) => Math.hypot(ring[(i + 1) % 10][0] - p[0], ring[(i + 1) % 10][1] - p[1]));
    const total = lens.reduce((a, b) => a + b, 0);
    let left = total * clamp01((t - 12.2) / 1.35);
    const up = span(t, 13.6, 13.85);
    if (up === 0) {
      let tip: [number, number, number] = [ring[0][0], ring[0][1], 0];
      g.strokeStyle = 'rgba(26,20,12,0.85)';
      g.lineWidth = 2.2;
      g.beginPath();
      g.moveTo(ring[0][0], ring[0][1]);
      for (let i = 0; i < 10 && left > 0; i++) {
        const a = ring[i], b = ring[(i + 1) % 10], k = Math.min(1, left / lens[i]);
        const x = lerp(a[0], b[0], k), y = lerp(a[1], b[1], k);
        g.lineTo(x, y);
        tip = [x, y, Math.atan2(b[1] - a[1], b[0] - a[0])];
        left -= lens[i];
      }
      g.stroke();
      if (t < 13.6) scissors(tip[0], tip[1], tip[2], 0.08 + 0.17 * Math.abs(Math.sin(t * 19)));
      return;
    }
    // the hole, then the star goes to its card
    const slide = span(t, 13.6, 14.15);
    const cw = CARD_W * F, ch = CARD_H * F;
    const cx = lerp(W + 40, W - cw - 24, slide), cy = (H - ch) / 2;
    const hole = new Path2D();
    trace(hole, ring);
    g.save();
    g.clip(hole);
    g.drawImage(felt, 0, 0, W, H);
    g.strokeStyle = 'rgba(20,14,6,0.4)';
    g.lineWidth = 6;
    g.stroke(hole);
    g.restore();
    shadowed(g, 16, () => g.drawImage(empty, cx, cy, cw, ch));
    const go = span(t, 13.75, 14.35);
    const from = onF(starAt), to: Pt = [cx + STAR_ON_CARD[0] * F, cy + STAR_ON_CARD[1] * F];
    const x = lerp(from[0], to[0], go), y = lerp(from[1], to[1], go), high = Math.sin(go * Math.PI) * 40 + up * (1 - go) * 14;
    g.save();
    g.translate(x, y - high * 0.4);
    g.rotate(0.09 * go);
    g.scale(1 + high * 0.0015, 1 + high * 0.0015);
    g.translate(-from[0], -from[1]);
    g.fillStyle = `rgb(${s.ground})`;
    shadowed(g, high + 3, () => g.fill(hole));
    g.clip(hole);
    g.drawImage(flat, 0, 0, W, H);
    g.restore();
    if (go >= 1) shadowed(g, 10, () => g.drawImage(newCard, cx, cy, cw, ch));
  }

  function closeScene(t: number): void {
    const s = sheet!;
    g.drawImage(felt, 0, 0, W, H);
    // the whole card, then down to the red fleck
    const k0 = 1040 / CARD_W;
    const u = span(t, 14.95, 16.0);
    const END = 23;
    const k = k0 * Math.pow(END / k0, u);
    // the red fleck's place on the card (the star sits turned by 0.09)
    const dx = redAt[0] - starAt[0], dy = redAt[1] - starAt[1];
    const fx = STAR_ON_CARD[0] + dx * Math.cos(0.09) - dy * Math.sin(0.09), fy = STAR_ON_CARD[1] + dx * Math.sin(0.09) + dy * Math.cos(0.09);
    const px = lerp(CARD_W / 2, fx, ease(u)), py = lerp(CARD_H / 2, fy, ease(u));
    const x = W / 2 - px * k, y = H / 2 - py * k;
    shadowed(g, 14, () => g.drawImage(close, x, y, CARD_W * k, CARD_H * k));
    void s;
  }

  // ---------------- the film ----------------
  const stills = q.get('frames')?.split(',').map(Number) ?? [0.3, 1.2, 2.3, 3.3, 4.5, 5.8, 7.0, 8.4, 9.1, 9.9, 10.3, 11.4, 12.9, 13.9, 14.7, 16.4];
  const draft = q.has('draft');
  const chunks: Chunk[] = [];
  const encoder = new VideoEncoder({
    output: (c) => {
      const data = new Uint8Array(c.byteLength);
      c.copyTo(data);
      chunks.push({ data, timeMs: c.timestamp / 1000, key: c.type === 'key' });
    },
    error: (e) => console.error(e.message),
  });
  encoder.configure({ codec: 'vp09.00.31.08', width: W, height: H, bitrate: 3_700_000, framerate: FPS });
  const total = Math.round(SECONDS * FPS);
  let photographed = false;
  const next = [...stills];
  for (let n = 0; n < total; n++) {
    const t = n / FPS;
    g.save();
    if (t < 10) {
      // the camera leans in over the tub
      const u = span(t, 2.6, 3.8);
      const zoom = 1 + u * 0.36 - span(t, 7.3, 8.0) * 0.14;
      const fx = lerp(W / 2, TX + TW / 2, u), fy = lerp(H / 2, TY + TH / 2, u);
      g.translate(lerp(W / 2, W / 2, u), H / 2);
      g.scale(zoom, zoom);
      g.translate(-fx, -fy);
      tableScene(t);
    } else {
      if (!photographed) {
        if (!sheet) pullSheet();
        await photographs();
        photographed = true;
        console.log('mill: photographs done');
      }
      if (t < 14.45) feltScene(t);
      else closeScene(t);
    }
    g.restore();
    if (next.length && t >= next[0]) window.__mill[`f_${next.shift()!.toFixed(1).padStart(4, '0')}`] = out.toDataURL('image/png');
    if (!draft) {
      const frame = new VideoFrame(out, { timestamp: Math.round((n * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      encoder.encode(frame, { keyFrame: n % (FPS * 3) === 0 });
      frame.close();
      while (encoder.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 5));
    } else if (n % 8 === 0) await new Promise((r) => setTimeout(r, 0));
    if (n % 48 === 0) console.log(`mill: frame ${n}/${total}, ${tub.flakes.length} flakes, ${tub.fibres.length} fibres, area ${Math.round(tub.flakes.reduce((a, f) => a + area(f.ring), 0))}`);
  }
  if (!draft) {
    await encoder.flush();
    const bytes = writeWebm(chunks, { width: W, height: H, codec: 'V_VP9', durationMs: (total * 1000) / FPS });
    const url = await new Promise<string>((res) => {
      const r = new FileReader();
      r.onload = () => res(r.result as string);
      r.readAsDataURL(new Blob([bytes as BlobPart], { type: 'video/webm' }));
    });
    window.__mill['paper-mill'] = url;
    console.log(`mill: film ${bytes.length} bytes`);
  }
  encoder.close();
}
