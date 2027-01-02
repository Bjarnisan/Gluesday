/**
 * A graphics card stood in for, where there is none: the slow parts of one with Direct3D in a new browser, for firststart.mjs --stand-in.
 *
 * The page is painted by the graphics process, as it is with a card (ARGS: the software driver takes that too), and what the driver does there is real
 * work in the same process, so whatever the page paints truly waits for it: each program is ready some time after it was handed over, several at once;
 * making it ready for use and its first drawing then hold the process (the longer the longer its text is). Nothing is
 * drawn on the card. The costs are rough, by the length of a program, set so that an empty card takes about as long as on the PC (RTX 3080). Good for what waits behind what; how long
 * it takes is for a real card to say.
 */
export const ARGS = ['--use-angle=vulkan', '--use-vulkan=swiftshader', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--no-proxy-server'];

export const STAND_IN = () => {
  const G = WebGL2RenderingContext.prototype, READY = 0x91b1, now = () => performance.now();
  const { getParameter, getExtension, shaderSource, compileShader, attachShader, linkProgram, validateProgram, getProgramParameter, useProgram, getError, bufferData, texImage2D, bindTexture } = G;
  const texts = new WeakMap(), size = new WeakMap(), due = new WeakMap(), drawn = new WeakSet(), current = new WeakMap(), bound = new WeakMap(), threads = Array(6).fill(0);
  const from = new WeakMap();
  /** Holds the graphics process for about so many ms: pictures it has to turn into another form, which costs the page nothing and leaves nothing behind. */
  const hold = (gl, ms) => {
    let b = from.get(gl);
    if (!b) {
      from.set(gl, (b = { data: gl.createBuffer(), tex: gl.createTexture() }));
      gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, b.data);
      bufferData.call(gl, gl.PIXEL_UNPACK_BUFFER, 2048 * 2048 * 3, gl.STATIC_DRAW);
      gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
    }
    const unit = getParameter.call(gl, gl.ACTIVE_TEXTURE), was = bound.get(gl)?.get(unit) ?? null;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    bindTexture.call(gl, gl.TEXTURE_2D, b.tex);
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, b.data);
    for (let left = ms; left > 0; left -= 3.8) texImage2D.call(gl, gl.TEXTURE_2D, 0, gl.RGB8, 2048, left < 3.8 ? Math.ceil((2048 * left) / 3.8) : 2048, 0, gl.RGB, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
    bindTexture.call(gl, gl.TEXTURE_2D, was);
  };
  G.bindTexture = function (t, x) {
    if (t === this.TEXTURE_2D) (bound.get(this) ?? bound.set(this, new Map()).get(this)).set(getParameter.call(this, this.ACTIVE_TEXTURE), x);
    return bindTexture.call(this, t, x);
  };
  const kb = (p) => (size.get(p) ?? 0) / 1000;
  G.getParameter = function (x) { return x === 0x9246 ? 'ANGLE (a graphics card, Direct3D11 vs_5_0 ps_5_0, D3D11)' : getParameter.call(this, x); };
  G.getExtension = function (x) { return /parallel_shader/.test(x) ? { COMPLETION_STATUS_KHR: READY } : getExtension.call(this, x); };
  G.shaderSource = function (s, t) { texts.set(s, t.length); return shaderSource.call(this, s, t); };
  G.attachShader = function (p, s) { size.set(p, (size.get(p) ?? 0) + (texts.get(s) ?? 0)); return attachShader.call(this, p, s); };
  G.linkProgram = function (p) {
    const k = threads.indexOf(Math.min(...threads));
    due.set(p, (threads[k] = Math.max(threads[k], now()) + 60 + kb(p) * 8));
    return linkProgram.call(this, p);
  };
  // (every question is a real one: it waits for what the process has to do)
  G.getProgramParameter = function (p, what) {
    if (what === READY) return getError.call(this), now() >= (due.get(p) ?? 0);
    while (now() < (due.get(p) ?? 0));
    return getProgramParameter.call(this, p, what);
  };
  G.validateProgram = function (p) { hold(this, Math.min(40, kb(p)) * 1.2); return validateProgram.call(this, p); };
  G.useProgram = function (p) { current.set(this, p); return useProgram.call(this, p); };
  for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced'])
    G[k] = function () {
      const p = current.get(this);
      if (p && !drawn.has(p)) drawn.add(p), hold(this, Math.min(40, kb(p)) * 5);
    };
};
