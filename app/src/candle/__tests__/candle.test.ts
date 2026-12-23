/** The candle behind the card: what the project keeps, what it lets through, how the flame behaves, what the renderer is told. */
import { describe, expect, it } from 'vitest';
import { exportProject, defaultOptions } from '../../export/choices';
import { Engine } from '../../engine/Engine';
import { workingView } from '../../engine/workingView';
import { candleLit, isBehind, isWindow, needsCandle, normalizeCandle, sanitizeCandleFields } from '../../model/candle';
import { createProject, createShapeLayer, createTapeLayer } from '../../model/factory';
import { PAPER_TYPES } from '../../model/papers';
import { throughLight } from '../../model/transmission';
import type { Layer, Project, ShapeLayer } from '../../model/types';
import { normalizeProject } from '../../project/zip';
import { peelsOfEdit } from '../../state/peel';
import { useStore } from '../../state/store';
import { paperPbr } from '../../three/material/params';
import { FLAME_REST_MS, LOOP_S, flameAt, flameMoves, STEADY } from '../flame';
import { candlePieceItems, cardIsThick, makeCardThin, setBehind, setCandle, setWindow, thinnerHelps } from '../../ui/candle/ops';
import { circleRing, lookFor, starRing } from '../../cut/__tests__/fixtures';
import { bounds, pointInRings } from '../../geometry';
import { nightExposure } from '../pass';
import { TISSUE_MAX_MM, tissueRings } from '../tissue';
import { piecesOf } from '../../alive/plan';
import { filmScript } from '../../film/plan';
import { sheetTransmittance } from '../../model/papers';
import { candleOut, cardThrough } from '../../model/candle';

const st = () => useStore.getState();
const card = (...layers: Layer[]): Project => ({ ...createProject(), layers });
const shape = (p = createProject()) => createShapeLayer(p, 'star', '#e0b030');

describe('what the project keeps', () => {
  it('a card without a candle has none of the keys, also after a round through the file reader', () => {
    const p = card(shape());
    expect(needsCandle(p)).toBe(false);
    const back = normalizeProject(JSON.parse(JSON.stringify(p)));
    expect('candle' in back).toBe(false);
    expect('window' in back.layers[0] || 'behind' in back.layers[0]).toBe(false);
  });

  it('candle, windows and secrets survive saving; the print mark and nonsense do not', () => {
    const w = { ...shape(), window: { v: 1 as const, tissue: '#e2574c' } };
    const b = { ...shape(), behind: true as const };
    const p: Project = { ...card(w, b), candle: { v: 1, on: true, light: 0.8, print: true } };
    const back = normalizeProject(JSON.parse(JSON.stringify(p)));
    expect(back.candle).toEqual({ v: 1, on: true, light: 0.8 });
    expect(isWindow(back.layers[0]) && back.layers[0].window.tissue).toBe('#e2574c');
    expect(isBehind(back.layers[1])).toBe(true);
    expect(normalizeCandle({ v: 1, on: 'yes', light: 9 })).toEqual({ v: 1, on: false, light: 1 });
    expect(normalizeCandle([1])).toBeUndefined();
    const tape = { ...createTapeLayer(p, 0, 0, 0), behind: true as const } as Layer;
    sanitizeCandleFields(tape);
    expect('behind' in tape).toBe(false); // (tape cannot be glued behind)
    const odd = { ...shape(), window: { v: 1, tissue: 'javascript:' } } as unknown as Layer;
    sanitizeCandleFields(odd);
    expect(isWindow(odd) && odd.window.tissue).toBe(null);
  });
});

describe('light through paper', () => {
  it('is the number the 3D paper uses, for every paper', () => {
    for (const t of PAPER_TYPES) {
      const own = throughLight(t);
      const pbr = paperPbr(t);
      if (own.T >= 0.03) expect(pbr.transmittance).toBeCloseTo(own.T, 9);
      expect(pbr.dyePower).toBe(own.dyePower);
      expect(pbr.transmissionCv).toBeCloseTo(own.cv, 9);
    }
  });
  it('thin paper glows, thick card does not, and twice the sheet lets less through', () => {
    const T = (id: string, mm?: number) => throughLight(PAPER_TYPES.find((p) => p.id === id)!, mm).T;
    expect(T('tissue')).toBeGreaterThan(T('printer'));
    expect(T('printer')).toBeGreaterThan(3 * T('cardstock'));
    expect(T('cardboard')).toBe(0);
    expect(T('printer', 0.2)).toBeLessThan(T('printer'));
  });
});

