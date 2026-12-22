import { describe, expect, it } from 'vitest';
import {
  ABILITY_IDS,
  LETTERING_LIMITS,
  LETTERING_LIMITS_DAYCARE,
  LETTERING_LIMITS_KINDERGARTEN,
  LETTERING_READABLE_FROM,
  letteringLimitsAt,
  TAPE_GUARANTEE,
  TASKS,
  TASK_IDS,
  abilityAt,
  kitFor,
  kitUse,
  KIT_RANGE,
  letteringPlacement,
  makerTraits,
  pieceState,
  reliableFrom,
  tapeLay,
  taskSkill,
  type FaultSpec,
  type TaskContext,
  type TaskId,
} from '../skillTasks';

/** Ladder values from Daycare to God-like in steps of 0.025. */
const LADDER = Array.from({ length: 41 }, (_, i) => i / 40);
const EPS = 1e-9;

/** Contexts that make a task easier or harder; every rule must hold in each. */
const CONTEXTS: Record<string, TaskContext> = {
  plain: {},
  tightCurve: { radiusMm: 4, lengthMm: 30 },
  straightLong: { radiusMm: Infinity, lengthMm: 300 },
  smallWork: { featureMm: 2, lengthMm: 15 },
  thickCard: { thicknessMm: 0.4 },
  floppy: { stiffness: 0.05 },
  acrossGrain: { anisotropy: 1, acrossGrain: 1 },
  guided: { guided: true },
  rushedAndTired: { hurry: 1, fatigue: 1 },
  everythingHard: { radiusMm: 3, featureMm: 1.5, thicknessMm: 0.5, stiffness: 0, anisotropy: 1, acrossGrain: 1, hurry: 1, fatigue: 1, lengthMm: 12 },
};

const faultSpec = (task: TaskId, name: string): FaultSpec => (TASKS[task].faults as Record<string, FaultSpec>)[name];

describe('skillTasks: abilities', () => {
  it('every ability rises with the ladder and stays within 0..1', () => {
    for (const a of ABILITY_IDS) {
      let prev = -1;
      for (const s of LADDER) {
        const v = abilityAt(a, s);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
        expect(v).toBeGreaterThanOrEqual(prev - EPS);
        prev = v;
      }
      expect(abilityAt(a, 0.75)).toBe(1);
    }
  });
});

describe('skillTasks: more skill never makes anything worse', () => {
  for (const [ctxName, ctx] of Object.entries(CONTEXTS)) {
    it(`monotone for every task, measure and fault (${ctxName})`, () => {
      for (const task of TASK_IDS) {
        let prev = taskSkill(0, task, ctx);
        for (const s of LADDER.slice(1)) {
          const cur = taskSkill(s, task, ctx);
          const at = `${task} @ ${s}`;
          expect(cur.ability, at).toBeGreaterThanOrEqual(prev.ability - EPS);
          expect(cur.clumsiness, at).toBeLessThanOrEqual(prev.clumsiness + EPS);
          for (const k of Object.keys(cur.measures)) {
            expect(cur.measures[k].value, `${at} ${k}`).toBeLessThanOrEqual(prev.measures[k].value + EPS);
            expect(cur.measures[k].value, `${at} ${k}`).toBeGreaterThanOrEqual(0);
          }
          for (const k of Object.keys(cur.faults)) {
            const f = cur.faults[k];
            const p = prev.faults[k];
            expect(f.rate, `${at} ${k} rate`).toBeLessThanOrEqual(p.rate + EPS);
            expect(f.visibleRate, `${at} ${k} visible`).toBeLessThanOrEqual(p.visibleRate + EPS);
            expect(f.sizeHi, `${at} ${k} size`).toBeLessThanOrEqual(p.sizeHi + EPS);
            expect(f.fixShare, `${at} ${k} fix`).toBeGreaterThanOrEqual(0);
            expect(f.fixShare, `${at} ${k} fix`).toBeLessThanOrEqual(1);
            expect(f.sizeLo, `${at} ${k} lo`).toBeLessThanOrEqual(f.sizeHi + EPS);
          }
          prev = cur;
        }
      }
    });
  }
});

