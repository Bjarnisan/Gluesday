import { describe, expect, it } from 'vitest';
import { createProject, createShapeLayer, createTapeLayer } from '../../model/factory';
import { allGone, decodeBurn, emptyGrid, encodeBurn, hasHoles, mirrorBurn, normalizeBurn, sampleBurn } from '../../model/burn';
import { normalizeProject, docForWrite } from '../../project/zip';
import { getPaperType } from '../../model/papers';
import { mat3Identity } from '../../render/glkit';
import { bakeCardBurn, dropPinholes } from '../../build/burnPiece';
import { MAT, MOST, Sim } from '../sim';
import { buildGrid, burnResult, cardGone, materialOf, writeBurn, type Shapes } from '../grid';
import { singeEdges } from '../edges';
import { seenThrough } from '../underPage';
import { handOf, follow, shake } from '../hand';

/** No builder in node: the card and its tape need no built pieces. */
const bare: Shapes = { built: () => undefined, matrix: () => mat3Identity() };

function hold(sim: Sim, x: number, y: number, seconds: number, wind = 0): void {
  for (let t = 0; t < seconds; t += 0.01) sim.step(0.01, wind ? [] : [{ x, y, power: 4, radius: 3.6 }], wind);
}

function sheet(mat: number): Sim {
  const sim = new Sim(60, 60, 0.5);
  sim.mat[0].fill(mat);
  sim.permit(0, 0, Infinity);
  return sim;
}

const holes = (sim: Sim) => sim.f[0].reduce((n, f) => n + (f <= 0 ? 1 : 0), 0);

describe('the burn map', () => {
  it('survives encoding and mirrors', () => {
    const g = emptyGrid(0, 0, 10, 8, 4);
    g.scorch[0] = 200;
    g.gone[1] = 255;
    const m = encodeBurn(g);
    const back = decodeBurn(JSON.parse(JSON.stringify(m)));
    expect([...back.scorch]).toEqual([...g.scorch]);
    expect([...back.gone]).toEqual([...g.gone]);
    expect(hasHoles(m)).toBe(true);
    const flipped = decodeBurn(mirrorBurn(m, 80, 'x'));
    expect(sampleBurn(flipped, flipped.gone, 65, 5)).toBeGreaterThan(0.9);
    expect(hasHoles(undefined)).toBe(false);
    expect(decodeBurn(allGone(100, 200)).gone.every((v) => v === 255)).toBe(true);
  });

  it('is saved with the card', () => {
    const p = createProject();
    const l = createShapeLayer(p, 'star');
    const g = emptyGrid(0, 0, 4, 4, 4);
    g.gone.fill(255);
    l.burn = encodeBurn(g);
    p.layers = [l];
    p.burn = encodeBurn(g);
    const back = normalizeProject(JSON.parse(JSON.stringify(docForWrite(p))), []);
    expect(back.burn).toEqual(p.burn);
    expect(back.layers[0].burn).toEqual(l.burn);
  });

  it('a map that does not decode, or does not fill its grid, is not read from the file', () => {
    const p = createProject();
    p.layers = [createShapeLayer(p, 'star')];
    const doc = JSON.parse(JSON.stringify(docForWrite(p)));
    const whole = encodeBurn(emptyGrid(0, 0, 10, 4, 4));
    const pairs = (...b: number[]): string => btoa(String.fromCharCode(...b));
    for (const data of ['!!', 'not base64 at all', pairs(16, 0), pairs(48, 0, 1, 0), pairs(48, 0, 9)]) {
      const bad = { ...whole, data };
      expect(normalizeBurn(bad)).toBeUndefined();
      doc.burn = bad;
      doc.layers[0].burn = bad;
      const back = normalizeProject(doc, []);
      expect(back.burn).toBeUndefined();
      expect(back.layers[0].burn).toBeUndefined();
    }
    expect(normalizeBurn(whole)).toEqual(whole);
  });
});

