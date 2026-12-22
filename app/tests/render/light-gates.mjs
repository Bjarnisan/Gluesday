#!/usr/bin/env node
/**
 * Light realism gates of references/research/RENDER_REALISM.md section 6, measured on exported pixels in linear light:
 *   RG1  darkest point beside a step on the shadow side, as a fraction of open paper
 *   RG2  the lit side at 0.5 to 2 mm from the edge (the darkest value, fraction of open paper)
 *   RG3  how far from the edge the shadow has recovered 50 % and 90 %
 *   RG5  luminance range over a flat white 127 x 178 mm card, against the untempered inverse-square range
 *
 *   node tests/render/light-gates.mjs [--base http://localhost:5173] [--presets a,b] [--json out.json]
 *
 * The steps are the strip card of tests/edgeao with the key turned perpendicular to the edges (azimuth 180).
 * It prints numbers and judges nothing: the photos, not this script, decide.
 */
import { writeFileSync } from 'node:fs';
import { bothSides, flag, geometry, lightInfo, openStrip, smooth, waitRenderIdle, withDemo } from '../edgeao/lib.mjs';

const PRESETS = String(flag('presets', 'style,christmas-evening,studio,candlelight,daylight-window')).split(',');
const FALL = ['christmas-evening', 'cosy-fireside', 'candlelight', 'daylight-window', 'snowy-day', 'kitchen-table', 'studio', 'scanner', 'style'];
const PIECES = ['printer', 'cardstock', 'foam', 'cardboard', 'stack-top'];
const f3 = (v) => (Number.isFinite(v) ? v.toFixed(3) : '-');
const out = { steps: [], falloff: [] };

await withDemo({}, async ({ page }) => {
  for (const preset of PRESETS) {
    await openStrip(page, { preset: preset === 'style' ? undefined : preset, azimuth: 180 });
    const g = await geometry(page);
    const li = await lightInfo(page);
    const amb = 0.2126 * li.ambient[0] + 0.7152 * li.ambient[1] + 0.0722 * li.ambient[2];
    console.log(`\n${preset}: ambient share ${f3(amb)}, reach/mm ${f3(li.tl)}, penumbra slope ${f3(li.par[0])}`);
    for (const key of PIECES) {
      const stack = key === 'stack-top';
      const r = await bothSides(page, g, 4, key, { outMm: stack ? 8 : 11, ref: stack ? [6, 7.5] : [9, 11] });
      if (r.error) {
        console.log(`  ${key}: ${r.error}`);
        continue;
      }
      // (azimuth 180: the key comes from the left, so the right side is the shadow side; the darker foot would pick the wrong side of a
      // raised piece, whose shadow starts away from its edge)
      const sh = smooth(r.right.prof.f, 3);
      const lt = smooth(r.left.prof.f, 3);
      const ppm = r.left.prof.ppm;
      const i0 = Math.max(1, Math.round(0.03 * ppm));
      let min = 9;
      let at = 0;
      for (let i = i0; i < sh.length; i++) if (sh[i] < min) { min = sh[i]; at = i; }
      const rec = (q) => {
        for (let i = at; i < sh.length; i++) if (1 - sh[i] <= (1 - min) * (1 - q)) return i / ppm;
        return NaN;
      };
      let lit = 9;
      for (let i = Math.round(0.5 * ppm); i <= Math.round(2 * ppm); i++) lit = Math.min(lit, lt[i]);
      let grad = 0;
      for (let i = i0 + 1; i < sh.length; i++) grad = Math.max(grad, (sh[i] - sh[i - 1]) * ppm);
      const row = { preset, key, ambient: amb, rg1: min, rg2: lit, foot: lt[i0], d50: rec(0.5), d90: rec(0.9), grad };
      out.steps.push(row);
      console.log(`  ${key.padEnd(10)} RG1 ${f3(min)}  RG2 ${f3(lit)} (lit foot ${f3(row.foot)})  RG3 50% ${f3(row.d50)} 90% ${f3(row.d90)} mm  max slope ${f3(grad)}/mm`);
    }
  }
  console.log('\nRG5 falloff over a flat mid-grey 127 x 178 mm card (max - min) / mean');
  for (const preset of FALL) {
    const r = await page.evaluate(async (preset) => {
      const F = await import('/src/model/factory.ts');
      const S = await import('/src/model/scene.ts');
      const C = await import('/src/model/capture.ts');
      const L = await import('/src/render/light.ts');
      const p = F.createProject({ styleId: 'cutglue' });
      p.id = 'rg5';
      p.layers = [];
      p.canvas = { widthPx: 1500, heightPx: 2102, dpi: 300, presetId: 'custom' };
      p.background = { ...p.background, color: '#a8a8a8' }; // below the tone shoulder (encoded 0.86), which flattens paper white: the light is measured, not the camera
      if (preset !== 'style') p.lighting = S.presetLighting(preset);
      p.finish = C.captureFinish(C.captureFor('clean', { clean: { vignette: 0, grain: 0 } }), false, { paperTexture: 0, handling: 0, edgeOcclusion: 1 });
      const st = window.__store.getState();
      st.setProject(p, { resetHistory: true });
      st.setUi({ renderOn: true });
      const rig = L.computeLight(p).rig;
      return { flat: rig.flatRange, physical: rig.physRange ?? null, tau: rig.tau };
    }, preset);
    await waitRenderIdle(page, { quietMs: 400, timeout: 120000 });
    const m = await page.evaluate(async () => {
      const bm = await createImageBitmap(await window.__engine.exportPng(0.25));
      const x = new OffscreenCanvas(bm.width, bm.height).getContext('2d');
      x.drawImage(bm, 0, 0);
      const d = x.getImageData(0, 0, bm.width, bm.height).data;
      const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      const nx = 12, ny = 17, a = [];
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        let r = 0, g = 0, b = 0, n = 0;
        for (let y = Math.floor(((j + 0.1) / ny) * bm.height); y < ((j + 0.9) / ny) * bm.height; y++) {
          for (let k = Math.floor(((i + 0.1) / nx) * bm.width); k < ((i + 0.9) / nx) * bm.width; k++) {
            const o = (y * bm.width + k) * 4;
            r += lin(d[o]); g += lin(d[o + 1]); b += lin(d[o + 2]); n++;
          }
        }
        a.push({ y: (0.2126 * r + 0.7152 * g + 0.0722 * b) / n, rb: r / b });
      }
      a.sort((p, q) => p.y - q.y);
      return { range: (a[a.length - 1].y - a[0].y) / (a.reduce((s, v) => s + v.y, 0) / a.length), rbDark: a[0].rb, rbLight: a[a.length - 1].rb };
    });
    out.falloff.push({ preset, ...r, ...m });
    console.log(`  ${preset.padEnd(18)} pixels ${(m.range * 100).toFixed(1)} %  rig ${(r.flat * 100).toFixed(1)} %  physical ${r.physical === null ? '-' : (r.physical * 100).toFixed(1) + ' %'}  tau ${r.tau.toFixed(2)}  R/B dark ${m.rbDark.toFixed(3)} light ${m.rbLight.toFixed(3)}`);
  }
});
const json = flag('json', null);
if (json) writeFileSync(String(json), JSON.stringify(out, null, 1));
