#!/usr/bin/env node
/**
 * The identity proof of docs/EDGE_FIBRES.md section 11.4 (2): with Edge fibres 0 the renderer's output equals the baseline recorded
 * BEFORE the hair field existed (tests/zoom/golden/identity-baseline.json, which this script never writes).
 *
 *   node tests/fibres/identity-off.mjs [--only demo,edges,print,tape,bare] [--edge-tol N]     (alias: npm run fibres:identity-off)
 *
 * How: tests/zoom/identity.mjs is run on a PATCHED COPY of itself (written to the scratch folder, nothing in tests/zoom is edited)
 * whose probe setup (a) opens the page with ?legacytorn=1, which builds the piece program with the old torn haze on top of the
 * hair field (shaders/piece.ts pieceFs(true); the shipped program has no such code) and (b) sets finish.edgeFibres = 0 on the
 * project after the probe edits. With 0 every hair term is skipped, the rim and band terms are exactly 0, the quad margin and the
 * reach are the old ones, so the 175 hashes must equal the baseline: a run that prints "identity ok" proves 0 = off.
 * Without --legacytorn semantics (the shipped program) torn edges lose their old haze by design (docs section 10): that diff is
 * what `node tests/fibres/identity-off.mjs --shipped` lists (it is the intentional change of the torn probes, not a failure).
 *
 * (Lane T1's tape ring is switched off for the proof with its own switch globalThis.__glueTapeRing = 0. Verifier note: with T1's
 * glue/shaders.ts and glue/gluePass.ts at HEAD, this proof gives 175/175, so the 3 tape mismatches of the live tree are T1's.)
 *
 * Any other option is passed to identity.mjs (it always runs with --check; --record is refused here).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ZOOM = resolve(HERE, '..', 'zoom');
const args = process.argv.slice(2);
if (args.includes('--record')) { console.error('identity-off: refusing --record (the baseline is the joint calibration lane\'s)'); process.exit(2); }
const shipped = args.includes('--shipped');
const rest = args.filter((a) => a !== '--shipped');

let src = readFileSync(join(ZOOM, 'identity.mjs'), 'utf8');
const swap = (from, to) => { if (!src.includes(from)) { console.error(`identity-off: the anchor is gone from identity.mjs: ${from.slice(0, 60)}`); process.exit(2); } src = src.replace(from, to); };
swap("from './lib.mjs';", `from '${pathToFileURL(join(ZOOM, 'lib.mjs')).href}';`);
swap('return withDemo({ width: 1920, height: 1200, dpr: 1, settle: true, setup: async (h) => {', `return withDemo({ width: 1920, height: 1200, dpr: 1, settle: true, ${shipped ? '' : "extra: 'legacytorn=1',"} setup: async (h) => {`);
swap('    const ci = await canvasInfo(h.page);', "    await h.page.evaluate(() => { globalThis.__glueTapeRing = 0; });\n    await h.page.evaluate(() => window.__store.getState().updateProject((d) => { d.finish = { ...d.finish, edgeFibres: 0 }; }));\n    await waitRenderIdle(h.page, { quietMs: 500 });\n    const ci = await canvasInfo(h.page);");
const dir = process.env.FIBRES_SCRATCH || join(HERE, '..', '..', 'node_modules', '.cache');
mkdirSync(dir, { recursive: true });
const file = join(dir, 'identity-off.generated.mjs');
writeFileSync(file, src);
// 19 Dec: the committed baseline now HOLDS the intentional changes (hairs, tape ring); the proof compares with the one recorded before them
const golden = rest.includes('--golden') ? [] : ['--golden', join(ZOOM, 'golden', 'identity-baseline.pre-fibres.json')];
const r = spawnSync(process.execPath, [file, '--check', ...golden, ...rest], { stdio: 'inherit', cwd: resolve(HERE, '..', '..') });
process.exit(r.status ?? 2);