describe('a thick card', () => {
  const on = (type: string, color = '#ffffff'): Project => { const p = card(shape()); return { ...p, background: { ...p.background, color, paper: { ...p.background.paper, type, thicknessMm: undefined } } } as Project; };
  it('has one number for what a sheet lets through', () => {
    for (const t of PAPER_TYPES) expect(throughLight(t, 0.2).T).toBe(sheetTransmittance(t, 0.2));
  });
  it('is looked at longer by the camera, thin paper and windows are not', () => {
    expect(nightExposure(cardThrough(on('printer')))).toBeCloseTo(1, 1);
    expect(nightExposure(cardThrough(on('cardstock')))).toBeGreaterThan(2);
    expect(nightExposure(0)).toBeLessThanOrEqual(2.5);
  });
  it('"Use thinner paper" changes the sheet of the card and nothing else, in one step', () => {
    const p = on('cardstock');
    st().setProject(p, { resetHistory: true });
    expect([cardIsThick(p), thinnerHelps(p), thinnerHelps(on('printer')), thinnerHelps(on('cardstock', '#101830'))]).toEqual([true, true, false, false]);
    makeCardThin();
    const q = st().project;
    expect([q.background.paper.type, q.background.color, cardIsThick(q), st().past.length]).toEqual(['printer', p.background.color, false, 1]);
    expect(q.layers).toBe(p.layers);
    st().undo();
    expect(st().project.background).toEqual(p.background);
  });
});

describe('the scrap of tissue behind a window', () => {
  const SKILLS = [0, 0.25, 0.5, 0.75, 1];
  const holes = { circle: circleRing(30, 30, 14), star: starRing(30, 30, 20, 8) };
  it('covers the hole with room to spare and stays within about a centimetre, at every skill', () => {
    // (besides three ordinary seeds, those where the scissors slipped far outwards; roughness 1 is the wildest hand there is)
    const slips: Record<string, number[]> = { circle0: [8, 18, 19], star0: [5, 8, 10, 12, 16, 24] };
    const cases = Object.keys(holes).flatMap((name) => SKILLS.flatMap((skill) => [...[1, 2, 3, ...(slips[name + skill] ?? [])].map((seed) => ({ name, skill, seed, roughness: 0.2 })), ...[1, 2].map((seed) => ({ name, skill, seed, roughness: 1 }))]));
    for (const { name, skill, seed, roughness } of cases) {
      const hole = holes[name as keyof typeof holes], r = tissueRings([hole], lookFor('scissors', skill, { roughness }), skill, seed);
      const what = `${name} ${skill} ${seed} ${roughness}`;
      // 2.5 mm: how far the hand may lay it askew (pass.ts)
      for (const [x, y] of hole) for (const [dx, dy] of [[2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]]) expect(pointInRings(x + dx, y + dy, r), what).toBe(true);
      const a = bounds(r), b = bounds([hole]);
      expect(Math.max(b.minX - a.minX, b.minY - a.minY, a.maxX - b.maxX, a.maxY - b.maxY), what).toBeLessThan(TISSUE_MAX_MM + 1.5);
    }
  });
  it('is the same every time, uneven from a clumsy hand and even from a God-like one', () => {
    const spread = (skill: number) => {
      const r = tissueRings([holes.circle], lookFor('scissors', skill), skill, 5);
      const d = r[0].map(([x, y]) => Math.hypot(x - 30, y - 30));
      return Math.max(...d) - Math.min(...d);
    };
    expect(tissueRings([holes.star], lookFor('scissors', 0), 0, 5)).toEqual(tissueRings([holes.star], lookFor('scissors', 0), 0, 5));
    expect(spread(1)).toBeLessThan(0.4);
    expect(spread(0)).toBeGreaterThan(1.5);
  });
});