describe('each material burns in its own way', () => {
  it('tissue goes at once, card stock slowly, foil never', () => {
    const tissue = sheet(MAT.tissue), card = sheet(MAT.card), foil = sheet(MAT.foil);
    for (const s of [tissue, card, foil]) hold(s, 15, 15, 0.8);
    expect(holes(tissue)).toBeGreaterThan(holes(card) * 2 + 20);
    expect(holes(foil)).toBe(0);
    expect(foil.scorch(0, 30 * 60 + 30)).toBeGreaterThan(0.5);
  });

  it('takes the paper from the app', () => {
    expect(materialOf(getPaperType('tissue'))).toBe(MAT.tissue);
    expect(materialOf(getPaperType('foil'))).toBe(MAT.foil);
    expect(materialOf(getPaperType('cardstock'))).toBe(MAT.card);
    expect(materialOf(getPaperType('construction'))).toBe(MAT.construction);
  });

  it('goes out when blown', () => {
    const s = sheet(MAT.paper);
    hold(s, 15, 15, 1);
    hold(s, 15, 15, 0.5, 3.2);
    const after = holes(s);
    hold(s, 15, 15, 2, 3.2);
    expect(holes(s)).toBe(after);
    expect(s.burning).toBe(false);
  });
});

describe('the hand', () => {
  it('differs by skill in steadiness and in stopping, never by chance', () => {
    const child = handOf(0), god = handOf(1);
    expect(god).toMatchObject({ tremor: 0, lag: 0, holds: 0, linger: 0 });
    expect(follow(god, { x: 0, y: 0 }, { x: 10, y: 4 }, 0.016)).toEqual({ x: 10, y: 4 });
    expect(shake(god, 3.21)).toEqual({ x: 0, y: 0 });
    for (const key of ['tremor', 'lag', 'holds', 'spread', 'linger'] as const) expect(child[key]).toBeGreaterThan(handOf(0.75)[key]);
    expect(shake(child, 3.21)).toEqual(shake(child, 3.21));
  });
});

describe('the card after the fire', () => {
  it('nothing burnt changes nothing', () => {
    const p = createProject();
    expect(burnResult(buildGrid(p, bare), bare)).toEqual({ layers: [] });
  });

  it('keeps a hole, and a second burn adds to the first', () => {
    const p = createProject();
    const g = buildGrid(p, bare);
    g.sim.permit(0, 0, Infinity);
    hold(g.sim, 30, 30, 3);
    writeBurn(p, burnResult(g, bare));
    expect(hasHoles(p.burn)).toBe(true);
    const gone = cardGone(buildGrid(p, bare).sim);
    expect(gone).toBeGreaterThan(0);
    const again = buildGrid(p, bare);
    again.sim.permit(0, 0, Infinity);
    hold(again.sim, 80, 80, 3);
    writeBurn(p, burnResult(again, bare));
    expect(cardGone(buildGrid(p, bare).sim)).toBeGreaterThan(gone * 1.5);
  });

  it('shrinks and darkens tape', () => {
    const p = createProject();
    const tape = createTapeLayer(p, p.canvas.widthPx / 2, p.canvas.heightPx / 2);
    p.layers = [tape];
    const shapes: Shapes = { built: () => undefined, matrix: (l) => Object.assign(mat3Identity(), { 6: l.transform.x, 7: l.transform.y }) };
    const g = buildGrid(p, shapes);
    g.sim.permit(0, 0, Infinity);
    const mm = 25.4 / p.canvas.dpi;
    hold(g.sim, (p.canvas.widthPx / 2) * mm, (p.canvas.heightPx / 2) * mm, 2);
    const [change] = burnResult(g, shapes).layers;
    expect(change.tape!.lengthMm).toBeLessThan(tape.lengthMm);
    expect(change.tape!.color).not.toBe(tape.color);
  });

  it('opens to the other face mirrored', () => {
    const p = createProject();
    p.opening = { v: 1, fold: 'side', open: 'front', parked: {} };
    const g = buildGrid(p, bare);
    g.sim.permit(0, 0, Infinity);
    hold(g.sim, 20, 30, 3);
    const r = burnResult(g, bare);
    expect(r.back?.page).toBe('inside-left');
    const m = decodeBurn(r.back!.burn);
    const k = p.canvas.dpi / 25.4;
    expect(sampleBurn(m, m.gone, p.canvas.widthPx - 20 * k, 30 * k)).toBeGreaterThan(0.5);
  });

  it('a card that lifts open: the other face of the front is the inside top, mirrored top to bottom (as printed, and in 3D)', () => {
    for (const [open, behind] of [['front', 'inside-left'], ['back', 'inside-right'], ['inside-left', 'front'], ['inside-right', 'back']] as const) {
      const p = createProject();
      p.opening = { v: 1, fold: 'top', open, parked: {} };
      const g = buildGrid(p, bare);
      g.sim.permit(0, 0, Infinity);
      hold(g.sim, 20, 30, 3);
      const r = burnResult(g, bare);
      expect(r.back?.page, open).toBe(behind);
      const m = decodeBurn(r.back!.burn);
      const k = p.canvas.dpi / 25.4;
      expect(sampleBurn(m, m.gone, 20 * k, p.canvas.heightPx - 30 * k), open).toBeGreaterThan(0.5);
    }
  });

  it('through a hole in the front or the back one sees the inside page facing it when shut, for both folds', () => {
    for (const fold of ['side', 'top'] as const) {
      const p = createProject();
      p.opening = { v: 1, fold, open: 'front', parked: {} };
      expect(seenThrough(p), fold).toBe('inside-right');
      expect(seenThrough({ ...p, opening: { ...p.opening, open: 'back' } }), fold).toBe('inside-left');
      expect(seenThrough({ ...p, opening: { ...p.opening, open: 'inside-left' } }), fold).toBe(null);
    }
  });
});

