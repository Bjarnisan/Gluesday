#!/usr/bin/env node
/**
 * Colour that rubbed off (RND-240), close up, as the program of a photo lays it on a sheet: its own words (raytrace/matter/grip.ts, felt.ts, the mats of fibres) run over
 * a few square centimetres in a small program of their own, so no photo is taken and a software drawing card will do.
 *   node tests/photo/rubgrain.mjs --base <dev server> [--chrome <path of a browser>] [--out <folder for the pictures>] [--paper woolly,card,plain]
 * For each sheet: how much of the light and dark in the rub is finer than 0.4 mm, how many of its grains are of one and the same grey (within a tenth), and how dark it
 * is on average next to the same touch in Standard (build/marks/bite.ts held). Ends with 1 if it is coarse, all one grey, or not as dark.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const flag = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const BASE = String(flag('base', 'http://127.0.0.1:5173')).replace(/\/$/, ''), chrome = flag('chrome', ''), out = flag('out', ''), PAPERS = flag('paper', 'woolly,card,plain').split(',');
/** Before (photos of 2 Jan: grains of 0.6 to 1 mm, all one grey, "like mould"): see docs/REQUIREMENTS.md RND-240. */
const LEAST = { fine: 50, same: 33 };
if (out) mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--enable-unsafe-webgpu', ...(chrome ? ['--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader'] : []), '--no-proxy-server'], ...(chrome ? { executablePath: chrome } : { channel: 'msedge' }) });
const page = await browser.newPage();
page.setDefaultTimeout(300000);
page.on('pageerror', (e) => console.log('page error:', e.message));
await page.goto(`${BASE}/harness.html?scene=none`);
let bad = 0;
for (const paper of PAPERS) {
  const r = await page.evaluate(async (paper) => {
    const [{ GRIP_WGSL }, { FELT_WGSL }, { SURFACE_WGSL }, body, { matterRows, MATTER_FLOATS }, { matLevels }, { held, roughOf }] = await Promise.all(['/src/raytrace/matter/grip.ts', '/src/raytrace/matter/felt.ts', '/src/raytrace/surface.ts', '/src/raytrace/matter/body.ts', '/src/raytrace/matter/table.ts', '/src/raytrace/matter/photoMatter.ts', '/src/build/marks/bite.ts'].map((m) => import(/* @vite-ignore */ m)));
    const device = (window.__dev ??= await (await navigator.gpu.requestAdapter()).requestDevice()), W = 1024, H = 512, MM = 1 / 40, bare = (s) => s.replace(/\/\*[?!]\w*\*\//g, '');
    /** One function (or struct, or constant) out of the program. */
    const one = (s, head) => { const i = s.indexOf(head); if (i < 0) throw new Error(head); if (head.startsWith('const')) return s.slice(i, s.indexOf(';', i) + 1); let d = 0, j = s.indexOf('{', i); do { d += s[j] === '{' ? 1 : s[j] === '}' ? -1 : 0; j++; } while (d); return s.slice(i, j); };
    const B = bare(body.BODY_WGSL), F = bare(SURFACE_WGSL), is = { woolly: 'construction', card: 'cardstock', plain: 'printer' }[paper];
    const code = `${bare(body.BODY_BINDINGS).split('\n').filter((l) => !l.includes('walkTex')).join('\n')}
@group(0) @binding(0) var<storage, read_write> o: array<vec2f>; @group(0) @binding(1) var paperSamp: sampler;
struct Par { seed: u32, scale: f32 }; var<private> P: Par = Par(7u, 1.0);
fn hash(x0: u32) -> u32 { var x = x0; x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u; return x; }
fn vhash(p: vec2f) -> f32 { let q = vec2u(bitcast<u32>(i32(p.x)), bitcast<u32>(i32(p.y))); return f32(hash((q.x * 0x9e3779b1u) ^ hash(q.y ^ P.seed))) * 2.3283064365386963e-10; }
${one(F, 'fn vnoise')} ${one(F, 'fn hash4')} ${bare(FELT_WGSL)} ${one(B, 'struct Fibre')}; ${one(B, 'const MAT_TURN')} ${one(B, 'fn matTap')}
/* (no paper with a tile of its own here) */
struct Weave { own: bool, mm: f32, tooth: i32, turn: mat2x2f, size: f32, a: f32, b: f32 }; struct Scn { mats: array<u32, 4> }; var<private> scn: Scn;
fn weaveOf(m: u32) -> Weave { return Weave(false, 1.0, 0, mat2x2f(1.0, 0.0, 0.0, 1.0), 1.0, 1.0, 1.0); } fn ownPlace(m: u32, p: vec2f) -> vec2f { return p; } fn pTap(q: vec2f, t: f32, l: i32, px: f32) -> vec4f { return vec4f(0.5); } fn pH(v: f32) -> f32 { return v; }
${bare(GRIP_WGSL)}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let p = vec2f(g.xy) * ${MM}; let high = gripHigh(0u, p, 3.0); let press = mix(0.75, 0.0, f32(g.x) / ${W}.0);
  o[g.y * ${W}u + g.x] = vec2f(high, gripHeld(3.0, press, ${roughOf(is)}, high));
}`;
    const mod = device.createShaderModule({ code }), said = (await mod.getCompilationInfo()).messages.filter((m) => m.type === 'error').map((m) => `${m.lineNum}: ${m.message}`);
    if (said.length) return { said };
    window.__mats ??= [0, 1].map((n) => matLevels(n));
    const mats = window.__mats, side = Math.round(Math.sqrt(mats[0][0].length / 4)), tex = device.createTexture({ size: [side, side, 2], mipLevelCount: mats[0].length, format: 'rgba8unorm', usage: 6 });
    mats.forEach((l, z) => l.forEach((d, mipLevel) => device.queue.writeTexture({ texture: tex, mipLevel, origin: [0, 0, z] }, d, { bytesPerRow: 4 * (side >> mipLevel) }, [side >> mipLevel, side >> mipLevel])));
    const row = matterRows([{ color: [0.9, 0.9, 0.88], transmit: 0.1, thicknessMm: 0.25, matter: paper, paper: { seed: 0.37, nature: { grain: 1, dye: 1, size: 1, turn: 0.4, hairs: 0, floc: 1, flocMm: 8 } } }], ['coarse', 'fine']);
    const mat = device.createBuffer({ size: 4 * MATTER_FLOATS, usage: 136 }), buf = device.createBuffer({ size: 8 * W * H, usage: 132 }), back = device.createBuffer({ size: 8 * W * H, usage: 9 });
    device.queue.writeBuffer(mat, 0, row);
    const pipe = device.createComputePipeline({ layout: 'auto', compute: { module: mod, entryPoint: 'main' } }), enc = device.createCommandEncoder(), pass = enc.beginComputePass();
    pass.setPipeline(pipe);
    pass.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: buf } }, { binding: 1, resource: device.createSampler({ addressModeU: 'repeat', addressModeV: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' }) }, { binding: 13, resource: { buffer: mat } }, { binding: 14, resource: tex.createView() }] }));
    pass.dispatchWorkgroups(W / 8, H / 8); pass.end();
    enc.copyBufferToBuffer(buf, 0, back, 0, 8 * W * H); device.queue.submit([enc.finish()]);
    await back.mapAsync(1);
    const v = new Float32Array(back.getMappedRange()), high = (x, y) => v[2 * (y * W + x)], on = (x, y) => v[2 * (y * W + x) + 1];
    let m = 0, s = 0; for (let i = 0; i < W * H; i++) (m += v[2 * i]), (s += v[2 * i] ** 2); m /= W * H;
    // as a photo has it, ten dots a mm; where the touch is firm. (What gets less along the rub is taken off: each column has its own mean)
    const K = 4, w = Math.floor((0.7 * W) / K), h = H / K, d = new Float32Array(w * h), col = new Float32Array(w);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { for (let b = 0; b < K; b++) for (let a = 0; a < K; a++) d[y * w + x] += on(K * x + a, K * y + b) / K / K; col[x] += d[y * w + x] / h; }
    /** How much light and dark is left once it is evened out over so many dots. */
    const left = (r) => { let sum = 0, n = 0; for (let y = 0; y + r <= h; y += 2) for (let x = 0; x + r <= w; x += 2) { let q = 0; for (let b = 0; b < r; b++) for (let a = 0; a < r; a++) q += d[(y + b) * w + x + a] - col[x + a]; (sum += (q / r / r) ** 2), n++; } return sum / n; };
    const all = left(1), fine = (100 * (all - left(4))) / all;
    // degrees of grey among what is darker than the breath over the hollows: how much of it lies within a tenth of one and the same grey
    const greys = [...d].filter((_, i) => i % w < w / 2 && d[i] > 0.45).sort((a, b) => a - b); let same = 0; for (let a = 0, b = 0; a < greys.length; a++) { while (greys[b] < greys[a] - 0.1) b++; same = Math.max(same, a - b + 1); }
    let sum = 0, want = 0; for (let x = 0; x < w; x++) { sum += col[x]; for (let i = 0; i < 200; i++) want += held('rub', 0.75 * (1 - (K * (x + 0.5)) / W), roughOf(is), (i + 0.5) / 200) / 200; }
    const cv = new OffscreenCanvas(W, H), g = cv.getContext('2d'), px = g.createImageData(W, H);
    for (let i = 0; i < W * H; i++) { const k = 232 * 0.68 ** v[2 * i + 1]; px.data.set([k, k, k * 0.985, 255], 4 * i); }
    g.putImageData(px, 0, 0);
    const u = new Uint8Array(await (await cv.convertToBlob()).arrayBuffer()); let t = ''; for (const b of u) t += String.fromCharCode(b);
    return { mean: m, sd: Math.sqrt(s / (W * H) - m * m), fine, same: (100 * same) / greys.length, most: greys.at(-1), off: 100 * (sum / want - 1), png: btoa(t) };
  }, paper);
  if (r.said) { console.log(paper, 'does not compile:', r.said.slice(0, 4).join(' | ')); bad++; continue; }
  const wrong = [...(r.fine < LEAST.fine ? ['coarse'] : []), ...(r.same > LEAST.same ? ['all one grey'] : []), ...(r.most > 1.001 ? ['darker than a full touch'] : []), ...(Math.abs(r.off) > 12 ? ['not as dark as Standard'] : [])];
  if (wrong.length) bad++;
  console.log(`${paper.padEnd(7)} heights ${r.mean.toFixed(2)} +- ${r.sd.toFixed(2)}; ${r.fine.toFixed(0)} % of its light and dark is finer than 0.4 mm; ${r.same.toFixed(0)} % of the grains are one grey; darkness ${r.off > 0 ? '+' : ''}${r.off.toFixed(0)} % next to Standard${wrong.length ? `  WRONG: ${wrong.join(', ')}` : ''}`);
  if (out) writeFileSync(join(out, `${paper}.png`), Buffer.from(r.png, 'base64'));
}
await browser.close();
process.exit(bad ? 1 : 0);