describe('skillTasks: God-like', () => {
  it('has exactly zero fault rates and zero hand error in every context; tool limits are 0.75 of Master', () => {
    for (const ctx of Object.values(CONTEXTS)) {
      for (const task of TASK_IDS) {
        const god = taskSkill(1, task, ctx);
        const master = taskSkill(0.75, task, ctx);
        expect(god.ability, task).toBe(1);
        for (const [k, f] of Object.entries(god.faults)) {
          expect(f.rate, `${task} ${k}`).toBe(0);
          expect(f.visibleRate, `${task} ${k}`).toBe(0);
          expect(f.sizeHi, `${task} ${k}`).toBe(0);
          expect(f.sizeLo, `${task} ${k}`).toBe(0);
        }
        const specs = TASKS[task].measures as Record<string, { kind?: string }>;
        for (const [k, m] of Object.entries(god.measures)) {
          if ((specs[k].kind ?? 'hand') === 'hand') expect(m.value, `${task} ${k}`).toBe(0);
          else expect(m.value, `${task} ${k}`).toBeCloseTo(0.75 * master.measures[k].value, 9);
        }
      }
    }
  });
});

describe('skillTasks: easy jobs are mastered early, hard ones late', () => {
  it('laying tape is reliable well below Weekend crafter and long before a scissors hole or lettering', () => {
    expect(reliableFrom('tape.lay')).toBeLessThan(0.45);
    expect(reliableFrom('place.sticker')).toBeLessThan(0.45);
    expect(reliableFrom('punch')).toBeLessThan(0.45);
    expect(reliableFrom('tape.lay')).toBeLessThan(reliableFrom('scissors.curve'));
    expect(reliableFrom('scissors.straight')).toBeLessThan(reliableFrom('scissors.curve'));
    expect(reliableFrom('scissors.curve')).toBeLessThan(reliableFrom('scissors.hole'));
    expect(reliableFrom('tear.guided')).toBeLessThan(reliableFrom('tear.free'));
    expect(reliableFrom('place.piece')).toBeLessThan(reliableFrom('place.lettering'));
  });

  it('tasks do not all share one curve: clumsiness at Weekend crafter spans a wide range', () => {
    const at = TASK_IDS.map((t) => taskSkill(0.5, t).clumsiness);
    expect(Math.min(...at)).toBeLessThan(0.02);
    expect(Math.max(...at)).toBeGreaterThan(0.25);
  });

  it('a hard context leaves error even at Master; an easy one does not', () => {
    expect(taskSkill(0.75, 'scissors.curve', { radiusMm: 4 }).clumsiness).toBeGreaterThan(0.05);
    expect(taskSkill(0.75, 'scissors.curve').clumsiness).toBe(0);
    expect(taskSkill(0.5, 'scissors.curve', { radiusMm: 4 }).clumsiness).toBeGreaterThan(taskSkill(0.5, 'scissors.curve', { radiusMm: 200 }).clumsiness);
  });

  it('a ruler takes most of the wander out of a knife cut', () => {
    for (const s of [0, 0.25, 0.5, 0.75]) {
      const free = taskSkill(s, 'knife.straight').measures.devRmsMm.value;
      const ruled = taskSkill(s, 'knife.straight', { guided: true }).measures.devRmsMm.value;
      expect(ruled).toBeLessThan(0.5 * free);
    }
  });
});

