#!/usr/bin/env node
/**
 * The Edge fibres mutation list (docs/EDGE_FIBRES.md section 11.2, G14): each mutation breaks ONE thing in the module text the page
 * is served, by a string replacement through page.route (see withDemo in lib.mjs: no file is edited, the dev server is untouched),
 * runs the gate scripts, and requires the gate NAMED for the mutation to FAIL. A mutation whose pattern is not in the served text
 * (the shader of lane F1 has other spellings, or the target lives in a file F1 has not written yet) is a SKIP with that reason,
 * never a pass. The unmutated run must have no FAIL first, else the list is not trusted.
 *
 *   node tests/fibres/mutations.mjs [--only M1,M3] [--force]
 *
 * The pure counterpart (the same faults in the TypeScript reference) runs in vitest: src/render/__tests__/edgeFibres.test.ts (the
 * mutation checks of the footprint rule and the orientation divisor). Targets: edgeFibres.ts (the laws, interpolated into the piece
 * shader: patterns below are exact for the GLSL text) and the piece shader / Renderer of lane F1 (M5, M6: undefined until it lands).
 */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flag, gpuBlocked, has, log, reporter } from './lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const rep = reporter('fibres-mutations');
const LAW = '/src/render/edgeFibres.ts';

/** id, what, target module, from -> to (exact, once), the gates that must go FAIL, the script that runs them. */
export const MUTATIONS = [
  { id: 'M1', what: 'remove the footprint rule wE (hairs thinner than a pixel flicker with the zoom)', target: LAW,
    from: 'float wE = max(W, EF_PIXW * pixMm);', to: 'float wE = W;', gates: ['G4'], script: 'parity.mjs' },
  { id: 'M2', what: 'hash on the pixel position (the hairs move when the view moves)', target: LAW,
    from: 'vec4 h = hash42(vec2(efKeyX(cell.x, seed), efKeyY(cell.y, float(c), seed)));',
    to: 'vec4 h = hash42(vec2(efKeyX(cell.x, seed) + floor(gl_FragCoord.x * 0.01), efKeyY(cell.y, float(c), seed)));', gates: ['G4', 'G5'], script: 'parity.mjs' },
  { id: 'M3', what: 'drop the short class S of the nested loop (no fine fuzz)', target: LAW,
    from: '    if (q.y > 0.0) {\n      float C = q.x;', to: '    if (q.y > 0.0 && c == 1) {\n      float C = q.x;', gates: ['G1'], script: 'profile.mjs' },
  { id: 'M4', what: "remove the setting's subset threshold (a fresh draw per setting: the sets are not nested)", target: LAW,
    from: '>= hj.w) {', to: '>= h2.x) {', gates: ['G8'], script: 'profile.mjs' },
  { id: 'M5', what: 'let hairs write geomA (the Edge shadow ring would grow hairs)', target: null,
    from: null, to: null, gates: ['G9'], script: 'profile.mjs', why: 'the geomA writer is lane F1 (render/shaders/piece.ts): the pattern is added when it lands' },
  { id: 'M6', what: 'skip the quad extension (hairs clipped at the old 0.6 mm margin)', target: null,
    from: null, to: null, gates: ['G9', 'G1'], script: 'profile.mjs', why: 'the quad extension is lane F1 (Renderer.ts / piece.ts): the pattern is added when it lands' },
  { id: 'M7', what: 'make a cell size depend on pixMm (the tornFibres fault)', target: LAW,
    from: 'vec2 cell = floor((foot + tng * (float(k) * C)) / C);',
    to: 'float Cm = C * (1.0 + 20.0 * pixMm);\n        vec2 cell = floor((foot + tng * (float(k) * Cm)) / Cm);', gates: ['G4'], script: 'parity.mjs' },
  { id: 'M8', what: 'freeze the stroke width at one canvas pixel (hairs stop resolving at S 8)', target: LAW,
    from: 'float wE = max(W, EF_PIXW * pixMm);', to: 'float wE = EF_PIXW * pixMm;', gates: ['G1'], script: 'profile.mjs' },
  { id: 'M9', what: 'drop the orientation divisor of section 3.2 (a 45 degree edge above the band)', target: LAW,
    from: 'float efDiv(float tx, float ty) { return abs(tx) + abs(ty); }', to: 'float efDiv(float tx, float ty) { return 1.0; }', gates: ['G6'], script: 'parity.mjs',
    known: 'a vertical edge has divisor 1 either way; the slanted-edge sampler of lane F3 turns this into a gate (the pure property test kills it today)' },
  { id: 'M10', what: 'swap the skill factor sign (Daycare cuts cleaner than God-like)', target: LAW,
    from: 'clamp(0.5 + 2 * (1 - s) * row.dullK * fuzzOf(paper), 0.5, 3)', to: 'clamp(0.5 + 2 * s * row.dullK * fuzzOf(paper), 0.5, 3)', gates: ['G7'], script: 'profile.mjs' },
];

if (await gpuBlocked(rep, MUTATIONS.map((m) => [m.id, `${m.what} -> ${m.gates.join('/')} must FAIL`]))) {
  rep.done();
  process.exit(0);
}

const only = flag('only') && flag('only') !== true ? String(flag('only')).split(',') : null;

function run(script, mut, gates) {
  const env = { ...process.env };
  if (mut) env.FIBRES_MUTATION = JSON.stringify({ target: mut.target, from: mut.from, to: mut.to });
  const args = [join(HERE, script)];
  if (gates) args.push('--only', gates.join(','));
  if (has('force')) args.push('--force');
  const r = spawnSync(process.execPath, args, { env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 15 * 60 * 1000 });
  return { out: `${r.stdout ?? ''}${r.stderr ?? ''}`, status: r.status };
}

log('baseline (unmutated): must have no FAIL');
const base = ['profile.mjs', 'parity.mjs'].map((s) => run(s, null, null)).map((r) => r.out).join('\n');
const baseFails = base.split('\n').filter((l) => l.startsWith('FAIL'));
rep.check('M0', 'the unmutated gate scripts have no FAIL', baseFails.length === 0, { fails: baseFails.length });
if (baseFails.length) {
  for (const l of baseFails.slice(0, 10)) console.log(`  ${l}`);
  rep.done();
  process.exit(1);
}
for (const m of MUTATIONS) {
  if (only && !only.includes(m.id)) continue;
  if (!m.from) { rep.skip(m.id, `${m.what} -> ${m.gates.join('/')} must FAIL`, m.why); continue; }
  log(`${m.id}: ${m.what}`);
  const r = run(m.script, m, null);
  if (/MUTATION-MISS/.test(r.out)) { rep.skip(m.id, `${m.what} -> ${m.gates.join('/')} must FAIL`, `the pattern is not in the served ${m.target} (the spelling differs in the landed shader; update the list)`); continue; }
  const failed = r.out.split('\n').filter((l) => l.startsWith('FAIL')).map((l) => l.split(' ')[1]);
  const named = m.gates.filter((g) => failed.includes(g));
  if (m.known && named.length === 0) { rep.info(m.id, `${m.what}: SURVIVES the GPU gates (known: ${m.known})`, { failedGates: [...new Set(failed)].join(',') || 'none' }); continue; }
  rep.check(m.id, `${m.what}: killed by ${m.gates.join(' or ')}`, named.length > 0, { failedGates: [...new Set(failed)].join(',') || 'none' });
}
rep.done();
