/**
 * Scissors v2, other tools (knife, torn, burned, folded, pinking, deckle): every tool spans the skill ladder.
 * Deviation is measured against the region rings the tool followed (metrics.ts devSeries; discrete events and
 * gross spans excluded; torn / burned on the sigma .5 mm low-passed edge; subject corners excluded for the knife,
 * whose mitres are measured separately). Levels are LADDER values (look.cut.skill).
 */
import { asResearch } from '../../model/skill';
import { describe, expect, it } from 'vitest';
import { cutPiece, lastCutDebug, setCutDebug } from '..';
import { circleRing, lookFor, maskFromRings, MM, source, starRing, treeRing } from './fixtures';
import { devSeries, devStats, mitreLimitMm, mitrePoint, subjectCorners, type CutEvent } from '../metrics';
import { perimeter, signedArea } from '../../geometry/polygon';
import type { CutToolId, Vec2 } from '../../model/types';
import type { CutResult } from '../../build/types';

function shape(name: 'tree' | 'disc' | 'star', sizeMm: number) {
  const S = Math.round(sizeMm * MM), pad = Math.round(S * 0.3), W = S + 2 * pad;
  const ring = name === 'tree' ? treeRing(S, pad, pad) : name === 'disc' ? circleRing(W / 2, W / 2, S / 2, 720) : starRing(W / 2, W / 2, S / 2, S / 4.5);
  const outline = [ring.map((p) => [p[0] - W / 2, p[1] - W / 2] as Vec2)];
  return { mask: maskFromRings([ring], W, W), outline };
}

interface Run {
  cut: CutResult;
  region: Vec2[][];
  events: CutEvent[];
  outline: Vec2[][];
  marginMm: number;
}
const runs = new Map<string, Run>();
/** One cut and what it told. Several tests look at the same one: it is made once, and none of them changes it. */
function run(tool: CutToolId, ladder: number, sh: 'tree' | 'disc' | 'star', seed: number, sizeMm = 100): Run {
  const key = [tool, ladder, sh, seed, sizeMm].join(' '), r = runs.get(key) ?? cutAnew(tool, ladder, sh, seed, sizeMm);
  runs.set(key, r);
  return r;
}
function cutAnew(tool: CutToolId, ladder: number, sh: 'tree' | 'disc' | 'star', seed: number, sizeMm = 100): Run {
  const { mask, outline } = shape(sh, sizeMm);
  const look = lookFor(tool, ladder, { seed });
  setCutDebug(true);
  const cut = cutPiece(source(mask, look, { outline }), MM);
  const r: Run = { cut, region: (lastCutDebug.region ?? []) as Vec2[][], events: [...((lastCutDebug.events ?? []) as CutEvent[])], outline, marginMm: look.cut.marginMm };
  setCutDebug(false);
  return r;
}

/** dev stats of one run (subject convex corners excluded for the blade tools: their mitres are measured apart). */
function dev(tool: CutToolId, r: Run) {
  const lp = tool === 'torn' || tool === 'burned' ? 0.5 : 0;
  // pinking / deckle: the tooth-tip envelope (one period running max, smoothed) minus the nominal tooth depth
  const envelope = tool === 'pinking' ? { periodMm: 4.6, depthMm: 1.1 } : tool === 'deckle' ? { periodMm: 8.3, depthMm: 0.65 } : undefined;
  const ser = devSeries(r.cut, { rings: r.region }, MM, { events: r.events, lowPassMm: lp, outerOnly: true, envelope });
  if (tool === 'knife' || tool === 'pinking' || tool === 'deckle') {
    const cs = subjectCorners(r.outline, MM).filter((c) => c.convex);
    for (const sr of ser)
      for (let i = 0; i < sr.s.n; i++)
        for (const c of cs) {
          const mp = mitrePoint(c, r.marginMm, MM);
          const R = (r.marginMm + 1.5) * MM + Math.hypot(mp[0] - c.p[0], mp[1] - c.p[1]);
          if (Math.hypot(sr.s.x[i] - c.p[0], sr.s.y[i] - c.p[1]) < R) {
            sr.incl[i] = 0;
            break;
          }
        }
  }
  return devStats(ser);
}