describe('skillTasks: the tape guarantee', () => {
  const lengths = [10, 15, 25, 40, 80, 150, 300];

  it('a strip is straight and equally wide at every level, in every context', () => {
    for (const ctx of Object.values(CONTEXTS)) {
      for (const s of LADDER) {
        const lay = tapeLay(s, ctx);
        expect(lay.bowMm).toBe(0);
        expect(lay.widthVarMm).toBe(0);
        const raw = taskSkill(s, 'tape.lay', ctx).measures;
        expect(raw.bowMm.value).toBe(0);
        expect(raw.widthVarMm.value).toBe(0);
      }
    }
  });

  it('from Weekend crafter up no strip is more than 4 degrees off, whatever its length or the context', () => {
    for (const ctx of Object.values(CONTEXTS)) {
      for (const s of LADDER.filter((v) => v >= TAPE_GUARANTEE.fromLadder)) {
        for (const lengthMm of lengths) {
          const lay = tapeLay(s, { ...ctx, lengthMm });
          expect(lay.angleSdDeg).toBeLessThanOrEqual(TAPE_GUARANTEE.maxAngleSdDeg);
          expect(lay.angleMaxDeg).toBeLessThanOrEqual(TAPE_GUARANTEE.maxAngleDeg);
          expect(lay.wrinklesPer40mm).toBeLessThanOrEqual(TAPE_GUARANTEE.maxWrinklesPer40mm);
        }
      }
    }
  });

  it('an ordinary adult lays an ordinary strip nearly straight without the cap having to act', () => {
    const lay = taskSkill(0.5, 'tape.lay', { lengthMm: 40 }).measures.angleSdDeg.value;
    expect(lay).toBeLessThan(TAPE_GUARANTEE.maxAngleSdDeg);
    expect(tapeLay(0.75).angleSdDeg).toBeLessThan(1);
  });

  it('a child lays tape visibly crooked, and a short strip more so than a long one', () => {
    expect(tapeLay(0).angleSdDeg).toBeGreaterThan(10);
    expect(tapeLay(0.25).angleSdDeg).toBeGreaterThan(6);
    expect(tapeLay(0.25, { lengthMm: 15 }).angleSdDeg).toBeGreaterThan(tapeLay(0.25, { lengthMm: 150 }).angleSdDeg);
  });

  it('a folded-over end is for some strips only: about 1 in 4 at Daycare, 1 in 8 at Kindergarten, never from Weekend crafter up', () => {
    expect(tapeLay(0).foldedEndChance).toBeGreaterThan(0.2);
    expect(tapeLay(0).foldedEndChance).toBeLessThanOrEqual(0.35);
    expect(tapeLay(0.25).foldedEndChance).toBeGreaterThan(0.07);
    expect(tapeLay(0.25).foldedEndChance).toBeLessThan(0.18);
    expect(tapeLay(0.5).foldedEndChance).toBe(0);
    expect(taskSkill(0.5, 'tape.lay').faults.foldedEnd.rate).toBe(0);
    for (const ctx of Object.values(CONTEXTS)) {
      for (const s of LADDER.filter((v) => v >= TAPE_GUARANTEE.noFoldedEndFrom)) expect(tapeLay(s, ctx).foldedEndChance).toBe(0);
    }
  });
});

