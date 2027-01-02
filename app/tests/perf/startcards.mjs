/** The cards that the scripts of a start open: start.mjs, droppedfile.mjs, tocard.mjs. All are made from the demo card as it was saved by version 1.0.0. */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

/** The demo card as it was saved by version 1.0.0, or with 24 more pieces and two more texts (as in actions.mjs). */
export function cardRecord(kind) {
  const z = unzipSync(new Uint8Array(readFileSync(path.join(HERE, '../../src/project/__tests__/samples/1.0.0-demo.gluesday'))));
  const { format: _f, version: _v, ...project } = JSON.parse(strFromU8(z['project.json']));
  if (kind === 'crowded') {
    const { widthPx: W, heightPx: H } = project.canvas;
    const like = project.layers.filter((l) => l.kind === 'shape'), words = project.layers.filter((l) => l.kind === 'text');
    const add = (from, id, x, y, scale, rotation) => project.layers.push({ ...structuredClone(from), id, seed: (from.seed + 977 * project.layers.length) >>> 0, transform: { ...from.transform, x, y, scale, rotation } });
    for (let i = 0; i < 24; i++) add(like[i % like.length], `crowd_s${i}`, W * (0.12 + 0.15 * (i % 6)), H * (0.1 + 0.19 * Math.floor(i / 6)), 0.35, (i % 7) * 0.13);
    for (let i = 0; i < 2; i++) add(words[i % words.length], `crowd_t${i}`, W / 2, H * (0.3 + 0.4 * i), 0.8, 0);
    project.name = 'Crowded card';
  }
  // (a slightly wrinkled sheet as in Kindergarten, with a star and a photo cut with scissors: nothing on it needs
  // the whole piece program. bare: only its glue, no piece. flat: the same pieces on a flat sheet, flat-knife: cut
  // with a craft knife there)
  if (/^wrinkled|^flat/.test(kind)) {
    project.layers = project.layers.filter((l) => (kind === 'wrinkled-bare' ? l.kind === 'glue' : l.name === 'Gold star' || l.id === 'l3')).map((l) => ({ ...l, look: { ...l.look, cut: { ...l.look?.cut, tool: kind === 'flat-knife' ? 'knife' : 'scissors' }, glue: { ...l.look?.glue, type: 'none' } } }));
    project.finish.showSurface = false;
    project.background = { ...project.background, color: '#2f6d3f', paper: { ...project.background.paper, type: 'construction', tint: '#2f6d3f', wrinkle: /^flat/.test(kind) ? 0 : 0.1 } };
    project.foldedAs = 2;
    project.name = 'Wrinkled card';
  }
  const pictures = Object.entries(z).filter(([k]) => /^assets\/a_/.test(k)).map(([k, b]) => ({ id: path.basename(k).replace(/\.\w+$/, ''), type: k.endsWith('.jpg') ? 'image/jpeg' : 'image/png', b64: Buffer.from(b).toString('base64') }));
  return { project, pictures };
}

/** The same as a file. */
export function cardFile(kind) {
  const z = unzipSync(new Uint8Array(readFileSync(path.join(HERE, '../../src/project/__tests__/samples/1.0.0-demo.gluesday')))), { format, version } = JSON.parse(strFromU8(z['project.json']));
  return Buffer.from(zipSync({ ...z, 'project.json': strToU8(JSON.stringify({ format, version, ...cardRecord(kind).project, id: `p_${kind.replace('-', '_')}` })) }));
}

/** Leaves the card as a closed window would have left it: unsaved, in the browser's own store. */
export const SEED = async ({ project, pictures }) => {
  localStorage.setItem('gluesday.startView', 'full');
  const db = await new Promise((yes, no) => {
    const r = indexedDB.open('cut-paste-christmas', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('records'); r.result.createObjectStore('blobs'); };
    r.onsuccess = () => yes(r.result);
    r.onerror = () => no(r.error);
  });
  const blobs = [];
  for (const p of pictures) {
    const bytes = Uint8Array.from(atob(p.b64), (c) => c.charCodeAt(0));
    blobs.push([p.id, { meta: project.assets[p.id], blob: new Blob([bytes], { type: p.type }) }]);
  }
  const tx = db.transaction(['records', 'blobs'], 'readwrite');
  // (whatever the start before left, but not a picture the program keeps of the card)
  tx.objectStore('records').clear();
  for (const [id, b] of blobs) if (b.meta) tx.objectStore('blobs').put(b, id);
  if (project.layers.length) tx.objectStore('records').put({ v: 1, project, savedName: null, savedAt: Date.now() - 5000, clean: false, assetIds: blobs.map(([id]) => id), session: 's-perf00' }, 'autosave:s-perf00');
  await new Promise((yes, no) => { tx.oncomplete = yes; tx.onerror = () => no(tx.error); });
  db.close();
};
