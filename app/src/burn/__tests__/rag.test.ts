/** A burnt hole is uneven, never twice the same, and has one outline in every view. */
import { describe, expect, it } from 'vitest';
import { bakeCardBurn } from '../../build/burnPiece';
import { decodeBurn, emptyGrid, encodeBurn, hasHoles, mirrorBurn, normalizeBurn, type BurnGrid, type BurnMap } from '../../model/burn';
import { createProject } from '../../model/factory';
import type { Project } from '../../model/types';
import { mat3Identity } from '../../render/glkit';
import { charredBy } from '../../three/scene3d/build';
import { buildGrid, burnResult, scorchAt, writeBurn, type Shapes } from '../grid';
import { HOLE_F, MAT } from '../sim';
import { blackMm, CURL_MM, curlMm, rimScorch } from '../look';
import { dropCrumbs, RAG_MM, RAG_N, ragAt } from '../rag';

const bare: Shapes = { built: () => undefined, matrix: () => mat3Identity() };
/** A match held to a card at a spot, mm, for so many seconds. */
function burn(p: Project, x: number, y: number, held = 2): Project {
  const g = buildGrid(p, bare), s = g.sim, dt = 1 / 60;
  for (let t = 0; t < 8; t += dt) {
    const on = t < held;
    if (on) s.permit(x, y, 9);
    s.stepHeld(dt, on ? [{ x, y, power: 4, radius: 3.6 }] : [], on ? 0 : 3.2);
    if (!on && !s.burning) break;
  }
  s.crumble();
  writeBurn(p, burnResult(g, bare));
  return p;
}
const card = (id: string): Project => ({ ...createProject(), id });
const mmOf = (p: Project): number => p.canvas.dpi / 25.4;
/** Is it gone at a spot, mm, by the map? */
const goneAt = (p: Project, x: number, y: number): boolean => { const g = decodeBurn(p.burn!), k = mmOf(p); return g.gone[Math.floor((y * k - g.y0) / g.cell) * g.w + Math.floor((x * k - g.x0) / g.cell)] > 127; };

describe('how uneven fire is', () => {
  it('is one tile of noise that repeats without a seam and is the same every time', () => {
    const a = [0, 0, 0, 0], b = [0, 0, 0, 0], size = RAG_N * RAG_MM;
    for (const [x, y] of [[3.3, 7.7], [0.01, 64], [127.95, 12.2]]) {
      ragAt(x, y, a);
      ragAt(x + size, y - size, b);
      a.forEach((v, i) => expect(b[i]).toBeCloseTo(v, 5));
    }
    // (no jump where it begins again)
    ragAt(-0.01, 40, a);
    ragAt(0.01, 40, b);
    a.forEach((v, i) => expect(Math.abs(b[i] - v)).toBeLessThan(0.05));
  });

  it('chars a thread on one side and a band on the other, and the rim comes up more than it goes down', () => {
    expect(blackMm(0, 0)).toBeLessThan(0.1);
    expect(blackMm(1, 1)).toBeGreaterThan(2);
    for (const wide of [0, 0.5, 1]) {
      expect(rimScorch(0, 0, wide, 0.5)).toBeGreaterThan(0.95);
      let last = 1;
      for (let d = 0; d < 8; d += 0.1) { const v = rimScorch(0, d, wide, 0.5); expect(v).toBeLessThanOrEqual(last); last = v; }
      expect(last).toBe(0);
    }
    expect(curlMm(0, 1, 1)).toBeCloseTo(2.8, 5);
    expect(curlMm(CURL_MM, 1, 1)).toBe(0);
    let most = 0, least = 0, sum = 0;
    const r = [0, 0, 0, 0];
    for (let y = 0; y < 128; y += 2) for (let x = 0; x < 128; x += 2) { ragAt(x, y, r); most = Math.max(most, r[3]); least = Math.min(least, r[3]); sum += r[3]; }
    expect(most).toBe(1);
    expect(least).toBe(-0.5);
    expect(sum).toBeGreaterThan(0);
  });

  it('leaves no crumbs: small holes beside the real one are closed, bits hanging in it fall out', () => {
    const w = 20, g = new Uint8Array(w * w);
    for (let y = 5; y < 15; y++) for (let x = 5; x < 15; x++) g[y * w + x] = 255;
    g[10 * w + 10] = 0;
    g[2 * w + 2] = 255;
    g[0] = 255;
    dropCrumbs(g, w, w, 9);
    expect([g[10 * w + 10], g[2 * w + 2], g[0]]).toEqual([255, 0, 255]);
  });
});