describe('skillTasks: lettering is readable from Weekend crafter up', () => {
  it('the limits are strict from ladder 0.4, looser at Kindergarten, loosest at Daycare, and never tighten downwards', () => {
    expect(LETTERING_READABLE_FROM).toBeLessThan(0.5);
    for (const s of LADDER.filter((v) => v >= LETTERING_READABLE_FROM)) expect(letteringLimitsAt(s)).toEqual(LETTERING_LIMITS);
    expect(letteringLimitsAt(0)).toEqual(LETTERING_LIMITS_DAYCARE);
    expect(letteringLimitsAt(0.25).maxRotDeg).toBeCloseTo(LETTERING_LIMITS_KINDERGARTEN.maxRotDeg, 9);
    let prev = letteringLimitsAt(0);
    for (const s of LADDER.slice(1)) {
      const cur = letteringLimitsAt(s);
      for (const k of ['maxRotDeg', 'maxBaselineFrac', 'maxLineDriftFrac', 'maxGapScale', 'maxStrokeLossFrac', 'maxEventFrac'] as const) expect(cur[k]).toBeLessThanOrEqual(prev[k] + EPS);
      expect(cur.minGapScale).toBeGreaterThanOrEqual(prev.minGapScale - EPS);
      prev = cur;
    }
  });

  it('letters never swap places at any level: a gap never goes below zero', () => {
    for (const ctx of Object.values(CONTEXTS)) {
      for (const s of LADDER) {
        const p = letteringPlacement(s, ctx);
        expect(p.gapMinScale).toBeGreaterThanOrEqual(0);
        expect(1 - p.squeezeFrac).toBeGreaterThanOrEqual(-EPS);
      }
    }
  });

  it('Daycare is really hard to read, Kindergarten clumsy, each for its own reasons', () => {
    const d = letteringPlacement(0);
    const k = letteringPlacement(0.25);
    const w = letteringPlacement(0.5);
    expect(d.rotSdDeg).toBeGreaterThanOrEqual(10);
    expect(d.rotMaxDeg).toBeGreaterThanOrEqual(25);
    expect(d.baselineMaxFrac).toBeGreaterThanOrEqual(0.2);
    expect(d.squeezeChance).toBeGreaterThan(0.6);
    expect(d.gapMinScale).toBeLessThan(0.1);
    expect(k.rotSdDeg).toBeGreaterThan(5);
    expect(k.rotSdDeg).toBeLessThan(d.rotSdDeg);
    expect(k.rotMaxDeg).toBeLessThanOrEqual(LETTERING_LIMITS_KINDERGARTEN.maxRotDeg + EPS);
    expect(k.gapMinScale).toBeGreaterThanOrEqual(LETTERING_LIMITS_KINDERGARTEN.minGapScale - EPS);
    expect(w.rotSdDeg).toBeLessThan(k.rotSdDeg);
    // small letters: a Daycare cut may chop most of a stroke, an adult's never more than 40 %
    const cutD = taskSkill(0, 'scissors.letters', { featureMm: 4 }).faults;
    const cutW = taskSkill(0.5, 'scissors.letters', { featureMm: 4 }).faults;
    for (const [name, f] of Object.entries(cutW)) {
      if (!faultSpec('scissors.letters', name).smallWorkCap || f.sizeUnit !== 'mm') continue;
      expect(f.sizeHi).toBeLessThanOrEqual(0.4 * 4 + EPS);
      expect(cutD[name].sizeHi).toBeLessThanOrEqual(LETTERING_LIMITS_DAYCARE.maxEventFrac * 4 + EPS);
    }
  });

  it('placement never gets worse with more skill', () => {
    let prev = letteringPlacement(0);
    for (const s of LADDER.slice(1)) {
      const cur = letteringPlacement(s);
      expect(cur.rotSdDeg).toBeLessThanOrEqual(prev.rotSdDeg + EPS);
      expect(cur.rotMaxDeg).toBeLessThanOrEqual(prev.rotMaxDeg + EPS);
      expect(cur.baselineSdFrac).toBeLessThanOrEqual(prev.baselineSdFrac + EPS);
      expect(cur.lineDriftMaxFrac).toBeLessThanOrEqual(prev.lineDriftMaxFrac + EPS);
      expect(cur.gapMinScale).toBeGreaterThanOrEqual(prev.gapMinScale - EPS);
      expect(cur.squeezeChance).toBeLessThanOrEqual(prev.squeezeChance + EPS);
      prev = cur;
    }
  });

  it('holds every limit of its level in every context, and the strict ones from Weekend crafter up', () => {
    for (const ctx of Object.values(CONTEXTS)) {
      for (const s of LADDER) {
        const L = letteringLimitsAt(s);
        if (s >= 0.5) expect(L).toEqual(LETTERING_LIMITS);
        const p = letteringPlacement(s, ctx);
        expect(p.rotMaxDeg).toBeLessThanOrEqual(L.maxRotDeg);
        expect(p.rotSdDeg * 2.5).toBeLessThanOrEqual(L.maxRotDeg + 1e-6);
        expect(p.baselineMaxFrac).toBeLessThanOrEqual(L.maxBaselineFrac);
        expect(p.lineDriftMaxFrac).toBeLessThanOrEqual(L.maxLineDriftFrac);
        expect(p.gapMinScale).toBeGreaterThanOrEqual(L.minGapScale);
        expect(p.gapMaxScale).toBeLessThanOrEqual(L.maxGapScale);
        expect(p.gapMinScale).toBeLessThanOrEqual(1);
        expect(p.gapMaxScale).toBeGreaterThanOrEqual(1);
        // a squeezed line end still leaves the level's smallest gap
        expect(1 - p.squeezeFrac).toBeGreaterThanOrEqual(L.minGapScale - EPS);
        expect(p.squeezeChance).toBeLessThanOrEqual(1);
      }
    }
  });

  it('from Weekend crafter up a cutting fault on a small letter is never longer than 40 % of its stroke', () => {
    for (const task of ['scissors.letters', 'knife.letters'] as const) {
      for (const featureMm of [1, 2, 4, 8]) {
        for (const s of LADDER.filter((v) => v >= LETTERING_READABLE_FROM)) {
          const r = taskSkill(s, task, { featureMm });
          for (const [k, f] of Object.entries(r.faults)) {
            if (faultSpec(task, k).smallWorkCap && f.sizeUnit === 'mm') expect(f.sizeHi, `${task} ${k}`).toBeLessThanOrEqual(L_EVENT * featureMm + EPS);
          }
        }
      }
    }
  });

  it('the default keeps about today\'s scatter; a Master sets letters on a line; God-like exactly', () => {
    const w = letteringPlacement(0.5);
    expect(w.rotSdDeg).toBeGreaterThan(1.5);
    expect(w.rotSdDeg).toBeLessThan(3.2);
    expect(w.squeezeChance).toBeLessThan(0.02);
    expect(letteringPlacement(0.75).rotSdDeg).toBeLessThan(1);
    const g = letteringPlacement(1);
    expect(g.rotSdDeg).toBe(0);
    expect(g.rotMaxDeg).toBe(0);
    expect(g.gapMinScale).toBe(1);
    expect(g.gapMaxScale).toBe(1);
    expect(g.lineDriftFrac).toBe(0);
  });
});
const L_EVENT = LETTERING_LIMITS.maxEventFrac;

