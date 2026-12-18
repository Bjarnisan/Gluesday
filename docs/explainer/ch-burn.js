/* ch-burn.js: Burning chapter.
   A smoulder front advancing by Huygens growth with speeds and crossover lengths from Myllys 2001, the two-regime
   roughness law, roughness against burn depth, and the char step (Zik 1998; speed by thickness, Shang 1978).
   Local helpers: haloed SVG labels, superscript labels, the front simulator. */
(function () {
  'use strict';
  if (!window.G) return;

  G.chapter('burn', function (section, G) {

    /* ================================================================ local helpers */

    var HALO = { stroke: 'var(--fig)', 'stroke-width': 3, 'stroke-linejoin': 'round', 'paint-order': 'stroke' };
    function lab(svg, x, y, str, cls, anchor, w, extra) {
      var est = str.length * (cls === 'lab-big' ? 7.4 : 6.5), x0 = anchor === 'end' ? x - est : anchor === 'middle' ? x - est / 2 : x, k;
      if (x0 < 2) x += 2 - x0; else if (x0 + est > w - 2) x -= x0 + est - (w - 2);
      var a = {};
      for (k in HALO) a[k] = HALO[k];
      if (extra) for (k in extra) a[k] = extra[k];
      return G.text(svg, x, y, str, cls, anchor, a);
    }
    /* "depth^0.6-0.75" drawn with a raised exponent (11 px). */
    function supText(svg, x, y, str, cls, anchor, extra) {
      var parts = str.split('^'), t = lab(svg, x, y, parts[0], cls, anchor, 1e6, extra);
      if (parts[1]) {
        t.textContent = parts[0];
        var s = G.svg('tspan', { dy: -5, 'font-size': 11 }, t);
        s.textContent = parts[1];
      }
      return t;
    }
    function log10(v) { return Math.log(v) / Math.LN10; }

    /* Myllys et al. 2001, table: front speed (mm/s) and crossover r_c (mm). */
    var MYLLYS = { '70': { v: 0.64, rc: 4.7 }, '80': { v: 0.50, rc: 6.0 }, lens: { v: 9.0, rc: 11 } };

    /* Huygens front: every point of the front spreads as a circle at its own local speed; the new front is the
       envelope. Speed varies over about r_c (a model choice), so lobes of about r_c bulge forward and meet in cusps
       that point back into the char. The mean advance is held at exactly v mm/s. Depth h is in mm from the lit edge. */
    function makeFront(o) {
      var N = Math.round((o.wMm + 2 * o.margin) / o.dx), h = new Float64Array(N), nx = new Float64Array(N);
      var prev = new Float64Array(N), R = new Float64Array(N), R0 = 0.3, dt = R0 / o.v, tSim = 0, tShow = 0;
      function step() {
        var i, k, maxR = 0, sum = 0;
        for (i = 0; i < N; i++) {
          R[i] = R0 * Math.max(0.25, 1 + 0.6 * G.fbm2(i * o.dx / o.rc, h[i] / o.rc, o.seed, 3, 0.9));
          if (R[i] > maxR) maxR = R[i];
        }
        var K = Math.ceil(maxR / o.dx);
        for (i = 0; i < N; i++) {
          var best = h[i] + R[i];
          for (k = 1; k <= K; k++) {
            var d = k * o.dx, j = i - k, rr, c;
            if (j >= 0 && (rr = R[j]) > d) { c = h[j] + Math.sqrt(rr * rr - d * d); if (c > best) best = c; }
            j = i + k;
            if (j < N && (rr = R[j]) > d) { c = h[j] + Math.sqrt(rr * rr - d * d); if (c > best) best = c; }
          }
          nx[i] = best; sum += best - h[i];
        }
        var sc = R0 * N / (sum || 1);
        for (i = 0; i < N; i++) { prev[i] = h[i]; h[i] += (nx[i] - h[i]) * sc; }
        tSim += dt;
      }
      var api = {
        N: N, dx: o.dx, margin: o.margin, v: o.v, rc: o.rc,
        reset: function (depthMm) {
          h.fill(0); prev.fill(0); tSim = 0; tShow = 0;
          if (depthMm > 0) api.advance(depthMm / o.v);
        },
        advance: function (sec) { tShow += sec; while (tSim < tShow - 1e-9) step(); },
        time: function () { return tShow; },
        /* depth at sample i, interpolated between the last two envelope steps */
        at: function (i) { var f = G.clamp(1 - (tSim - tShow) / dt, 0, 1); return prev[i] + (h[i] - prev[i]) * f; }
      };
      return api;
    }

    /* ================================================================ 1. burn-front: a front advancing */

    G.figure('burn-front', function (fig, L) {
      var WMM = 90, START = 18, paper = '80', sim = null, playing = false;
      var outV = document.getElementById('burn-front-v'), outT = document.getElementById('burn-front-t20'), outC = document.getElementById('burn-front-clock');
      var btnPlay = document.getElementById('burn-front-play'), rmNote = document.getElementById('burn-front-rm');

      function setPaper(p) {
        paper = MYLLYS[p] ? p : '80';
        var P = MYLLYS[paper];
        sim = makeFront({ wMm: WMM, margin: 10, dx: 0.15, rc: P.rc, v: P.v, seed: 17 });
        sim.reset(START);
        outV.textContent = G.fmt(P.v, 2);
        outT.textContent = G.fmt(20 / P.v, P.v > 5 ? 1 : 0);
      }

      function chip(ctx, str, x, y, align, fg, bg, size, weight) {
        ctx.save();
        ctx.font = (weight || 400) + ' ' + (size || 12) + 'px Figtree, system-ui, sans-serif';
        var tw = ctx.measureText(str).width, x0 = align === 'right' ? x - tw : align === 'center' ? x - tw / 2 : x;
        ctx.fillStyle = bg; ctx.fillRect(x0 - 4, y - 9, tw + 8, 18);
        ctx.restore();
        G.ctxText(ctx, str, x, y, fg, align, size, weight);
      }

      /* A smooth scorch ramp: one column image, transparent far from the front and dark brown at it (cached). */
      var rampCache = { key: '', c: null };
      function ramp(colr, px) {
        var key = colr + '|' + px;
        if (rampCache.key === key) return rampCache.c;
        var c = document.createElement('canvas'); c.width = 1; c.height = Math.max(2, px);
        var x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, c.height);
        for (var s = 0; s <= 16; s++) { var t = s / 16; g.addColorStop(t, G.alpha(colr, 0.86 * Math.pow(t, 1.7))); }
        x.fillStyle = g; x.fillRect(0, 0, 1, c.height);
        rampCache = { key: key, c: c };
        return c;
      }

      function draw(ctx, w, h, col) {
        var k = w / WMM, i0 = Math.round(sim.margin / sim.dx), n = Math.round(WMM / sim.dx), pts = [], ds = [], i, hi = -1, lo = -1;
        var hiV = -Infinity, loV = Infinity;
        for (i = 0; i <= n; i++) {
          var d = sim.at(i0 + i), x = i * sim.dx * k, y = h - d * k;
          pts.push([x, y]); ds.push(d);
          if (i > n * 0.12 && i < n * 0.88 && d > hiV) { hiV = d; hi = i; }
        }
        /* the cusp: the sharpest V (a local minimum where the slope flips most within about 1 mm) */
        var s7 = Math.max(2, Math.round(1 / sim.dx)), best = -Infinity;
        for (i = Math.round(n * 0.12); i < Math.round(n * 0.88); i++) {
          var dl = ds[i - s7] - ds[i], dr = ds[i + s7] - ds[i], isMin = true;
          for (var q = i - s7; q <= i + s7 && isMin; q++) if (ds[q] < ds[i]) isMin = false;
          if (isMin && dl > 0 && dr > 0 && dl + dr > best) { best = dl + dr; lo = i; loV = ds[i]; }
        }
        if (lo < 0) { lo = hi; loV = hiV; }
        /* fresh paper */
        ctx.fillStyle = col.pWhite; ctx.fillRect(0, 0, w, h);
        ctx.save(); ctx.globalAlpha = 0.3; ctx.fillStyle = G.mottlePattern(ctx, 4); ctx.fillRect(0, 0, w, h); ctx.restore();
        /* scorch ahead of the front: a smooth ramp over about 4 mm, darkening toward it (width a drawing choice) */
        var D = 4.2 * k, rc = ramp(col.pScorch, Math.ceil(D * 2));
        /* one whole-pixel column at a time, so neighbouring columns neither overlap nor leave seams */
        var step = sim.dx * k;
        for (var px = 0; px < Math.ceil(w); px++) {
          var fx = (px + 0.5) / step, si = Math.min(n - 1, Math.floor(fx)), ft = fx - si;
          var yy = pts[si][1] + (pts[si + 1][1] - pts[si][1]) * ft;
          ctx.drawImage(rc, px, yy - D, 1, D + 2);
        }
        /* char behind it */
        ctx.fillStyle = col.pChar;
        G.ctxPath(ctx, pts.concat([[w + 2, h + 2], [-2, h + 2]]), true); ctx.fill();
        /* the glowing front line */
        ctx.save(); ctx.strokeStyle = G.alpha(col.lamp, 0.9); ctx.lineWidth = 1.4; ctx.lineJoin = 'round';
        G.ctxPath(ctx, pts); ctx.stroke(); ctx.restore();

        var paperBg = G.alpha(col.pWhite, 0.88);
        chip(ctx, L.fresh, 10, 14, 'left', col.onPaper, paperBg, 12, 600);
        /* scale bars: 10 mm and the crossover length */
        var bx = w - 10, rcPx = sim.rc * k;
        [[10 * k, '10 ' + L.mm, 14], [rcPx, L.cross + ' ' + G.fmt(sim.rc, 1) + ' ' + L.mm, 36]].forEach(function (b) {
          ctx.save(); ctx.fillStyle = paperBg; ctx.fillRect(bx - b[0] - 4, b[2] - 9, b[0] + 8, 18); ctx.restore();
          ctx.save(); ctx.strokeStyle = col.onPaper; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(bx - b[0], b[2] + 5); ctx.lineTo(bx, b[2] + 5);
          ctx.moveTo(bx - b[0], b[2] + 1); ctx.lineTo(bx - b[0], b[2] + 8); ctx.moveTo(bx, b[2] + 1); ctx.lineTo(bx, b[2] + 8); ctx.stroke(); ctx.restore();
          chip(ctx, b[1], bx - b[0] - 8, b[2], 'right', col.onPaper, paperBg, 12);
        });
        /* lobe and cusp, once the front has some shape */
        if (hiV - loV > 0.6) {
          var lx = pts[hi][0], ly = pts[hi][1];
          if (ly > 70) {
            chip(ctx, L.lobe, lx, ly - 30, 'center', col.onPaper, paperBg, 13, 650);
            G.ctxArrow(ctx, lx, ly - 20, lx, ly - 4, col.onPaper, 1.4);
          }
          var cx = pts[lo][0], cy = pts[lo][1];
          if (h - cy > 40 && best > 0.15) {
            G.ctxText(ctx, L.cusp, cx, cy + 30, col.pCore, 'center', 13, 650);
            G.ctxArrow(ctx, cx, cy + 20, cx, cy + 4, col.pCore, 1.4);
          }
          var sx = Math.round(n * 0.08), sy = pts[sx][1];
          if (sy > 36) chip(ctx, L.scorch, pts[sx][0], sy - 12, 'left', col.onPaper, G.alpha(col.pWhite, 0.7), 12);
          if (h - sy > 50) G.ctxText(ctx, L.char, pts[sx][0], sy + 34, col.pCore, 'left', 12, 600);
        }
        outC.textContent = G.fmt(sim.time(), sim.v > 5 ? 1 : 0);
      }

      setPaper('80');
      var stage = G.stage(fig.querySelector('.fig-art'), { aspect: 40 / 90, min: 170, max: 470 }, draw);
      function topMm() { return stage.h / (stage.w / WMM); }
      function advance(sec) {
        sim.advance(sec);
        var i0 = Math.round(sim.margin / sim.dx), n = Math.round(WMM / sim.dx), m = Infinity;
        for (var i = 0; i <= n; i += 4) m = Math.min(m, sim.at(i0 + i));
        if (m > topMm() - 1) sim.reset(0);
      }
      var anim = G.animate(fig, function (t, dt) { advance(dt); stage.drawNow(); });
      function setPlaying(on) {
        playing = !!on && !G.reducedMotion;
        if (playing) anim.start(); else anim.stop();
        btnPlay.setAttribute('aria-pressed', playing ? 'true' : 'false');
        btnPlay.querySelector('[data-state="play"]').hidden = playing;
        btnPlay.querySelector('[data-state="pause"]').hidden = !playing;
      }
      function motionUi() {
        btnPlay.disabled = G.reducedMotion; rmNote.hidden = !G.reducedMotion;
        if (G.reducedMotion) setPlaying(false);
      }
      G.button('burn-front-play', function () { setPlaying(!playing); });
      G.button('burn-front-step', function () { advance(1); stage.redraw(); });
      G.button('burn-front-reset', function () { sim.reset(0); stage.redraw(); });
      G.radio('burn-front-paper', function (v) { if (v !== paper) { setPaper(v); stage.redraw(); } });
      G.onMotionChange(motionUi);
      motionUi();
    });

    /* ================================================================ 2. burn-scales: two regimes */

    G.figure('burn-scales', function (fig, L) {
      var rc = 6, zOut = document.getElementById('burn-scales-z');
      var TODAY = [[0, 0.62], [0.5, 0.45], [1, 0.28]];   /* Gluesday today, zeta(1-10 mm) at research index 0, 0.5, 1 [M], tool part only: Daycare, Kindergarten + (ladder 0.375), Master paper artist */
      var TNAME = { 0: 's0', 0.5: 's05', 1: 's1' };
      function wv(l) { return l < rc ? Math.pow(l / rc, 0.88) : Math.pow(l / rc, 0.53); }

      function draw(svg, w, h) {
        zOut.textContent = G.fmt(log10(wv(10) / wv(1)), 2);
        var m = { l: 44, r: 12, t: 30, b: 40 }, pw = w - m.l - m.r, ph = h - m.t - m.b;
        var lx0 = log10(0.2), lx1 = 2, ly0 = -1.65, ly1 = 0.85;
        function X(l) { return m.l + (log10(l) - lx0) / (lx1 - lx0) * pw; }
        function Y(v) { return m.t + (1 - (log10(v) - ly0) / (ly1 - ly0)) * ph; }
        /* copier-paper range and lens paper */
        G.svg('rect', { x: X(5), y: m.t, width: X(8) - X(5), height: ph, fill: 'var(--ink)', 'fill-opacity': 0.06 }, svg);
        G.svg('line', { x1: X(11), y1: m.t, x2: X(11), y2: m.t + ph, stroke: 'var(--ink-soft)', 'stroke-dasharray': '2 3' }, svg);
        /* grid */
        [0.2, 0.5, 1, 2, 5, 10, 20, 50, 100].forEach(function (v) {
          G.svg('line', { x1: X(v), y1: m.t, x2: X(v), y2: m.t + ph, stroke: 'var(--grid)' }, svg);
          if (v === 0.2 || v === 1 || v === 10 || v === 100) G.text(svg, X(v), m.t + ph + 16, G.fmt(v, v < 1 ? 1 : 0), 'lab-soft', 'middle');
        });
        [0.03, 0.1, 0.3, 1, 3].forEach(function (v) {
          G.svg('line', { x1: m.l, y1: Y(v), x2: m.l + pw, y2: Y(v), stroke: 'var(--grid)' }, svg);
          if (v === 0.1 || v === 1) G.text(svg, m.l - 6, Y(v) + 4, G.fmt(v, v < 1 ? 1 : 0), 'lab-soft', 'end');
        });
        G.svg('line', { x1: m.l, y1: m.t + ph, x2: m.l + pw, y2: m.t + ph, stroke: 'var(--line)' }, svg);
        G.svg('line', { x1: m.l, y1: m.t, x2: m.l, y2: m.t + ph, stroke: 'var(--line)' }, svg);
        G.text(svg, m.l + pw, h - 6, L.x, '', 'end');
        G.text(svg, 4, 14, L.y, '', 'start');
        lab(svg, X(6.5), m.t + ph - 6, L.copy, 'lab-soft', 'middle', w);
        lab(svg, X(11) + 4, m.t + ph - 22, L.lens, 'lab-soft', 'start', w);
        /* the real front */
        var pts = [];
        for (var e = lx0; e <= lx1 + 1e-9; e += 0.02) { var l = Math.pow(10, e); pts.push([X(l), Y(wv(l))]); }
        G.svg('path', { d: G.pathD(pts), fill: 'none', stroke: 'var(--real)', 'stroke-width': 2.4 }, svg);
        G.svg('line', { x1: X(rc), y1: Y(1), x2: X(rc), y2: m.t - 4, stroke: 'var(--real)', 'stroke-dasharray': '2 3' }, svg);
        G.svg('circle', { cx: X(rc), cy: Y(1), r: 4.5, fill: 'var(--real)' }, svg);
        lab(svg, X(rc), m.t - 10, L.cross + ' ' + G.fmt(rc, 1) + ' mm', 'lab-big', 'middle', w);
        /* slope labels: along the smooth part, and above the end of the rough part */
        var lm = 0.45, ang = Math.atan2(Y(wv(lm * 1.2)) - Y(wv(lm / 1.2)), X(lm * 1.2) - X(lm / 1.2)) * 180 / Math.PI;
        /* above the line, where neither Gluesday today's segments nor the axis ticks go */
        var sx = X(lm) - 10, sy = Y(wv(lm)) - 10;
        lab(svg, sx, sy, L.smooth, '', 'middle', 1e6, { fill: 'var(--real)', transform: 'rotate(' + G.fmt(ang, 1).replace('−', '-') + ' ' + G.fmt(sx, 1) + ' ' + G.fmt(sy, 1) + ')' });
        lab(svg, m.l + pw - 2, Y(wv(100)) - 10, L.rough, '', 'end', w, { fill: 'var(--real)' });
        /* Gluesday today over 1-10 mm, from the real value at 1 mm */
        var w1 = wv(1), items = TODAY.map(function (t) { return { t: t, y: Y(w1 * Math.pow(10, t[1])) + 4 }; });
        TODAY.forEach(function (t) {
          G.svg('line', { x1: X(1), y1: Y(w1), x2: X(10), y2: Y(w1 * Math.pow(10, t[1])), stroke: 'var(--today)', 'stroke-width': 2, 'stroke-dasharray': '6 4' }, svg);
        });
        items.sort(function (a, b) { return a.y - b.y; });
        for (var i = 1; i < items.length; i++) items[i].y = Math.max(items[i].y, items[i - 1].y + 14);
        /* names only where they fit beside the segments; the readout names them on narrow screens */
        var named = w - X(10) - 8 >= 150;
        items.forEach(function (it) { lab(svg, X(10) + 6, it.y, (named ? L[TNAME[it.t[0]]] + ' · ' : '') + G.fmt(it.t[1], 2), '', 'start', w, { fill: 'var(--today)' }); });
        var lo = Y(w1 * Math.pow(3, TODAY[2][1]));
        lab(svg, X(3), lo + 20, L.today, 'lab-big', 'middle', w, { fill: 'var(--today)' });
      }

      var stage = G.svgStage(fig.querySelector('.fig-art'), { aspect: 0.58, min: 290, max: 420 }, draw);
      G.bind('burn-scales-rc', function (v) { return G.fmt(v, 1) + ' mm'; }, function (v) { rc = v; stage.redraw(); });
    });

    /* ================================================================ 3. burn-depth: singe or burn */

    G.figure('burn-depth', function (fig, L) {
      var depth = 8;
      var outD = document.getElementById('burn-depth-dv'), outR = document.getElementById('burn-depth-rel');
      var ph1 = document.getElementById('burn-depth-early'), ph2 = document.getElementById('burn-depth-mid'), ph3 = document.getElementById('burn-depth-late');
      /* Myllys 2001 via PAPER_MECHANICS 6.1: depth^0.6-0.75 up to 13-16 mm, depth^(1/3) beyond. Normalised to 1 at 1 mm. */
      function lower(d) { return d <= 13 ? Math.pow(d, 0.6) : Math.pow(13, 0.6) * Math.pow(d / 13, 1 / 3); }
      function upper(d) { return d <= 16 ? Math.pow(d, 0.75) : Math.pow(16, 0.75) * Math.pow(d / 16, 1 / 3); }
      function mid(d) { return d <= 14.5 ? Math.pow(d, 0.675) : Math.pow(14.5, 0.675) * Math.pow(d / 14.5, 1 / 3); }
      var shape = G.edgeProfile('burn', { len: 66, dx: 0.2, rc: 6, seed: 23 });
      /* the profile array is padded past len; use only the 60 mm drawn (samples 15-315) */
      var sMean = 0, sRms = 0, q;
      for (q = 15; q <= 315; q++) sMean += shape.y[q];
      sMean /= 301;
      for (q = 15; q <= 315; q++) sRms += Math.pow(shape.y[q] - sMean, 2);
      sRms = Math.sqrt(sRms / 301) || 1;

      function chart(svg, x0, y0, cw, ch) {
        var m = { l: 40, r: 10, t: 26, b: 38 }, pw = cw - m.l - m.r, ph = ch - m.t - m.b;
        function X(d) { return x0 + m.l + log10(d) / log10(40) * pw; }
        function Y(v) { return y0 + m.t + (1 - log10(v) / log10(12)) * ph; }
        G.svg('rect', { x: X(13), y: y0 + m.t, width: X(16) - X(13), height: ph, fill: 'var(--ink)', 'fill-opacity': 0.07 }, svg);
        [1, 2, 5, 10, 20, 40].forEach(function (v) {
          G.svg('line', { x1: X(v), y1: y0 + m.t, x2: X(v), y2: y0 + m.t + ph, stroke: 'var(--grid)' }, svg);
          G.text(svg, X(v), y0 + m.t + ph + 16, G.fmt(v, 0), 'lab-soft', 'middle');
        });
        [1, 2, 5, 10].forEach(function (v) {
          G.svg('line', { x1: x0 + m.l, y1: Y(v), x2: x0 + m.l + pw, y2: Y(v), stroke: 'var(--grid)' }, svg);
          G.text(svg, x0 + m.l - 6, Y(v) + 4, '×' + G.fmt(v, 0), 'lab-soft', 'end');
        });
        G.svg('line', { x1: x0 + m.l, y1: y0 + m.t + ph, x2: x0 + m.l + pw, y2: y0 + m.t + ph, stroke: 'var(--line)' }, svg);
        G.svg('line', { x1: x0 + m.l, y1: y0 + m.t, x2: x0 + m.l, y2: y0 + m.t + ph, stroke: 'var(--line)' }, svg);
        G.text(svg, x0 + m.l + pw, y0 + ch - 6, L.x, '', 'end');
        G.text(svg, x0 + 4, y0 + 14, L.y, '', 'start');
        var up = [], lo = [], md = [], e;
        for (e = 0; e <= log10(40) + 1e-9; e += 0.02) { var d = Math.pow(10, e); up.push([X(d), Y(upper(d))]); lo.push([X(d), Y(lower(d))]); md.push([X(d), Y(mid(d))]); }
        G.svg('path', { d: G.pathD(up.concat(lo.slice().reverse()), true), fill: 'var(--real)', 'fill-opacity': 0.18, stroke: 'none' }, svg);
        G.svg('path', { d: G.pathD(up), fill: 'none', stroke: 'var(--real)', 'stroke-width': 1.4 }, svg);
        G.svg('path', { d: G.pathD(lo), fill: 'none', stroke: 'var(--real)', 'stroke-width': 1.4 }, svg);
        lab(svg, (X(13) + X(16)) / 2, y0 + m.t - 8, L.cross, 'lab-soft', 'middle', x0 + cw);
        supText(svg, X(2.2), Y(upper(2.2)) - 10, L.early, '', 'middle', { fill: 'var(--real)' });
        supText(svg, X(27), Y(upper(27)) - 10, L.late, '', 'middle', { fill: 'var(--real)' });
        /* marker */
        G.svg('line', { x1: X(depth), y1: y0 + m.t, x2: X(depth), y2: y0 + m.t + ph, stroke: 'var(--accent)', 'stroke-width': 1.6 }, svg);
        G.svg('circle', { cx: X(depth), cy: Y(lower(depth)), r: 4, fill: 'var(--accent)' }, svg);
        G.svg('circle', { cx: X(depth), cy: Y(upper(depth)), r: 4, fill: 'var(--accent)' }, svg);
      }

      function inset(svg, x0, y0, iw, ih) {
        /* A 60 x 50 mm window, lit along its bottom edge; the front roughness follows the band's middle.
           The amplitude (2 mm rms at 40 mm) is a drawing choice: no absolute size is known. */
        var k = Math.min(iw / 60, ih / 50), W = 60 * k, H = 50 * k, ox = x0 + (iw - W) / 2, oy = y0;
        var amp = 2.0 * mid(depth) / mid(40), pts = [], i;
        for (i = 0; i <= 300; i++) { var xm = i * 0.2; pts.push([ox + xm * k, oy + H - (depth + (shape.y[i + 15] - sMean) / sRms * amp) * k]); }
        G.svg('rect', { x: ox + 2, y: oy + 2.5, width: W, height: H, fill: 'rgba(11,10,9,0.25)' }, svg);
        G.svg('rect', { x: ox + 0.6, y: oy + 0.8, width: W, height: H, fill: 'var(--crevice)' }, svg);
        G.svg('rect', { x: ox, y: oy, width: W, height: H, fill: 'var(--p-white)' }, svg);
        var clip = 'burn-depth-clip';
        var cp = G.svg('clipPath', { id: clip }, G.svg('defs', null, svg));
        G.svg('rect', { x: ox, y: oy, width: W, height: H }, cp);
        var g = G.svg('g', { 'clip-path': 'url(#' + clip + ')' }, svg);
        [[3, 0.1], [2, 0.14], [1.2, 0.2], [0.6, 0.32]].forEach(function (s) {
          G.svg('path', { d: G.pathD(pts), fill: 'none', stroke: 'var(--p-scorch)', 'stroke-opacity': s[1], 'stroke-width': s[0] * 2 * k, 'stroke-linejoin': 'round' }, g);
        });
        G.svg('path', { d: G.pathD(pts.concat([[ox + W + 2, oy + H + 2], [ox - 2, oy + H + 2]]), true), fill: 'var(--p-char)' }, g);
        G.svg('path', { d: G.pathD(pts), fill: 'none', stroke: 'var(--lamp)', 'stroke-width': 1.2 }, g);
        G.text(svg, ox + W / 2, oy + H + 16, L.lit, 'lab-soft', 'middle');
        /* depth bracket on the right */
        var bx = ox + W + 8, by = oy + H - depth * k;
        G.svg('path', { d: 'M' + bx + ' ' + (oy + H) + 'H' + (bx + 5) + 'V' + by + 'H' + bx, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 1.2 }, svg);
        G.text(svg, bx + 9, (oy + H + by) / 2 + 4, G.fmt(depth, depth % 1 ? 1 : 0) + ' mm ' + L.deep, '', 'start');
      }

      function draw(svg, w, h) {
        var lo = lower(depth), up = upper(depth);
        outD.textContent = G.fmt(depth, depth % 1 ? 1 : 0);
        outR.textContent = G.fmt(lo, 1) + '-' + G.fmt(up, 1);
        ph1.hidden = depth >= 13; ph2.hidden = !(depth >= 13 && depth <= 16); ph3.hidden = depth <= 16;
        if (w >= 620) {
          var iw = G.clamp(w * 0.28, 180, 260);
          chart(svg, 0, 0, w - iw - 104, h);
          inset(svg, w - iw - 86, 34, iw, h - 70);
        } else {
          chart(svg, 0, 0, w, h - 190);
          inset(svg, 10, h - 178, w - 110, 150);
        }
      }

      var stage = G.svgStage(fig.querySelector('.fig-art'), { height: function (w) { return w >= 620 ? G.clamp(w * 0.4, 300, 400) : 300 + 190; }, min: 280, max: 640 }, draw);
      G.bind('burn-depth-d', function (v) { return G.fmt(v, v % 1 ? 1 : 0) + ' mm'; }, function (v) { depth = v; stage.redraw(); });
    });

    /* ================================================================ 4. burn-char: char steps down (static) */

    G.figure('burn-char', function (fig, L) {
      var KV = 300;   /* px per mm of thickness: the drawing is magnified KV / 3.78 times */
      var rng = G.rng(29), PORES = [];
      for (var p = 0; p < 120; p++) PORES.push([rng(), rng(), rng.range(0.8, 2.2)]);

      function slab(svg, x, yb, w, tMm, fill, texture) {
        var t = tMm * KV;
        G.svg('rect', { x: x, y: yb - t, width: w, height: t, fill: fill, stroke: 'var(--ink-soft)', 'stroke-width': 1 }, svg);
        if (texture) for (var i = 1; i < t / 6; i++) G.svg('line', { x1: x + 3, y1: yb - i * 6, x2: x + w - 3, y2: yb - i * 6 + (i % 2 ? 0.8 : -0.8), stroke: 'var(--on-paper)', 'stroke-opacity': 0.14 }, svg);
      }

      function draw(svg, w) {
        var x0 = 8, x1 = w - 8, yd = 96, tp = 0.18 * KV, tc = 0.10 * KV;
        var xm = x0 + (x1 - x0) * 0.46, ramp = 8;
        /* desk */
        G.svg('rect', { x: x0, y: yd, width: x1 - x0, height: 10, fill: 'var(--p-kraft)' }, svg);
        /* paper -> scorch -> char, as one outline: a ramp where the thickness drops */
        var d = 'M' + x0 + ' ' + yd + 'V' + (yd - tp) + 'H' + xm + 'L' + (xm + ramp) + ' ' + (yd - tc) + 'H' + x1 + 'V' + yd + 'Z';
        var gid = 'burn-char-grad', defs = G.svg('defs', null, svg);
        var lg = G.svg('linearGradient', { id: gid, x1: 0, x2: 1, y1: 0, y2: 0 }, defs);
        var f0 = (xm - 40 - x0) / (x1 - x0), f1 = (xm + ramp - x0) / (x1 - x0);
        [[0, 'var(--p-white)'], [f0, 'var(--p-white)'], [(f0 + f1) / 2, 'var(--p-scorch)'], [f1, 'var(--p-char)'], [1, 'var(--p-char)']].forEach(function (s) {
          G.svg('stop', { offset: G.clamp(s[0], 0, 1), 'stop-color': s[1] }, lg);
        });
        G.svg('path', { d: d, fill: 'url(#' + gid + ')', stroke: 'var(--ink-soft)', 'stroke-width': 1 }, svg);
        for (var i = 1; i < tp / 6; i++) G.svg('line', { x1: x0 + 3, y1: yd - i * 6, x2: xm - 44, y2: yd - i * 6, stroke: 'var(--on-paper)', 'stroke-opacity': 0.14 }, svg);
        PORES.forEach(function (pr) {
          var px = xm + ramp + 6 + pr[0] * (x1 - xm - ramp - 12), py = yd - 4 - pr[1] * (tc - 8);
          G.svg('ellipse', { cx: px, cy: py, rx: pr[2], ry: pr[2] * 0.6, fill: 'var(--p-scorch)', 'fill-opacity': 0.35 }, svg);
        });
        /* light from the upper left (42 degrees): the step casts a small wedge of shadow onto the char beyond it */
        var land = xm + (tp - tc) / Math.tan(G.rad(42));
        G.svg('path', { d: 'M' + (xm + ramp) + ' ' + (yd - tc) + 'L' + land + ' ' + (yd - tc) + 'L' + (xm + ramp) + ' ' + (yd - tc + 6) + 'Z', fill: 'var(--crevice)', 'fill-opacity': 0.8 }, svg);
        lab(svg, land + 8, yd - tc - 8, L.step, '', 'start', w);
        lab(svg, x0 + 4, yd - tp - 10, L.paper, 'lab-big', 'start', w);
        lab(svg, x1 - 2, yd - tc - 30, L.char, 'lab-big', 'end', w);
        lab(svg, x0, 14, L.thick + G.fmt(KV / 3.78, 0), 'lab-soft', 'start', w);

        /* density bars */
        var y2 = yd + 34, bw = Math.min(x1 - x0 - 110, 560) / 0.7;
        G.text(svg, x0, y2, L.dens, '', 'start');
        G.svg('rect', { x: x0, y: y2 + 8, width: 0.66 * bw, height: 14, fill: 'var(--p-white)', stroke: 'var(--ink-soft)' }, svg);
        G.text(svg, x0 + 0.66 * bw + 6, y2 + 19, L.dpaper, '', 'start');
        G.svg('rect', { x: x0, y: y2 + 28, width: 0.30 * bw, height: 14, fill: 'var(--p-char)', stroke: 'var(--ink-soft)' }, svg);
        G.text(svg, x0 + 0.30 * bw + 6, y2 + 39, L.dchar, '', 'start');

        /* copy paper and card: thickness and speed */
        var y3 = y2 + 58, yb = y3 + 0.3 * KV + 24, half = (x1 - x0 - 16) / 2;
        G.svg('rect', { x: x0, y: yb, width: x1 - x0, height: 10, fill: 'var(--p-kraft)' }, svg);
        slab(svg, x0, yb, half, 0.1, 'var(--p-white)', true);
        slab(svg, x0 + half + 16, yb, half, 0.3, 'var(--p-white)', true);
        lab(svg, x0, yb - 0.1 * KV - 8, L.copy, 'lab-big', 'start', w);
        lab(svg, x0 + half + 16, yb - 0.3 * KV - 8, L.card, 'lab-big', 'start', w);
        /* speed bars: solid to the low value, pale to the high one; labels after the bars */
        var y4 = yb + 36, sw = Math.min((x1 - x0) * 0.55, 420) / 0.64;
        G.text(svg, x0, y4, L.speed, '', 'start');
        G.svg('rect', { x: x0, y: y4 + 8, width: 0.50 * sw, height: 14, fill: 'var(--real)' }, svg);
        G.svg('rect', { x: x0 + 0.50 * sw, y: y4 + 8, width: 0.14 * sw, height: 14, fill: 'var(--real)', 'fill-opacity': 0.35 }, svg);
        lab(svg, x0 + 0.64 * sw + 6, y4 + 19, L.vcopy, '', 'start', w);
        G.svg('rect', { x: x0, y: y4 + 28, width: 0.17 * sw, height: 14, fill: 'var(--real)' }, svg);
        G.svg('rect', { x: x0 + 0.17 * sw, y: y4 + 28, width: 0.04 * sw, height: 14, fill: 'var(--real)', 'fill-opacity': 0.35 }, svg);
        lab(svg, x0 + 0.21 * sw + 6, y4 + 39, L.vcard, '', 'start', w);
      }

      G.svgStage(fig.querySelector('.fig-art'), { height: function () { return 96 + 34 + 58 + 0.3 * KV + 24 + 36 + 50; }, min: 200, max: 640 }, draw);
    });

    /* ================================================================ 5. burn-ladder: the planned target across the ladder */

    /* Drawn to the design requirement (very uneven at the bottom of the ladder, razor-even at God-like), not measured.
       Per level: edge wander (H and size), char-rim mean width and its variation, burn-through holes, soot smears and a
       flare-up bite. Master paper artist uses the real two-regime front (H 0.88 below 6 mm, 0.53 above). The rim-width
       variation printed under each strip is measured on the drawn strip. All amplitudes are drawing choices. */
    G.figure('burn-ladder', function (fig, L) {
      var seed = 1, cache = {};
      var LEVELS = [
        { key: 'l0', wander: 2.6, hLo: 0.45, hHi: 0.45, rim: 2.2, cv: 0.65, holes: 3, soot: 3, bite: 7 },
        { key: 'l1', wander: 1.8, hLo: 0.55, hHi: 0.5, rim: 1.7, cv: 0.48, holes: 2, soot: 2, bite: 4.5 },
        { key: 'l2', wander: 1.1, hLo: 0.7, hHi: 0.53, rim: 1.2, cv: 0.32, holes: 0, soot: 1, bite: 0 },
        { key: 'l3', wander: 0.7, hLo: 0.88, hHi: 0.53, rim: 0.9, cv: 0.18, holes: 0, soot: 0, bite: 0 },
        { key: 'l4', wander: 0, hLo: 0.88, hHi: 0.53, rim: 0.3, cv: 0, holes: 0, soot: 0, bite: 0 }
      ];
      var btn = document.getElementById('burn-ladder-again');

      function layout(w) {
        var cols = w >= 640, gap = cols ? 12 : 10, head = 40;
        if (cols) { var sw = (w - 4 * gap) / 5; return { cols: true, gap: gap, sw: sw, sh: sw * 1.35, head: head, h: sw * 1.35 + head + 8 }; }
        return { cols: false, gap: gap, sw: w - 8, sh: 54, head: 22, h: 5 * (54 + 22) + 4 * gap + 6 };
      }

      function unit(n, dx, H, lMin, lMax, s) {
        var a = G.selfAffine({ n: n, dx: dx, H: H, lMin: lMin, lMax: lMax, rms: 1, seed: s }), m = 0, v = 0, i;
        for (i = 0; i < n; i++) m += a[i];
        m /= n;
        for (i = 0; i < n; i++) v += (a[i] - m) * (a[i] - m);
        v = Math.sqrt(v / n) || 1;
        for (i = 0; i < n; i++) a[i] = (a[i] - m) / v;
        return a;
      }

      /* One strip as an image of pw x ph device pixels, k device px per mm. Returns { img, cv }. */
      function strip(lv, li, pw, ph, k, col) {
        var key = [li, pw, ph, seed, col.pWhite, col.pChar, col.pScorch].join('|');
        if (cache[key]) return cache[key];
        var Wmm = pw / k, Hmm = ph / k, dx = 0.1, n = G.pow2(Math.ceil((Wmm + 4) / dx)), sd = G.hash('burnladder' + seed, li);
        var lo = unit(n, dx, lv.hLo, 0.2, 6, sd), hi = unit(n, dx, lv.hHi, 6, 80, sd + 7), rz = unit(n, dx, 0.5, 0.6, 12, sd + 13), sz = unit(n, dx, 0.5, 1, 20, sd + 17);
        var r = G.rng(sd + 3), top = Math.min(3.2, Hmm * 0.22) + lv.wander * 0.8, i;
        var edge = new Float64Array(n), rim = new Float64Array(n), scw = new Float64Array(n);
        var bx = r.range(0.25, 0.75) * Wmm;
        for (i = 0; i < n; i++) {
          var xm = i * dx;
          edge[i] = top + lv.wander * (0.45 * lo[i] + 0.8 * hi[i]);
          if (lv.bite) edge[i] += lv.bite * Math.exp(-Math.pow((xm - bx) / 3.2, 2));          // flare-up into the subject
          rim[i] = Math.max(0.08, lv.rim * (1 + lv.cv * rz[i]));
          scw[i] = Math.max(0.5, (1.1 + 1.2 * lv.rim) * (1 + 0.8 * lv.cv * sz[i]));
        }
        /* measured on the drawing: rim width variation over the visible strip */
        var m = 0, v = 0, cnt = Math.min(n, Math.round(Wmm / dx));
        for (i = 0; i < cnt; i++) m += rim[i];
        m /= cnt;
        for (i = 0; i < cnt; i++) v += (rim[i] - m) * (rim[i] - m);
        var cv = Math.sqrt(v / cnt) / m;
        var holes = [], soot = [];
        for (i = 0; i < lv.holes; i++) { var hx = r.range(0.12, 0.88) * Wmm, he = edge[Math.min(n - 1, Math.round(hx / dx))]; holes.push({ x: hx, y: he + rim[Math.round(hx / dx)] + r.range(1.4, 4.5), rx: r.range(0.6, 1.5), ry: r.range(0.45, 1.1) }); }
        for (i = 0; i < lv.soot; i++) { var sx = r.range(0.05, 0.95) * Wmm, se = edge[Math.min(n - 1, Math.round(sx / dx))]; soot.push({ x: sx, y: se + r.range(1.5, 5), rx: r.range(2, 6), ry: r.range(1.2, 3), a: r.range(0.2, 0.38) }); }
        var P = G.rgb(col.pWhite), C = G.rgb(col.pChar), S = G.rgb(col.pScorch);
        var c = document.createElement('canvas'); c.width = pw; c.height = ph;
        var x = c.getContext('2d'), img = x.createImageData(pw, ph), d = img.data, noise = G.rng(sd + 29);
        for (var py = 0; py < ph; py++) for (var px = 0; px < pw; px++) {
          var xm2 = (px + 0.5) / k, ym = (py + 0.5) / k, j = Math.min(n - 1, Math.round(xm2 / dx)), o = (py * pw + px) * 4;
          var e = edge[j], dd = ym - e, alpha = G.clamp(dd * k + 0.5, 0, 1), rr, gg, bb;
          /* burn-through holes: gone, with a char ring and a scorch halo */
          var hole = 1e9;
          for (var q = 0; q < holes.length; q++) { var hh = holes[q], hd = Math.hypot((xm2 - hh.x) / hh.rx, (ym - hh.y) / hh.ry) - 1; hd *= Math.min(hh.rx, hh.ry); if (hd < hole) hole = hd; }
          alpha *= G.clamp(hole * k + 0.5, 0, 1);
          var t = dd - rim[j];
          if (dd < rim[j] || hole < 0.3) { rr = C[0]; gg = C[1]; bb = C[2]; var cj = 1 + (lv.cv > 0 ? 0.12 * (noise() - 0.5) : 0); rr *= cj; gg *= cj; bb *= cj; }
          else {
            var s1 = t / scw[j], a1 = s1 < 1 ? 0.88 * Math.pow(1 - s1, 1.6) : 0;
            if (hole < 1.1) a1 = Math.max(a1, 0.8 * Math.pow(1 - (hole - 0.3) / 0.8, 1.6));
            rr = P[0] + (S[0] - P[0]) * a1; gg = P[1] + (S[1] - P[1]) * a1; bb = P[2] + (S[2] - P[2]) * a1;
            /* the char edge blends over one pixel */
            var bl = G.clamp((rim[j] - dd) * k + 0.5, 0, 1);
            if (bl > 0) { rr += (C[0] - rr) * bl; gg += (C[1] - gg) * bl; bb += (C[2] - bb) * bl; }
          }
          for (q = 0; q < soot.length; q++) { var so = soot[q], sdist = Math.pow((xm2 - so.x) / so.rx, 2) + Math.pow((ym - so.y) / so.ry, 2); if (sdist < 1) { var f = so.a * (1 - sdist); rr *= 1 - f; gg *= 1 - f; bb *= 1 - f; } }
          d[o] = rr; d[o + 1] = gg; d[o + 2] = bb; d[o + 3] = 255 * alpha;
        }
        x.putImageData(img, 0, 0);
        cache[key] = { img: c, cv: cv };
        var keys = Object.keys(cache); if (keys.length > 30) { cache = {}; cache[key] = { img: c, cv: cv }; }
        return cache[key];
      }

      function draw(ctx, w, h, col) {
        var lay = layout(w), t = ctx.getTransform ? ctx.getTransform() : null, dpr = t ? (t.a || 1) : 1, bi = col.bandInk;
        LEVELS.forEach(function (lv, i) {
          var ox = lay.cols ? 4 + i * (lay.sw + lay.gap) : 4, oy = lay.cols ? lay.head : i * (lay.sh + lay.head + lay.gap) + lay.head;
          var sw = lay.cols ? lay.sw - 8 : lay.sw, kmm = lay.cols ? sw / 40 : lay.sh / 15;
          var pw = Math.max(1, Math.round(sw * dpr)), ph = Math.max(1, Math.round(lay.sh * dpr));
          var S = strip(lv, i, pw, ph, kmm * dpr, col);
          /* the strip casts its shadow onto the band (offsets in device pixels) */
          ctx.save();
          ctx.shadowColor = 'rgba(11, 10, 9, 0.45)'; ctx.shadowBlur = 3 * dpr;
          ctx.shadowOffsetX = 1.4 * G.LIGHT.dx * dpr; ctx.shadowOffsetY = 1.4 * G.LIGHT.dy * dpr;
          ctx.drawImage(S.img, ox, oy, sw, lay.sh);
          ctx.restore();
          var cvTxt = lv.cv === 0 ? L.even : L.rim + ' ±' + G.fmt(Math.round(S.cv * 100), 0) + ' %';
          if (lay.cols) {
            G.ctxText(ctx, L[lv.key], ox, 12, bi, 'left', 13, 650);
            G.ctxText(ctx, cvTxt, ox, 29, bi, 'left', 12);
          } else {
            G.ctxText(ctx, L[lv.key] + ' · ' + cvTxt, ox, oy - 11, bi, 'left', 13, 600);
          }
        });
      }

      var stage = G.stage(fig.querySelector('.fig-art'), { height: function (w) { return layout(w).h; }, min: 200, max: 640 }, draw);
      if (btn) G.button('burn-ladder-again', function () { seed++; cache = {}; stage.redraw(); });
    });
  });
})();