describe('a hole burnt with the match', () => {
  it('is another one on another card at the same spot, the same one on the same card, and is about as large', () => {
    const area = (p: Project): number => { const g = decodeBurn(p.burn!); return g.gone.reduce((n, v) => n + (v > 127 ? 1 : 0), 0) * (g.cell / mmOf(p)) ** 2; };
    const [one, again, other] = [burn(card('one'), 50, 60), burn(card('one'), 50, 60), burn(card('other'), 50, 60)];
    expect(again.burn).toEqual(one.burn);
    expect(other.burn!.data).not.toBe(one.burn!.data);
    for (const p of [one, other]) { expect(area(p)).toBeGreaterThan(50); expect(area(p)).toBeLessThan(170); }
  });

  it('has one outline: Standard, the 3D paper and the photo draw the same teeth, and so does the page behind it', () => {
    const p = burn(card('views'), 50, 60), mm = mmOf(p), W = p.canvas.widthPx / mm, H = p.canvas.heightPx / mm, k = 6, w = Math.round(W * k), h = Math.round(H * k);
    const { mul } = bakeCardBurn(p.burn!, w, h, k / mm, k, false), fire = charredBy(p, W, H).charred!, back = charredBy({ ...p, burn: mirrorBurn(p.burn!, p.canvas.widthPx, 'x') }, W, H).charred!;
    let near = 0;
    for (let j = 45 * k; j < 75 * k; j++) for (let i = 35 * k; i < 65 * k; i++) {
      const x = (i + 0.5) / k, y = (j + 0.5) / k, d = fire(x, -y);
      if (Math.abs(d) < 3) expect(Math.abs(back(W - x, -y) - d)).toBeLessThan(0.3);
      if (Math.abs(d) < 0.25 || Math.abs(d) > 1) continue;
      near++;
      expect(mul[4 * (j * w + i) + 3] > 127, `${x} ${y}: ${d}`).toBe(d < 0);
    }
    expect(near).toBeGreaterThan(800);
  });

  it('keeps its edge when the file is opened again, and when the match comes back somewhere else', () => {
    const p = burn(card('later'), 40, 50), was = p.burn!, read = normalizeBurn(JSON.parse(JSON.stringify(was)))!;
    expect(read).toEqual(was);
    expect(hasHoles(read)).toBe(true);
    const before = { ...p }, after = burn({ ...p, burn: read }, 75, 110);
    let edge = 0;
    for (let y = 30; y < 70; y += 0.2) for (let x = 20; x < 60; x += 0.2) { const g = goneAt(before, x, y); if (g !== goneAt(before, x + 0.4, y)) edge++; expect(goneAt(after, x, y), `${x} ${y}`).toBe(g); }
    expect(edge).toBeGreaterThan(50);
    expect(goneAt(after, 75, 110)).toBe(true);
  });

  it('through a glued piece: the card that shows in the hole of the piece is brown, not white, and stays clean under the piece', () => {
    for (const id of ['glued', 'glued-2', 'glued-3']) {
      const g = buildGrid(card(id), bare), s = g.sim, x = 50, y = 60, dt = 1 / 60;
      s.mat[1].fill(MAT.paper);
      for (let t = 0; t < 8; t += dt) {
        const on = t < 2;
        if (on) s.permit(x, y, 9);
        s.stepHeld(dt, on ? [{ x, y, power: 4, radius: 3.6 }] : [], on ? 0 : 3.2);
        if (!on && !s.burning) break;
      }
      s.crumble();
      let shown = 0, clean = 0;
      for (let i = 0; i < s.w * s.h; i++) {
        const far = Math.hypot(((i % s.w) + 0.5) * g.cellMm - x, (Math.floor(i / s.w) + 0.5) * g.cellMm - y);
        // (`expect` only where it would fail)
        if (s.f[1][i] < HOLE_F && s.f[0][i] >= HOLE_F) { shown++; if (!(scorchAt(g, 0, i) > 0.35)) expect(scorchAt(g, 0, i), `${id} ${far.toFixed(1)} mm out`).toBeGreaterThan(0.35); }
        if (far > 20) { clean++; if (!(scorchAt(g, 0, i) < 0.05)) expect(scorchAt(g, 0, i)).toBeLessThan(0.05); }
      }
      expect(shown).toBeGreaterThan(20);
      expect(clean).toBeGreaterThan(1000);
    }
  });

  it('the marks alone: no hole in them, and round where it was the same black and brown', () => {
    const p = burn(card('marks'), 50, 60), mm = mmOf(p), k = 6, w = Math.round((p.canvas.widthPx / mm) * k), h = Math.round((p.canvas.heightPx / mm) * k), alone = { ...p.burn!, filled: true as const };
    expect(hasHoles(alone)).toBe(false);
    const { mul } = bakeCardBurn(alone, w, h, k / mm, k, false), whole = bakeCardBurn(p.burn!, w, h, k / mm, k, false).mul;
    let hole = 0, rim = 0;
    for (let q = 0; q < mul.length; q += 4) {
      // (`expect` is called only where it would fail: a picture has a million places)
      if (mul[q + 3] !== 0) expect(mul[q + 3]).toBe(0);
      if (whole[q + 3] > 200) { hole++; if (!(mul[q] < 75)) expect(mul[q]).toBeLessThan(75); }
      else if (whole[q + 3] === 0 && whole[q] < 60) { rim++; if (!(mul[q] < 125)) expect(mul[q]).toBeLessThan(125); }
    }
    expect(hole).toBeGreaterThan(1000);
    expect(rim).toBeGreaterThan(300);
  });
});