describe('skillTasks: how often and how big are separate', () => {
  it('a skilled maker has fewer accidents, but an accident still looks like one', () => {
    for (const task of TASK_IDS) {
      const d = taskSkill(0, task);
      const m = taskSkill(0.75, task);
      for (const [k, fm] of Object.entries(m.faults)) {
        const spec = faultSpec(task, k);
        if (spec.mark || fm.rate === 0) continue;
        const fd = d.faults[k];
        // never smaller than the eye can see
        expect(fm.sizeHi, `${task} ${k}`).toBeGreaterThanOrEqual(spec.size.minVisible);
        expect(fm.sizeLo, `${task} ${k}`).toBeGreaterThanOrEqual(Math.min(spec.size.minVisible, fm.sizeHi));
        // what is left to see has grown rarer by more than it has grown smaller
        expect(fm.visibleRate / fd.visibleRate, `${task} ${k}`).toBeLessThan(fm.sizeHi / fd.sizeHi);
      }
    }
  });

  it('between Daycare and Weekend crafter an accident loses far more of its rate than of its size', () => {
    const d = taskSkill(0, 'tidy.hands').faults.fingerprint;
    const w = taskSkill(0.5, 'tidy.hands').faults.fingerprint;
    expect(w.rate / d.rate).toBeLessThan(0.2);
    expect(w.sizeHi / d.sizeHi).toBeGreaterThan(0.6);
  });

  it('the maker puts right more of their faults as tidiness and patience grow', () => {
    const f = (s: number) => taskSkill(s, 'glue.hot').faults.string;
    expect(f(0).fixShare).toBeLessThan(0.01);
    expect(f(0.75).fixShare).toBeCloseTo(0.9, 6);
    expect(f(0.75).visibleRate).toBeLessThan(0.1 * f(0.75).rate + EPS);
  });
});

