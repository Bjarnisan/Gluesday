/** The candle behind the card: what the project keeps, what it lets through, how the flame behaves, what the renderer is told. */
import { describe, expect, it } from 'vitest';
import { exportProject, defaultOptions } from '../../export/choices';
import { Engine } from '../../engine/Engine';
import { workingView } from '../../engine/workingView';
import { candleLit, isBehind, isWindow, needsCandle, normalizeCandle, sanitizeCandleFields } from '../../model/candle';
import { createProject, createShapeLayer, createTapeLayer } from '../../model/factory';
import { PAPER_TYPES } from '../../model/papers';
import { throughLight } from '../../model/transmission';
import type { Layer, Project } from '../../model/types';
import { normalizeProject } from '../../project/zip';
import { peelsOfEdit } from '../../state/peel';
import { useStore } from '../../state/store';
import { paperPbr } from '../../three/material/params';
import { FLAME_REST_MS, LOOP_S, flameAt, flameMoves } from '../flame';
import { candlePieceItems, setBehind, setCandle, setWindow } from '../../ui/candle/ops';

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
  it('says so when the card is too thick for a secret to show through', () => {
    const l = shape();
    const p = card(l);
    for (const [type, says] of [['cardboard', 'This card is thick'], ['tissue', 'A candle or a window shows it']] as const) {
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
