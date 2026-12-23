#!/usr/bin/env node
/**
 * Mutation list of the TAPE edge shadow (docs/EDGE_FIBRES.md section 9, owner request U069): each mutation breaks ONE thing in the
 * tape shader / pass the page is served (a string replacement through page.route, nothing on disk is edited, see EDGEAO_MUTATION
 * in lib.mjs), runs tape.mjs restricted to the gate(s) NAMED for it, and requires that gate to FAIL. A pattern that is not in the
 * served text is a SKIP, never a pass. The unmutated run must have no FAIL first.
 *   node tests/edgeao/tape-mutations.mjs [--only TM1,TM3] [--force]
 */
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE, flag, gpuBlocked, log, reporter } from './lib.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const rep = reporter('edgeao-tape-mutations');
const SHD = '/src/glue/shaders.ts';
const PASS = '/src/glue/gluePass.ts';
const LAW = '/src/render/edgeOcclusion.ts';

export const MUTATIONS = [
  { id: 'TM1', what: 'drop the ambient (the ring multiplies the full light)', target: SHD,
    from: 'vec3(1.0 - shadow) - u_eoAmb * ringAo', to: 'vec3(1.0 - shadow) - vec3(ringAo)', gates: ['T1'],
    known: 'the strip card is lit mostly ambient so the difference stays inside the profile tolerance; the vitest model kills it' },
  { id: 'TM2', what: 'no shift toward the key (a symmetric ring)', target: SHD,
    from: 'float eoC = tapeDiscCov(p + eoDir(eoTau) * eoSh, eoR(eoH), hw, e0, e1);', to: 'float eoC = tapeDiscCov(p, eoR(eoH), hw, e0, e1);', gates: ['T2'] },
  { id: 'TM3', what: 'flip the shift sign (the ring lands on the lit side)', target: SHD,
    from: 'tapeDiscCov(p + eoDir(eoTau) * eoSh,', to: 'tapeDiscCov(p - eoDir(eoTau) * eoSh,', gates: ['T1', 'T2'] },
  { id: 'TM4', what: 'the ring also inside the strip (no (1 - cov))', target: SHD,
    // (the guard cov < 0.999 and the (1 - cov) factor are two fences for one rule: both go)
    from: 'if (u_eoK > 0.0 && cov < 0.999) {', to: 'if (u_eoK > 0.0) { cov = 0.0;', gates: ['T3'] },
  { id: 'TM5', what: 'no clip (a ring on the table past the card edge)', target: SHD,
    from: 'ringAo *= 1.0 - u_eoClip.z * step(0.0, max(bd.x, bd.y));', to: '', gates: ['T7'] },
  { id: 'TM6', what: 'the ring ignores the Edge shadow strength (always on)', target: PASS,
    from: 'ctx.edgeK ?? 0', to: '(ctx.edgeK ?? 0) > 0 ? 0.7 : 0.7', gates: ['T4'] },
  { id: 'TM7', what: 'the same thickness for every kind (the table swapped for a constant)', target: LAW,
    from: 'return tapeThicknessMm(k);', to: 'return 0.12;', gates: ['T1'] },
  { id: 'TM8', what: 'ring twice as strong', target: SHD,
    from: 'ringAo = eoAo(eoC, eoH, u_eoK) * (1.0 - cov);', to: 'ringAo = min(eoAo(eoC, eoH, u_eoK) * 2.0, 0.9) * (1.0 - cov);', gates: ['T1'] },
  { id: 'TM9', what: 'quad margin not extended by the ring reach', target: PASS,
    from: 'ring.k > 0 ? EDGE_AO_REACH_MM : 0', to: '0', gates: ['T1', 'T5'],
    known: 'the usual 3.2 mm margin already covers the 2 mm reach; the margin term only matters for a reach above it (documented)' },
  { id: 'TM10', what: 'the ring ignores the receiver gap (a strip on a sheet sees the card)', target: SHD,
    from: 'float eoH = EO_TAPE_H + gapAll;', to: 'float eoH = EO_TAPE_H;', gates: ['T6'],
    known: 'the sheet scene lifts gap only a little; the strip height dominates; the vitest model covers the gap term' },
  { id: 'TM11', what: 'one long side 0.02 darker than the other (every kind, whatever the light)', target: SHD,
    from: 'ringAo *= 1.0 - u_eoClip.z * step(0.0, max(bd.x, bd.y));', to: 'ringAo *= 1.0 - u_eoClip.z * step(0.0, max(bd.x, bd.y)); ringAo += step(0.0, p.y) * (1.0 - cov) * step(abs(p.y), hw + 1.5) * 0.02 / max(0.05, u_eoAmb.g);', gates: ['T2'] },
];

if (await gpuBlocked(rep, MUTATIONS.map((m) => [m.id, `${m.what} -> ${m.gates.join('/')} must FAIL`]))) { rep.done(); process.exit(0); }

const only = flag('only') && flag('only') !== true ? String(flag('only')).split(',') : null;
function run(mut) {
  const env = { ...process.env };
  if (mut) env.EDGEAO_MUTATION = JSON.stringify({ target: mut.target, from: mut.from, to: mut.to });
  const args = [join(HERE, 'tape.mjs'), '--only', (mut ? mut.gates : ['T1', 'T2', 'T3', 'T4', 'T6', 'T7']).join(','), '--base', BASE];
  if (process.argv.includes('--force')) args.push('--force');
  const r = spawnSync(process.execPath, args, { env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 20 * 60 * 1000 });
  return `${r.stdout ?? ''}${r.stderr ?? ''}`;
}
log('baseline (unmutated): must have no FAIL');
const base = run(null).split('\n').filter((l) => l.startsWith('FAIL'));
rep.check('TM0', 'the unmutated tape gates have no FAIL', base.length === 0, { fails: base.length });
if (base.length) { for (const l of base.slice(0, 10)) console.log(`  ${l}`); rep.done(); process.exit(1); }
for (const m of MUTATIONS) {
  if (only && !only.includes(m.id)) continue;
  log(`${m.id}: ${m.what}`);
  const out = run(m);
  if (/MUTATION-MISS/.test(out)) { rep.skip(m.id, `${m.what} -> ${m.gates.join('/')} must FAIL`, `the pattern is not in the served ${m.target}`); continue; }
  const failed = out.split('\n').filter((l) => l.startsWith('FAIL')).map((l) => l.split(' ')[1]);
  const named = m.gates.filter((g) => failed.includes(g));
  if (m.known && named.length === 0) { rep.info(m.id, `${m.what}: SURVIVES the GPU gates (known: ${m.known})`, { failedGates: [...new Set(failed)].join(',') || 'none' }); continue; }
  rep.check(m.id, `${m.what}: killed by ${m.gates.join(' or ')}`, named.length > 0, { failedGates: [...new Set(failed)].join(',') || 'none' });
}
rep.done();