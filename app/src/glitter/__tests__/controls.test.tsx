/**
 * The glitter controls added on 20 Dec 2026 (backlog "glitter controls"; GLU-146 to GLU-149): the ultrafine flake size, a free
 * blow angle, the holographic ink (the ink exists; its view-angle shift in the shader is NOT built) and a mix of two colours
 * in one pour. Pure tests plus static markup of the flyout (react-dom/server, no DOM). Defaults stay exactly as before.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
      setItem: (k: string, v: string) => void data.set(k, String(v)),
      removeItem: (k: string) => void data.delete(k),
      clear: () => data.clear(),
      key: (i: number) => [...data.keys()][i] ?? null,
      get length() {
        return data.size;
      },
    },
    configurable: true,
    writable: true,
  });
});

vi.mock('../../engine/Engine', () => ({ effectiveElevationMm: () => 0.15, layerMatrix: () => new Float32Array(9), engine: { builder: { latest: () => undefined, onBuilt: () => () => {} }, whenIdle: async () => {}, setInteracting: () => {}, primeGlitter: () => {} } }));
vi.mock('../../build/builder', () => ({ isPieceLayer: (l: { kind: string }) => l.kind === 'image' || l.kind === 'text' || l.kind === 'shape' }));
vi.mock('../../ui/ai/actions', () => ({ openCuttingMat: () => {}, openGenerate: () => {} }));
const { live } = vi.hoisted(() => ({
  live: <T extends { getState(): unknown }>(real: T): T => {
    const hook = ((sel?: (s: unknown) => unknown) => (sel ? sel(real.getState()) : real.getState())) as unknown as T;
    Object.assign(hook, real);
    return hook;
  },
}));
vi.mock('../../state/store', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../state/store')>();
  return { ...m, useStore: live(m.useStore) };
});
vi.mock('../../ui/panels/toolPrefs', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../ui/panels/toolPrefs')>();
  return { ...m, useToolPrefs: live(m.useToolPrefs) };
});

import { useStore } from '../../state/store';
import { useToolPrefs } from '../../ui/panels/toolPrefs';
import { createProject } from '../../model/factory';
import { LevelOverride } from '../../ui/level/useInterfaceLevel';
import { parseMarkup, textOfMarkup } from '../../ui/level/__tests__/coverageKit';
import { GlitterFlyout } from '../ui/GlitterFlyout';
import { InkPicker } from '../ui/InkPicker';
import { createGlitterLayer, GLITTER_INKS, GLITTER_SIZES, isHoloInk, MIX_SHARE_MAX, MIX_SHARE_MIN, MIX_SHARE_OFF, normalizeGlitterLayer, normalizeMix, normBlowAngle, normBlowDir } from '../model';
import { GLITTER_TEXT, blowStepHintFor, blownTo } from '../text';
import { addLattice, decodeDeposit, depositCounts, DepositError, emptyDeposit, encodeDeposit, MAX_TOTAL_SLOTS, SIZE_PITCH_MM } from '../deposit/format';
import { windOf } from '../sim/blowDir';
import { blowDirForSkill, glitterSkillEffects } from '../skill';
import { sheenOf } from '../render/look';
import { runPour } from '../sim/port';
import { runPour as runPourStub } from '../sim/stub';
import { A6, bareField, fieldOfGlue, fx, pourCover, sameBytes, sceneOf, letteringStrokes } from './simHelpers';
import { blowNow, pourNow } from '../sim/run';

vi.setConfig({ testTimeout: 90000 });

const html = (el: ReactElement, level: 'simple' | 'all' = 'simple') => renderToStaticMarkup(<LevelOverride level={level}>{el}</LevelOverride>);
const prefs = () => useToolPrefs.getState();
const label = (h: string, name: string) => parseMarkup(h).filter((e) => (e.attrs['aria-label'] ?? '') === name);

describe('ultrafine flakes', () => {
  it('is the smallest size, 0.1 mm, listed first; the default stays fine', () => {
    expect(GLITTER_SIZES).toEqual(['ultrafine', 'fine', 'medium', 'chunky']);
    expect(SIZE_PITCH_MM.ultrafine).toBe(0.1);
    expect(SIZE_PITCH_MM.fine).toBe(0.2);
    expect(prefs().glitterSize).toBe('fine');
  });

  it('pours four times as many flakes per mm2 as fine, into a 0.1 mm lattice that saves and reloads', () => {
    const f = bareField(30, 30);
    const glue = fieldOfGlue([{ points: [[5, 15], [25, 15]], widthMm: 6 }], 0.95, 30, 30);
    const a = pourCover(glue, 3, { size: 'ultrafine', amount: 1 });
    const b = pourCover(glue, 3, { size: 'fine', amount: 1 });
    void f;
    const la = a.deposit.lattices[0];
    expect(la.key).toBe('gold:ultrafine');
    expect(la.pitchMm).toBe(0.1);
    const flakes = (d: typeof a.deposit) => d.lattices[0].data.reduce((n, v) => n + ((v & 1) | ((v >> 2) & 7) ? 1 : 0), 0);
    expect(flakes(a.deposit)).toBeGreaterThan(flakes(b.deposit) * 2.5);
    const back = decodeDeposit(encodeDeposit(a.deposit));
    expect(back.lattices[0].key).toBe('gold:ultrafine');
    expect(back.lattices[0].pitchMm).toBe(0.1);
  });

  it('is a size a recipe may carry (the layer normaliser keeps it, an unknown size falls back to fine)', () => {
    const l = createGlitterLayer({ canvas: {} as never });
    const raw = { ...l, actions: [{ k: 'pour', seed: 1, ink: 'gold', size: 'ultrafine', amount: 2, streamMm: 10, path: null, skill: 0.5 }, { k: 'pour', seed: 2, ink: 'gold', size: 'dust', amount: 2, streamMm: 10, path: null, skill: 0.5 }] };
    const n = normalizeGlitterLayer(raw, {});
    expect(n.actions.map((a) => (a.k === 'pour' ? a.size : ''))).toEqual(['ultrafine', 'fine']);
  });

  it('refuses to build a deposit the reader would refuse (too many slots) instead of saving data it cannot load', () => {
    const d = emptyDeposit(600, 600);
    expect(() => addLattice(d, 'a:ultrafine', 'a', 0.1)).toThrow(DepositError);
    expect(MAX_TOTAL_SLOTS).toBe(12_000_000);
    const ok = emptyDeposit(148, 105);
    expect(() => addLattice(ok, 'a:ultrafine', 'a', 0.1)).not.toThrow();
  });

  it('the flyout offers it among four size chips at All, and its words are plain', () => {
    prefs().set({ glitterStep: 'pour' });
    const h = html(<GlitterFlyout />, 'all');
    expect(label(h, GLITTER_TEXT.size).length).toBe(1);
    expect(textOfMarkup(h)).toContain('Ultrafine');
    expect(GLITTER_TEXT.sizes.ultrafine.hint.endsWith('.')).toBe(false); // size hints are phrases, like the others
  });
});

describe('free blow angle', () => {
  it('keeps the eight pad directions exactly and takes any whole degree 0..359', () => {
    for (const d of [0, 45, 90, 135, 180, 225, 270, 315]) {
      expect(normBlowAngle(d)).toBe(d);
      expect(normBlowDir(d)).toBe(d);
    }
    expect(normBlowAngle(30)).toBe(30);
    expect(normBlowAngle(30.4)).toBe(30);
    expect(normBlowAngle(360)).toBe(0);
    expect(normBlowAngle(-30)).toBe(330);
    expect(normBlowAngle(NaN)).toBe(0);
    expect(normBlowAngle('x')).toBe(0);
    expect(normBlowDir(30)).toBe(45); // the pad still shows the nearest of eight
  });

  it('windOf is a unit vector for any angle and the exact table vector for the eight', () => {
    expect(windOf(0)).toEqual([0, -1]);
    expect(windOf(90)).toEqual([1, 0]);
    for (let a = 0; a < 360; a += 7) expect(Math.hypot(...windOf(a))).toBeCloseTo(1, 12);
    const [x, y] = windOf(30);
    expect(x).toBeCloseTo(0.5, 12);
    expect(y).toBeCloseTo(-Math.sqrt(3) / 2, 12);
    const [x2, y2] = windOf(200);
    expect(x2).toBeLessThan(0);
    expect(y2).toBeGreaterThan(0);
  });

  it('a recipe keeps the free angle (it used to snap to the eight)', () => {
    const l = createGlitterLayer({ canvas: {} as never });
    const n = normalizeGlitterLayer({ ...l, actions: [{ k: 'blow', seed: 1, strength: 'normal', dirDeg: 37, skill: 0.5 }] }, {});
    expect(n.actions[0]).toMatchObject({ k: 'blow', dirDeg: 37 });
  });

  it('a blow at 30 degrees sends the loose flakes up and to the right, not straight up', () => {
    const f = fieldOfGlue();
    const p = pourCover(f, 11, { skill: 0.5, patchiness: 0 }).deposit;
    const run = (dirDeg: number) => blowNow(structuredClone(p), f, { seed: 5, turbulence: 0, strength: 'normal', effects: { ...fx(0.5), patchiness: 0 }, dirDeg });
    const top = run(0);
    const free = run(30);
    expect(sameBytes(encodeDeposit(top.deposit), encodeDeposit(free.deposit))).toBe(false);
    // determinism: the same free blow twice is the same bytes
    expect(sameBytes(encodeDeposit(free.deposit), encodeDeposit(run(30).deposit))).toBe(true);
    // more glitter leaves over the right edge than with a straight-up blow, and most still leaves over the top
    // (the few per cent that stay do not say which way the wind went: they lie where the breath was weak)
    expect(free.stats.exits.right).toBeGreaterThan(top.stats.exits.right * 1.5);
    expect(free.stats.exits.right).toBeGreaterThan(free.stats.exits.left * 3);
    expect(free.stats.exits.top).toBeGreaterThan(free.stats.exits.bottom * 3);
  });

  it('a blow accepts a free angle and clears glitter', () => {
    const f = fieldOfGlue();
    const p = pourCover(f, 2).deposit;
    const before = depositCounts(p).loose;
    const b = blowNow(p, f, { seed: 1, strength: 'normal', effects: glitterSkillEffects(0.5), dirDeg: 61 });
    expect(depositCounts(b.deposit).loose).toBeLessThan(before);
  });

  it('Daycare turns a free angle with a downward part sideways, on the same side; other levels keep it', () => {
    expect(blowDirForSkill(100, 0)).toEqual({ dir: 90, changed: true });
    expect(blowDirForSkill(200, 0)).toEqual({ dir: 270, changed: true });
    expect(blowDirForSkill(260, 0)).toEqual({ dir: 270, changed: true });
    expect(blowDirForSkill(30, 0)).toEqual({ dir: 30, changed: false });
    expect(blowDirForSkill(330, 0)).toEqual({ dir: 330, changed: false });
    expect(blowDirForSkill(135, 0)).toEqual({ dir: 90, changed: true }); // unchanged rule for the pad
    expect(blowDirForSkill(200, 0.5)).toEqual({ dir: 200, changed: false });
  });

  it('words: a free angle says its degrees; the eight keep their own words', () => {
    expect(blowStepHintFor(0)).toBe('Blow the loose glitter off towards the top of the card.');
    expect(blowStepHintFor(30)).toContain('30 degrees');
    expect(blownTo(0)).toBe(GLITTER_TEXT.blown);
    expect(blownTo(30)).toContain('30 degrees');
  });

  it('the flyout has an Angle slider at All only, between 0 and 359, with the pad still there', () => {
    prefs().set({ glitterStep: 'blow', glitterDir: 30 });
    const simple = html(<GlitterFlyout />, 'simple');
    expect(textOfMarkup(simple)).not.toContain(GLITTER_TEXT.angle);
    const all = html(<GlitterFlyout />, 'all');
    expect(textOfMarkup(all)).toContain(GLITTER_TEXT.angle);
    expect(all).toMatch(/max="359"/);
    expect(all).toContain('30°');
    expect(all).toContain('gl-dirpad');
    prefs().set({ glitterDir: 0 });
  });
});

describe('holographic ink', () => {
  it('is a real ink, flagged holographic, with a rainbow swatch; the default ink is still gold', () => {
    const ink = GLITTER_INKS.find((i) => i.id === 'holo');
    expect(ink?.holo).toBe(true);
    expect(ink?.swatch).toContain('gradient');
    expect(GLITTER_INKS[0].id).toBe('gold');
    expect(prefs().glitterInk).toBe('gold');
    expect(isHoloInk('holo')).toBe(true);
    expect(isHoloInk('holo:chunky')).toBe(true);
    expect(isHoloInk('gold')).toBe(false);
    expect(isHoloInk('holograph')).toBe(false);
  });

  it('has a sheen so it draws (as pale silver: the shift with view angle is not built)', () => {
    const s = sheenOf('holo');
    expect(s).not.toBe(sheenOf('gold'));
    expect(s.glint).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('pours, saves and reloads like any ink', () => {
    const f = fieldOfGlue();
    const p = pourCover(f, 4, { ink: 'holo', size: 'medium' });
    expect(p.deposit.lattices[0].key).toBe('holo:medium');
    const back = decodeDeposit(encodeDeposit(p.deposit));
    expect(back.lattices[0].ink).toBe('holo');
  });

  it('the picker shows it as a chip with the rainbow, and it is picked by its name', () => {
    const h = renderToStaticMarkup(<InkPicker value="holo" onChange={() => {}} />);
    expect(h).toContain('aria-label="Holographic"');
    expect(h).toContain('linear-gradient');
    expect(h).toContain('Holographic</div>');
  });
});

describe('a mix of two colours in one pour', () => {
  it('is off by default: no second colour, the slider at zero, a pour has no mix field', () => {
    expect(MIX_SHARE_OFF).toBe(0);
    expect(prefs().glitterMixShare).toBe(0);
    expect(normalizeMix({ ink: 'silver', share: 0 }, 'gold')).toBeUndefined();
  });

  it('normalizeMix keeps a known other ink and clamps the share to 5..50 percent', () => {
    expect(normalizeMix({ ink: 'silver', share: 0.3 }, 'gold')).toEqual({ ink: 'silver', share: 0.3 });
    expect(normalizeMix({ ink: 'silver', share: 0.9 }, 'gold')).toEqual({ ink: 'silver', share: MIX_SHARE_MAX });
    expect(normalizeMix({ ink: 'silver', share: 0.01 }, 'gold')).toBeUndefined();
    expect(normalizeMix({ ink: 'silver', share: MIX_SHARE_MIN }, 'gold')).toEqual({ ink: 'silver', share: MIX_SHARE_MIN });
    expect(normalizeMix({ ink: 'gold', share: 0.3 }, 'gold')).toBeUndefined(); // the same colour is no mix
    expect(normalizeMix({ ink: 'nope', share: 0.3 }, 'gold')).toBeUndefined();
    expect(normalizeMix({ ink: 'silver', share: NaN }, 'gold')).toBeUndefined();
    expect(normalizeMix(null, 'gold')).toBeUndefined();
  });

  it('a recipe keeps a valid mix and drops a damaged one', () => {
    const l = createGlitterLayer({ canvas: {} as never });
    const pour = { k: 'pour', seed: 1, ink: 'gold', size: 'fine', amount: 2, streamMm: 10, path: null, skill: 0.5 };
    const n = normalizeGlitterLayer({ ...l, actions: [{ ...pour, mix: { ink: 'red', share: 0.25 } }, { ...pour, mix: { ink: 'gold', share: 0.25 } }, pour] }, {});
    const mixes = n.actions.map((a) => (a.k === 'pour' ? a.mix : 'blow'));
    expect(mixes[0]).toEqual({ ink: 'red', share: 0.25 });
    expect(mixes[1]).toBeUndefined();
    expect('mix' in n.actions[2]).toBe(false);
  });

  const glue = () => fieldOfGlue();
  const slots = (l: { data: Uint8Array }) => l.data.reduce((n, v) => n + (v ? 1 : 0), 0);
  const pourMix = (share: number, seed = 9) => pourNow(emptyDeposit(A6.w, A6.h), glue(), { seed, ink: 'gold', size: 'fine', amount: 2, streamMm: 10, path: null, effects: fx(0.5), mix: { ink: 'red', share } });

  it('makes two lattices, the second one with about its share of the flakes', () => {
    const r = pourMix(0.3);
    expect(r.deposit.lattices.map((l) => l.key)).toEqual(['gold', 'red']);
    const a = slots(r.deposit.lattices[0]);
    const b = slots(r.deposit.lattices[1]);
    const share = b / (a + b);
    // (a share of the flakes drawn; the occupied slots lean a little to the second colour because the first one is blocked by it)
    expect(share).toBeGreaterThan(0.25);
    expect(share).toBeLessThan(0.42);  });

  it('with no mix the pour is byte for byte the one colour pour (also with a mix of zero share)', () => {
    const f = glue();
    const base = pourNow(emptyDeposit(A6.w, A6.h), f, { seed: 9, ink: 'gold', size: 'fine', amount: 2, streamMm: 10, path: null, effects: fx(0.5) });
    const zero = pourNow(emptyDeposit(A6.w, A6.h), f, { seed: 9, ink: 'gold', size: 'fine', amount: 2, streamMm: 10, path: null, effects: fx(0.5), mix: { ink: 'red', share: 0 } });
    const same = pourNow(emptyDeposit(A6.w, A6.h), f, { seed: 9, ink: 'gold', size: 'fine', amount: 2, streamMm: 10, path: null, effects: fx(0.5), mix: { ink: 'gold', share: 0.4 } });
    expect(sameBytes(encodeDeposit(base.deposit), encodeDeposit(zero.deposit))).toBe(true);
    expect(sameBytes(encodeDeposit(base.deposit), encodeDeposit(same.deposit))).toBe(true);
  });

  it('is deterministic, and the two colours never both hold the same glue slot', () => {
    const a = pourMix(0.4);
    const b = pourMix(0.4);
    expect(sameBytes(encodeDeposit(a.deposit), encodeDeposit(b.deposit))).toBe(true);
    const [g, r] = a.deposit.lattices;
    let both = 0;
    for (let k = 0; k < g.data.length; k++) if (g.data[k] & r.data[k] & 1) both++;
    expect(both).toBe(0);
  });

  it('holds about the same total on the glue as the single colour pour (the mix is a split, not an extra)', () => {
    const f = glue();
    const one = pourNow(emptyDeposit(A6.w, A6.h), f, { seed: 9, ink: 'gold', size: 'fine', amount: 2, streamMm: 10, path: null, effects: fx(0.5) });
    const mixed = pourMix(0.5);
    const held = (d: typeof one.deposit) => d.lattices.reduce((n, l) => n + l.data.reduce((m, v) => m + (v & 1), 0), 0);
    expect(held(mixed.deposit) / held(one.deposit)).toBeGreaterThan(0.9);
    expect(held(mixed.deposit) / held(one.deposit)).toBeLessThan(1.1);
  });

  it('survives a blow and a save (both colours stay, the file reloads)', () => {
    const r = pourMix(0.3);
    const f = glue();
    const b = blowNow(structuredClone(r.deposit), f, { seed: 2, turbulence: 0, strength: 'normal', effects: fx(0.5) });
    const back = decodeDeposit(encodeDeposit(b.deposit));
    expect(back.lattices.map((l) => l.key)).toEqual(['gold', 'red']);
  });

  it('runPour (the port) passes the mix through and lists both lattice keys; the stub lists both inks', async () => {
    const scene = sceneOf({ glue: letteringStrokes() });
    const action = { k: 'pour' as const, seed: 5, ink: 'gold', size: 'fine' as const, amount: 1, streamMm: 10, path: null, skill: 0.5, mix: { ink: 'blue', share: 0.2 } };
    const out = await runPour({ scene, deposit: null, inks: [], action });
    expect(out.inks).toEqual(['gold', 'blue']);
    const stub = await runPourStub({ scene, deposit: null, inks: [], action });
    expect(stub.inks).toEqual(['gold', 'blue']);
  });

  it('the flyout shows the Mix slider at All only (zero reads Off); the second picker appears once it is above zero', () => {
    prefs().set({ glitterStep: 'pour', glitterMixShare: 0 });
    const simple = html(<GlitterFlyout />, 'simple');
    expect(textOfMarkup(simple)).not.toContain(GLITTER_TEXT.mixShare);
    const off = html(<GlitterFlyout />, 'all');
    expect(textOfMarkup(off)).toContain(GLITTER_TEXT.mixShare);
    expect(textOfMarkup(off)).toContain('Off');
    expect(label(off, GLITTER_TEXT.mixColour).length).toBe(0);
    prefs().set({ glitterMixShare: 0.3, glitterMixInk: 'blue' });
    const on = html(<GlitterFlyout />, 'all');
    expect(label(on, GLITTER_TEXT.mixColour).length).toBe(1);
    expect(textOfMarkup(on)).toContain('30%');
    prefs().set({ glitterMixShare: 0 });
  });

  it('the slider runs right = more of the second colour (0 to 50 percent)', () => {
    prefs().set({ glitterStep: 'pour', glitterMixShare: 0 });
    const h = html(<GlitterFlyout />, 'all');
    expect(h).toMatch(/max="0\.5"/);
  });
});

beforeEach(() => {
  useStore.getState().setProject(createProject());
  useStore.getState().setUi({ tool: 'glitter' });
  prefs().set({ glitterBusy: null, glitterStep: 'glue', glitterInk: 'gold', glitterSize: 'fine', glitterAmount: 2, glitterStreamMm: 10, glitterStrength: 'normal', glitterDir: 0, glitterMixShare: 0, glitterMixInk: 'silver' });
});