describe('burning the edges', () => {
  const bitten = (skill: number): number[] => {
    const p = createProject();
    const g = buildGrid(p, bare);
    singeEdges(g, skill, 3);
    const { w, h } = g.sim;
    // how far in from the left edge the paper is gone, along the middle of that edge
    const depth: number[] = [];
    for (let j = Math.floor(h * 0.15); j < h * 0.85; j++) {
      let i = 0;
      while (i < w && g.sim.f[0][j * w + i] <= 0) i++;
      depth.push(i * g.cellMm);
    }
    return depth;
  };
  const range = (d: number[]) => Math.max(...d) - Math.min(...d);

  it('a master singes evenly, a small child leaves bites', () => {
    expect(range(bitten(1))).toBeLessThan(1);
    expect(range(bitten(0))).toBeGreaterThan(3);
  });
});

describe('the card can never be lost', () => {
  /** A match held a second and a half on spot after spot of a small card, on and on. */
  const sweep = (s: Sim, seconds: number): boolean => {
    let spent = false;
    for (let n = 0; n * 1.5 < seconds; n++) spent = s.stepHeld(1.5, [{ x: 4 + 8 * (n % 5), y: 4 + 8 * (Math.floor(n / 5) % 5), power: 4, radius: 3.6 }], 0);
    return spent;
  };

  it('the fire goes out by itself at 42 % gone and no further match brings it back', () => {
    const s = new Sim(80, 80, 0.5);
    s.mat[0].fill(MAT.card);
    s.permit(0, 0, Infinity);
    expect(sweep(s, 120)).toBe(true);
    expect(s.cardGone()).toBeGreaterThanOrEqual(MOST);
    expect(s.cardGone()).toBeLessThan(MOST + 0.04);
    const gone = s.cardGone();
    sweep(s, 20);
    expect(s.cardGone()).toBe(gone);
    expect(s.burning).toBe(false);
  });

  it('drops what hangs on nothing: charred slivers, and scraps cut loose all round', () => {
    const s = new Sim(80, 80, 0.5);
    s.mat[0].fill(MAT.card);
    const burn = (x0: number, y0: number, x1: number, y1: number) => {
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) s.f[0][y * 80 + x] = 0;
    };
    const at = (x: number, y: number) => s.f[0][y * 80 + x];
    const char = (x0: number, y0: number, x1: number, y1: number) => {
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) s.c[0][y * 80 + x] = 1;
    };
    expect(s.crumble()).toBe(0);
    // a ring burnt out round a scrap, and a slot with a charred thread across it that is still joined at both ends
    burn(10, 10, 24, 12);
    burn(10, 22, 24, 24);
    burn(10, 10, 12, 24);
    burn(22, 10, 24, 24);
    burn(40, 40, 60, 60);
    for (let x = 40; x < 60; x++) s.f[0][50 * 80 + x] = s.f[0][51 * 80 + x] = 1;
    char(40, 50, 60, 52);
    // a thin strip the fire never touched stays, however thin
    burn(10, 60, 30, 70);
    for (let x = 10; x < 30; x++) s.f[0][65 * 80 + x] = 1;
    expect(s.crumble()).toBeGreaterThan(0);
    expect(at(16, 16)).toBe(0);
    expect(at(50, 50)).toBe(0);
    expect(at(20, 65)).toBe(1);
    expect(at(2, 2)).toBe(1);
    expect(s.crumble()).toBe(0);
  });

  it('keeps a loose scrap that a glued piece still holds, and half a card is no scrap', () => {
    const s = new Sim(80, 80, 0.5);
    s.mat[0].fill(MAT.card);
    for (let y = 0; y < 80; y++) for (let x = 30; x < 33; x++) s.f[0][y * 80 + x] = 0;
    expect(s.crumble()).toBe(0);
    expect(s.f[0][10 * 80 + 5]).toBe(1);
    // a piece glued across the gap
    for (let y = 0; y < 80; y++) for (let x = 26; x < 36; x++) s.mat[1][y * 80 + x] = MAT.paper;
    for (let y = 0; y < 80; y++) for (let x = 6; x < 9; x++) s.f[0][y * 80 + x] = 0;
    for (let y = 0; y < 80; y++) for (let x = 9; x < 12; x++) s.mat[1][y * 80 + x] = MAT.paper;
    s.crumble();
    expect(s.f[0][10 * 80 + 2]).toBe(0);
    expect(s.f[0][10 * 80 + 20]).toBe(1);
  });

  it('remembers and takes back what the fire did', () => {
    const s = new Sim(80, 80, 0.5);
    s.mat[0].fill(MAT.card);
    s.permit(0, 0, Infinity);
    const before = s.snapshot();
    sweep(s, 10);
    expect(s.cardGone()).toBeGreaterThan(0);
    s.restore(before);
    expect(s.cardGone()).toBe(0);
    expect(s.scorch(0, 40 * 80 + 40)).toBe(0);
  });

  it('burning the edges again and again leaves most of the card', () => {
    for (const skill of [0, 0.5, 1]) {
      const p = createProject();
      for (let n = 0; n < 6; n++) {
        const g = buildGrid(p, bare);
        singeEdges(g, skill, 3);
        writeBurn(p, burnResult(g, bare));
      }
      expect(cardGone(buildGrid(p, bare).sim)).toBeLessThan(MOST);
    }
  });
});

