#!/usr/bin/env node
/**
 * The Edge shadow mutation list (docs/EDGE_OCCLUSION.md section 8, "Mutation tests"): each mutation breaks ONE thing in the
 * GLSL the page is served, by a string replacement in the module text through page.route (see withDemo in lib.mjs: no file is
 * edited, the dev server is untouched), runs the profile gates, and requires the gate NAMED for the mutation to FAIL. A
 * mutation whose pattern is not in the served text (the shader of lane E1 has other spellings) is a SKIP with that reason,
 * never a pass. The unmutated run must have no FAIL first, else the list is not trusted.
 *
 *   node tests/edgeao/mutations.mjs [--only M1,M3] [--S 4] [--force]
 *
 * The pure counterpart (the same faults in a TypeScript model of the profile) runs in vitest:
 * src/render/__tests__/edgeOcclusionMutations.test.ts. Each shader run takes about 1 to 2 minutes (the profile gates).
 *
 * Two targets: edgeOcclusion.ts (the laws, interpolated into the shadow shader: patterns below are exact) and shadow.ts (the
 * combine and the draw gates, lane E1: M7 to M9 are exact in the landed shadow.ts, M10 in Renderer.drawPiece's later-slot loop).
 */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flag, gpuBlocked, log, reporter } from './lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const rep = reporter('edgeao-mutations');
const LAW = '/src/render/edgeOcclusion.ts';
const SHD = '/src/render/shaders/shadow.ts';
const REN = '/src/render/Renderer.ts';

/** id, what, target module, from -> to (exact, once), the profile gates that must go FAIL. */
export const MUTATIONS = [
  { id: 'M1', what: 'remove the shift (the ring is symmetric about the edge)', target: LAW,
    from: 'return (EO_SHIFT0 + EO_SHIFTR * R / EO_RCAP) * (1.0 - EO_SOFTK', to: 'return 0.0 * (1.0 - EO_SOFTK', gates: ['G7'] },
  { id: 'M2', what: 'flip the shift sign (the shadow lands on the lit side)', target: LAW,
    from: 'return (EO_SHIFT0 + EO_SHIFTR * R / EO_RCAP) * (1.0 - EO_SOFTK', to: 'return -(EO_SHIFT0 + EO_SHIFTR * R / EO_RCAP) * (1.0 - EO_SOFTK', gates: ['G7', 'G6'] },
  { id: 'M3', what: 'E0 = 0 (a narrower ring for thin sheets)', target: LAW,
    from: 'sqrt(max(h, 0.0) + EO_E0)', to: 'sqrt(max(h, 0.0))', gates: ['G6'],
    known: 'a 10 % narrower ring is inside the GPU-vs-model tolerance (the 13-tap disc is already 8 % wider than the analytic one); the pure model test edgeOcclusionMutations.test.ts kills it' },
  { id: 'M4', what: 'drop the (1 - exp(-h/G0)) factor (the ring jumps on at the discard)', target: LAW,
    from: ' * (1.0 - exp(-x / EO_G0))', to: '', gates: ['G6', 'G16'],
    known: 'it changes the foot of a 0.14 mm sheet by 6 %, inside the GPU-vs-model tolerance; the pure model test kills it' },
  { id: 'M5', what: 'drop the cap (Deep removes all the ambient)', target: LAW,
    from: 'return min(eoO0(h) * pow(n, EO_GAMMA) * k, EO_CAP);', to: 'return eoO0(h) * pow(n, EO_GAMMA) * k;', gates: ['G10', 'G16'] },
  { id: 'M6', what: 'ring twice as strong (the strength applied twice)', target: LAW,
    from: 'return min(eoO0(h) * pow(n, EO_GAMMA) * k, EO_CAP);', to: 'return min(eoO0(h) * pow(n, EO_GAMMA) * k * 2.0, EO_CAP);', gates: ['G6', 'G10'] },
  { id: 'M7', what: 'drop the ambient (the ring multiplies the full light)', target: SHD,
    from: '- (vec3(1.0) - u_sTint[0]) * ao;', to: '- ao;', gates: ['G6', 'G10'] },
  { id: 'M8', what: 'dh where h is meant (a lifted corner gets no deeper ring)', target: SHD,
    from: 'float eoH = dh2; ', to: 'float eoH = dh; ', gates: ['G16'] },
  { id: 'M9', what: 'no clip zeroing (a ring past the card edge, on the table)', target: SHD,
    from: 'ao *= 1.0 - step(0.0, max(bd.x, bd.y));', to: '', gates: ['G8', 'G9'],
    known: 'needs a piece over the card edge with the table showing; the strip card has none (no probe yet)' },
  { id: 'M10', what: 'double draw for later light slots (the ring counted twice)', target: REN,
    from: '.f("u_edgeK", 0)', to: '.f("u_edgeK", edgeK)', gates: ['G16'] },
];

if (await gpuBlocked(rep, MUTATIONS.map((m) => [m.id, `${m.what} -> ${m.gates.join('/')} must FAIL`]))) {
  rep.done();
  process.exit(0);
}

const only = flag('only') && flag('only') !== true ? String(flag('only')).split(',') : null;
const S = String(flag('S', '4'));

function runProfile(mut) {
  const env = { ...process.env };
  if (mut) env.EDGEAO_MUTATION = JSON.stringify({ target: mut.target, from: mut.from, to: mut.to });
  const args = [join(HERE, 'profile.mjs'), '--S', S, '--only', (mut ? mut.gates : ['G6', 'G7', 'G8', 'G9', 'G10', 'G16']).join(',')];
  if (has('force')) args.push('--force');
  const r = spawnSync(process.execPath, args, { env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 15 * 60 * 1000 });
  return { out: `${r.stdout ?? ''}${r.stderr ?? ''}`, status: r.status };
}
function has(n) { return process.argv.includes(`--${n}`); }

log('baseline (unmutated): must have no FAIL');
const base = runProfile(null);
const baseFails = base.out.split('\n').filter((l) => l.startsWith('FAIL'));
rep.check('M0', 'the unmutated profile gates have no FAIL', baseFails.length === 0, { fails: baseFails.length });
if (baseFails.length) {
  for (const l of baseFails.slice(0, 10)) console.log(`  ${l}`);
  rep.done();
  process.exit(1);
}
for (const m of MUTATIONS) {
  if (only && !only.includes(m.id)) continue;
  log(`${m.id}: ${m.what}`);
  const r = runProfile(m);
  if (/MUTATION-MISS/.test(r.out)) { rep.skip(m.id, `${m.what} -> ${m.gates.join('/')} must FAIL`, `the pattern is not in the served ${m.target} (spelling differs in the landed shader; update the list)`); continue; }
  const failed = r.out.split('\n').filter((l) => l.startsWith('FAIL')).map((l) => l.split(' ')[1]);
  const named = m.gates.filter((g) => failed.includes(g));
  if (m.known && named.length === 0) { rep.info(m.id, `${m.what}: SURVIVES the GPU gates (known: ${m.known})`, { failedGates: [...new Set(failed)].join(',') || 'none' }); continue; }
  rep.check(m.id, `${m.what}: killed by ${m.gates.join(' or ')}`, named.length > 0, { failedGates: [...new Set(failed)].join(',') || 'none' });
}
rep.done();
