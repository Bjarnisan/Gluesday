/**
 * Prints cards with a shape (CUT-190, CUT-195) into files, by the way the Export window goes: flat at home, for a print shop, as a cut-out kit.
 *   node tests/shapes/print.mjs --base http://localhost:5478 --out <dir> [--only heart,star-out]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { flag, log, withDemo } from '../zoom/lib.mjs';

const out = String(flag('out', '')), only = flag('only')?.split(',');
if (!out) throw new Error('--out <dir>');
mkdirSync(out, { recursive: true });

const CARDS = [
  { name: 'rect' },
  { name: 'heart', shape: 'heart' },
  { name: 'heart-red', shape: 'heart', color: '#b3202c' },
  { name: 'rect-torn', edge: 'torn' },
  { name: 'heart-daycare', shape: 'heart', edge: 'scissors', skill: 0 },
  { name: 'star-out', shape: 'star', over: true },
  { name: 'rect-out', over: true },
  { name: 'bauble', shape: 'bauble', color: '#1d6b3a' },
  { name: 'tag', shape: 'tag' },
  { name: 'stamp', shape: 'stamp', color: '#e8dcc0' },
  { name: 'tree-torn', shape: 'tree', edge: 'torn', color: '#1d6b3a' },
].filter((c) => !only || only.includes(c.name));

async function pageSide({ card, how }) {
  const st = window.__store, e = window.__engine, start = (window.__start ??= st.getState().project);
  const p = structuredClone(start), { widthPx: W, heightPx: H } = p.canvas;
  if (card.shape) p.background.shape = { v: 1, kind: card.shape };
  if (card.color) p.background.color = card.color;
  if (card.edge) p.background.edge = card.edge;
  if (card.skill !== undefined) p.pieceDefaults = { ...p.pieceDefaults, skill: card.skill };
  if (card.over) {
    p.background.overEdge = 'out';
    p.layers.filter((l) => l.kind === 'image').forEach((l, i) => { if (i < 3) Object.assign(l.transform, { x: [0.1, 0.92, 0.6][i] * W, y: [0.4, 0.55, 0.95][i] * H }); });
  }
  st.setState({ project: p });
  await new Promise((r) => setTimeout(r, 300));
  await e.whenWarm();
  await e.whenIdle();
  const { defaultOptions, planExport, describePlan } = await import('/src/export/choices.ts');
  const { makeFile, previewBlob } = await import('/src/export/run.ts');
  const [choice, make, format] = how, options = { ...defaultOptions(choice, p), make, format };
  const plan = planExport(p, choice, options), t = performance.now();
  const file = await makeFile(plan, 'card'), ms = Math.round(performance.now() - t);
  const b64 = async (b) => { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
  return { file: await b64(file.blob), preview: await b64(await previewBlob(plan, 420)), ms, size: [file.width, file.height, plan.widthMm, plan.heightMm, plan.dpi], words: describePlan(p, plan) };
}

await withDemo({ width: 1200, height: 800, dpr: 1 }, async (h) => {
  for (const card of CARDS) for (const how of [['home', 'flat', 'png'], ['home', 'flat', 'pdf'], ['shop', 'flat', 'pdf'], ['home', 'kit', 'pdf']]) {
    const r = await h.page.evaluate(pageSide, { card, how }), name = `${card.name}-${how[0]}-${how[1]}`;
    writeFileSync(join(out, `${name}.${how[2]}`), Buffer.from(r.file, 'base64'));
    if (how[2] === 'pdf') writeFileSync(join(out, `${name}-preview.png`), Buffer.from(r.preview, 'base64'));
    log(`${name}.${how[2]}: ${r.ms} ms, ${r.size.map((v) => Math.round(v * 100) / 100).join(' ')}\n    ${r.words}`);
  }
  if (h.errors.length) log('page errors:\n' + [...new Set(h.errors.map((x) => x.replace(/^[\d.]+s /, '')))].slice(0, 5).join('\n'));
});
