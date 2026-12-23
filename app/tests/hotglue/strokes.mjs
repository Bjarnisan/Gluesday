// The strokes the quick hot-glue shape is measured on against the slow one (match.mjs): dots, dabs, short and long lines,
// bent lines and curves, of 2 to 7 mm, at the five skill levels, each with its own seed. Every third stroke is HELD BACK
// (the check set): nothing is tuned on it.
import { SKILL_LADDER } from '../../src/model/skill.ts';
import { strokeJob } from '../../src/glue/hotSim/stroke.ts';

export const LEVELS = SKILL_LADDER.map((s) => ({ name: s.name, value: s.value }));

/** A number generator from a seed (mulberry32). */
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const KINDS = [['dot', 8], ['dab', 10], ['short', 12], ['long', 12], ['bent', 11], ['curve', 11]];

function path(kind, r) {
  const ang = r() * 2 * Math.PI, ux = Math.cos(ang), uy = Math.sin(ang);
  const line = (L) => [[0, 0], [ux * L, uy * L]];
  if (kind === 'dot') return [[0, 0]];
  if (kind === 'dab') return line(1.5 + 4.5 * r());
  if (kind === 'short') return line(6 + 14 * r());
  if (kind === 'long') return line(30 + 80 * r());
  if (kind === 'bent') {
    const p = [[0, 0]], n = 2 + Math.floor(3 * r());
    let a = ang;
    for (let i = 0; i < n; i++) { const L = 10 + 25 * r(), [x, y] = p[p.length - 1]; p.push([x + Math.cos(a) * L, y + Math.sin(a) * L]); a += (r() < 0.5 ? -1 : 1) * (0.5 + 1.3 * r()); }
    return p;
  }
  // a curve: an arc or an S, sampled every 2 mm as a drawn line is
  const L = 20 + 70 * r(), bend = (r() < 0.5 ? -1 : 1) * (0.5 + 2.5 * r()) / L, s = r() < 0.4, p = [];
  let x = 0, y = 0, a = ang;
  for (let d = 0; d <= L + 1e-9; d += 2) {
    p.push([x, y]);
    a += 2 * bend * (s && d > L / 2 ? -1 : 1);
    x += 2 * Math.cos(a); y += 2 * Math.sin(a);
  }
  return p;
}

/** All the jobs: { id, kind, level (name), set ('tune' | 'check'), job }. `per` strokes per level and kind's share. */
export function makeJobs(scale = 1) {
  const out = [], r = rng(20261223);
  let n = 0;
  for (const lv of LEVELS)
    for (const [kind, count] of KINDS)
      for (let i = 0; i < Math.max(1, Math.round(count * scale)); i++) {
        const pts = path(kind, r), width = 2 + 5 * r(), seed = 1 + Math.floor(r() * 1e6);
        out.push({ id: n, kind, level: lv.name, set: n % 3 === 2 ? 'check' : 'tune', job: strokeJob(pts, width, lv.value, seed).job });
        n++;
      }
  return out;
}