describe('a hole saved by 1.0.0', () => {
  const plain = (): BurnMap => {
    const g = emptyGrid(-6, -6, 6, 120, 160);
    for (let j = 0; j < 160; j++) for (let i = 0; i < 120; i++) g.gone[j * 120 + i] = Math.abs(i - 40) < 14 && Math.abs(j - 50) < 6 ? 255 : 0;
    const { edge: _, ...old } = encodeBurn(g);
    return old;
  };
  const area = (g: BurnGrid): number => g.gone.reduce((n, v) => n + (v > 127 ? 1 : 0), 0) * g.cell ** 2;
  it('is read with a ragged edge and as large as it was, and the file keeps what was in it', () => {
    const m = plain(), g = decodeBurn(m), rows = new Set<number>();
    expect(normalizeBurn(JSON.parse(JSON.stringify(m)))).toEqual(m);
    for (let i = 0; i < g.w; i++) { let j = 0; while (j < g.h && g.gone[j * g.w + i] < 128) j++; if (j < g.h) rows.add(j); }
    expect(rows.size, 'the straight side is straight no more').toBeGreaterThan(3);
    expect(area(g) / (27 * 11 * 36)).toBeGreaterThan(0.9);
    expect(area(g) / (27 * 11 * 36)).toBeLessThan(1.1);
  });
  it('is the same hole on the other face of its leaf', () => {
    const g = decodeBurn(plain()), turned = (axis: 'x' | 'y'): BurnGrid => {
      const from = emptyGrid(-6, -6, 6, 120, 160), was = atob(plain().data);
      const all: number[] = [];
      for (let i = 0; i < was.length; i += 2) for (let n = was.charCodeAt(i); n > 0; n--) all.push(was.charCodeAt(i + 1));
      for (let j = 0; j < 160; j++) for (let i = 0; i < 120; i++) from.gone[(axis === 'y' ? 159 - j : j) * 120 + (axis === 'x' ? 119 - i : i)] = all[120 * 160 + j * 120 + i];
      const { edge: _, ...old } = encodeBurn(from);
      return decodeBurn(old);
    };
    for (const axis of ['x', 'y'] as const) {
      const t = turned(axis);
      let off = 0;
      for (let j = 0; j < g.h; j++) for (let i = 0; i < g.w; i++) if (Math.abs(g.gone[j * g.w + i] - t.gone[(axis === 'y' ? g.h - 1 - j : j) * g.w + (axis === 'x' ? g.w - 1 - i : i)]) > 1) off++;
      expect(off, axis).toBe(0);
    }
  });
  it('a map made now is read as it is', () => {
    const g = emptyGrid(0, 0, 6, 30, 30);
    g.gone.fill(255, 300, 420);
    expect(decodeBurn(normalizeBurn(JSON.parse(JSON.stringify(encodeBurn(g))))!).gone).toEqual(g.gone);
  });
});