describe('the measure and the picture', () => {
  it('counts what is drawn as a hole, and stops there', () => {
    const p = createProject();
    const g = buildGrid(p, bare);
    g.sim.permit(0, 0, Infinity);
    const W = g.sim.w * g.cellMm, H = g.sim.h * g.cellMm;
    // back and forth over the whole card in rows, as a hand that never stops would
    let spent = false;
    for (let t = 0; t < 400 && !spent; t += 0.2) {
      const row = Math.floor(t / 6), x = 8 + ((t % 6) / 6) * (W - 16);
      spent = g.sim.stepHeld(0.2, [{ x, y: 8 + ((row * 13) % (H - 16)), power: 4, radius: 3.6 }], 0);
    }
    expect(spent).toBe(true);
    const counted = g.sim.cardGone();
    writeBurn(p, burnResult(g, bare));
    const k = 2; // px per mm
    const w = Math.round((p.canvas.widthPx / p.canvas.dpi) * 25.4 * k), h = Math.round((p.canvas.heightPx / p.canvas.dpi) * 25.4 * k);
    const { mul } = bakeCardBurn(p.burn!, w, h, w / p.canvas.widthPx, k, false);
    let drawn = 0;
    for (let i = 0; i < w * h; i++) if (mul[4 * i + 3] > 127) drawn++;
    expect(Math.abs(drawn / (w * h) - counted)).toBeLessThan(0.04);
    expect(drawn / (w * h)).toBeLessThan(MOST + 0.04);
    // read back from the card, the measure is the same
    expect(Math.abs(cardGone(buildGrid(p, bare).sim) - counted)).toBeLessThan(0.03);
  }, 60000);
});

describe('the picture of a hole', () => {
  it('drops crumbs and keeps real holes', () => {
    const cov = new Float32Array(100 * 100);
    cov[50 * 100 + 50] = 1;
    for (let y = 10; y < 30; y++) cov.fill(1, y * 100 + 10, y * 100 + 30);
    expect(dropPinholes(cov, 100, 100, 9)).toBe(true);
    expect(cov[50 * 100 + 50]).toBe(0);
    expect(cov[20 * 100 + 20]).toBe(1);
  });

  it('leaves unburnt card white and no dots on it', () => {
    const p = createProject();
    const g = buildGrid(p, bare);
    singeEdges(g, 1, 3);
    const map = burnResult(g, bare).card!;
    const k = 0.4;
    const w = Math.round(p.canvas.widthPx * k), h = Math.round(p.canvas.heightPx * k);
    const { mul } = bakeCardBurn(map, w, h, k, (p.canvas.dpi / 25.4) * k, false);
    const inset = Math.round(12 * (p.canvas.dpi / 25.4) * k);
    let dirty = 0;
    for (let y = inset; y < h - inset; y++) for (let x = inset; x < w - inset; x++) if (mul[4 * (y * w + x)] < 240) dirty++;
    expect(dirty).toBe(0);
  });
});