describe('skillTasks: hot glue is never an even bead with a neat tip for a real hand', () => {
  it('ridge and ends stay uneven up to Master, in every context', () => {
    for (const ctx of Object.values(CONTEXTS)) {
      for (const s of LADDER.filter((v) => v <= 0.75)) {
        const r = taskSkill(s, 'glue.hot', ctx);
        expect(r.measures.ridgeHeightCv.value).toBeGreaterThanOrEqual(0.2 - EPS);
        expect(r.measures.ridgeWanderFrac.value).toBeGreaterThanOrEqual(0.12 - EPS);
        expect(r.measures.startLopsidedFrac.value).toBeGreaterThanOrEqual(0.15 - EPS);
        expect(r.faults.messyEnd.rate).toBeGreaterThanOrEqual(0.45 - EPS);
      }
    }
  });

  it('strings are rare for a Master but a worked end is still common', () => {
    const m = taskSkill(0.75, 'glue.hot').faults;
    expect(m.string.visibleRate).toBeLessThan(0.05);
    expect(m.messyEnd.visibleRate).toBeGreaterThan(0.4);
  });
});

describe('skillTasks: deterministic', () => {
  it('the same input gives the same output', () => {
    for (const task of TASK_IDS) {
      for (const s of [0, 0.13, 0.5, 0.77, 1]) {
        expect(taskSkill(s, task, CONTEXTS.everythingHard)).toEqual(taskSkill(s, task, CONTEXTS.everythingHard));
      }
    }
    expect(tapeLay(0.3, { lengthMm: 25 })).toEqual(tapeLay(0.3, { lengthMm: 25 }));
    expect(letteringPlacement(0.3)).toEqual(letteringPlacement(0.3));
  });

  it('bad input is clamped, never NaN', () => {
    for (const s of [-1, 2, NaN, Infinity]) {
      const r = taskSkill(s, 'scissors.curve', { radiusMm: NaN, lengthMm: -5, featureMm: 0, hurry: 9, fatigue: NaN });
      expect(Number.isFinite(r.ability)).toBe(true);
      for (const m of Object.values(r.measures)) expect(Number.isFinite(m.value)).toBe(true);
      for (const f of Object.values(r.faults)) expect(Number.isFinite(f.rate)).toBe(true);
    }
  });

  it('a maker and a piece are pure functions of the seed', () => {
    for (const seed of [0, 1, 42, 123456789]) {
      expect(makerTraits(seed)).toEqual(makerTraits(seed));
      expect(pieceState(seed, 'layer-a', 3, 20)).toEqual(pieceState(seed, 'layer-a', 3, 20));
    }
    expect(pieceState(7, 'layer-a')).not.toEqual(pieceState(7, 'layer-b'));
  });

  it('about one maker in ten is left-handed and about one piece in five is rushed', () => {
    let left = 0;
    let rushed = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) {
      if (makerTraits(i).leftHanded) left++;
      const p = pieceState(99, `piece-${i}`);
      expect(p.hurry).toBeGreaterThanOrEqual(0);
      expect(p.hurry).toBeLessThanOrEqual(1);
      if (p.hurry > 0.15) rushed++;
    }
    expect(left / n).toBeGreaterThan(0.07);
    expect(left / n).toBeLessThan(0.13);
    expect(rushed / n).toBeGreaterThan(0.16);
    expect(rushed / n).toBeLessThan(0.24);
  });

  it('tiredness only sets in late in a long card', () => {
    expect(pieceState(1, 'a', 0, 50).fatigue).toBe(0);
    expect(pieceState(1, 'a', 8, 50).fatigue).toBe(0);
    expect(pieceState(1, 'a', 45, 50).fatigue).toBe(1);
    expect(pieceState(1, 'a', 0, 1).fatigue).toBe(0);
  });

  it('a rushed, tired piece is worse at every task that can go wrong, at the same level', () => {
    for (const task of TASK_IDS) {
      const calm = taskSkill(0.5, task);
      const rushed = taskSkill(0.5, task, { hurry: 1, fatigue: 1 });
      expect(rushed.clumsiness, task).toBeGreaterThanOrEqual(calm.clumsiness - EPS);
    }
    expect(taskSkill(0.5, 'scissors.curve', { hurry: 1 }).clumsiness).toBeGreaterThan(taskSkill(0.5, 'scissors.curve').clumsiness);
  });
});

