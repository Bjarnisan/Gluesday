// EXPERIMENT (crumple it): precompute the sheet for one skill level. node scripts/crumple-sim.mjs <dir> <skill>
// Reads <dir>/solid.bin (300x420 bytes: where glued pieces are), writes <dir>/story_<skill>.bin.
import { readFileSync, writeFileSync } from 'node:fs';
import { runStory } from '../src/crumple/story.ts';

const [dir, skillArg = '0.5'] = process.argv.slice(2);
const solidMap = readFileSync(`${dir}/solid.bin`);
const solid = (u, v) => solidMap[Math.min(419, Math.max(0, Math.floor(v * 420))) * 300 + Math.min(299, Math.max(0, Math.floor(u * 300)))] / 255;
const t0 = performance.now();
const r = runStory(Number(skillArg), solid, (s) => console.log(s, `${((performance.now() - t0) / 1000).toFixed(1)} s`));
const n = r.cloth.n;
const head = Buffer.from(
  JSON.stringify({
    n,
    tris: r.sheet.tris.length,
    bend: r.peak.length,
    seconds: (performance.now() - t0) / 1000,
    frames: r.frames.map((f) => ({ phase: f.phase, t: f.t, palm: f.palm })),
  }),
);
const pad = Buffer.alloc((4 - (head.length % 4)) % 4, 32);
const len = Buffer.alloc(4);
len.writeUInt32LE(head.length + pad.length);
const bytes = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
writeFileSync(
  `${dir}/story_${skillArg}.bin`,
  Buffer.concat([
    len,
    head,
    pad,
    bytes(r.sheet.mat),
    bytes(r.sheet.tris),
    bytes(r.sheet.bend),
    bytes(Float32Array.from(r.peak)),
    bytes(Float32Array.from(r.rest)),
    ...r.frames.flatMap((f) => [bytes(f.pos), bytes(f.crease)]),
  ]),
);
const last = r.frames.at(-1).pos;
let zmax = 0, xs = 0, ys = 0, stretch = 0;
for (let i = 0; i < n; i++) {
  zmax = Math.max(zmax, last[i * 3 + 2]);
  xs = Math.max(xs, Math.abs(last[i * 3]));
  ys = Math.max(ys, Math.abs(last[i * 3 + 1]));
}
const e = r.sheet.edges;
const ball = r.frames.filter((f) => f.phase === 'squeeze').at(-1).pos;
for (let k = 0; k < e.length; k += 2) {
  const a = e[k], b = e[k + 1];
  const l0 = Math.hypot(r.sheet.mat[a * 2] - r.sheet.mat[b * 2], r.sheet.mat[a * 2 + 1] - r.sheet.mat[b * 2 + 1]);
  stretch += Math.abs(Math.hypot(ball[a * 3] - ball[b * 3], ball[a * 3 + 1] - ball[b * 3 + 1], ball[a * 3 + 2] - ball[b * 3 + 2]) / l0 - 1);
}
let br = 0;
for (let i = 0; i < n; i++) br = Math.max(br, Math.hypot(ball[i * 3], ball[i * 3 + 1], ball[i * 3 + 2]));
let creased = 0;
for (const p of r.peak) if (Math.abs(p) > 0.6) creased++;
console.log(`n=${n} frames=${r.frames.length} ball radius ${br.toFixed(1)} mm, mean edge strain ${((stretch / (e.length / 2)) * 100).toFixed(2)} %, creased edges ${creased}; final half size ${xs.toFixed(1)} x ${ys.toFixed(1)}, height ${zmax.toFixed(1)} mm; ${((performance.now() - t0) / 1000).toFixed(1)} s`);