it('windows and secrets are no pieces that walk about or arrive in a film', () => {
  const piece = { ...shape(), id: 'piece' }, hole = { ...shape(), id: 'hole', window: { v: 1 as const, tissue: null } }, secret = { ...shape(), id: 'secret', behind: true as const };
  const p = card(piece as ShapeLayer, hole as ShapeLayer, secret as ShapeLayer);
  expect(piecesOf(p).map((i) => i.layer.id)).toEqual(['piece']);
  const s = filmScript([{ ...p, layers: [] }, p]);
  expect(s.items.flatMap((i) => i.ids)).toEqual(['piece']);
  expect(s.startWith).toEqual(['hole', 'secret']);
});

it('films and the card in fifty years are photographed with the candle out, and an ordinary card is not touched', () => {
  const p = card(shape());
  expect(candleOut(p)).toBe(p);
  const lit = { ...p, candle: { v: 1 as const, on: true, light: 0.7 } };
  expect(candleOut(lit).candle).toEqual({ v: 1, on: false, light: 0.7 });
  expect(lit.candle.on).toBe(true);
});

describe('the flame', () => {
  it('is calm, never goes out and comes round again', () => {
    let step = 0;
    for (let t = 0; t < LOOP_S; t += 1 / 15) {
      const a = flameAt(t), b = flameAt(t + 1 / 15);
      expect(a.k).toBeGreaterThan(0.75);
      expect(a.k).toBeLessThan(1.1);
      step = Math.max(step, Math.abs(b.k - a.k));
    }
    expect(step).toBeLessThan(0.05); // (no flashing)
    expect(flameAt(LOOP_S).k).toBeCloseTo(flameAt(0).k, 9);
  });
  it('wanders a few mm with the flame, without a jump, and the loop closes', () => {
    let step = 0, far = 0;
    for (let t = 0; t < LOOP_S; t += 1 / 15) {
      const a = flameAt(t), b = flameAt(t + 1 / 15);
      step = Math.max(step, Math.hypot(b.x - a.x, b.y - a.y));
      far = Math.max(far, Math.hypot(a.x, a.y));
    }
    expect(far).toBeGreaterThan(1.5);
    expect(far).toBeLessThan(6);
    expect(step).toBeLessThan(1.2);
    expect(flameAt(LOOP_S).x).toBeCloseTo(flameAt(0).x, 9);
    expect(flameAt(LOOP_S).y).toBeCloseTo(flameAt(0).y, 9);
    expect([STEADY.x, STEADY.y, STEADY.k]).toEqual([0, 0, 1]);
  });
  it('stands still in a hidden tab, for reduced motion, while something is dragged and when nobody is there', () => {
    const on = { lit: true, hidden: false, reducedMotion: false, sinceInputMs: 0, busy: false };
    expect(flameMoves(on)).toBe(true);
    for (const off of [{ lit: false }, { hidden: true }, { reducedMotion: true }, { busy: true }, { sinceInputMs: FLAME_REST_MS }]) expect(flameMoves({ ...on, ...off })).toBe(false);
  });
});