describe('skillTasks: the kit', () => {
  it('a higher level never loses an accessory, and no level lacks a tool', () => {
    let prev = kitFor(0);
    for (const s of LADDER.slice(1)) {
      const k = kitFor(s);
      for (const key of ['ruler', 'tapeDispenser', 'boneFolder', 'cuttingMat', 'tweezers'] as const) {
        if (prev[key]) expect(k[key], `${key} @ ${s}`).toBe(true);
      }
      expect(k.glueNozzleMm).toBeLessThanOrEqual(prev.glueNozzleMm + EPS);
      expect(k.scissorsBladeMm).toBeGreaterThan(0);
      prev = k;
    }
    expect(kitFor(0).ruler).toBe(false);
    expect(kitFor(0.5).ruler).toBe(true);
    expect(kitFor(0.5).tapeDispenser).toBe(true);
    expect(kitFor(0.75).boneFolder).toBe(true);
  });

  it('is used on more and more pieces as skill rises, and no piece changes all at once', () => {
    for (const tool of ['ruler', 'tapeDispenser', 'boneFolder'] as const) {
      const [from, to] = KIT_RANGE[tool];
      const seeds = Array.from({ length: 200 }, (_, i) => 7 + 31 * i);
      let share = 0;
      for (let s = 0; s <= 1.0001; s += 0.01) {
        const use = seeds.map((x) => kitUse(s, tool, x));
        const now = use.reduce((a, b) => a + b, 0) / seeds.length;
        if (s <= from) expect(now, `${tool} @ ${s}`).toBe(0);
        if (s >= to) expect(now, `${tool} @ ${s}`).toBe(1);
        expect(now - share).toBeGreaterThanOrEqual(-EPS);
        expect(now - share).toBeLessThan(0.15);
        // one piece, one step of the slider
        for (const x of seeds) expect(kitUse(s + 0.01, tool, x) - kitUse(s, tool, x)).toBeLessThan(0.2);
        share = now;
      }
      // half way some pieces are made with it and some are not
      const mid = seeds.map((x) => kitUse((from + to) / 2, tool, x));
      expect(mid.filter((u) => u < 0.5).length).toBeGreaterThan(20);
      expect(mid.filter((u) => u > 0.5).length).toBeGreaterThan(20);
    }
  });
});

describe('skillTasks: every task is well formed', () => {
  it('has a channel, needs, a worst that is no better than its master, and a visible size', () => {
    for (const task of TASK_IDS) {
      const t = TASKS[task];
      expect(Object.keys(t.needs).length, task).toBeGreaterThan(0);
      for (const [k, m] of Object.entries(t.measures as Record<string, { worst: number; master: number }>)) {
        expect(m.worst, `${task} ${k}`).toBeGreaterThanOrEqual(m.master);
        expect(m.master, `${task} ${k}`).toBeGreaterThanOrEqual(0);
      }
      for (const [k, f] of Object.entries(t.faults as Record<string, FaultSpec>)) {
        expect(f.rate.worst, `${task} ${k}`).toBeGreaterThanOrEqual(f.rate.master);
        expect(f.size.worst, `${task} ${k}`).toBeGreaterThanOrEqual(f.size.master);
        expect(f.size.minVisible, `${task} ${k}`).toBeGreaterThan(0);
        expect(f.trigger.length, `${task} ${k}`).toBeGreaterThan(10);
      }
    }
  });
});
