#!/usr/bin/env node
/**
 * Only the part of the picture that changed is drawn (src/render/influence.ts, Renderer.patchScene). This gate: a row of things a hand
 * does (move, turn, fade, colour, add, delete, lay on top, undo, pan), each picture against the same card drawn whole. Compared are the
 * scene (colour and height, as the floats they are) and the finished picture, in the part of the card that is in the window.
 *
 *   node tests/zoom/patch.mjs [--base <url>] [--card] [--steps 14] [--only demo,crowded,tape,strips,hot,strands,sheer,torn,table,clean,photo-card] [--zooms 0.45,1.4,3]
 *
 * A part is drawn into the picture itself, with every number as for the whole (render/window.ts), so nothing should be different. Allowed is
 * what one rounding makes (parts had frames of their own once): 1 step of 255 in the finished picture, in no more than a few pixels of a million.
 * That is for drawing in software (the default), which gives one answer. --card draws on the graphics card, whose driver rounds a last bit
 * now one way and now another: there the number of such pixels is listed beside what two whole drawings differ by, and only the step counts, from what either of the two whole
 * drawings has there (on gloss they can be several steps apart: `driverItself`, and beside each of the worst what the two whole ones differ by there).
 * On an NVIDIA card with Direct3D 11 two whole drawings made with the same commands are not always the same picture (guess: the driver
 * changes to another version of a shader while the program runs). With GLUESDAY_ANGLE=d3d11on12 it did not happen, so there rows of their
 * own (`exactly`) ask for the very same picture: no pixel, no step, no other bit in colour and height, against ONE whole drawing.
 * That is asked of every pixel that was drawn for the picture. A pan carries the rest along by whole tiles (Renderer.moveIn): it was drawn
 * with another corner of the picture, where a last bit can be another. How many of those differ is said in a row without a verdict; the
 * limits of the first row are for all of them together, on every driver.
 * --noparts: the same changes with every picture drawn whole, to see what is different without any part. No gate.
 *
 * At rest a picture that was mended near tape or glue is drawn whole once more (Renderer.loose). The row of changes is looked at without that;
 * a check of its own waits for it, and then nothing at all may be different.
 *
 * strands: also with a piece in the hand (hot glue is then held as it was, and the shape without the piece comes from a worker, in steps): off
 * the strand it lies on, over another one, let go, undone. Each picture on the way is compared, whatever has come by then.
 * photo-card: the same with white glue that takes its glitter along, a shape that goes under the yarn, and a piece of the photo.
 *
 * With a control: one part is put back a pixel aside on purpose, and the comparison has to see it.
 */
const CARD = process.argv.includes('--card'), NOPARTS = process.argv.includes('--noparts'), EXACT = CARD && process.env.GLUESDAY_ANGLE === 'd3d11on12' && !NOPARTS;
if (!CARD) process.env.GLUESDAY_ANGLE ||= 'swiftshader';
const { flag, num, reporter, withDemo } = await import('./lib.mjs');
const { dressCard } = await import('./cards.mjs');

const rep = reporter('patch');
const list = (name, all) => (flag(name) && flag(name) !== true ? String(flag(name)).split(',') : all);
const CARDS = list('only', ['demo', 'crowded', 'tape', 'hot', 'sheer', 'torn', 'table', 'over', 'clean', 'strips', 'strands', 'photo-card']);
const ZOOMS = list('zooms', ['0.45', '1.4', '3']).map(Number);
const STEPS = num('steps', 14);
/** What a hand takes and how far each step goes (parts of the card). */
const HAND = {
  strands: [['p1', 0.012, -0.004], ['p2', -0.008, -0.045], ['p3', 0.01, 0.06]],
  'photo-card': [['g4', 0.013, 0.006], ['s1', 0.017, 0.003], ['f8', -0.01, 0.02]],
};