describe('what the renderer is told', () => {
  const engine = new Engine({ viewport: false });
  (engine.builder as unknown as { latest(id: string): unknown }).latest = (id: string) => ({ version: id, pieces: [], buildScale: 1, originX: 0, originY: 0 });
  const ids = (l: { layer: Layer }[]) => l.map((x) => x.layer.id);

  it('nothing at all for a card without a candle, a window or a secret', () => {
    expect('candle' in engine.renderInput(card(shape()))).toBe(false);
  });
  it('a window cuts what lies below it; a secret is not among the front pieces', () => {
    const [a, w, b, s] = [shape(), { ...shape(), window: { v: 1 as const, tissue: null } }, shape(), { ...shape(), behind: true as const }];
    const input = engine.renderInput(card(a, w, b, s));
    expect(ids(input.layers)).toEqual([a.id, b.id]);
    expect(input.candle).toMatchObject({ lit: false, print: false, windows: [{ at: 1, tissue: null }] });
    expect(ids(input.candle!.behind)).toEqual([s.id]);
  });
  it('the candle is not lit in the plain work light, nor while looking behind the card', () => {
    const p: Project = { ...card(shape(), { ...shape(), behind: true }), candle: { v: 1, on: true, light: 0.5 } };
    expect(engine.renderInput(p).candle?.lit).toBe(true);
    expect(engine.renderInput(workingView(p)).candle).toBeUndefined();
    const back = engine.renderInput(p, true);
    expect(back.candle).toBeUndefined();
    expect(ids(back.layers)).toEqual(ids(back.layers.slice(0, 1)).concat(p.layers[1].id));
    expect(back.layers[0].layer.opacity).toBeLessThan(0.3);
  });
  it('the lamp is on while the card is being crumpled: no candle, but the windows stay', () => {
    const p: Project = { ...card(shape(), { ...shape(), window: { v: 1, tissue: null } }), candle: { v: 1, on: true, light: 0.5 } };
    expect(engine.renderInput(p, false, true).candle).toMatchObject({ lit: false, windows: [{ at: 1 }] });
  });
  it('a print for real paper has no candle and says so; a picture keeps it', () => {
    const p: Project = { ...card({ ...shape(), window: { v: 1, tissue: null } }), candle: { v: 1, on: true, light: 0.5 } };
    const home = exportProject(p, 'home', defaultOptions('home', p));
    expect(candleLit(home)).toBe(false);
    expect(engine.renderInput(home).candle).toMatchObject({ lit: false, print: true });
    expect(candleLit(exportProject(p, 'send', defaultOptions('send', p)))).toBe(true);
    const plain = card(shape());
    expect('candle' in exportProject(plain, 'home', defaultOptions('home', plain))).toBe(false);
  });
});

describe('what the user does', () => {
  it('each act is one undo step, and undo takes it back', () => {
    const l = shape();
    st().setProject(card(l), { resetHistory: true });
    st().setUi({ renderOn: false });
    setCandle(true);
    expect([candleLit(st().project), st().ui.renderOn, st().past.length]).toEqual([true, true, 1]);
    setBehind([l.id], true);
    expect(isBehind(st().project.layers[0])).toBe(true);
    setWindow(l.id, true);
    expect([isWindow(st().project.layers[0]), isBehind(st().project.layers[0]), st().past.length]).toEqual([true, false, 3]);
    st().undo();
    st().undo();
    st().undo();
    expect(needsCandle(st().project)).toBe(false);
  });
  it('the piece menu offers it once the card has met the candle or a window, not before', () => {
    const l = shape();
    const labels = (p: Project) => candlePieceItems(p, [p.layers[0]]).map((i) => i.label);
    expect(labels(card(l))).toEqual([]);
    expect(labels({ ...card(l), candle: { v: 1, on: false, light: 0.5 } })).toEqual(['Glue behind the card', 'Cut it out as a window']);
    expect(labels(card({ ...l, window: { v: 1, tissue: null } }))).toContain('Make it paper again');
  });
  it('says so when no light at all comes through to a secret', () => {
    const l = shape();
    const p = card(l);
    for (const [type, says] of [['cardboard', 'No light comes through this card'], ['cardstock', 'A candle or a window shows it'], ['tissue', 'A candle or a window shows it']] as const) {
      st().setProject({ ...p, background: { ...p.background, paper: { ...p.background.paper, type, thicknessMm: undefined } } } as Project, { resetHistory: true });
      setBehind([l.id], true);
      expect(st().ui.status).toContain(says);
    }
  });
  it('what is added while looking behind the card is glued there; another card starts at its front', () => {
    st().setProject(card(), { resetHistory: true });
    st().setUi({ behindView: true });
    st().addLayer(shape());
    expect(isBehind(st().project.layers[0])).toBe(true);
    st().setProject(card(), { resetHistory: true });
    expect(st().ui.behindView).toBe(false);
  });
  it('moving a window or a secret leaves no peel mark on the front', () => {
    for (const mark of [{ window: { v: 1 as const, tissue: null } }, { behind: true as const }]) {
      const l = { ...shape(), ...mark, look: { ...shape().look, glue: { ...shape().look.glue, type: 'pva' as const } } };
      const p = card(l);
      expect(peelsOfEdit(p, { ...p, layers: [{ ...l, transform: { ...l.transform, x: l.transform.x + 300 } }] })).toEqual([]);
    }
  });
});
