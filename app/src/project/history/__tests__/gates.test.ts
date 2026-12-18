/**
 * Gate measurements (G1, G3, G4 and the autosave cost) in node. Off by default: timing is not a unit
 * test. Run with GLUESDAY_HISTORY_GATES=1 (and optionally GLUESDAY_HISTORY_SAMPLES=<folder with the
 * measure role's sample_*_history.json>) to print the numbers and check them against GATES.
 */
import { describe, expect, it } from 'vitest';
import { unzipSync, zipSync } from 'fflate';
import { decodeSide, reshare, validateStepNode } from '../diff';
import { CARD_LAYER_KINDS, makePictureCheck, neededAssetIds, pinRawSnapshot, restoreHistory } from '../restore';
import { normalizeProject, referencedAssetIds } from '../../zip';
import { encodeFileHistory, projectNeeds, readFileHistory } from '../file';
import { GATES, stepJson, utf8Length, type DiffNode, type FileEncodeOptions } from '../format';
import { encodeRecordHistory } from '../record';
import { cardAssets, heavyCard, makeRaw, measureScenario, Sim, zipWithHistory } from './helpers';
import { unpackProject } from '../../zip';
import type { Project } from '../../../model/types';

type NodeProcess = { env: Record<string, string | undefined>; getBuiltinModule?: (name: string) => unknown };
const proc = (globalThis as unknown as { process?: NodeProcess }).process;
const ON = !!proc?.env.GLUESDAY_HISTORY_GATES;
const SAMPLES = proc?.env.GLUESDAY_HISTORY_SAMPLES ?? '';

function time<T>(fn: () => T, runs: number): { first: number; median: number; r: T } {
  const ms: number[] = [];
  let r!: T;
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    r = fn();
    ms.push(performance.now() - t0);
  }
  const sorted = [...ms].sort((a, b) => a - b);
  return { first: +ms[0].toFixed(2), median: +sorted[Math.floor(sorted.length / 2)].toFixed(2), r };
}

function opts(doc: Project, maxSteps: number, keep = false): FileEncodeOptions {
  return {
    maxSteps,
    keepRemovedPictures: keep,
    packedAssetIds: new Set(Object.keys(doc.assets)),
    missingAssetIds: new Set(),
    assetSize: () => 300_000,
    assetMeta: () => null,
    now: 1,
  };
}

const report = (name: string, data: unknown): void => console.log(`[history gates] ${name} ${JSON.stringify(data)}`);