/** In the page. */
async function compare({ steps, seed, zoom, noise, hand, noparts }) {
  const st = () => window.__store.getState(), e = window.__engine, r = e.renderer, gl = r.kit.gl, flags = r.constructor.debugFlags, F = window.__projectIO.factory;
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const settled = async () => { await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))); await e.whenIdle(); await wait(250); await e.whenIdle(); };
  const look = (x, y) => st().setUi({ zoom, panX: e.canvas.clientWidth / 2 - x * zoom, panY: e.canvas.clientHeight / 2 - y * zoom });
  const P0 = st().project, W = P0.canvas.widthPx, H = P0.canvas.heightPx;
  look(W * 0.45, H * 0.4);
  await settled();
  flags.noPatch = noparts;
  flags.noRest = true;
  const fbo = gl.createFramebuffer();
  const frame = () => [...r.liveFrames].find((x) => x.out.textures[0] === e.lastResult.texture);
  /** The window's part of the frame, target px. */
  const seen = () => {
    const f = frame(), g = e.lastResult.region;
    if (!g) return [0, 0, f.w, f.h];
    const [ox, oy] = e.lastResult.devOrigin, k = g.scale / (e.view.zoom * window.devicePixelRatio), c = e.canvas;
    const x0 = Math.max(0, Math.floor(-ox * k - g.tileX)), y0 = Math.max(0, Math.floor(-oy * k - g.tileY));
    return [x0, y0, Math.min(f.w, Math.ceil((c.width - ox) * k - g.tileX)), Math.min(f.h, Math.ceil((c.height - oy) * k - g.tileY))];
  };
  const shot = () => {
    const f = frame(), [x0, y0, x1, y1] = seen(), out = [];
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    for (const [tex, type, A] of [[f.acc.textures[0], gl.FLOAT, Float32Array], [f.acc.textures[1], gl.FLOAT, Float32Array], [f.out.textures[0], gl.UNSIGNED_BYTE, Uint8Array]]) {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      const px = new A((x1 - x0) * (y1 - y0) * 4);
      gl.readPixels(x0, y0, x1 - x0, y1 - y0, gl.RGBA, type, px);
      out.push(px);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (gl.getError()) throw new Error('GL error while reading');
    return Object.assign(out, { w: x1 - x0 });
  };
  /** [pixels that differ, largest difference, where, pixels that differ by more than 1] */
  const apart = (a, b, b2 = b) => {
    let n = 0, d = 0, at = -1, over = 0;
    for (let i = 0; i < a.length; i += 4) {
      let m = 0;
      for (let k = 0; k < 4; k++) m = Math.max(m, Math.min(Math.abs(a[i + k] - b[i + k]), Math.abs(a[i + k] - b2[i + k])));
      if (m > 0) n++;
      if (m > 1) over++;
      if (m > d) (d = m), (at = i / 4);
    }
    return [n, d, at, over];
  };
  /** Pictures that a pan left as they were: another drawing would be of another part of the card, and that is no matter of this gate. */
  let stayed = 0;
  /** Where the picture lies and how large it is (the size of the frame where the whole card is in view: with a piece in the hand it is drawn smaller, from a picture of its choice on). */
  const place = () => { const g = e.lastResult.region; return g ? `${g.tileX},${g.tileY},${g.w}x${g.h}@${g.scale}` : `${frame().w}x${frame().h}`; };
  const drawn = { whole: 0, part: 0, partPx: 0, wholePx: 0, inSight: 0, over: 0, made: 0 };
  /** Every part put into the picture that is shown, where one sees it. `aside`: that many pixels too far to the right (the control). */
  let aside = 0, mended = false;
  /** Pixels that a pan moved to where they are, and that were not drawn since: per frame, 1 where so. */
  const along = new WeakMap(), alongOf = (f) => { let m = along.get(f); if (!m || m.length !== f.w * f.h) along.set(f, (m = new Uint8Array(f.w * f.h))); return m; };
  const over = (f, [x0, y0, x1, y1], put) => { const m = alongOf(f); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) m[y * f.w + x] = put(y * f.w + x); };
  let before = null;
  const move = r.moveIn, put = r.putIn;
  /** While the pictures for a drag are made (Renderer.heldStrip): drawn in the picture's own place, which is then given back as it was. Not a part put into it, and nothing the control could show. */
  let making = false;
  const strip = r.heldStrip;
  if (strip) r.heldStrip = function () { drawn.made++; making = true; try { return strip.apply(this, arguments); } finally { making = false; } };
  r.moveIn = function (f, have) { const back = move.apply(this, arguments); over(f, have, () => 1); return back; };
  // (the ring round a part is put back as it was)
  r.putIn = function (from, to, a, b, out) { if (!making && before && !out && along.has(to)) { const was = before; over(to, b, (i) => was[i]); } return put.apply(this, arguments); };
  const draw = r.drawScene;
  r.drawScene = function (input, reg, f, keeper) {
    if (making) return draw.apply(this, arguments);
    if (!reg.part && f === frame()) mended = false;
    if (along.has(f)) (before = alongOf(f).slice()), over(f, reg.cut ?? [0, 0, f.w, f.h], () => 0);
    const [x0, y0, x1, y1] = reg.cut ?? [0, 0, reg.w, reg.h];
    drawn[reg.part ? 'part' : 'whole']++; drawn[reg.part ? 'partPx' : 'wholePx'] += (x1 - x0) * (y1 - y0);
    // (a part drawn in the picture itself: seen, and set aside, here; what is put in afterwards is only the picture round it as it was)
    if (reg.cut && f === frame()) { const s = seen(); if (x0 < s[2] && x1 > s[0] && y0 < s[3] && y1 > s[1]) (drawn.inSight++, (mended = true)); }
    return draw.call(this, input, reg.cut && aside ? { ...reg, cx0: reg.cx0 - aside / reg.scale, cx1: reg.cx1 - aside / reg.scale } : reg, f, keeper);
  };
  /** Parts for which only the moved piece and what lies over it was drawn. */
  const back = r.restoreUnder;
  r.restoreUnder = function (f) { if (r.partFrames.includes(f)) drawn.over++; return back.apply(this, arguments); };
  /** The same card drawn whole (then everything as it was, so that the row goes on with the mended picture). */
  const whole = () => {
    const f = frame(), keys = ['sceneKey', 'capKey', 'capFor', 'held', 'fresh', 'info', 'drawn', 'under'], had = Object.fromEntries(keys.map((k) => [k, f[k]]));
    const size = [f.w, f.h], bytes = [];
    const moved = along.get(f)?.slice();
    // (the mended targets are kept aside)
    for (const [tex, type, A] of [[f.acc.textures[0], gl.HALF_FLOAT, Uint16Array], [f.acc.textures[1], gl.HALF_FLOAT, Uint16Array], [f.out.textures[0], gl.UNSIGNED_BYTE, Uint8Array]]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const px = new A(size[0] * size[1] * 4);
      gl.readPixels(0, 0, ...size, gl.RGBA, type, px);
      if (gl.getError()) throw new Error('GL error while keeping');
      bytes.push([tex, type, px]);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const glow = r.viewGlowCache, gf = r.glowFrame, count = { ...drawn };
    flags.drawAll = true; f.under = undefined; f.sceneKey = f.capKey = f.held = null; r.viewGlowCache = null; r.glowFrame = null;
    // (the glare too, in a picture of its own)
    const kept = r.glowKept; r.glowKept = null;
    e.frame();
    const out = shot();
    whole.place = place();
    if (r.glowKept && r.glowKept !== kept) r.glowKept.dispose();
    if (r.glowFrame && r.glowFrame !== gf) r.disposeFrame(r.glowFrame);
    r.glowKept = kept; r.viewGlowCache = glow; r.glowFrame = gf;
    flags.drawAll = false;
    for (const [tex, type, px] of bytes) { gl.bindTexture(gl.TEXTURE_2D, tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ...size, gl.RGBA, type, px); }
    gl.bindTexture(gl.TEXTURE_2D, null);
    Object.assign(f, had);
    if (moved) along.set(f, moved);
    else along.delete(f);
    Object.assign(drawn, count);
    return out;
  };
  const worst = {}, rows = [];
  const check = (what, twice = false) => {
    e.frame();
    const at0 = place(), mine = shot(), [sx, sy] = seen(), full = whole();
    // (the size or the place changed between the two: they cannot be laid on each other. Once more, with the new size)
    if (whole.place !== at0) return stayed++, twice ? undefined : check(what, true);
    let again = full;
    let own = null;
    // (a second one of another part of the card says nothing: the picture had just come to rest, or a hand has it)
    if (noise && ((again = whole()), whole.place !== at0 || again.w !== full.w || again[2].length !== full[2].length)) again = full;
    if (again !== full) { const q = (own = apart(full[2], again[2])); if (q[1] > (worst.driverLsb ?? 0)) worst.driverAt = `${what} at ${q[2] % mine.w},${Math.floor(q[2] / mine.w)}`; worst.driver = Math.max(worst.driver ?? 0, (q[0] / (full[2].length / 4)) * 1e6); worst.driverLsb = Math.max(worst.driverLsb ?? 0, q[1]);
      const at = (worst.driverDots ??= {});
      if (q[1] > 1) for (let i = 0; i < full[2].length; i += 4) { const d = Math.max(...[0, 1, 2, 3].map((n) => Math.abs(full[2][i + n] - again[2][i + n]))), k = `${(i / 4) % mine.w},${Math.floor(i / 4 / mine.w)}`; if (d > 1) at[k] = Math.max(at[k] ?? 0, d); }
    }
    const [c, h, o] = [0, 1, 2].map((j) => apart(mine[j], full[j], again[j]));
    const at = (q) => (q[2] < 0 ? '' : ` at ${q[2] % mine.w},${Math.floor(q[2] / mine.w)}`);
    worst.colour = Math.max(worst.colour ?? 0, c[1]); worst.height = Math.max(worst.height ?? 0, h[1]); worst.lsb = Math.max(worst.lsb ?? 0, o[1]); worst.px = Math.max(worst.px ?? 0, (o[0] / (mine[2].length / 4)) * 1e6);
    worst.over = (worst.over ?? 0) + o[3];
    // (against one whole drawing only: for where the driver gives one answer)
    const m = along.get(frame());
    for (let i = 0; i < mine[0].length; i += 4) {
      if ([0, 1, 2, 3].every((n) => mine[0][i + n] === full[0][i + n] && mine[1][i + n] === full[1][i + n] && mine[2][i + n] === full[2][i + n])) continue;
      if (m?.[(Math.floor(i / 4 / mine.w) + sy) * frame().w + ((i / 4) % mine.w) + sx]) worst.along = (worst.along ?? 0) + 1;
      else worst.drawn = (worst.drawn ?? 0) + 1;
    }
    [0, 1, 2].forEach((j) => { const q = apart(mine[j], full[j]), x = (worst.exact ??= [[0, 0], [0, 0], [0, 0]])[j]; x[0] += q[0]; x[1] = Math.max(x[1], q[1]); });
    const there = () => {
      const k = 4 * o[2], n = own && Math.max(...[0, 1, 2, 3].map((i) => Math.abs(full[2][k + i] - again[2][k + i]))), H = frame().held, g = H?.at;
      if (o[2] < 0 || !g) return '';
      const x = g.cx0 + (sx + (o[2] % mine.w) + 0.5) / g.scale, y = g.cy0 + (sy + Math.floor(o[2] / mine.w) + 0.5) / g.scale;
      const lies = H.layers.filter((l, i) => { const b = H.boxes[i]; return x >= b[0] && y >= b[1] && x <= b[2] && y <= b[3]; }).map(({ layer: l }) => l.craft ?? l.glue ?? l.tape ?? l.kind);
      return ` (two whole ones differ there by ${n ?? '?'}; in reach: ${lies.join(' ')})`;
    };
    if (c[0] || h[0] || o[0]) rows.push([o[1] * 1e6 + o[0], `${what}: colour ${c[0]} px by ${c[1].toPrecision(2)}${at(c)}, height ${h[0]} px by ${h[1].toPrecision(2)}${at(h)}, picture ${o[0]} px by ${o[1]}${at(o)}${o[1] > 1 ? there() : ''}`]);
    return o;
  };
  /** Close up: the piece in the middle of the window, then moved (as one works; a view full of wide strips says little). */
  const moveInSight = async () => {
    if (zoom > 1) {
      const L = st().project.layers.filter((l) => l.transform && !['glue', 'glitter', 'tape'].includes(l.kind)), { x, y } = L[Math.floor(rnd() * L.length)].transform;
      look(x, y);
      await settled();
      e.frame();
      only = L.find((l) => l.transform.x === x && l.transform.y === y).id;
    }
    await edit(more++ % 2 ? 'drag' : 'move');
    only = null;
  };
  let only = null, more = 0;
  /** Until the change has been drawn (it is built first, on the page's next turn). */
  const drawnAnew = async () => { const n = drawn.whole + drawn.part; for (let i = 0; i < 60 && drawn.whole + drawn.part === n; i++) await new Promise((ok) => requestAnimationFrame(ok)); };
  const edit = async (what) => {
    const u = st().ui, inView = (l) => { const x = l.transform.x * zoom + u.panX, y = l.transform.y * zoom + u.panY; return x > 0 && y > 0 && x < e.canvas.clientWidth && y < e.canvas.clientHeight; };
    const all = st().project.layers.filter((l) => l.transform && !['glue', 'glitter'].includes(l.kind)), L = all.some(inView) ? all.filter(inView) : all, l = all.find((x) => x.id === only) ?? L[Math.floor(rnd() * L.length)];
    const shift = (d) => { d.transform = { ...d.transform, x: d.transform.x + 90 * (rnd() - 0.5), y: d.transform.y + 90 * (rnd() - 0.5), rotation: d.transform.rotation + 0.3 * (rnd() - 0.5) }; };
    if (what === 'move') st().updateLayer(l.id, shift);
    // (one piece, step by step, as a hand drags it: from the third step on what lies under it is not drawn again)
    else if (what === 'drag') for (let i = 0; i < 5; i++) { st().updateLayer(l.id, (d) => { d.transform = { ...d.transform, x: d.transform.x + 5, y: d.transform.y + 3 }; }, { coalesce: 'drag' + rows.length + l.id }); await drawnAnew(); }
    else if (what === 'fade') st().updateLayer(l.id, (d) => { d.opacity = 0.4 + 0.6 * rnd(); });
    else if (what === 'colour') { const q = L.find((x) => x.kind === 'shape') ?? l; st().updateLayer(q.id, (d) => { if (d.kind === 'shape') d.fill = { kind: 'color', color: ['#2a4d8f', '#c9a227', '#7a3b8f'][Math.floor(rnd() * 3)] }; }); }
    else if (what === 'add') st().addLayer({ ...F.createShapeLayer(st().project, 'star', '#b3202a'), id: `n${seed}_${rows.length}_${Math.floor(rnd() * 1e6)}`, seed: 77, transform: { x: W * (0.25 + 0.4 * rnd()), y: H * (0.25 + 0.3 * rnd()), rotation: rnd(), scale: 0.6, flipX: false } });
    else if (what === 'delete') st().removeLayers([l.id]);
    else if (what === 'order') st().moveLayer(l.id, st().project.layers.length - 1);
    else if (what === 'undo') st().undo();
    else if (what === 'redo') st().redo();
    else if (what === 'pan') { const u = st().ui; st().setUi({ panX: u.panX + 260 * (rnd() - 0.5), panY: u.panY + 260 * (rnd() - 0.5) }); }
    await settled();
  };
  const row = ['move', 'drag', 'undo', 'fade', 'add', 'pan', 'move', 'colour', 'undo', 'delete', 'undo', 'redo', 'pan', 'order', 'move', 'undo', 'undo', 'pan'];
  for (let i = 0; i < steps; i++) {
    await edit(row[i % row.length]);
    check(`${i} ${row[i % row.length]}`);
  }
  const inHand = { whole: 0, part: 0, let: 0, undo: 0 };
  for (const [id, dx, dy] of hand ?? []) {
    const l = st().project.layers.find((q) => q.id === id);
    if (!l) continue;
    // (glue has its place in its strokes)
    const [sx, sy] = l.strokes ? l.strokes[0].points[l.strokes[0].points.length >> 1] : [0, 0];
    look(l.transform.x + sx, l.transform.y + sy);
    await settled();
    e.frame();
    const n0 = { ...drawn };
    e.setInteracting(true);
    for (let i = 0; i < 9; i++) {
      st().updateLayer(id, (d) => { d.transform = { ...d.transform, x: d.transform.x + dx * W, y: d.transform.y + dy * H }; }, { coalesce: 'hand' + id });
      await drawnAnew();
      check(`${id} in the hand ${i}`);
      // (now and then the hand is still, and what was asked for comes)
      if (i % 3 === 2) for (let k = 0; k < 4; k++) (await wait(120), check(`${id} in the hand ${i}, still`));
    }
    inHand.whole += drawn.whole - n0.whole; inHand.part += drawn.part - n0.part;
    let n = drawn.whole;
    e.setInteracting(false);
    check(`${id} let go`);
    for (let k = 0; k < 4; k++) (await wait(120), check(`${id} let go, ${k}`));
    await settled();
    check(`${id} let go, still`);
    inHand.let = Math.max(inHand.let, drawn.whole - n);
    n = drawn.whole;
    st().undo();
    await drawnAnew();
    check(`${id} undone`);
    await settled();
    check(`${id} undone, still`);
    inHand.undo = Math.max(inHand.undo, drawn.whole - n);
  }
  // (a crowded card close up can go the whole row without one part where one sees it: on, until three have been compared)
  for (let i = 0; i < 24 && drawn.inSight < 3; i++) {
    const had = drawn.inSight;
    await moveInSight();
    e.frame();
    if (drawn.inSight > had) check(`more ${i} move`);
  }
  const did = { ...drawn };
  // at rest: the last picture mended, left alone
  let rest = null, due = false, came = true;
  flags.noRest = false;
  for (let i = 0; i < 24 && !rest; i++) {
    const had = drawn.part;
    await moveInSight();
    if (drawn.part === had) continue;
    e.frame();
    // (it is asked for 0.75 s after the last change; drawing in software, the browser gives the page its next frame only seconds later)
    const n = drawn.whole;
    due = r.loose();
    await wait(1600);
    for (let k = 0; k < 120 && due && drawn.whole === n; k++) await wait(250);
    came = !due || drawn.whole > n;
    await e.whenIdle();
    const mine = shot(), full = whole(), again = noise ? whole() : full;
    rest = [0, 1, 2].map((j) => apart(mine[j], full[j], again[j]).slice(0, 2));
  }
  flags.noRest = true;
  // the control: what is put in lies one pixel aside
  aside = 1;
  let seenBad = false, tried = 0;
  // (only a move that puts a part where one sees it can show anything, and only while nothing was drawn whole over it since)
  for (let i = 0; i < 24 && tried < 6 && !seenBad; i++) {
    mended = false;
    await moveInSight();
    e.frame();
    if (!mended) continue;
    tried++; const at0 = place(), mine = shot(), full = whole(); seenBad = whole.place === at0 && apart(mine[2], full[2])[1] > 1;
  }
  delete r.restoreUnder;
  delete r.moveIn;
  delete r.heldStrip;
  delete r.putIn;
  delete r.drawScene;
  r.invalidate();
  gl.deleteFramebuffer(fbo);
  flags.noRest = flags.noPatch = false;
  return { inHand, rest, due, came, mode: e.lastResult.mode ?? 'whole', size: `${e.lastResult.width}x${e.lastResult.height}`, worst, rows, did, stayed, control: seenBad, tried };
}

