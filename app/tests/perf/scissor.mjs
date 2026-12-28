// node tests/perf/scissor.mjs [--part 400] [--layers 12] [--work 24] [--rounds 5] [--json out.json]
// What does a part of the card cost the graphics chip: in a small frame of its own, or in a frame as large as the picture with everything
// outside the part cut off (scissor)? A chip that draws in tiles may fetch and store the whole large frame each time it changes targets, so
// each case is timed with all layers in one go and with a change of target after every layer (as the card is drawn: colour, then height).
// Stands alone: needs playwright-core and Edge, no server and nothing of the app. Milliseconds of the chip for one part, middle of the rounds.
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const opt = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const O = { part: +opt('part', 400), layers: +opt('layers', 12), work: +opt('work', 24), rounds: +opt('rounds', 5) };

function measure({ part, layers, work, rounds }) {
  const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' });
  if (!gl?.getExtension('EXT_color_buffer_float')) throw new Error('no WebGL2 with float targets');
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2'), names = gl.getExtension('WEBGL_debug_renderer_info');
  const program = (fs) => {
    const p = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, `#version 300 es
      layout(location=0) in vec2 a; void main() { gl_Position = vec4(a * 2.0 - 1.0, 0.0, 1.0); }`], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    }
    gl.linkProgram(p); return p;
  };
  // (noise in many layers and a few texture reads, about as heavy as the paper of a piece; the place counts from the part's own corner)
  const heavy = program(`#version 300 es
    precision highp float; uniform vec3 u; uniform sampler2D t; layout(location=0) out vec4 c; layout(location=1) out vec4 h;
    float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 r = fract(sin(vec4(0, 1, 57, 58) + dot(i, vec2(1, 57))) * 43758.5); return mix(mix(r.x, r.y, f.x), mix(r.z, r.w, f.x), f.y); }
    void main() { vec2 p = gl_FragCoord.xy - u.xy; float s = 0.0, a = 0.5;
      for (int i = 0; i < ${work}; i++) { s += a * n2(p * 0.05 * float(i + 1) + u.z); a *= 0.9; if (i % 4 == 0) s += texture(t, p / 256.0 + s * 0.01).r * 0.1; }
      c = vec4(vec3(fract(s)), 0.5); h = vec4(s, 1.0, 1.0, 0.5); }`);
  const light = program(`#version 300 es
    precision highp float; layout(location=0) out vec4 c; void main() { c = vec4(0.1); }`);
  const at = gl.getUniformLocation(heavy, 'u');
  gl.bindVertexArray(gl.createVertexArray()); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 2, 0, 0, 2]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const noise = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, noise);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, Uint8Array.from({ length: 262144 }, (_, i) => (i * 7919) & 255)); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  const frame = (w, h) => {
    const tex = [0, 1].map(() => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h); return t; });
    const make = (list) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); list.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0)); gl.drawBuffers(list.map((_, i) => gl.COLOR_ATTACHMENT0 + i)); return f; };
    const out = { w, h, tex, both: make(tex), height: make([tex[1]]) };
    gl.bindTexture(gl.TEXTURE_2D, noise);
    return out;
  };
  /** One part in `f` at x, y. */
  const draw = (f, x, y, w, h, { cut, clear, drop, change, into }) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, f.both); gl.viewport(0, 0, f.w, f.h);
    if (drop) gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    (cut ? gl.enable(gl.SCISSOR_TEST) : gl.disable(gl.SCISSOR_TEST)); gl.scissor(x, y, w, h);
    if (clear) gl.clearColor(1, 1, 1, 1), gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (let i = 0; i < layers; i++) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.both); gl.useProgram(heavy); gl.uniform3f(at, x, y, i * 3.7); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (change) gl.bindFramebuffer(gl.FRAMEBUFFER, f.height), gl.useProgram(light), gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.SCISSOR_TEST);
    if (into) for (const [from, to] of [[f.both, into.both], [f.height, into.height]]) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to); gl.blitFramebuffer(x, y, x + w, y + h, 700, 600, 700 + w, 600 + h, gl.COLOR_BUFFER_BIT, gl.NEAREST); }
  };
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), mid = (l) => [...l].sort((a, b) => a - b)[l.length >> 1], N = 30;
  /** Chip time of one, by the timer (null: none, or its numbers were broken) and by the clock until 30 of them can be read. */
  const time = async (f, args) => {
    const byTimer = [], byClock = [];
    for (let r = -1; r < rounds; r++) {
      const q = timer && gl.createQuery(), px = new Float32Array(4), t0 = performance.now();
      if (q) gl.beginQuery(timer.TIME_ELAPSED_EXT, q);
      for (let i = 0; i < N; i++) draw(f, ...args);
      if (q) gl.endQuery(timer.TIME_ELAPSED_EXT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, f.both); gl.readPixels(args[0], args[1], 1, 1, gl.RGBA, gl.FLOAT, px);
      const ms = performance.now() - t0;
      for (let k = 0; q && k < 200 && !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE); k++) await wait(5);
      const ok = q && gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) && !gl.getParameter(timer.GPU_DISJOINT_EXT);
      if (r >= 0) byClock.push(ms / N), ok && byTimer.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6 / N);
      await wait(20);
    }
    return { timer: byTimer.length ? mid(byTimer) : null, clock: mid(byClock) };
  };
  return (async () => {
    const out = { chip: names ? gl.getParameter(names.UNMASKED_RENDERER_WEBGL) : '?', timer: !!timer, rows: [] };
    for (const [W, H] of [[2145, 1694], [4096, 3072]]) {
      const small = frame(part, part), large = frame(W, H), P = [700, 600, part, part], c = { cut: 1, clear: 1 };
      for (const change of [0, 1]) for (const [name, f, args] of [
        ['a  small frame of its own', small, [0, 0, part, part, { clear: 1, change }]],
        ['a+ the same, put into the picture', small, [0, 0, part, part, { clear: 1, change, into: large }]],
        ['b  full frame with scissor', large, [...P, { ...c, change }]],
        ['b1 the same, not cleared', large, [...P, { cut: 1, change }]],
        ['b2 the same, thrown away first (invalidateFramebuffer)', large, [...P, { ...c, drop: 1, change }]],
        ['c  the whole frame', large, [0, 0, W, H, { clear: 1, change }]],
      ]) out.rows.push({ size: `${W}x${H}`, change, name, ...(await time(f, args)) });
      for (const f of [small, large]) f.tex.forEach((t) => gl.deleteTexture(t));
      if (gl.getError()) throw new Error('GL error');
    }
    return out;
  })();
}

const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--ignore-gpu-blocklist', '--use-angle=d3d11', '--no-proxy-server'] });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(600000);
  const r = await page.evaluate(measure, O), ms = (v) => (v === null ? '      -' : v.toFixed(3).padStart(7));
  console.log(`${r.chip}\npart ${O.part}x${O.part}, ${O.layers} layers, timer of the chip: ${r.timer ? 'yes' : 'no'}; ms for one part: by the timer, by the clock`);
  for (const q of r.rows) console.log(`${q.size.padEnd(9)} ${q.change ? 'target changes' : 'one target    '} ${q.name.padEnd(55)} ${ms(q.timer)} ${ms(q.clock)}`);
  if (opt('json')) writeFileSync(opt('json'), JSON.stringify(r));
} finally {
  await browser.close();
}