describe.skipIf(!ON)('history gates (node)', () => {
  const sim = new Sim(heavyCard());
  measureScenario(sim, { pushes: 160, undos: 3 });
  const simPhoto = new Sim(heavyCard());
  measureScenario(simPhoto, { pushes: 160, undos: 3, photo: true });

  it('G3 save encode (diff + stringify + trim + history.json), heavy card, 150 steps; G1 sizes', () => {
    expect(sim.past.length + sim.future.length).toBe(150);
    const pj = unzipSync(zipWithHistory(sim.project, cardAssets(sim.project), null))['project.json'];
    const g3 = time(() => {
      const e = encodeFileHistory(sim.project, sim.past, sim.future, opts(sim.project, 150))!;
      return { e, json: e.finish(pj) };
    }, 11);
    const g3keep = time(() => {
      const e = encodeFileHistory(simPhoto.project, simPhoto.past, simPhoto.future, opts(simPhoto.project, 150, true))!;
      return { e, json: e.finish(pj) };
    }, 11);
    const sizes: Record<string, unknown> = {};
    for (const n of [50, 150]) {
      const e = encodeFileHistory(sim.project, sim.past, sim.future, opts(sim.project, n))!;
      const json = e.finish(pj);
      const deflate = time(() => zipSync({ 'history.json': [json, { level: 6 }] }).length, 5);
      const withHist = zipWithHistory(sim.project, cardAssets(sim.project), e).length;
      const without = zipWithHistory(sim.project, cardAssets(sim.project), null).length;
      sizes[n] = { kept: e.kept, jsonBytes: json.length, deflatedBytes: deflate.r, deflateMs: deflate.median, fileGrowthBytes: withHist - without };
    }
    report('G3', {
      steps: g3.r.e.kept,
      firstMs: g3.first,
      medianMs: g3.median,
      encoderMs: g3.r.e.ms,
      gateMs: GATES.saveEncodeMaxMs150Heavy,
      keepRemovedPhoto: { kept: g3keep.r.e.kept, extra: g3keep.r.e.extraAssetIds.length, left: g3keep.r.e.left, firstMs: g3keep.first, medianMs: g3keep.median },
    });
    report('G1', { ...sizes, gate50: GATES.fileHistoryDeflatedMaxBytes50, gate150: GATES.fileHistoryDeflatedMaxBytes150 });
    expect.soft(g3.median).toBeLessThanOrEqual(GATES.saveEncodeMaxMs150Heavy);
  });

  it('G4 open restore (parse + decode + normalize + reshare), heavy card, 50 / 150 steps', () => {
    const out: Record<string, unknown> = {};
    for (const n of [50, 150]) {
      const e = encodeFileHistory(sim.project, sim.past, sim.future, opts(sim.project, n))!;
      const bytes = zipWithHistory(sim.project, cardAssets(sim.project), e);
      const up = unpackProject(bytes);
      const raw = makeRaw(bytes);
      const t = time(() => readFileHistory(raw, up.project, { renamedFrom: null, isRegistered: () => true, now: () => performance.now() }), 5);
      expect(t.r.problems).toEqual([]);
      out[n] = { past: t.r.past.length, future: t.r.future.length, firstMs: t.first, medianMs: t.median, gateMs: n === 50 ? GATES.openRestoreMaxMs50Heavy : GATES.openRestoreMaxMs150Heavy };
      expect.soft(t.median).toBeLessThanOrEqual(n === 50 ? GATES.openRestoreMaxMs50Heavy : GATES.openRestoreMaxMs150Heavy);
    }
    report('G4', out);
  });

  it('G4 breakdown, 150 steps: decode (apply) / normalizeProject / reshare / makePictureCheck', () => {
    const e = encodeFileHistory(sim.project, sim.past, sim.future, opts(sim.project, 150))!;
    const pjBytes = unzipSync(zipWithHistory(sim.project, cardAssets(sim.project), null))['project.json'];
    const text = new TextDecoder().decode(e.finish(pjBytes));
    const parse = time(() => JSON.parse(text) as { undo: { d: DiffNode | null }[] }, 5);
    const rawBase = JSON.parse(new TextDecoder().decode(pjBytes)) as unknown;
    const dec = time(() => decodeSide(rawBase, parse.r.undo), 5);
    const main = normalizeProject(rawBase);
    const norm = time(() => dec.r.states.map((s) => normalizeProject(s)), 3);
    const rsh = time(() => {
      let near: unknown = main;
      for (const s of norm.r) near = reshare(near, s);
      return near;
    }, 3);
    const needs = time(() => norm.r.map((s) => neededAssetIds(s, (p) => [...referencedAssetIds(p as Project)])), 3);
    const base = { normalize: (r: unknown, w: string[]) => normalizeProject(r, w), pin: (r: unknown) => pinRawSnapshot(r, main.id, CARD_LAYER_KINDS), newStepId: () => 'h_x', now: () => performance.now() };
    const parsed = JSON.parse(text) as { undo: unknown[]; redo: unknown[] };
    const whole = time(() => restoreHistory(rawBase, main, parsed.undo, parsed.redo, base), 3);
    const noReshareNorm = time(() => restoreHistory(rawBase, main, parsed.undo, parsed.redo, { ...base, normalize: (r) => r as Project }), 3);
    const withCheck = time(() => restoreHistory(rawBase, main, parsed.undo, parsed.redo, { ...base, check: makePictureCheck(projectNeeds, () => true, new Set()) }), 3);
    const bytes = zipWithHistory(sim.project, cardAssets(sim.project), e);
    const raw = makeRaw(bytes);
    const up = unpackProject(bytes);
    const rf = time(() => readFileHistory(raw, up.project, { renamedFrom: null, isRegistered: () => true, now: () => performance.now() }), 3);
    const rfMain = time(() => readFileHistory(raw, main, { renamedFrom: null, isRegistered: () => true, now: () => performance.now() }), 3);
    report('G4 breakdown', { steps: dec.r.states.length, parseMs: parse.median, applyMs: dec.median, normalizeMs: norm.median, reshareMs: rsh.median, pictureNeedsMs: needs.median, restoreHistoryMs: whole.median, restoreHistoryIdentityNormalizeMs: noReshareNorm.median, withCheckMs: withCheck.median, readFileHistoryMs: rf.median, readFileHistoryOwnMainMs: rfMain.median });
  });

  it('autosave: first encode vs. the incremental encode after one push (DiffCache + StepByteCache)', () => {
    const s = new Sim(heavyCard());
    measureScenario(s, { pushes: 160, undos: 0 });
    const first = time(() => encodeRecordHistory(s.project, s.past, s.future, { assetSize: () => 300_000 }), 1);
    const inc: number[] = [];
    for (let i = 0; i < 10; i++) {
      s.edit('Move', (d) => void (d.layers[i].transform.x += 3));
      const t = time(() => encodeRecordHistory(s.project, s.past, s.future, { assetSize: () => 300_000 }), 1);
      inc.push(t.first);
    }
    inc.sort((a, b) => a - b);
    report('autosave', { steps: s.past.length, firstMs: first.first, incrementalMedianMs: inc[5], gateMs: GATES.autosaveExtraMaxMsMedian150Heavy });
  });

  it.skipIf(!SAMPLES)('the measure role’s sample histories: parse + validate every step (they carry no base card)', () => {
    const fs = proc!.getBuiltinModule!('node:fs') as { readFileSync(p: string, enc: string): string };
    const out: Record<string, unknown> = {};
    for (const kind of ['demo', 'empty', 'heavy']) {
      const text = fs.readFileSync(`${SAMPLES}/sample_${kind}_history.json`, 'utf8');
      const t = time(() => {
        const h = JSON.parse(text) as { past: { label: string; d: DiffNode | null }[]; future: { label: string; d: DiffNode | null }[] };
        let bad = 0;
        for (const e of [...h.past, ...h.future]) if (validateStepNode(e.d)) bad++;
        return { h, bad };
      }, 5);
      const steps = [...t.r.h.past, ...t.r.h.future];
      const asSteps = steps.map((e, i) => stepJson({ id: `h_${i}`, label: e.label, at: 1_797_581_300_000, d: e.d }));
      const json = new TextEncoder().encode(`[${asSteps.join(',')}]`);
      out[kind] = {
        past: t.r.h.past.length,
        future: t.r.h.future.length,
        invalid: t.r.bad,
        textBytes: utf8Length(text),
        parseValidateMedianMs: t.median,
        asHistoryJsonBytes: json.length,
        asHistoryJsonDeflated: zipSync({ h: [json, { level: 6 }] }).length,
      };
      expect(t.r.bad).toBe(0);
    }
    report('samples', out);
  });
});