const proven = {}, tried = {};
for (const name of CARDS)
  for (const zoom of ZOOMS) {
    // (a strip of tape whose drape changes, and a strand of hot glue whose shape changes, goes into a part as a whole: close up these get the window of a real screen)
    const big = zoom > 1 && ['tape', 'crowded', 'strips', 'strands', 'photo-card'].includes(name), size = big ? [1600, 1000] : CARD ? [1100, 800] : [520, 400];
    await withDemo({ width: size[0], height: size[1], dpr: 1, settle: CARD }, async ({ page }) => {
      await dressCard(page, name);
      const r = await page.evaluate(compare, { steps: STEPS, seed: 11 + 7 * CARDS.indexOf(name) + Math.round(zoom * 100), zoom, noise: CARD, hand: HAND[name] ?? null, noparts: NOPARTS });
      const where = `${name}, zoom ${zoom} (${r.mode === 'view' ? 'close up' : 'whole card'}, ${r.size})`, w = r.worst;
      rep.check('G24', `${where}: ${STEPS} changes, every picture as if drawn whole`, w.lsb <= 1 && (CARD || w.px <= 50), { lsb: w.lsb, pxPerMillion: +w.px.toFixed(1), over1: w.over, ...(CARD ? { driverItself: `${w.driver?.toFixed(0)} px per million by ${w.driverLsb}${w.driverAt ? ' (' + w.driverAt + ')' : ''}`, driverDots: Object.entries(w.driverDots ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, d]) => `${k} by ${d}`).join('; ') } : {}), colour: w.colour?.toPrecision(2), height: w.height?.toPrecision(2), stayed: r.stayed, worst: r.rows.sort((a, b) => b[0] - a[0]).slice(0, 3).map((q) => q[1]) });
      if (NOPARTS) return;
    if (EXACT) rep.check('G24', `${where}: no pixel that was drawn for the picture is another one, bit for bit`, !w.drawn && (!r.rest || r.rest.every((q) => q[0] === 0)), { drawn: w.drawn ?? 0, atRest: r.rest?.map((q) => q.join(' px by ')) });
    if (EXACT) rep.info('G24', `${where}: the whole frame, no verdict (what differs here was carried along by a pan, not drawn)`, { carriedAlong: w.along ?? 0, colour: w.exact[0].join(' px by '), height: w.exact[1].join(' px by '), picture: w.exact[2].join(' px by ') });
    if (HAND[name]) rep.check('G24', `${where}: with a piece in the hand parts were drawn`, r.inHand.part > 0, r.inHand);
      // (tape has to be in a part as a whole strip, and frosted sheets look far round: those cards are often drawn whole on purpose)
      const often = !['tape', 'crowded', 'strips', 'sheer', 'hot'].includes(name);
      rep[often ? 'check' : 'info']('G24', `${where}: ${often ? 'parts were drawn' : 'how often parts were drawn'}`, ...(often ? [r.did.part > 0] : []), { ...r.did });
      if (r.rest) rep.check('G24', `${where}: at rest nothing is different`, r.came && (CARD ? r.rest[2][1] <= 1 : r.rest.every((q) => q[0] === 0)), { drawnWholeAgain: r.due ? r.came : 'not needed', colour: r.rest[0].join(' px by '), height: r.rest[1].join(' px by '), picture: r.rest[2].join(' px by ') });
      else rep.info('G24', `${where}: no part was drawn to look at at rest`, {});
      if (r.did.inSight > 0) (proven[name] ||= []).push(zoom), r.tried ? rep.check('G24', `${where}: control, a part put one pixel aside is seen`, r.control, { tries: r.tried }) : rep.skip('G24', `${where}: control, a part put one pixel aside is seen`, 'NOT TRIED, no move put a part where one sees it: this case has no control'), (tried[zoom] ||= []).push(...(r.tried ? [name] : []));
      else rep.info('G24', `${where}: ALWAYS DRAWN WHOLE where one sees it; this row says nothing about parts`, {});
    });
  }
// (tape: a clear strip lies across others in the middle of it, and that is always drawn with the whole card: influence.ts unsteadyBoxes)
for (const name of NOPARTS ? [] : CARDS) if (name === 'tape' && !proven.tape) rep.info('G24', 'tape: always drawn whole, by rule; strips and crowded are the cards that show parts with tape', {});
else rep.check('G24', `${name}: parts were compared where one sees them, at one zoom at least`, !!proven[name], { zooms: proven[name] ?? [] });
// (a card can miss its control at one zoom; not all of them. Asked of a run that has photo-card in it: that one has its turn at every zoom)
for (const [zoom, on] of Object.entries(NOPARTS ? {} : tried)) { const ask = on.length > 0 || CARDS.includes('photo-card'); rep[ask ? 'check' : 'info']('G24', `zoom ${zoom}: the control had its turn on one card at least`, ...(ask ? [on.length > 0] : []), { on }); }
rep.done();
