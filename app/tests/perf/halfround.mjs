#!/usr/bin/env node
/**
 * Does this browser and graphics chip round Float32 data to half floats to nearest even when it is uploaded into an RGBA16F
 * texture (texImage2D with type FLOAT, as render/resources.ts uploads a piece's fields)? Then half floats made by our own code
 * (nearest even) would give the very same texture, and a piece's fields could be made as halves in the build worker.
 *
 * It uploads about 84 000 chosen floats, reads the texture back as floats (EXT_color_buffer_float) and compares each with
 * nearest even worked out here: ties exactly between two halves (both parities), values just below and above ties,
 * subnormal halves, negatives, -0, the top of the half range (65504, 65519, 65520 = infinity), and random values in the
 * ranges a piece's fields hold. No page of the program is needed: it runs in a blank page.
 *
 *   node tests/perf/halfround.mjs [--browser msedge|chrome] [--angle d3d11|d3d9|gl|vulkan|default]
 *
 * Prints the graphics chip and the counts; exit code 1 when any value differs (the first few are printed).
 */
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const flag = (k, d) => {
  const i = args.indexOf(`--${k}`);
  return i < 0 ? d : args[i + 1];
};
const browserName = flag('browser', 'msedge');
const angle = flag('angle', 'default');
const browser = await chromium.launch({ channel: browserName, args: ['--ignore-gpu-blocklist', ...(angle === 'default' ? [] : [`--use-angle=${angle}`])] });
try {
  const page = await browser.newPage();
  const r = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return { error: 'no WebGL2' };
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    if (!gl.getExtension('EXT_color_buffer_float')) return { gpu, error: 'no EXT_color_buffer_float: the texture cannot be read back' };
    const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
    /** Float32 -> half bits, rounded to nearest even (the reference). */
    const toHalf = (v) => {
      f32[0] = v;
      const x = u32[0], sign = (x >>> 16) & 0x8000, e = (x >>> 23) & 0xff, m = x & 0x7fffff;
      if (e === 0xff) return sign | 0x7c00 | (m ? 0x200 : 0);
      const ee = e - 127 + 15;
      if (ee >= 0x1f) return sign | 0x7c00;
      if (ee <= 0) {
        if (ee < -10) return sign;
        const mm = m | 0x800000, shift = 14 - ee, half = 1 << (shift - 1), rest = mm & ((1 << shift) - 1);
        let h = mm >>> shift;
        if (rest > half || (rest === half && h & 1)) h++;
        return sign | h;
      }
      let h = (ee << 10) | (m >>> 13);
      const rest = m & 0x1fff;
      if (rest > 0x1000 || (rest === 0x1000 && h & 1)) h++;
      return sign | h;
    };
    const fromHalf = (h) => {
      const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, m = h & 0x3ff;
      if (e === 0) return s * m * 2 ** -24;
      if (e === 31) return m ? NaN : s * Infinity;
      return s * (1 + m / 1024) * 2 ** (e - 15);
    };
    const vals = [0, -0, 1, -1, 0.5, 1 / 3, 65504, 65519, 65520, -65520, 1e-8, -1e-8, 6e-8, 3e-8, 2.98e-8, 1e-5, -1e-5, 6.1e-5];
    for (let h = 0x0001; h < 0x7bff; h += 37) {
      const a = fromHalf(h), b = fromHalf(h + 1), mid = (a + b) / 2;
      vals.push(mid, -mid, a, a + (b - a) * 0.49, a + (b - a) * 0.51);
    }
    let s = 5;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    // signed distances, lifts, small numbers, large numbers
    for (let i = 0; i < 20000; i++) vals.push((rnd() - 0.5) * 400, rnd(), (rnd() - 0.5) * 2e-4, (rnd() - 0.5) * 1e4);
    const w = 256, h = Math.ceil(vals.length / 4 / w);
    const data = new Float32Array(w * h * 4);
    data.set(vals);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.FLOAT, data);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return { gpu, error: 'the RGBA16F texture cannot be read back here' };
    const back = new Float32Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, back);
    let same = 0;
    const differ = [];
    for (let i = 0; i < vals.length; i++) {
      const want = fromHalf(toHalf(data[i]));
      if (Object.is(back[i], want) || (Number.isNaN(back[i]) && Number.isNaN(want))) same++;
      else differ.push({ value: data[i], got: back[i], nearestEven: want });
    }
    return { gpu, values: vals.length, same, differ: differ.length, first: differ.slice(0, 10) };
  });
  console.log(`${browserName}, ANGLE ${angle}: ${r.gpu}`);
  if (r.error) {
    console.log(`not measured: ${r.error}`);
    process.exitCode = 2;
  } else {
    console.log(`${r.same} of ${r.values} values as nearest even, ${r.differ} differ`);
    for (const d of r.first) console.log(`  ${d.value} -> ${d.got} (nearest even: ${d.nearestEven})`);
    if (r.differ) process.exitCode = 1;
  }
} finally {
  await browser.close();
}