function avgDev(tool: CutToolId, ladder: number, seeds = [1, 2, 3], shapes: ('tree' | 'disc' | 'star')[] = ['tree', 'disc']) {
  let rms = 0, meanAbs = 0, p95 = 0, hp = 0, n = 0;
  for (const sh of shapes)
    for (const seed of seeds) {
      const d = dev(tool, run(tool, ladder, sh, seed));
      if (!(d.n > 50)) continue;
      // pinking / deckle: the envelope's nominal depth is approximate (narrow parts get shallower teeth): spread only
      rms += tool === 'pinking' || tool === 'deckle' ? Math.sqrt(Math.max(0, d.rms * d.rms - d.mean * d.mean)) : d.rms;
      meanAbs += d.meanAbs;
      p95 += d.p95;
      hp += d.highPass;
      n++;
    }
  return { rms: rms / n, meanAbs: meanAbs / n, p95: p95 / n, hp: hp / n };
}

const LEVELS = [0, 0.25, 0.5, 0.75, 1];
const DISCRETE = (e: CutEvent) => e.kind !== 'gross';

describe('every non-scissors tool spans the ladder', () => {
  for (const tool of ['knife', 'torn', 'burned', 'pinking', 'deckle'] as const)
    it(`${tool}: deviation falls from Daycare to God-like`, () => {
      const v = LEVELS.map((s) => avgDev(tool, s, [1, 2]).rms);
      for (let i = 1; i < v.length; i++) expect(v[i], `${tool} ${LEVELS[i]} vs ${LEVELS[i - 1]}: ${v.map((x) => x.toFixed(3)).join(' ')}`).toBeLessThan(v[i - 1]);
      // Daycare is a different world from Master paper artist
      expect(v[0] / v[3]).toBeGreaterThan(5);
    }, 120000);

  it('knife: Master almost perfect with a hand trace, God-like exact', () => {
    const m = avgDev('knife', 0.75);
    expect(m.meanAbs).toBeLessThan(0.08);
    expect(m.p95).toBeLessThan(0.2);
    expect(m.hp).toBeGreaterThan(0.02);
    const g = avgDev('knife', 1);
    expect(g.meanAbs).toBeLessThan(0.02);
    expect(g.p95).toBeLessThan(0.05);
  }, 120000);

  it('knife: God-like mitres sit on the mitre point of the subject corner', () => {
    const r = run('knife', 1, 'tree', 3);
    const cs = subjectCorners(r.outline, MM).filter((c) => c.convex && c.turn < 2.5);
    const errs: number[] = [];
    for (const c of cs) {
      const mp = mitrePoint(c, r.marginMm, MM);
      if (Math.hypot(mp[0] - c.p[0], mp[1] - c.p[1]) / MM > mitreLimitMm(r.marginMm, asResearch(1))) continue;
      let best = Infinity;
      for (const ring of r.cut.rings) for (let i = 0; i < ring.length; i++) best = Math.min(best, distSeg(mp, ring[i], ring[(i + 1) % ring.length]));
      errs.push(best / MM);
    }
    expect(errs.length).toBeGreaterThan(3);
    const mean = errs.reduce((a, b) => a + b, 0) / errs.length;
    expect(mean).toBeLessThan(0.1);
  });

  it('knife low end: stabs, drag tags, overcuts at most concave corners, a hanging tab on big pieces', () => {
    for (const s of [0, 0.25]) {
      const kinds: Record<string, number> = {};
      let concave = 0, tabs = 0;
      for (const seed of [1, 2, 3, 4]) {
        const r = run('knife', s, 'tree', seed);
        for (const e of r.events) kinds[e.kind] = (kinds[e.kind] ?? 0) + 1;
        concave += subjectCorners(r.outline, MM).filter((c) => !c.convex).length;
        tabs += r.events.some((e) => e.kind === 'tab') ? 1 : 0;
      }
      expect(kinds.stab ?? 0, `stabs at ${s}`).toBeGreaterThan(4);
      expect(kinds.tag ?? 0, `tags at ${s}`).toBeGreaterThan(2);
      expect(tabs, `pieces with a hanging tab at ${s}`).toBe(4);
      expect(kinds.overcut ?? 0, `overcuts at ${s}`).toBeGreaterThanOrEqual(0.6 * concave);
    }
  }, 60000);

  it('torn and burned: Master within the design gates, God-like near the line', () => {
    const tm = avgDev('torn', 0.75), tg = avgDev('torn', 1);
    // owner decision 22 Dec: a Master strays about a third of a mm from the line on average (measured .34 / p95 .82; was .3 / .8)
    expect(tm.meanAbs).toBeLessThan(0.4);
    expect(tm.p95).toBeLessThan(0.95);
    expect(tg.meanAbs).toBeLessThan(0.1);
    expect(tg.p95).toBeLessThan(0.25);
    const bm = avgDev('burned', 0.75), bg = avgDev('burned', 1);
    expect(bm.meanAbs).toBeLessThan(0.25);
    expect(bm.p95).toBeLessThan(0.6);
    expect(bg.meanAbs).toBeLessThan(0.08);
    expect(bg.p95).toBeLessThan(0.2);
  }, 120000);

  it('God-like: no mistakes at all (no discrete events, no gross wanders)', () => {
    for (const tool of ['knife', 'torn', 'burned', 'folded', 'pinking', 'deckle', 'laser'] as const)
      for (const sh of ['tree', 'star'] as const) {
        const r = run(tool, 1, sh, 5);
        const bad = r.events.filter((e) => e.kind !== 'dogear' && e.kind !== 'relief');
        expect(bad.map((e) => e.kind), `${tool} ${sh}`).toEqual([]);
        expect(r.cut.slits.length, `${tool} ${sh} slits`).toBe(0);
      }
  });

  it('burned: Master bites rare and shallow; Daycare bites, flare-ups and burn-through', () => {
    let len = 0, bites = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const r = run('burned', 0.75, 'tree', seed);
      len += r.cut.rings.reduce((a, x) => a + perimeter(x), 0) / MM;
      bites += r.events.filter((e) => e.kind === 'bite' || e.kind === 'flare' || e.kind === 'dwell').length;
    }
    expect((100 * bites) / len).toBeLessThan(0.2);
    const kinds: Record<string, number> = {};
    for (const seed of [1, 2, 3]) for (const e of run('burned', 0, 'tree', seed).events) kinds[e.kind] = (kinds[e.kind] ?? 0) + 1;
    expect(kinds.bite ?? 0).toBeGreaterThan(3);
    expect((kinds.flare ?? 0) + (kinds.dwell ?? 0)).toBeGreaterThan(0);
  }, 60000);

  it('folded: crooked, bowed, messy dog-ears at the low end; regular at God-like', () => {
    const legsCv = (s: number) => {
      const legs: number[] = [];
      for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
        const r = run('folded', s, 'tree', seed, 160);
        for (const f of r.cut.flaps) if (f.length === 3) legs.push(Math.hypot(f[1][0] - f[0][0], f[1][1] - f[0][1]) / MM, Math.hypot(f[1][0] - f[2][0], f[1][1] - f[2][1]) / MM);
      }
      const m = legs.reduce((a, b) => a + b, 0) / Math.max(1, legs.length);
      const sd = Math.sqrt(legs.reduce((a, b) => a + (b - m) * (b - m), 0) / Math.max(1, legs.length));
      return { n: legs.length, cv: sd / m };
    };
    const lo = legsCv(0), hi = legsCv(1);
    expect(lo.n).toBeGreaterThan(4);
    expect(lo.cv).toBeGreaterThan(0.4);
    if (hi.n >= 4) expect(hi.cv).toBeLessThan(0.15);
    // God-like fold edges are straight: no bowed sub-segments (every crease is one straight fold)
    const g = run('folded', 1, 'disc', 2);
    const d = run('folded', 0, 'disc', 2);
    expect(g.cut.creases.length).toBeLessThan(d.cut.creases.length);
  }, 60000);

  it('is deterministic per seed at every level', () => {
    for (const tool of ['knife', 'torn', 'burned', 'folded', 'pinking', 'deckle'] as const)
      for (const s of [0, 0.5, 1]) {
        const a = cutAnew(tool, s, 'star', 9).cut, b = cutAnew(tool, s, 'star', 9).cut;
        expect(JSON.stringify(a)).toBe(JSON.stringify(b));
        for (const ring of a.rings) expect(Number.isFinite(signedArea(ring))).toBe(true);
      }
  }, 30000);

  it('discrete events are reported in the debug sink (low end)', () => {
    for (const tool of ['knife', 'torn', 'burned', 'pinking'] as const) {
      const r = run(tool, 0, 'tree', 2);
      expect(r.events.filter(DISCRETE).length, tool).toBeGreaterThan(0);
    }
  });
});

function distSeg(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
}
