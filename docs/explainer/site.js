/* Why paper looks real: shared helpers.
   Classic script, loaded before every ch-<id>.js. Defines one global: window.G.
   Units: drawing helpers take millimetres unless a name ends in Px.
   Light comes from the upper left for every drawing; shadows fall down and to the right. */
(function () {
  'use strict';

  var G = window.G = window.G || {};
  var PI = Math.PI;

  /* ---------------------------------------------------------------- math */

  G.clamp = function (v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; };
  G.lerp = function (a, b, t) { return a + (b - a) * t; };
  G.smooth = function (e0, e1, x) { var t = G.clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
  G.rad = function (d) { return d * PI / 180; };
  G.deg = function (r) { return r * 180 / PI; };

  /* Piecewise-linear lookup: G.interp([0, 0.5, 1], [10, 4, 1], 0.25) -> 7. Clamped at both ends. */
  G.interp = function (xs, ys, x) {
    if (x <= xs[0]) return ys[0];
    for (var i = 1; i < xs.length; i++) {
      if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
    }
    return ys[ys.length - 1];
  };

  /* Number formatting with a real minus sign and a fixed number of decimals. */
  G.fmt = function (v, digits) {
    if (!isFinite(v)) return '–';
    var s = Number(v).toFixed(digits == null ? 1 : digits);
    if (/^-0(\.0+)?$/.test(s)) s = s.slice(1);
    return s.charAt(0) === '-' ? '−' + s.slice(1) : s;
  };
  G.pct = function (v, digits) { return G.fmt(v * 100, digits == null ? 0 : digits) + ' %'; };

  /* ---------------------------------------------------------------- seeded randomness */

  G.hash = function (a, b) {
    var h = 2166136261 >>> 0, s = String(a) + '|' + (b == null ? '' : String(b));
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  };

  /* mulberry32. var r = G.rng(7); r() in [0,1); r.range(a,b); r.int(a,b); r.gauss(); r.pick(arr); r.fork('key') */
  G.rng = function (seed) {
    var a = (typeof seed === 'number' ? seed : G.hash(seed)) >>> 0;
    if (a === 0) a = 0x9e3779b9;
    function r() {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    r.range = function (lo, hi) { return lo + (hi - lo) * r(); };
    r.int = function (lo, hi) { return Math.floor(lo + (hi - lo + 1) * r()); };
    r.gauss = function () { var u = 1 - r(), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * PI * v); };
    r.pick = function (arr) { return arr[Math.floor(r() * arr.length)]; };
    r.fork = function (key) { return G.rng(G.hash(seed, key)); };
    return r;
  };

  function ihash(x, y, s) {
    var h = (s | 0) ^ Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  /* Value noise in [-1, 1]. */
  G.noise1 = function (x, seed) {
    var i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
    return (ihash(i, 0, seed) + (ihash(i + 1, 0, seed) - ihash(i, 0, seed)) * u) * 2 - 1;
  };
  G.noise2 = function (x, y, seed) {
    var ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    var ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    var a = ihash(ix, iy, seed), b = ihash(ix + 1, iy, seed), c = ihash(ix, iy + 1, seed), d = ihash(ix + 1, iy + 1, seed);
    return (a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy) * 2 - 1;
  };
  /* Fractal sums. H sets the roughness: each octave's amplitude is 2^-H of the previous. Result roughly in [-1, 1]. */
  G.fbm1 = function (x, seed, octaves, H) {
    var s = 0, amp = 1, norm = 0, f = 1, g = Math.pow(2, -(H == null ? 0.5 : H));
    for (var o = 0; o < (octaves || 5); o++) { s += amp * G.noise1(x * f, seed + o * 1013); norm += amp; amp *= g; f *= 2; }
    return s / norm;
  };
  G.fbm2 = function (x, y, seed, octaves, H) {
    var s = 0, amp = 1, norm = 0, f = 1, g = Math.pow(2, -(H == null ? 0.5 : H));
    for (var o = 0; o < (octaves || 5); o++) { s += amp * G.noise2(x * f, y * f, seed + o * 1013); norm += amp; amp *= g; f *= 2; }
    return s / norm;
  };

  /* ---------------------------------------------------------------- spectra and self-affine profiles */

  /* In-place radix-2 complex FFT; re and im are equal-length arrays with a power-of-two length. */
  G.fft = function (re, im, inverse) {
    var n = re.length, i, j, k, len;
    for (i = 1, j = 0; i < n; i++) {
      var bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { var t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (len = 2; len <= n; len <<= 1) {
      var ang = 2 * PI / len * (inverse ? 1 : -1), wr = Math.cos(ang), wi = Math.sin(ang);
      for (i = 0; i < n; i += len) {
        var cr = 1, ci = 0;
        for (k = 0; k < len / 2; k++) {
          var ar = re[i + k], ai = im[i + k];
          var br = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
          var bi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
          re[i + k] = ar + br; im[i + k] = ai + bi;
          re[i + k + len / 2] = ar - br; im[i + k + len / 2] = ai - bi;
          var nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
        }
      }
    }
    if (inverse) for (i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  };

  G.pow2 = function (m) { var n = 2; while (n < m) n <<= 1; return n; };

  /* Self-affine profile by spectral synthesis.
     opts: { n: samples, dx: mm per sample, H: Hurst exponent (0.64 for torn paper above 2-3 mm),
             lMin, lMax: shortest and longest wavelength in mm (half-octave soft roll-off outside),
             rms: output RMS in mm (default 1), seed }
     Power falls as k^-(1+2H) inside the band, so the RMS wander over a window l grows as l^H.
     The result has n samples (rounded up to a power of two), mean 0, and is periodic: sample i and i+n join smoothly,
     so it can wrap a closed outline without a seam. */
  /* Memoised: the same inputs give a copy of the same profile, so redraws on slider moves skip the FFT. */
  var saCache = {}, saKeys = [];
  G.selfAffine = function (opts) {
    var key = [opts.n, opts.dx, opts.H, opts.lMin, opts.lMax, opts.rms, opts.seed].join('|');
    var hit = saCache[key];
    if (hit) return hit.slice();
    var res = selfAffineRaw(opts);
    saCache[key] = res; saKeys.push(key);
    if (saKeys.length > 240) delete saCache[saKeys.shift()];
    return res.slice();
  };
  function selfAffineRaw(opts) {
    var n = G.pow2(opts.n || 512), dx = opts.dx || 0.1, H = opts.H == null ? 0.64 : opts.H;
    var L = n * dx, lMin = Math.max(opts.lMin || 2 * dx, 2 * dx), lMax = Math.min(opts.lMax || L, L);
    var r = G.rng(opts.seed == null ? 1 : opts.seed);
    var re = new Float64Array(n), im = new Float64Array(n);
    var lo = Math.log(lMin), hi = Math.log(lMax), soft = Math.LN2 / 2;
    for (var k = 1; k < n / 2; k++) {
      var lam = L / k, ll = Math.log(lam), w = 1;
      if (ll < lo) w = Math.exp(-Math.pow((lo - ll) / soft, 2));
      else if (ll > hi) w = Math.exp(-Math.pow((ll - hi) / soft, 2));
      if (w < 1e-4) continue;
      var a = w * Math.pow(k, -(H + 0.5));
      var gr = r.gauss() * a, gi = r.gauss() * a;
      re[k] = gr; im[k] = gi; re[n - k] = gr; im[n - k] = -gi;
    }
    G.fft(re, im, true);
    var mean = 0, i;
    for (i = 0; i < n; i++) mean += re[i];
    mean /= n;
    var ss = 0;
    for (i = 0; i < n; i++) { re[i] -= mean; ss += re[i] * re[i]; }
    var scale = (opts.rms == null ? 1 : opts.rms) / (Math.sqrt(ss / n) || 1);
    for (i = 0; i < n; i++) re[i] *= scale;
    return re;
  }

  /* Read a periodic array at a fraction t in [0,1), with linear interpolation. */
  G.sampleLoop = function (arr, t) {
    var n = arr.length, x = (((t % 1) + 1) % 1) * n, i = Math.floor(x), f = x - i;
    return arr[i % n] * (1 - f) + arr[(i + 1) % n] * f;
  };

  /* Box-filter moving average over a window of w samples (periodic). */
  G.movingAvg = function (arr, w) {
    var n = arr.length, out = new Float64Array(n), h = Math.max(1, Math.round(w / 2)), s = 0, i;
    for (i = -h; i <= h; i++) s += arr[((i % n) + n) % n];
    for (i = 0; i < n; i++) {
      out[i] = s / (2 * h + 1);
      s += arr[(i + h + 1) % n] - arr[((i - h) % n + n) % n];
    }
    return out;
  };

  /* RMS width of a profile seen through windows of length win samples (mean of per-window SD after removing each
     window's straight-line trend). Used to show the l^H law. */
  G.windowWidth = function (arr, win) {
    var n = arr.length, w = Math.max(3, Math.round(win)), tot = 0, cnt = 0;
    for (var s = 0; s + w <= n; s += Math.max(1, Math.floor(w / 2))) {
      var sx = 0, sy = 0, sxx = 0, sxy = 0, i;
      for (i = 0; i < w; i++) { var y = arr[s + i]; sx += i; sy += y; sxx += i * i; sxy += i * y; }
      var b = (w * sxy - sx * sy) / (w * sxx - sx * sx), a = (sy - b * sx) / w, v = 0;
      for (i = 0; i < w; i++) { var d = arr[s + i] - (a + b * i); v += d * d; }
      tot += Math.sqrt(v / w); cnt++;
    }
    return cnt ? tot / cnt : 0;
  };

  /* ---------------------------------------------------------------- research constants (with their tags) */

  /* The skill ladder, five evenly spaced named levels (app/src/model/skill.ts is the source of truth): v is the
     ladder value, r the research index it maps to (verify-hand-precision anchors: toddler 0, age 5 0.25, ordinary
     adult 0.75, expert 1). God-like keeps research 1 with no mistakes at all (beyondHumanScale 0) and is slightly
     better than the tool physically allows: physical limits x0.75 (beyondPhysicsScale). */
  G.SKILLS = [
    { name: 'Daycare', v: 0, r: 0 },
    { name: 'Kindergarten', v: 0.25, r: 0.25 },
    { name: 'Weekend crafter', v: 0.5, r: 0.75 },
    { name: 'Master paper artist', v: 0.75, r: 1 },
    { name: 'God-like', v: 1, r: 1, grossScale: 0 }
  ];
  G.MASTER_LEVEL = 0.75;
  /* Stop by index 0-4. */
  G.skillAt = function (i) { return G.SKILLS[G.clamp(i | 0, 0, G.SKILLS.length - 1)]; };
  G.ladderToResearch = function (v) { return G.interp([0, 0.25, 0.5, 0.75, 1], [0, 0.25, 0.75, 1, 1], G.clamp(v, 0, 1)); };
  G.researchToLadder = function (r) { return G.interp([0, 0.25, 0.75, 1], [0, 0.25, 0.5, 0.75], G.clamp(r, 0, 1)); };
  /* Gross mistakes and hand jitter x this: 1 up to Master paper artist, 0 at God-like. */
  G.beyondHumanScale = function (v) { return 1 - G.smooth(G.MASTER_LEVEL, 1, G.clamp(v, 0, 1)); };
  /* A tool's physical limits x this: 1 up to Master paper artist, 0.75 at God-like. */
  G.beyondPhysicsScale = function (v) { return 1 - 0.25 * G.smooth(G.MASTER_LEVEL, 1, G.clamp(v, 0, 1)); };
  /* Nearest named stop to a ladder value (ties go to the lower stop). */
  G.nearestSkill = function (v) {
    var best = G.SKILLS[0];
    G.SKILLS.forEach(function (s) { if (Math.abs(s.v - v) < Math.abs(best.v - v) - 1e-9) best = s; });
    return best;
  };
  /* The bare name on a stop; 3 or more hundredths away from one, the nearest name with + or −, as the app writes it
     (skillLabel in app/src/model/skill.ts): ladder 0.375 is "Kindergarten +". A no-break space keeps the sign on the
     name's line. */
  G.skillLabel = function (v) {
    var s = G.nearestSkill(v), d = Math.round(v * 100) - Math.round(s.v * 100);
    return d >= 3 ? s.name + ' +' : d <= -3 ? s.name + ' −' : s.name;
  };

  /* Per-paper constants. Tags: S stated in a source, D derived, E estimate, M measured on Gluesday today.
     r: grain anisotropy of tear toughness (PAPER_MECHANICS §2.2, E).
     fibreMm: Gluesday's tearFiberMm today (M, §3.2).
     lipMm: the drawn width of the white lip on a tongue. A drawing choice: the lip width is not measured; the
     ground-truth photos show 0-4 mm (black card) and 1-4 mm (magazine paper), and the plan ties it to the damage band,
     about 0.6 x fibre length per edge (D: copy 0.5 mm, kraft 1.2-1.8 mm; PAPER_MECHANICS §3.3).
     tMm: thickness. pzAcross/pzAlong: process zone in mm (Coffin 2013, S; tissue, newsprint, copy,
     board). formation: relative mottling contrast vs printer paper (RENDER_REALISM §3.3, grammage^-1/2). */
  G.PAPERS = {
    printer:    { name: 'Printer paper', colorVar: '--p-white', r: 1.3, rTag: 'E', fibreMm: 0.9, lipMm: 1.0, tMm: 0.1, pzAcross: 2.3, pzAlong: 5.0, formation: 1.0 },
    card:       { name: 'Card', colorVar: '--p-white', r: 1.5, rTag: 'E', fibreMm: 0.9, lipMm: 1.2, tMm: 0.3, pzAcross: 2.6, pzAlong: 6.5, formation: 0.52 },
    kraft:      { name: 'Kraft', colorVar: '--p-kraft', r: 2.0, rTag: 'E', fibreMm: 1.8, lipMm: 1.8, tMm: 0.12, pzAcross: null, pzAlong: null, formation: 1.0 },
    newspaper:  { name: 'Newspaper', colorVar: '--p-news', r: 2.6, rTag: 'E, range 2.2-3', fibreMm: 1.1, lipMm: 1.0, tMm: 0.07, pzAcross: 1.8, pzAlong: 4.0, formation: 1.33 },
    tissue:     { name: 'Tissue', colorVar: '--p-pink', r: 1.2, rTag: 'E', fibreMm: 1.5, lipMm: 0.8, tMm: 0.04, pzAcross: 4.2, pzAlong: 7.0, formation: 2.2 },
    watercolour:{ name: 'Watercolour', colorVar: '--p-white', r: 1.05, rTag: 'E, range 1.0-1.1', fibreMm: 2.2, lipMm: 1.5, tMm: 0.3, pzAcross: null, pzAlong: null, formation: 0.6 }
  };

  /* Wulff rule (Takei 2013; Ibarra 2016): a crack aimed at alpha degrees from the grain runs at the psi that maximises
     cos(psi - alpha) / (cos^2 psi + r sin^2 psi). Matches the PAPER_MECHANICS §2 table to 0.1 degree.
     alpha may be any angle; the answer keeps alpha's side of the grain axis. */
  var wulffCache = {}, wulffN = 0;
  G.wulff = function (alphaDeg, r) {
    var key = Math.round(alphaDeg * 1000) + '|' + Math.round(r * 1000);
    if (wulffCache[key] != null) return wulffCache[key];
    if (++wulffN > 20000) { wulffCache = {}; wulffN = 0; }
    return (wulffCache[key] = wulffRaw(alphaDeg, r));
  };
  function wulffRaw(alphaDeg, r) {
    var a = ((alphaDeg % 180) + 180) % 180, flip = false;
    if (a > 90) { a = 180 - a; flip = true; }
    var ar = G.rad(a), best = -Infinity, bp = 0, p;
    for (p = 0; p <= 90; p += 0.25) {
      var pr = G.rad(p), c = Math.cos(pr), s = Math.sin(pr);
      var v = Math.cos(pr - ar) / (c * c + r * s * s);
      if (v > best) { best = v; bp = p; }
    }
    var lo = Math.max(0, bp - 0.25), hi = Math.min(90, bp + 0.25);
    for (p = lo; p <= hi; p += 0.01) {
      var pr2 = G.rad(p), c2 = Math.cos(pr2), s2 = Math.sin(pr2);
      var v2 = Math.cos(pr2 - ar) / (c2 * c2 + r * s2 * s2);
      if (v2 >= best) { best = v2; bp = p; }
    }
    var base = alphaDeg - (((alphaDeg % 180) + 180) % 180);
    return base + (flip ? 180 - bp : bp);
  }
  /* Steepest direction a crack can take at all (global argmax with the aim across the grain): 66 deg at r 2.2,
     55 at 2.5, 45 at 3; for r <= 2 every direction is reachable. */
  G.psiMax = function (r) { return r <= 2 ? 90 : G.wulff(89.99, r); };

  /* Hand-made wobble grows with size^0.6 (PAPER_MECHANICS §1.1, E; range 0.35-0.8). Reference size 100 mm. */
  G.sizeScale = function (sizeMm, alpha) { return Math.pow(Math.max(sizeMm, 1) / 100, alpha == null ? 0.6 : alpha); };

  /* Scissors half-band in mm at a research index (PAPER_MECHANICS §1.3, E): +-3-6, 2-3, 1, 0.5-1, 0.25 mm
     at 0, 0.25, 0.5, 0.75, 1. Mid-range values. The knife is 5-6x more precise (§5). */
  G.scissorsBandMm = function (research) { return G.interp([0, 0.25, 0.5, 0.75, 1], [4.5, 2.5, 1, 0.75, 0.25], research); };
  G.knifeBandMm = function (research) { return G.scissorsBandMm(research) / 5.5; };

  /* View factor from a point at distance x (mm) from a step of height h (mm) to the open sky (RENDER_REALISM §3.7):
     F = 1/2 (1 - x / sqrt(x^2 + h^2)) is the part of the sky the step hides. */
  G.viewFactor = function (x, h) { return 0.5 * (1 - x / Math.sqrt(x * x + h * h)); };

  /* ---------------------------------------------------------------- reduced motion */

  var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  G.reducedMotion = !!(mq && mq.matches);
  var motionSubs = [];
  G.onMotionChange = function (fn) { motionSubs.push(fn); };
  if (mq) {
    var onMq = function () { G.reducedMotion = mq.matches; motionSubs.forEach(function (f) { try { f(G.reducedMotion); } catch (e) { console.error(e); } }); };
    if (mq.addEventListener) mq.addEventListener('change', onMq); else if (mq.addListener) mq.addListener(onMq);
  }

  /* Run fn(tSeconds, dtSeconds) every frame until it returns false or stop() is called.
     Never starts under reduced motion: give the figure a stepped control instead. Pauses while off screen. */
  G.animate = function (el, fn) {
    var id = 0, last = 0, t = 0, visible = true, running = false, io = null;
    function frame(now) {
      id = 0;
      if (!running || G.reducedMotion) { running = false; return; }
      var dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now; t += dt;
      var keep;
      try { keep = fn(t, dt); } catch (e) { console.error(e); keep = false; }
      if (keep === false) { running = false; return; }
      if (visible) id = requestAnimationFrame(frame);
    }
    var api = {
      start: function () { if (G.reducedMotion || running) return api; running = true; last = 0; if (visible && !id) id = requestAnimationFrame(frame); return api; },
      stop: function () { running = false; if (id) cancelAnimationFrame(id); id = 0; return api; },
      get running() { return running; }
    };
    if (el && 'IntersectionObserver' in window) {
      io = new IntersectionObserver(function (es) {
        visible = es[0].isIntersecting;
        if (visible && running && !id) { last = 0; id = requestAnimationFrame(frame); }
      });
      io.observe(el);
    }
    G.onMotionChange(function (red) { if (red) api.stop(); });
    return api;
  };

  /* ---------------------------------------------------------------- theme colours for canvas */

  /* Resolve a CSS colour variable as seen from element el (so band and figure scopes apply), for canvas use.
     Returns 'rgb(...)' strings. Results are cached per element and cleared when the theme changes. */
  var colourCache = typeof WeakMap === 'function' ? new WeakMap() : null;
  G.color = function (el, name) {
    el = el || document.body;
    var map = colourCache && colourCache.get(el);
    if (map && map[name]) return map[name];
    var probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;visibility:hidden;color:var(' + name + ')';
    el.appendChild(probe);
    var c = getComputedStyle(probe).color;
    el.removeChild(probe);
    if (colourCache) { if (!map) { map = {}; colourCache.set(el, map); } map[name] = c; }
    return c;
  };
  /* All the usual names at once: G.colors(el).ink, .inkSoft, .line, .grid, .fig, .accent, .real, .today, .next, .est,
     .hi, .crevice, .onPaper, every paper colour (.pWhite, .pKraft, .pRed, .pGreen, .pNews, ...), and the band's own
     .band, .bandInk, .bandInkSoft (for drawings that lie straight on the band). */
  var NAMES = ['--ink', '--ink-soft', '--line', '--grid', '--fig', '--card', '--accent', '--real', '--today', '--next',
    '--est', '--hi', '--focus', '--crevice', '--on-paper', '--p-white', '--p-core', '--p-kraft', '--p-red', '--p-green',
    '--p-news', '--p-black', '--p-yellow', '--p-blue', '--p-pink', '--p-char', '--p-scorch', '--p-ink', '--p-glue',
    '--lamp', '--track', '--band', '--band-ink', '--band-ink-soft'];
  /* Resolved once per scope (band kind, inside a figure or not) and theme, with one style read for all names,
     so fifty figures do not force fifty-times-thirty style recalculations at load. */
  var scopeCache = {};
  function scopeKey(el) {
    var band = el.closest ? el.closest('.band') : null, fig = el.closest ? el.closest('.fig,.changes,.slip') : null;
    return (band ? band.className.replace(/\s+/g, '.') : 'none') + '|' + (fig ? fig.className.replace(/\s+/g, '.') : '');
  }
  G.colors = function (el) {
    el = el || document.body;
    var sk = scopeKey(el);
    if (scopeCache[sk]) return scopeCache[sk];
    var box = document.createElement('div'), spans = [];
    box.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;visibility:hidden';
    NAMES.forEach(function (n) { var s = document.createElement('span'); s.style.color = 'var(' + n + ')'; box.appendChild(s); spans.push(s); });
    el.appendChild(box);
    var out = {};
    NAMES.forEach(function (n, i) {
      var key = n.slice(2).replace(/-([a-z])/g, function (m, c) { return c.toUpperCase(); });
      out[key] = getComputedStyle(spans[i]).color;
    });
    el.removeChild(box);
    scopeCache[sk] = out;
    return out;
  };
  /* Colour with alpha: G.alpha('rgb(10, 20, 30)', 0.4) -> 'rgba(10, 20, 30, 0.4)'. Accepts rgb(), rgba() and #hex. */
  G.alpha = function (c, a) {
    var m = /rgba?\(([^)]+)\)/.exec(c);
    if (m) { var p = m[1].split(/[\s,\/]+/).filter(Boolean).slice(0, 3); return 'rgba(' + p.join(', ') + ', ' + a + ')'; }
    if (c && c.charAt(0) === '#') {
      var h = c.length === 4 ? c.replace(/#(.)(.)(.)/, '#$1$1$2$2$3$3') : c;
      return 'rgba(' + parseInt(h.substr(1, 2), 16) + ', ' + parseInt(h.substr(3, 2), 16) + ', ' + parseInt(h.substr(5, 2), 16) + ', ' + a + ')';
    }
    return c;
  };
  /* Mix two colours (rgb()/rgba()/#hex) in linear-ish sRGB: t=0 gives a, t=1 gives b. */
  G.mix = function (a, b, t) {
    var pa = parseRgb(a), pb = parseRgb(b);
    return 'rgb(' + Math.round(G.lerp(pa[0], pb[0], t)) + ', ' + Math.round(G.lerp(pa[1], pb[1], t)) + ', ' + Math.round(G.lerp(pa[2], pb[2], t)) + ')';
  };
  function parseRgb(c) {
    var m = /rgba?\(([^)]+)\)/.exec(c || '');
    if (m) return m[1].split(/[\s,\/]+/).filter(Boolean).slice(0, 3).map(Number);
    if (c && c.charAt(0) === '#') {
      var h = c.length === 4 ? c.replace(/#(.)(.)(.)/, '#$1$1$2$2$3$3') : c;
      return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)];
    }
    return [128, 128, 128];
  }
  G.rgb = parseRgb;
  /* sRGB transfer curve, shared by the light, ink, shadow and real chapters.
     toLin: 0-255 channel -> linear 0-1. toSrgb: linear -> encoded 0-1. encSrgb: linear -> rounded 0-255 channel. */
  G.toLin = function (c) { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  G.toSrgb = function (v) { v = v <= 0 ? 0 : v >= 1 ? 1 : v; return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055; };
  G.encSrgb = function (v) { return Math.round(255 * G.toSrgb(v)); };

  var themeSubs = [];
  G.onTheme = function (fn) { themeSubs.push(fn); };
  function themeChanged() {
    if (colourCache) colourCache = new WeakMap();
    scopeCache = {};
    themeSubs.slice().forEach(function (f) { try { f(); } catch (e) { console.error(e); } });
  }
  if ('MutationObserver' in window) {
    new MutationObserver(themeChanged).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class', 'style'] });
  }
  if (window.matchMedia) {
    var dq = window.matchMedia('(prefers-color-scheme: dark)');
    if (dq.addEventListener) dq.addEventListener('change', themeChanged); else if (dq.addListener) dq.addListener(themeChanged);
  }

  /* ---------------------------------------------------------------- drawing stages */

  /* Size a canvas to its container and redraw on resize and theme change.
     G.stage(container, { aspect: 0.5, min: 220, max: 520, height: function (w) {...} }, function draw(ctx, w, h, col) {...})
     - container: the .fig-art element; a <canvas> inside it is reused, or one is created.
     - Height is height(w) if given, else w*aspect clamped to [min, max].
     - draw gets a context already scaled for devicePixelRatio, the CSS size and G.colors(container).
     Returns { canvas, ctx, redraw(), get w, get h, get colors }. redraw() is coalesced to one per frame. */
  /* Lazy drawing: a stage draws only when it is within about one screen of the viewport. Until then a redraw just
     marks it dirty. Sizes are set for every stage at load in one batched pass (all reads, then all writes), so the
     page does not jump when a figure draws for the first time. */
  var lazyIO = null, presizeList = [], allStages = [], booted = false;
  function lazyWatch(el, rec) {
    if (!('IntersectionObserver' in window)) { rec.near = true; return; }
    if (!lazyIO) lazyIO = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        var r = e.target.__lazy; if (!r) return;
        r.near = e.isIntersecting;
        if (r.near && r.dirty) r.kick();
      });
    }, { rootMargin: '100% 0px 100% 0px' });
    el.__lazy = rec; lazyIO.observe(el);
  }
  function presizeAll() {
    var list = presizeList; presizeList = [];
    var widths = list.map(function (r) { return r.container.clientWidth; });
    var hs = list.map(function (r, i) { return r.measure(widths[i]); });
    list.forEach(function (r, i) { r.apply(widths[i], hs[i]); });
  }
  G.stage = function (container, opts, draw) {
    opts = opts || {};
    var canvas = container.querySelector('canvas');
    if (!canvas) { canvas = document.createElement('canvas'); container.insertBefore(canvas, container.firstChild); }
    var ctx = canvas.getContext('2d');
    var w = 0, h = 0, col = null, pending = 0, knownW = 0;
    var rec = { container: container, near: false, dirty: true, kick: function () { api.redraw(); } };
    function heightFor(cw) {
      var ch = opts.height ? opts.height(cw) : cw * (opts.aspect || 0.5);
      return Math.round(G.clamp(ch, opts.min || 160, opts.max || 640));
    }
    function setSize(cw, ch) {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (cw !== w || ch !== h || canvas.width !== Math.round(cw * dpr)) {
        w = cw; h = ch;
        canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
        canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function size() {
      var cw = Math.max(1, Math.floor(knownW || container.clientWidth));
      setSize(cw, heightFor(cw));
    }
    rec.measure = function (cw) { knownW = Math.max(1, Math.floor(cw)); return heightFor(knownW); };
    rec.apply = function (cw, ch) { setSize(knownW, ch); };
    function run() {
      pending = 0; rec.dirty = false;
      try {
        size();
        if (!col) col = G.colors(container);
        ctx.save();
        ctx.clearRect(0, 0, w, h);
        draw(ctx, w, h, col);
        ctx.restore();
      } catch (e) { reportError(container, e); }
    }
    var api = {
      canvas: canvas, ctx: ctx,
      redraw: function () {
        if (!rec.near) { rec.dirty = true; return; }
        if (!pending) pending = requestAnimationFrame(run);
      },
      drawNow: run,
      get w() { return w; }, get h() { return h; }, get colors() { return col || (col = G.colors(container)); }
    };
    observeResize(container, function (cw) { if (cw > 0 && cw !== knownW) { knownW = cw; api.redraw(); } });
    G.onTheme(function () { col = null; api.redraw(); });
    lazyWatch(container, rec);
    allStages.push(api);
    if (booted) { rec.measure(container.clientWidth); rec.apply(); } else presizeList.push(rec);
    return api;
  };

  /* Same for SVG: the viewBox equals the CSS pixel size, so text drawn at 12 px stays 12 px on every screen.
     G.svgStage(container, opts, function draw(svg, w, h) {...}) clears the svg's children (except those with
     data-keep) before each draw. The svg should already carry role="img" and aria-label in the HTML. */
  G.svgStage = function (container, opts, draw) {
    opts = opts || {};
    var svg = container.querySelector('svg:not(.overlay)');
    if (!svg) { svg = G.svg('svg', { role: 'img' }); container.appendChild(svg); }
    var w = 0, h = 0, pending = 0, knownW = 0;
    var rec = { container: container, near: false, dirty: true, kick: function () { api.redraw(); } };
    function heightFor(cw) {
      var ch = opts.height ? opts.height(cw) : cw * (opts.aspect || 0.5);
      return Math.round(G.clamp(ch, opts.min || 160, opts.max || 640));
    }
    function setSize(cw, ch) {
      w = cw; h = ch;
      svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      svg.setAttribute('width', w); svg.setAttribute('height', h);
      svg.style.height = h + 'px';
    }
    rec.measure = function (cw) { knownW = Math.max(1, Math.floor(cw)); return heightFor(knownW); };
    rec.apply = function (cw, ch) { setSize(knownW, ch); };
    function run() {
      pending = 0; rec.dirty = false;
      try {
        var cw = Math.max(1, Math.floor(knownW || container.clientWidth));
        setSize(cw, heightFor(cw));
        Array.prototype.slice.call(svg.childNodes).forEach(function (n) {
          if (!(n.nodeType === 1 && n.hasAttribute('data-keep')) && !(n.nodeType === 1 && /^(title|desc)$/i.test(n.nodeName))) svg.removeChild(n);
        });
        draw(svg, w, h);
      } catch (e) { reportError(container, e); }
    }
    var api = {
      svg: svg,
      redraw: function () {
        if (!rec.near) { rec.dirty = true; return; }
        if (!pending) pending = requestAnimationFrame(run);
      },
      drawNow: run, get w() { return w; }, get h() { return h; }
    };
    observeResize(container, function (cw) { if (cw > 0 && cw !== knownW) { knownW = cw; api.redraw(); } });
    G.onTheme(function () { api.redraw(); });
    lazyWatch(container, rec);
    allStages.push(api);
    if (booted) { rec.measure(container.clientWidth); rec.apply(); } else presizeList.push(rec);
    return api;
  };

  function observeResize(el, fn) {
    var lastW = -1;
    if ('ResizeObserver' in window) {
      new ResizeObserver(function (entries) {
        var cw = Math.round(entries[0].contentRect.width);
        if (cw !== lastW) { lastW = cw; fn(cw); }
      }).observe(el);
    } else {
      window.addEventListener('resize', function () { fn(el.clientWidth); });
    }
  }

  function reportError(container, e) {
    console.error(e);
    var fig = container && container.closest ? container.closest('figure') : null;
    if (fig) fig.setAttribute('data-error', '');
  }

  /* ---------------------------------------------------------------- SVG helpers */

  var SVGNS = 'http://www.w3.org/2000/svg';
  /* G.svg('path', { d: '...', fill: 'none' }, parent) -> element. Attribute values that are numbers are rounded to 0.01. */
  G.svg = function (tag, attrs, parent) {
    var el = document.createElementNS(SVGNS, tag);
    if (attrs) for (var k in attrs) {
      if (!Object.prototype.hasOwnProperty.call(attrs, k) || attrs[k] == null) continue;
      var v = attrs[k];
      el.setAttribute(k, typeof v === 'number' ? Math.round(v * 100) / 100 : v);
    }
    if (parent) parent.appendChild(el);
    return el;
  };
  /* A text label in place. cls: '' | 'lab-soft' | 'lab-paper' | 'lab-big'. anchor: 'start' | 'middle' | 'end'. */
  G.text = function (parent, x, y, str, cls, anchor, attrs) {
    var a = { x: x, y: y, 'text-anchor': anchor || 'start' };
    if (cls) a['class'] = cls;
    if (attrs) for (var k in attrs) a[k] = attrs[k];
    var t = G.svg('text', a, parent);
    t.textContent = str;
    return t;
  };
  /* Path data from points [[x,y],...]. closed adds Z. */
  G.pathD = function (pts, closed) {
    if (!pts.length) return '';
    var s = 'M' + r2(pts[0][0]) + ' ' + r2(pts[0][1]);
    for (var i = 1; i < pts.length; i++) s += 'L' + r2(pts[i][0]) + ' ' + r2(pts[i][1]);
    return closed ? s + 'Z' : s;
  };
  function r2(v) { return Math.round(v * 100) / 100; }
  /* Arrow from (x1,y1) to (x2,y2) with an open head; returns the group. Label it with G.text next to it. */
  G.arrow = function (parent, x1, y1, x2, y2, attrs) {
    var g = G.svg('g', { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, parent);
    if (attrs) for (var k in attrs) g.setAttribute(k, attrs[k]);
    G.svg('line', { x1: x1, y1: y1, x2: x2, y2: y2 }, g);
    var a = Math.atan2(y2 - y1, x2 - x1), L = 8;
    G.svg('path', { d: 'M' + r2(x2 - L * Math.cos(a - 0.45)) + ' ' + r2(y2 - L * Math.sin(a - 0.45)) + 'L' + r2(x2) + ' ' + r2(y2) + 'L' + r2(x2 - L * Math.cos(a + 0.45)) + ' ' + r2(y2 - L * Math.sin(a + 0.45)) }, g);
    return g;
  };
  G.clear = function (el) { while (el && el.firstChild) el.removeChild(el.firstChild); };

  /* Canvas counterparts */
  G.ctxPath = function (ctx, pts, closed) {
    ctx.beginPath();
    if (!pts.length) return;
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    if (closed) ctx.closePath();
  };
  G.ctxArrow = function (ctx, x1, y1, x2, y2, color, width) {
    ctx.save();
    ctx.strokeStyle = color; ctx.lineWidth = width || 1.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
    var a = Math.atan2(y2 - y1, x2 - x1), L = 8;
    ctx.moveTo(x2 - L * Math.cos(a - 0.45), y2 - L * Math.sin(a - 0.45)); ctx.lineTo(x2, y2);
    ctx.lineTo(x2 - L * Math.cos(a + 0.45), y2 - L * Math.sin(a + 0.45));
    ctx.stroke(); ctx.restore();
  };
  /* Canvas label: 12 px sans, in place. align: 'left' | 'center' | 'right'. */
  G.ctxText = function (ctx, str, x, y, color, align, sizePx, weight) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.font = (weight || 400) + ' ' + (sizePx || 12) + 'px Figtree, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y);
    ctx.restore();
  };

  /* ---------------------------------------------------------------- controls */

  /* Bind a range/select/checkbox by id. Writes the formatted value into <output for="id"> (or #id-out) and calls
     onChange(value) now and on every input. Returns a getter. fmt(value) returns the output text. */
  G.bind = function (id, fmt, onChange) {
    var el = document.getElementById(id);
    if (!el) { console.warn('G.bind: no #' + id); return function () { return NaN; }; }
    var out = document.querySelector('output[for~="' + id + '"]') || document.getElementById(id + '-out');
    function read() {
      if (el.type === 'checkbox') return el.checked;
      if (el.type === 'range' || el.type === 'number') return parseFloat(el.value);
      return el.value;
    }
    function update() {
      var v = read();
      if (out && fmt) out.textContent = fmt(v);
      if (el.type === 'range' && fmt) el.setAttribute('aria-valuetext', fmt(v));
      if (onChange) { try { onChange(v); } catch (e) { reportError(el, e); } }
    }
    el.addEventListener('input', update);
    el.addEventListener('change', update);
    update();
    return read;
  };
  /* Radio group by name (the segmented .seg control). Calls onChange(value) now and on change. Returns a getter. */
  G.radio = function (name, onChange) {
    var els = Array.prototype.slice.call(document.querySelectorAll('input[type="radio"][name="' + name + '"]'));
    function read() { for (var i = 0; i < els.length; i++) if (els[i].checked) return els[i].value; return els.length ? els[0].value : null; }
    els.forEach(function (e) { e.addEventListener('change', function () { if (onChange) { try { onChange(read()); } catch (er) { reportError(e, er); } } }); });
    if (onChange) { try { onChange(read()); } catch (er) { console.error(er); } }
    return read;
  };
  /* Button click by id. */
  G.button = function (id, fn) {
    var el = document.getElementById(id);
    if (el) el.addEventListener('click', function (ev) { try { fn(ev); } catch (e) { reportError(el, e); } });
    return el;
  };
  /* Fixed label text from the HTML: <div class="labels" hidden><span data-lab="crevice">crevice</span>...</div> inside the
     figure. G.labels(fig).crevice -> 'crevice'. Keeps words in the HTML and out of the script. */
  G.labels = function (root) {
    var out = {};
    if (!root) return out;
    Array.prototype.forEach.call(root.querySelectorAll('[data-lab]'), function (n) { out[n.getAttribute('data-lab')] = n.textContent.trim(); });
    return out;
  };

  /* Pointer dragging on an element with local coordinates. handlers: { start(p, ev), move(p, ev), end(p, ev) }, p = {x, y}
     in CSS px relative to the element. Sets touch-action so vertical page scroll still works unless opts.capture. */
  G.drag = function (el, handlers, opts) {
    opts = opts || {};
    el.style.touchAction = opts.capture ? 'none' : (opts.touchAction || 'pan-y');
    var active = null;
    function pos(ev) { var b = el.getBoundingClientRect(); return { x: ev.clientX - b.left, y: ev.clientY - b.top }; }
    el.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      active = ev.pointerId;
      try { el.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
      if (handlers.start) { try { handlers.start(pos(ev), ev); } catch (e) { reportError(el, e); } }
    });
    el.addEventListener('pointermove', function (ev) {
      if (active !== ev.pointerId) return;
      if (handlers.move) { try { handlers.move(pos(ev), ev); } catch (e) { reportError(el, e); } }
    });
    function finish(ev) {
      if (active !== ev.pointerId) return;
      active = null;
      if (handlers.end) { try { handlers.end(pos(ev), ev); } catch (e) { reportError(el, e); } }
    }
    el.addEventListener('pointerup', finish);
    el.addEventListener('pointercancel', finish);
  };

  /* ---------------------------------------------------------------- paper edges */

  /* Edge offsets along a straight run, in mm. Positive offsets point out of the piece (into the gap).
     G.edgeProfile(kind, { len, dx, seed, skill (ladder stop index 0-4, or a research value via research:), paper, sizeMm })
     kind:
       'torn'     - three bands fixed in mm: self-affine H 0.64 above 2.5 mm; an intermittent process-zone band
                    0.5-3 mm; fibres in the fringe (see G.edgeFibres). Amplitudes are drawing choices [style].
                    opts.hand (mm RMS, default 0) adds the hand's own wobble at 10-100 mm.
       'scissors' - the hand's wobble (G.scissorsBandMm(research) x size^0.6) at 10-100 mm plus straight facets
                    of blade strokes; small steps where a stroke restarts.
       'knife'    - like scissors at 1/5.5 of the band, longer straight runs, no restarts.
       'burn'     - lobes that bulge forward and meet in cusps pointing back into the char; lobe radius rc
                    (opts.rc, default 6 mm; Myllys 2001 reads 5-8 mm for copy paper) and fine roughness below it.
       'straight' - zeros (a laser or a ruler).
     Returns { y: Float64Array (mm), dx, n, lip: Float64Array|null (mm, torn only), kind }. */
  G.edgeProfile = function (kind, o) {
    o = o || {};
    var dx = o.dx || 0.1, len = o.len || 100, n = G.pow2(Math.ceil(len / dx - 1e-6));
    var seed = o.seed == null ? 1 : o.seed, rng = G.rng(G.hash(seed, kind));
    var research = o.research != null ? o.research : (o.skill != null ? G.skillAt(o.skill).r : 0.75);
    var grossStop = o.skill != null ? G.skillAt(o.skill).grossScale : null;
    var gross = grossStop == null ? 1 : grossStop;
    var size = o.sizeMm || len;
    var y = new Float64Array(n), lip = null, i;
    var paper = G.PAPERS[o.paper || 'printer'] || G.PAPERS.printer;
    if (kind === 'torn') {
      var sa = G.selfAffine({ n: n, dx: dx, H: 0.64, lMin: 2.5, lMax: Math.min(len, 60), rms: o.tornRms == null ? 0.45 : o.tornRms, seed: rng.int(1, 1e9) });
      var pz = G.selfAffine({ n: n, dx: dx, H: 0.64, lMin: 0.5, lMax: 3, rms: o.pzRms == null ? 0.12 : o.pzRms, seed: rng.int(1, 1e9) });
      var env = G.selfAffine({ n: n, dx: dx, H: 0.8, lMin: 4, lMax: 40, rms: 0.7, seed: rng.int(1, 1e9) });
      var hand = o.hand ? G.selfAffine({ n: n, dx: dx, H: 0.6, lMin: 10, lMax: 100, rms: o.hand, seed: rng.int(1, 1e9) }) : null;
      for (i = 0; i < n; i++) y[i] = sa[i] + pz[i] * Math.exp(env[i]) * 0.8 + (hand ? hand[i] : 0);
      /* The white lip: widest on tongues that stick out, zero in notches (PAPER_MECHANICS §3.3). */
      var base = G.movingAvg(y, Math.round(10 / dx)), sd = 0;
      for (i = 0; i < n; i++) sd += Math.pow(y[i] - base[i], 2);
      sd = Math.sqrt(sd / n) || 1;
      lip = new Float64Array(n);
      var lipMm = o.lipMm == null ? paper.lipMm : o.lipMm;
      for (i = 0; i < n; i++) lip[i] = lipMm * G.clamp(0.45 + 0.55 * (y[i] - base[i]) / sd, 0, 1);
      lip = G.movingAvg(lip, Math.max(1, Math.round(0.6 / dx)));
    } else if (kind === 'scissors' || kind === 'knife') {
      var band = (kind === 'knife' ? G.knifeBandMm(research) : G.scissorsBandMm(research)) * G.sizeScale(size) * gross;
      var wob = G.selfAffine({ n: n, dx: dx, H: 0.6, lMin: 10, lMax: 100, rms: band / 1.6, seed: rng.int(1, 1e9) });
      /* Facets: each blade stroke is straight. Stroke length is a drawing choice [style]: 12-22 mm scissors, 40-80 mm knife. */
      var pos = 0, stepJump = 0;
      while (pos < n) {
        var strokeMm = kind === 'knife' ? rng.range(40, 80) : rng.range(12, 22);
        var m = Math.max(2, Math.round(strokeMm / dx)), a = pos, b = Math.min(n, pos + m);
        var ya = wob[a % n] + stepJump, yb = wob[b % n];
        for (i = a; i < b; i++) y[i] = ya + (yb - ya) * (i - a) / (b - a);
        stepJump = kind === 'scissors' ? rng.gauss() * 0.08 * (1.2 - research) : 0;
        pos = b;
      }
    } else if (kind === 'burn') {
      var rc = o.rc || 6, lobes = [], x0 = -rc;
      while (x0 < len + rc) { lobes.push({ x: x0, a: rng.range(-0.25, 0.25) * rc, R: rc * rng.range(0.7, 1.3) }); x0 += rc * rng.range(1.0, 1.8); }
      var fine = G.selfAffine({ n: n, dx: dx, H: 0.88, lMin: 0.3, lMax: rc, rms: o.fineRms == null ? 0.06 : o.fineRms, seed: rng.int(1, 1e9) });
      for (i = 0; i < n; i++) {
        var xm = i * dx, best = -Infinity;
        for (var j = 0; j < lobes.length; j++) {
          var L0 = lobes[j], d = xm - L0.x, v = L0.a - d * d / (2 * L0.R);
          if (v > best) best = v;
        }
        y[i] = best + fine[i];
      }
      var mean = 0; for (i = 0; i < n; i++) mean += y[i]; mean /= n;
      for (i = 0; i < n; i++) y[i] -= mean;
    }
    return { y: y, dx: dx, n: n, lip: lip, kind: kind };
  };

  /* Fibres that stick out of a torn edge: 0.5-0.9 x fibre length (Tanaka 2001). Density is a drawing choice.
     Returns [{ s (mm along), len (mm), ang (radians from the outward normal) }]. */
  G.edgeFibres = function (lenMm, fibreMm, seed, perMm) {
    var r = G.rng(G.hash(seed == null ? 1 : seed, 'fibres')), out = [], count = Math.round(lenMm * (perMm == null ? 1.2 : perMm));
    for (var i = 0; i < count; i++) out.push({ s: r() * lenMm, len: fibreMm * r.range(0.5, 0.9), ang: r.range(-0.9, 0.9) });
    return out;
  };

  /* Displace a closed polygon (px) by an edge kind and return everything needed to draw it.
     G.outline(poly, { kind, pxPerMm, seed, skill|research, paper, sizeMm, sides })
     - poly: [[x,y], ...] in px, any winding. sides (optional): array of kinds per polygon side, e.g.
       ['torn','straight','straight','straight'] for a strip torn along its top.
     Returns { pts: [[x,y]...] px, lip: [px per point] (0 where not torn), normals: [[nx,ny]...], torn: [bool...],
               fibres: [{x, y, x2, y2}] px }. */
  G.outline = function (poly, o) {
    o = o || {};
    var pxmm = o.pxPerMm || 4, seed = o.seed == null ? 1 : o.seed;
    var area = 0, i, k;
    for (i = 0; i < poly.length; i++) { var p = poly[i], q = poly[(i + 1) % poly.length]; area += p[0] * q[1] - q[0] * p[1]; }
    var sign = area > 0 ? 1 : -1;
    var sideKinds = o.sides || poly.map(function () { return o.kind || 'torn'; });
    var dxMm = o.dx || Math.max(0.05, 0.75 / pxmm);
    var perim = 0, segs = [];
    for (i = 0; i < poly.length; i++) {
      var a = poly[i], b = poly[(i + 1) % poly.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) / pxmm;
      segs.push({ a: a, b: b, L: L, s0: perim }); perim += L;
    }
    /* Profile step chosen so one period is exactly the perimeter: the outline closes without a seam. */
    var profDx = perim / G.pow2(Math.ceil(perim / dxMm));
    var profiles = {};
    function prof(kind) {
      if (!profiles[kind]) profiles[kind] = G.edgeProfile(kind, { len: perim, dx: profDx, seed: seed, skill: o.skill, research: o.research, paper: o.paper, sizeMm: o.sizeMm || perim / 4, rc: o.rc, tornRms: o.tornRms, pzRms: o.pzRms, hand: o.hand, lipMm: o.lipMm });
      return profiles[kind];
    }
    var pts = [], lip = [], normals = [], torn = [], fib = [];
    var paper = G.PAPERS[o.paper || 'printer'] || G.PAPERS.printer;
    for (i = 0; i < segs.length; i++) {
      var sg = segs[i], kind = sideKinds[i] || 'straight';
      var tx = (sg.b[0] - sg.a[0]) / (sg.L * pxmm || 1), ty = (sg.b[1] - sg.a[1]) / (sg.L * pxmm || 1);
      var nx = ty * sign, ny = -tx * sign;
      var steps = Math.max(1, Math.ceil(sg.L / dxMm));
      var P = kind === 'straight' ? null : prof(kind);
      /* Taper the displacement to zero over 3 mm at both ends of a side so corners stay put. */
      for (k = 0; k < steps; k++) {
        var sMm = sg.L * k / steps, t = (sg.s0 + sMm) / perim;
        var taper = Math.min(1, sMm / 3, (sg.L - sMm) / 3);
        var off = P ? G.sampleLoop(P.y, t) * taper : 0;
        var lw = P && P.lip ? G.sampleLoop(P.lip, t) * taper : 0;
        pts.push([sg.a[0] + tx * sMm * pxmm + nx * off * pxmm, sg.a[1] + ty * sMm * pxmm + ny * off * pxmm]);
        lip.push(lw * pxmm); normals.push([nx, ny]); torn.push(kind === 'torn');
      }
      if (kind === 'torn' && o.fibres !== false) {
        G.edgeFibres(sg.L, o.fibreMm || paper.fibreMm, G.hash(seed, i), o.fibreDensity).forEach(function (f) {
          if (f.s < 2 || f.s > sg.L - 2) return;
          var t2 = (sg.s0 + f.s) / perim, off2 = G.sampleLoop(P.y, t2);
          var bx = sg.a[0] + tx * f.s * pxmm + nx * off2 * pxmm, by = sg.a[1] + ty * f.s * pxmm + ny * off2 * pxmm;
          var ca = Math.cos(f.ang), sa2 = Math.sin(f.ang);
          var dxn = nx * ca - ny * sa2, dyn = ny * ca + nx * sa2;
          fib.push({ x: bx - nx * 0.15 * pxmm, y: by - ny * 0.15 * pxmm, x2: bx + dxn * f.len * pxmm, y2: by + dyn * f.len * pxmm });
        });
      }
    }
    return { pts: pts, lip: lip, normals: normals, torn: torn, fibres: fib };
  };

  /* Light: one direction for the whole site. Shadows fall toward +x, +y (down and right). */
  G.LIGHT = { dx: 0.6, dy: 0.8 };

  /* Draw a paper piece on a canvas, lying on the surface below it.
     G.drawPiece(ctx, outline, { fill, lift: mm above the surface (default 0.1), pxPerMm, elevationDeg (default 42),
                                 penumbraPx, crevice: true, core, fibreColor, mottle: 0-1 })
     Draw order (keep it in every chapter):
       1. soft shadow, offset lift * cot(elevation) along the light (RENDER_REALISM §3.7: 1.1 h at 42 degrees);
       2. crevice: a near-black line hugging the edge on the shadow side (photos read 0.02-0.12 there, §1 point 1);
       3. the paper itself;
       4. the white torn lip on torn sides, then loose fibres;
       5. a faint light line on edges that face the light. */
  G.drawPiece = function (ctx, ol, o) {
    o = o || {};
    var pxmm = o.pxPerMm || 4, lift = o.lift == null ? 0.1 : o.lift, elev = G.rad(o.elevationDeg || 42);
    var off = Math.max(0.6, lift * pxmm / Math.tan(elev));
    var crevice = o.creviceColor || 'rgb(11, 10, 9)';
    ctx.save();
    /* 1 soft shadow (o.shadow === false skips it; o.shadowAlpha sets its strength) */
    if (o.shadow !== false) {
      /* shadow offsets and blur are in bitmap pixels, untouched by the transform: scale by the device ratio */
      var tf = ctx.getTransform ? ctx.getTransform() : null, sc = tf ? (Math.hypot(tf.a, tf.b) || 1) : 1;
      ctx.save();
      ctx.shadowColor = 'rgba(11, 10, 9, ' + (o.shadowAlpha == null ? 0.38 : o.shadowAlpha) + ')';
      ctx.shadowBlur = (o.penumbraPx == null ? Math.max(2, off * 2.2) : o.penumbraPx) * sc;
      ctx.shadowOffsetX = off * G.LIGHT.dx * sc; ctx.shadowOffsetY = off * G.LIGHT.dy * sc;
      ctx.fillStyle = o.fill || '#fbfaf6';
      G.ctxPath(ctx, ol.pts, true); ctx.fill();
      ctx.restore();
    }
    /* 2 crevice */
    if (o.crevice !== false) {
      ctx.save();
      ctx.translate(1.1 * G.LIGHT.dx, 1.1 * G.LIGHT.dy);
      ctx.strokeStyle = crevice; ctx.lineWidth = 1.4; ctx.lineJoin = 'round';
      G.ctxPath(ctx, ol.pts, true); ctx.stroke();
      ctx.restore();
    }
    /* 3 the paper */
    ctx.fillStyle = o.fill || '#fbfaf6';
    G.ctxPath(ctx, ol.pts, true); ctx.fill();
    if (o.mottle) {
      ctx.save(); G.ctxPath(ctx, ol.pts, true); ctx.clip();
      ctx.globalAlpha = G.clamp(o.mottle, 0, 1);
      ctx.fillStyle = G.mottlePattern(ctx, o.mottleSeed || 3);
      ctx.fillRect(-4000, -4000, 8000, 8000);
      ctx.restore();
    }
    /* 4 torn lip and fibres */
    var core = o.core || 'rgb(255, 253, 248)';
    if (ol.lip && ol.lip.some(function (v) { return v > 0.05; })) {
      ctx.fillStyle = core;
      ctx.beginPath();
      for (var i = 0; i < ol.pts.length; i++) {
        if (!ol.torn[i] || ol.lip[i] < 0.05) continue;
        var p = ol.pts[i], nrm = ol.normals[i], w = ol.lip[i];
        var j = (i + 1) % ol.pts.length;
        if (!ol.torn[j]) continue;
        var p2 = ol.pts[j], w2 = ol.lip[j], n2 = ol.normals[j];
        ctx.moveTo(p[0], p[1]); ctx.lineTo(p2[0], p2[1]);
        ctx.lineTo(p2[0] - n2[0] * w2, p2[1] - n2[1] * w2); ctx.lineTo(p[0] - nrm[0] * w, p[1] - nrm[1] * w);
        ctx.closePath();
      }
      ctx.fill();
    }
    if (ol.fibres && ol.fibres.length) {
      ctx.strokeStyle = o.fibreColor || core; ctx.lineWidth = Math.max(0.5, 0.03 * pxmm); ctx.lineCap = 'round';
      ctx.beginPath();
      ol.fibres.forEach(function (f) { ctx.moveTo(f.x, f.y); ctx.lineTo(f.x2, f.y2); });
      ctx.stroke();
    }
    /* 5 lit edge */
    if (o.litEdge !== false) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)'; ctx.lineWidth = 0.8;
      ctx.beginPath();
      for (var k = 0; k < ol.pts.length; k++) {
        var a = ol.pts[k], b = ol.pts[(k + 1) % ol.pts.length], nn = ol.normals[k];
        if (nn[0] * G.LIGHT.dx + nn[1] * G.LIGHT.dy < -0.3) { ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
      }
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  };

  /* Grain shown as faint fibre streaks along angleDeg (0 = along +x, counter-clockwise on screen is negative y).
     Draw it clipped to a piece: ctx.save(); G.ctxPath(ctx, ol.pts, true); ctx.clip(); G.drawGrain(...); ctx.restore().
     spacingPx ~ 6-10; colour usually G.alpha(col.onPaper, 0.06-0.1). */
  G.drawGrain = function (ctx, x, y, w, h, angleDeg, colour, spacingPx, seed) {
    var a = G.rad(angleDeg), ca = Math.cos(a), sa = -Math.sin(a), cx = x + w / 2, cy = y + h / 2;
    var R = Math.hypot(w, h) / 2 + 4, sp = spacingPx || 8, r = G.rng(seed == null ? 5 : seed);
    ctx.save();
    ctx.strokeStyle = colour; ctx.lineWidth = 0.8; ctx.lineCap = 'round';
    ctx.beginPath();
    for (var o = -R; o <= R; o += sp) {
      var t = -R;
      while (t < R) {
        var len = r.range(6, 26), gap = r.range(3, 14), off = o + r.range(-sp * 0.3, sp * 0.3);
        var x1 = cx + ca * t - sa * off, y1 = cy + sa * t + ca * off;
        var x2 = cx + ca * (t + len) - sa * off, y2 = cy + sa * (t + len) + ca * off;
        ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
        t += len + gap;
      }
    }
    ctx.stroke();
    ctx.restore();
  };

  /* A soft, non-repeating-looking mottle for paper fill (formation). Cached per context and seed. */
  var mottleCache = {};
  G.mottlePattern = function (ctx, seed) {
    var key = seed;
    if (!mottleCache[key]) {
      /* computed at half resolution (192 px, finest cell 2 px) and smoothed up to the 384 px tile */
      var src = document.createElement('canvas'), S = 192;
      src.width = S; src.height = S;
      var x = src.getContext('2d'), img = x.createImageData(S, S), d = img.data, per = 12;
      for (var j = 0; j < S; j++) for (var i = 0; i < S; i++) {
        /* periodic value noise so the tile joins without a seam */
        var u = i / S * per, v = j / S * per, s = 0, amp = 1, norm = 0, f = 1;
        for (var oct = 0; oct < 4; oct++) {
          var pu = u * f, pv = v * f, P = per * f;
          var iu = Math.floor(pu), iv = Math.floor(pv), fu = pu - iu, fv = pv - iv;
          var su = fu * fu * (3 - 2 * fu), sv = fv * fv * (3 - 2 * fv);
          var h00 = ihash(iu % P, iv % P, seed + oct), h10 = ihash((iu + 1) % P, iv % P, seed + oct);
          var h01 = ihash(iu % P, (iv + 1) % P, seed + oct), h11 = ihash((iu + 1) % P, (iv + 1) % P, seed + oct);
          s += amp * (h00 + (h10 - h00) * su + (h01 - h00) * sv + (h00 - h10 - h01 + h11) * su * sv);
          norm += amp; amp *= 0.6; f *= 2;
        }
        var val = s / norm, k = (j * S + i) * 4;
        var dark = val < 0.5;
        d[k] = d[k + 1] = d[k + 2] = dark ? 0 : 255;
        d[k + 3] = Math.round(Math.abs(val - 0.5) * 2 * 40);
      }
      x.putImageData(img, 0, 0);
      var c = document.createElement('canvas');
      c.width = 2 * S; c.height = 2 * S;
      var cx2 = c.getContext('2d');
      cx2.imageSmoothingEnabled = true;
      cx2.drawImage(src, 0, 0, 2 * S, 2 * S);
      mottleCache[key] = c;
    }
    return ctx.createPattern(mottleCache[key], 'repeat');
  };

  /* SVG counterpart of drawPiece for simple diagrams: returns a <g> with shadow, crevice and paper paths.
     G.svgPiece(parent, outline, { fill, offPx (default 1.5), blurId (optional filter id defined in the svg) }) */
  G.svgPiece = function (parent, ol, o) {
    o = o || {};
    var g = G.svg('g', null, parent), d = G.pathD(ol.pts, true), off = o.offPx == null ? 1.5 : o.offPx;
    G.svg('path', { d: d, fill: 'rgba(11,10,9,0.22)', transform: 'translate(' + (off * 2 * G.LIGHT.dx) + ' ' + (off * 2 * G.LIGHT.dy) + ')' }, g);
    G.svg('path', { d: d, fill: 'none', stroke: 'var(--crevice)', 'stroke-width': 1.4, 'stroke-linejoin': 'round', transform: 'translate(' + (0.6 * G.LIGHT.dx) + ' ' + (0.6 * G.LIGHT.dy) + ')' }, g);
    G.svg('path', { d: d, fill: o.fill || 'var(--p-white)' }, g);
    if (ol.lip) {
      var lipPts = [];
      for (var i = 0; i < ol.pts.length; i++) if (ol.torn[i] && ol.lip[i] > 0.05) lipPts.push(i);
      if (lipPts.length) {
        var s = '';
        lipPts.forEach(function (i2) {
          var j = (i2 + 1) % ol.pts.length; if (!ol.torn[j]) return;
          var p = ol.pts[i2], q = ol.pts[j], n1 = ol.normals[i2], n2 = ol.normals[j];
          s += 'M' + r2(p[0]) + ' ' + r2(p[1]) + 'L' + r2(q[0]) + ' ' + r2(q[1]) + 'L' + r2(q[0] - n2[0] * ol.lip[j]) + ' ' + r2(q[1] - n2[1] * ol.lip[j]) + 'L' + r2(p[0] - n1[0] * ol.lip[i2]) + ' ' + r2(p[1] - n1[1] * ol.lip[i2]) + 'Z';
        });
        G.svg('path', { d: s, fill: 'var(--p-core)' }, g);
      }
    }
    return g;
  };

  /* ---------------------------------------------------------------- page furniture */

  /* Torn tops between bands: each band's top shows the bottom edge of the band above, torn, with its lip and shadow.
     Runs once on load and on resize. A band with data-edge="cut" gets a straight scissor-cut edge instead. */
  G.bands = function () {
    var bands = Array.prototype.slice.call(document.querySelectorAll('.band'));
    /* all reads first, then all writes */
    var widths = bands.map(function (b) { return b.clientWidth; });
    var fills = bands.map(function (b) { return getComputedStyle(b).backgroundColor; });
    bands.forEach(function (band, idx) {
      if (idx === 0) return;
      var old = band.querySelector(':scope > .band-edge');
      if (old) old.remove();
      var w = widths[idx], H = 34, pxmm = 3.2;
      var svg = G.svg('svg', { 'class': 'band-edge', width: w, height: H, viewBox: '0 0 ' + w + ' ' + H, 'aria-hidden': 'true', focusable: 'false' });
      var fill = fills[idx - 1];
      var kind = band.getAttribute('data-edge') === 'cut' ? 'scissors' : 'torn';
      var lenMm = w / pxmm;
      var prof = G.edgeProfile(kind, { len: lenMm + 4, dx: 0.25, seed: G.hash('band', idx), tornRms: 0.9, pzRms: 0.16, research: 0.5, sizeMm: 300, hand: kind === 'torn' ? 0.9 : 0, lipMm: 0.9 });
      var bottom = [], lipPts = [], base = 16;
      for (var x = 0; x <= w + 2; x += 2) {
        var i2 = Math.min(prof.n - 1, Math.round(x / pxmm / prof.dx));
        var yv = G.clamp(base + prof.y[i2] * pxmm, 3, H - 4);
        bottom.push([x, yv]);
        if (prof.lip) lipPts.push([x, Math.max(1, yv - prof.lip[i2] * pxmm)]);
      }
      var shape = [[0, -2], [w + 2, -2]].concat(bottom.slice().reverse());
      G.svg('path', { d: G.pathD(shape.map(function (p) { return [p[0] + 1.6, p[1] + 2.4]; }), true), fill: 'rgba(11,10,9,0.28)' }, svg);
      G.svg('path', { d: G.pathD(shape.map(function (p) { return [p[0] + 0.5, p[1] + 0.7]; }), true), fill: 'rgb(11,10,9)' }, svg);
      G.svg('path', { d: G.pathD(shape, true), fill: fill }, svg);
      if (lipPts.length) {
        /* Dyed-through paper shows a paler core of its own hue, white paper a white one. */
        var lipShape = bottom.concat(lipPts.slice().reverse());
        G.svg('path', { d: G.pathD(lipShape, true), fill: G.mix(fill, 'rgb(255, 253, 248)', 0.6) }, svg);
      }
      band.insertBefore(svg, band.firstChild);
    });
    /* Chart plates marked fig--torn get a torn top edge: the band shows through above it. */
    var plates = Array.prototype.slice.call(document.querySelectorAll('.fig.fig--torn'));
    var pw = plates.map(function (f) { return f.clientWidth; });
    var pb = plates.map(function (f) { var b = f.closest('.band'); return b ? getComputedStyle(b).backgroundColor : 'rgb(216, 212, 204)'; });
    var pf = plates.map(function (f) { return getComputedStyle(f).backgroundColor; });
    plates.forEach(function (f, idx) {
      var old = f.querySelector(':scope > .fig-edge');
      if (old) old.remove();
      var w = pw[idx], H = 14, pxmm = 3.2;
      if (!w) return;
      var svg = G.svg('svg', { 'class': 'fig-edge', width: w, height: H, viewBox: '0 0 ' + w + ' ' + H, 'aria-hidden': 'true', focusable: 'false' });
      var prof = G.edgeProfile('torn', { len: w / pxmm + 4, dx: 0.25, seed: G.hash('plate', f.id || idx), tornRms: 0.55, pzRms: 0.12, research: 0.5, sizeMm: 200, hand: 0.5, lipMm: 0.8 });
      var line = [], lipPts = [];
      for (var x = 0; x <= w + 2; x += 2) {
        var i2 = Math.min(prof.n - 1, Math.round(x / pxmm / prof.dx));
        var yv = G.clamp(5 - prof.y[i2] * pxmm, 1, H - 3);
        line.push([x, yv]);
        lipPts.push([x, Math.min(H - 1, yv + prof.lip[i2] * pxmm)]);
      }
      G.svg('path', { d: G.pathD(line.concat(lipPts.slice().reverse()), true), fill: G.mix(pf[idx], 'rgb(255, 253, 248)', 0.5) }, svg);
      G.svg('path', { d: G.pathD([[-1, -1], [w + 2, -1]].concat(line.slice().reverse()), true), fill: pb[idx] }, svg);
      f.insertBefore(svg, f.firstChild);
    });
  };

  /* A soft fade at the nav row's right edge while more links lie beyond it. */
  function navFade() {
    var nav = document.querySelector('.scroll');
    if (!nav) return;
    function upd() { nav.classList.toggle('scroll--more', nav.scrollWidth - nav.clientWidth - nav.scrollLeft > 4); }
    nav.addEventListener('scroll', upd, { passive: true });
    window.addEventListener('resize', upd);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(upd);
    upd();
  }

  /* Mark the nav link of the section in view (aria-current="true"). */
  function navTracking() {
    var links = Array.prototype.slice.call(document.querySelectorAll('.scroll a[href^="#"]'));
    if (!links.length || !('IntersectionObserver' in window)) return;
    var map = {}, top = document.querySelector('main > .band');
    links.forEach(function (a) { map[a.getAttribute('href').slice(1)] = a; });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        links.forEach(function (a) { a.removeAttribute('aria-current'); });
        var a = map[e.target.id];
        /* back on the first screen: no chapter is current, and the row returns to its start */
        if (e.target === top) { if (links[0].parentElement) links[0].parentElement.scrollLeft = 0; return; }
        if (a) {
          a.setAttribute('aria-current', 'true');
          var nav = a.parentElement;
          if (nav && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = a.offsetLeft - nav.clientWidth / 3;
        }
      });
    }, { rootMargin: '-40% 0px -55% 0px' });
    Object.keys(map).forEach(function (id) { var el = document.getElementById(id); if (el) io.observe(el); });
    if (top && !map[top.id]) io.observe(top);
  }

  /* ---------------------------------------------------------------- chapter registration */

  var queue = [], ready = false;
  /* G.chapter('grain', function (section, G) { ... }) runs after the DOM is ready, inside try/catch.
     An error marks the section with data-error and logs; other chapters still run. */
  G.chapter = function (id, init) {
    queue.push({ id: id, init: init });
    if (ready) flush();
  };
  /* Inside a chapter, wrap each figure: G.figure('grain-wulff', function (fig, L) { ... }).
     fig is the <figure id>; L = G.labels(fig). One failing figure never stops the next. */
  G.figure = function (id, init) {
    var fig = document.getElementById(id);
    if (!fig) { console.warn('G.figure: no #' + id); return; }
    try { init(fig, G.labels(fig)); } catch (e) { console.error('Figure ' + id + ' failed:', e); fig.setAttribute('data-error', ''); }
  };
  function flush() {
    while (queue.length) {
      var c = queue.shift(), sec = document.getElementById(c.id);
      if (!sec) { console.warn('G.chapter: no #' + c.id); continue; }
      try { c.init(sec, G); } catch (e) { console.error('Chapter ' + c.id + ' failed:', e); sec.setAttribute('data-error', ''); }
    }
  }
  function boot() {
    ready = true;
    try { G.bands(); } catch (e) { console.error(e); }
    try { navTracking(); } catch (e) { console.error(e); }
    try { navFade(); } catch (e) { console.error(e); }
    flush();
    booted = true;
    try { presizeAll(); } catch (e) { console.error(e); }
    /* Canvas labels drawn before the web font arrived are redrawn once it has (SVG text re-measures too). */
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { allStages.forEach(function (s) { s.redraw(); }); });
    }
    var bw = -1, t = 0;
    window.addEventListener('resize', function () {
      if (document.documentElement.clientWidth === bw) return;
      bw = document.documentElement.clientWidth;
      clearTimeout(t); t = setTimeout(function () { try { G.bands(); } catch (e) { console.error(e); } }, 150);
    });
    G.onTheme(function () { try { G.bands(); } catch (e) { console.error(e); } });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
