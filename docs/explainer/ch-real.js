/* ch-real.js: "Looking real" chapter (builder B6).
   Numbers: RENDER_REALISM §1 (points 3 and 10), §3.1 (mirror geometry, gloss), §3.3 (relief), §3.11 (Xue 2012 bells).
   Light comes from the upper left in every drawing. */
(function () {
  'use strict';
  if (!window.G) return;

  G.chapter('real', function (section, G) {

    /* ---------- local helpers ---------- */
    var toSrgb = G.toSrgb, toLin = G.toLin;   /* shared sRGB curve (site.js) */
    function linOf(css) { return G.rgb(css).map(toLin); }
    function cssOfLin(l) { return 'rgb(' + l.map(function (v) { return Math.round(toSrgb(v) * 255); }).join(', ') + ')'; }
    function sub(a, b) { return [a[0] - b[0], a[1] - b[1]]; }
    function dot(a, b) { return a[0] * b[0] + a[1] * b[1]; }

    /* ================================================================ 1. where the glint is */
    G.figure('real-glint', function (fig, L) {
      /* RENDER_REALISM §3.1: camera 305 mm above a 5x7 card (half-length 89 mm); lamps (elevation, distance). */
      var LIGHTS = { lamp: { e: 42, d: 2800 }, kitchen: { e: 68, d: 2200 }, fire: { e: 24, d: 2200 } };
      var H = 305, HALF = 89, light = 'lamp', tilt = 0;
      var sOut = document.getElementById('real-glint-s'), needOut = document.getElementById('real-glint-need'), eOut = document.getElementById('real-glint-e');

      /* Mirror point on the card plane: reflect the camera in the plane, join it to the lamp. The card rests on its
         lamp-side edge and tilts to face the lamp, so its centre rises by 89 sin(tilt). */
      function geom() {
        var Lt = LIGHTS[light], e = G.rad(Lt.e), d = G.rad(tilt);
        var lamp = [-Lt.d * Math.cos(e), Lt.d * Math.sin(e)], c = [0, HALF * Math.sin(d)];
        var u = [Math.cos(d), Math.sin(d)], n = [-Math.sin(d), Math.cos(d)], cam = [0, H];
        var k = dot(sub(cam, c), n), camR = [cam[0] - 2 * k * n[0], cam[1] - 2 * k * n[1]];
        var dir = sub(camR, lamp), t = dot(sub(c, lamp), n) / dot(dir, n);
        var M = [lamp[0] + t * dir[0], lamp[1] + t * dir[1]];
        return { lamp: lamp, c: c, u: u, M: M, s: dot(sub(M, c), u), need: (90 - Lt.e) / 2, Lt: Lt };
      }

      function draw(svg, w, h) {
        var g = geom(), on = Math.abs(g.s) <= HALF;
        sOut.textContent = G.fmt(Math.abs(g.s), 0); needOut.textContent = G.fmt(g.need, 0);
        eOut.textContent = g.Lt.e + '° up, ' + G.fmt(g.Lt.d / 1000, 1) + ' m';
        var wide = w >= 640;
        var insW = wide ? Math.min(260, w * 0.27) : Math.min(w - 40, 240);
        var sideW = wide ? w - insW - 28 : w;
        var XMIN = -560, XMAX = 180, ZMIN = -30, ZMAX = 360;
        var k = sideW / (XMAX - XMIN), top = 8;
        var X = function (x) { return (x - XMIN) * k; }, Z = function (z) { return top + (ZMAX - z) * k; };
        var defs = G.svg('defs', null, svg);
        var glow = G.svg('radialGradient', { id: 'real-glint-glow' }, defs);
        G.svg('stop', { offset: 0, 'stop-color': '#fffbe8', 'stop-opacity': 1 }, glow);
        G.svg('stop', { offset: 0.35, 'stop-color': 'var(--lamp)', 'stop-opacity': 0.9 }, glow);
        G.svg('stop', { offset: 1, 'stop-color': 'var(--lamp)', 'stop-opacity': 0 }, glow);

        /* desk */
        G.svg('rect', { x: 0, y: Z(0), width: sideW, height: Z(ZMIN) - Z(0), fill: 'var(--p-kraft)' }, svg);
        G.text(svg, sideW - 6, Z(ZMIN) - 4, L.desk, 'lab-paper', 'end');
        /* card: a 0.3 mm sheet drawn 2 mm thick so it shows */
        var a = [g.c[0] - HALF * g.u[0], g.c[1] - HALF * g.u[1]], b = [g.c[0] + HALF * g.u[0], g.c[1] + HALF * g.u[1]];
        var th = Math.max(3, 2 * k), nx = -g.u[1] * th, ny = -g.u[0] * th;
        G.svg('path', { d: G.pathD([[X(a[0]), Z(a[1])], [X(b[0]), Z(b[1])], [X(b[0]) + nx, Z(b[1]) + ny], [X(a[0]) + nx, Z(a[1]) + ny]], true), fill: 'var(--p-white)', stroke: 'var(--ink-soft)', 'stroke-width': 1 }, svg);
        var cl = [Math.min(X(b[0] + 26), sideW - 4 - L.card.length * 6.8), Z(b[1] + 30)];
        G.svg('line', { x1: cl[0] - 2, y1: cl[1] + 3, x2: X(b[0]) + 2, y2: Z(b[1]) - 3, stroke: 'var(--ink-soft)' }, svg);
        G.text(svg, cl[0], cl[1], L.card, '', 'start');
        /* camera */
        var cx = X(0), cy = Z(H);
        G.svg('rect', { x: cx - 22 * k, y: cy - 26 * k, width: 44 * k, height: 24 * k, rx: 3, fill: '#3a3632', stroke: 'var(--ink-soft)' }, svg);
        G.svg('rect', { x: cx - 8 * k, y: cy - 4 * k, width: 16 * k, height: 6 * k, fill: '#6b655e' }, svg);
        G.text(svg, cx, cy - 26 * k - 6, L.camera, '', 'middle');
        /* rays: in from the lamp, out to the camera */
        var dl = sub(g.lamp, g.M), len = Math.hypot(dl[0], dl[1]); dl = [dl[0] / len, dl[1] / len];
        var tx = dl[0] < 0 ? (XMIN + 14 - g.M[0]) / dl[0] : Infinity, tz = (ZMAX - 12 - g.M[1]) / dl[1];
        var tt = Math.min(tx, tz), Lp = [g.M[0] + dl[0] * tt, g.M[1] + dl[1] * tt];
        var stroke = { stroke: 'var(--hi)', 'stroke-width': 2.2 };
        G.arrow(svg, X(Lp[0]), Z(Lp[1]), X(g.M[0]), Z(g.M[1]), stroke);
        G.arrow(svg, X(g.M[0]), Z(g.M[1]), cx, cy + 3 * k, stroke);
        G.svg('circle', { cx: X(Lp[0]), cy: Z(Lp[1]), r: 9, fill: 'var(--lamp)', stroke: 'var(--ink-soft)' }, svg);
        if (tz <= tx) G.text(svg, X(Lp[0]) - 14, Z(Lp[1]) + 4, L.lamp, '', 'end');
        else G.text(svg, Math.max(2, X(Lp[0]) - 6), Z(Lp[1]) - 15 < 14 ? Z(Lp[1]) + 25 : Z(Lp[1]) - 15, L.lamp, '', 'start');
        /* label the outgoing ray at its middle, on the outside of the V */
        var mo = [(g.M[0] + 0) / 2, (g.M[1] + H) / 2];
        var outRight = X(mo[0]) + 8 + L.out.length * 6.8 < sideW;
        G.text(svg, X(mo[0]) + (outRight ? 8 : -8), Z(mo[1]) + 4, L.out, 'halo', outRight ? 'start' : 'end', { 'font-weight': 650 });
        /* mirror point */
        G.svg('circle', { cx: X(g.M[0]), cy: Z(g.M[1]), r: on ? 7 : 5, fill: on ? 'url(#real-glint-glow)' : 'var(--hi)', stroke: on ? 'none' : 'var(--ink)' }, svg);
        var mlx = G.clamp(X(g.M[0]), 50, sideW - 50);
        G.text(svg, mlx, Z(ZMIN) + 16, on ? L.glint : L.mirror, 'lab-big', 'middle');

        /* inset: the card seen from above, foreshortened by the tilt */
        var ox = wide ? sideW + 28 : (w - insW) / 2, oy = wide ? 34 : Z(ZMIN) + 48;
        var ki = insW / 200, cw = 178 * Math.cos(G.rad(tilt)) * ki, chh = 127 * ki, ccx = ox + insW / 2, ccy = oy + 20 + chh / 2;
        G.text(svg, ox, oy + 6, L.top, 'lab-soft', 'start');
        G.svg('rect', { x: ox, y: oy + 14, width: insW, height: chh + 12, fill: 'var(--p-kraft)' }, svg);
        G.svg('rect', { x: ccx - cw / 2, y: ccy - chh / 2, width: cw, height: chh, fill: 'var(--p-white)', stroke: 'var(--ink-soft)' }, svg);
        if (on) {
          var gx = ccx + (g.M[0] - g.c[0]) * ki;
          G.svg('circle', { cx: gx, cy: ccy, r: 16, fill: 'url(#real-glint-glow)' }, svg);
          G.svg('path', { d: 'M' + gx + ' ' + (ccy - 14) + 'L' + (gx + 2) + ' ' + (ccy - 2) + 'L' + (gx + 14) + ' ' + ccy + 'L' + (gx + 2) + ' ' + (ccy + 2) + 'L' + gx + ' ' + (ccy + 14) + 'L' + (gx - 2) + ' ' + (ccy + 2) + 'L' + (gx - 14) + ' ' + ccy + 'L' + (gx - 2) + ' ' + (ccy - 2) + 'Z', fill: '#fffdf2', stroke: 'var(--hi)', 'stroke-width': 1 }, svg);
          G.text(svg, gx, ccy + chh / 2 - 8, L.glint, 'lab-paper', 'middle');
        } else {
          G.arrow(svg, ccx - 10, ccy, ccx - cw / 2 - 2, ccy, { stroke: 'var(--hi)', 'stroke-width': 2 });
          /* beside the arrow if it fits inside the inset, else centred under it */
          if (ccx + 6 + L.off.length * 6.6 <= ox + insW - 4) G.text(svg, ccx + 6, ccy + 4, L.off, 'lab-paper', 'start');
          else G.text(svg, ccx, ccy + 22, L.off, 'lab-paper', 'middle');
        }
      }

      var stage = G.svgStage(fig.querySelector('.fig-art'), {
        height: function (w) {
          var wide = w >= 640, sideW = wide ? w - Math.min(260, w * 0.27) - 28 : w, k = sideW / 740;
          var insW = wide ? Math.min(260, w * 0.27) : Math.min(w - 40, 240);
          return Math.round(8 + 390 * k + 24 + (wide ? 0 : 48 + 127 * insW / 200 + 40));
        }, min: 220, max: 560
      }, draw);
      G.radio('real-glint-light', function (v) { light = v; stage.redraw(); });
      G.bind('real-glint-tilt', function (v) { return G.fmt(v, 0) + '°'; }, function (v) { tilt = v; stage.redraw(); });
    });

    /* ================================================================ 2. texture needs raking light */
    G.figure('real-relief', function (fig, L) {
      /* An illustrative height map (style): fibre-scale relief of 0.05-0.3 mm, softer formation, fibres stretched along
         the grain. Four lights side by side, shaded hard with no blur. The contrast printed under each tile is
         measured on that drawing; the readout quotes RENDER_REALISM §3.3. */
      var SPAN = 3, mode = 'raking', hmCache = { n: 0, hm: null }, imgCache = {};
      var MODES = ['raking', 'lamp', 'soft', 'scanner'];
      var CFG = { raking: [10, 0], lamp: [42, 0], scanner: [60, 0.62] };
      var says = MODES.map(function (m) { return [m, document.getElementById('real-relief-say-' + m)]; });

      function build(N) {
        if (hmCache.n === N) return hmCache.hm;
        var mmPx = SPAN / N, hgt = new Float32Array(N * N), i, j, sum = 0, sq = 0;
        for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
          var x = i * mmPx, y = j * mmPx;
          var v = 0.3 * G.fbm2(x * 0.7, y * 0.7, 7, 2, 0.6)
            + 1.0 * G.fbm2(x * 4.5, y * 7, 11, 2, 0.45)
            + 0.45 * G.noise2(x * 9, y * 26, 23)
            + 0.25 * G.noise2(x * 16, y * 40, 31);
          hgt[j * N + i] = v; sum += v; sq += v * v;
        }
        var mean = sum / (N * N), sd = Math.sqrt(sq / (N * N) - mean * mean);
        for (i = 0; i < hgt.length; i++) hgt[i] = (hgt[i] - mean) / sd;
        /* blurred copy for the hollows under soft light (box blur, two passes) */
        var tmp = new Float32Array(hgt.length), blur = new Float32Array(hgt.length), r = Math.max(2, Math.round(N / 60));
        function pass(src, dst, horiz) {
          for (j = 0; j < N; j++) for (i = 0; i < N; i++) {
            var s = 0, n = 0;
            for (var d = -r; d <= r; d++) {
              var ii = horiz ? i + d : i, jj = horiz ? j : j + d;
              if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue;
              s += src[jj * N + ii]; n++;
            }
            dst[j * N + i] = s / n;
          }
        }
        pass(hgt, tmp, true); pass(tmp, blur, false);
        hmCache = { n: N, hm: { h: hgt, blur: blur } };
        imgCache = {};
        return hmCache.hm;
      }

      /* One tile, shaded for one light; returns the canvas and the relief contrast (sd / mean of brightness). */
      function shade(m, N, col) {
        var key = m + '|' + N + '|' + col.pWhite;
        if (imgCache[key]) return imgCache[key];
        var hm = build(N), c = document.createElement('canvas'); c.width = N; c.height = N;
        var x = c.getContext('2d'), id = x.createImageData(N, N), dd = id.data;
        var white = linOf(col.pWhite), A = 0.0022, mmPx = SPAN / N, cfg = CFG[m];
        var el = cfg ? G.rad(cfg[0]) : 0, lx = -0.6 * Math.cos(el), ly = -0.8 * Math.cos(el), lz = Math.sin(el);
        var s1 = 0, s2 = 0;
        for (var j = 0; j < N; j++) for (var i = 0; i < N; i++) {
          var q = j * N + i;
          var hx = (hm.h[j * N + Math.min(N - 1, i + 1)] - hm.h[j * N + Math.max(0, i - 1)]) * A / (2 * mmPx);
          var hy = (hm.h[Math.min(N - 1, j + 1) * N + i] - hm.h[Math.max(0, j - 1) * N + i]) * A / (2 * mmPx);
          var inv = 1 / Math.sqrt(hx * hx + hy * hy + 1), nxv = -hx * inv, nyv = -hy * inv, nzv = inv, I;
          if (m === 'soft') {
            var cav = G.clamp(-(hm.h[q] - hm.blur[q]), 0, 2);
            I = (1 + nzv) / 2 * (1 - 0.05 * cav);
          } else {
            var dir = Math.max(0, nxv * lx + nyv * ly + nzv * lz) / lz;
            I = cfg[1] + (1 - cfg[1]) * dir;
          }
          s1 += I; s2 += I * I;
          var kq = 0.82 * I;
          dd[q * 4] = Math.round(toSrgb(G.clamp(white[0] * kq, 0, 1)) * 255);
          dd[q * 4 + 1] = Math.round(toSrgb(G.clamp(white[1] * kq, 0, 1)) * 255);
          dd[q * 4 + 2] = Math.round(toSrgb(G.clamp(white[2] * kq, 0, 1)) * 255);
          dd[q * 4 + 3] = 255;
        }
        x.putImageData(id, 0, 0);
        var mean = s1 / (N * N), sd = Math.sqrt(Math.max(0, s2 / (N * N) - mean * mean));
        return (imgCache[key] = { c: c, con: sd / mean });
      }

      function layout(w) {
        var cols = w >= 640 ? 4 : 2, gap = 12, t = Math.floor((w - (cols - 1) * gap) / cols), rows = 4 / cols;
        return { cols: cols, gap: gap, t: t, rowH: 22 + t + 24, h: rows * (22 + t + 24) + (rows - 1) * gap };
      }

      function draw(ctx, w, h, col) {
        says.forEach(function (p) { if (p[1]) p[1].hidden = p[0] !== mode; });
        var lo = layout(w), tf = ctx.getTransform ? ctx.getTransform() : null, dpr = tf ? (tf.a || 1) : 1;
        var N = Math.min(512, Math.max(128, Math.round(lo.t * dpr))), k = lo.t / SPAN;
        MODES.forEach(function (m, i) {
          var cx = (i % lo.cols) * (lo.t + lo.gap), cy = Math.floor(i / lo.cols) * (lo.rowH + lo.gap), ty = cy + 22;
          var S = shade(m, N, col);
          ctx.fillStyle = 'rgba(11, 10, 9, 0.25)'; ctx.fillRect(cx + 1.5, ty + 2, lo.t, lo.t);
          ctx.save(); ctx.imageSmoothingEnabled = N > lo.t * dpr; ctx.drawImage(S.c, cx, ty, lo.t, lo.t); ctx.restore();
          if (m === mode) { ctx.strokeStyle = col.accent; ctx.lineWidth = 3; ctx.strokeRect(cx - 1.5, ty - 1.5, lo.t + 3, lo.t + 3); }
          G.ctxText(ctx, L[m], cx, cy + 10, col.bandInk, 'left', 13, 650);
          G.ctxText(ctx, L.con + ' ' + G.fmt(S.con * 100, 1) + ' %', cx, ty + lo.t + 14, col.bandInk, 'left', 12, 400);
          /* the light: an arrow from the upper left, or "light from all around" */
          if (m === 'soft') G.ctxText(ctx, L.all, cx + 8, ty + 14, col.onPaper, 'left', 12, 650);
          else { G.ctxArrow(ctx, cx + 8, ty + 6, cx + 8 + 0.6 * 24, ty + 6 + 0.8 * 24, col.onPaper, 1.5); G.ctxText(ctx, L.light, cx + 28, ty + 14, col.onPaper, 'left', 12, 650); }
          if (i === 0) { ctx.fillStyle = col.onPaper; ctx.fillRect(cx + 8, ty + lo.t - 12, k, 2.5); G.ctxText(ctx, L.mm, cx + 8 + k / 2, ty + lo.t - 22, col.onPaper, 'center', 12, 650); }
          if (i === MODES.length - 1) { G.ctxArrow(ctx, cx + lo.t - 8 - 50, ty + lo.t - 11, cx + lo.t - 8, ty + lo.t - 11, col.onPaper, 1.5); G.ctxText(ctx, L.grain, cx + lo.t - 8 - 25, ty + lo.t - 22, col.onPaper, 'center', 12, 650); }
        });
      }

      var stage = G.stage(fig.querySelector('.fig-art'), { height: function (w) { return layout(w).h; }, min: 200, max: 760 }, draw);
      G.radio('real-relief-light', function (v) { mode = v; stage.redraw(); });
    });

    /* ================================================================ 3. what viewers forgive */
    G.figure('real-tolerance', function (fig, L) {
      /* Xue et al. 2012 (RENDER_REALISM §3.11): ratings fall off as Gaussians, sigma 2.99 stops (luminance),
         64.9 mired (colour temperature), 0.97 stops (saturation). */
      var SE = 2.99, SW = 64.9, SS = 0.97, E = 1, WB = 0, S = 1;
      /* Blackbody white point as linear RGB (a standard curve fit, normalised to green); used only to tint the swatch. */
      function kelvinRgb(T) {
        var t = T / 100, r, g, b;
        r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.1332);
        g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * Math.pow(t - 60, -0.0755);
        b = t >= 66 ? 255 : (t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04);
        var l = [r, g, b].map(function (v) { return toLin(G.clamp(v, 0, 255)); });
        return [l[0] / l[1], 1, l[2] / l[1]];
      }
      function shifted(lin) {
        var T0 = 5000, T1 = 1e6 / (1e6 / T0 + WB), a = kelvinRgb(T0), b = kelvinRgb(T1);
        var c = lin.map(function (v, i) { return v * Math.pow(2, E) * b[i] / a[i]; });
        var Y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], f = Math.pow(2, S);
        return c.map(function (v) { return Math.max(0, Y + (v - Y) * f); });
      }
      function bell(x, s) { return Math.exp(-x * x / (2 * s * s)); }

      function draw(svg, w, h) {
        var col = G.colors(fig);
        var wide = w >= 640;
        var sw = wide ? Math.min(300, w * 0.32) : w, sh = wide ? h : 132;
        /* --- collage swatch --- */
        var red = linOf(col.pRed), green = linOf(col.pGreen);
        G.svg('rect', { x: 0, y: 0, width: sw, height: sh, fill: 'var(--p-kraft)' }, svg);
        var cx0 = 14, cy0 = 12, cw = sw - 28, chh = sh - 24;
        G.svg('rect', { x: cx0, y: cy0, width: cw, height: chh, fill: 'var(--p-white)', stroke: 'rgba(11, 10, 9, 0.35)' }, svg);
        function piece(x, y, pw, ph, lin, lin2, label) {
          G.svg('rect', { x: x + 2, y: y + 2.5, width: pw, height: ph, fill: 'rgba(11, 10, 9, 0.28)' }, svg);
          G.svg('rect', { x: x, y: y, width: pw, height: ph, fill: cssOfLin(lin) }, svg);
          G.svg('circle', { cx: x + pw * 0.5, cy: y + ph * 0.45, r: Math.min(pw, ph) * 0.22, fill: cssOfLin(lin2) }, svg);
          /* the name goes on one line under its swatch, or two when it would run into the other swatch's name */
          var ln = [label];
          if (label.length * 6.6 > pw + cw * 0.1) {
            var mid = Math.floor(label.length / 2), sp = -1;
            for (var q = 0; q < label.length; q++) if (label[q] === ' ' && (sp < 0 || Math.abs(q - mid) < Math.abs(sp - mid))) sp = q;
            if (sp > 0) ln = [label.slice(0, sp), label.slice(sp + 1)];
          }
          ln.forEach(function (s, j) { G.text(svg, x + pw / 2, y + ph + 15 + j * 15, s, 'lab-paper', 'middle'); });
        }
        var pw = cw * 0.36, ph = wide ? Math.min(chh * 0.5, pw * 1.1) : chh - 40, py = wide ? cy0 + chh * 0.22 : cy0 + 10;
        piece(cx0 + cw * 0.08, py, pw, ph, red, green, L.asis);
        piece(cx0 + cw * 0.56, py, pw, ph, shifted(red), shifted(green), L.pasted);

        /* --- bells --- */
        var bx = wide ? sw + 28 : 0, bw = wide ? w - sw - 28 : w;
        var top1 = wide ? 6 : sh + 16, h1 = wide ? (h - 18) / 2 : 150, top2 = top1 + h1 + 8;
        function chart(y0, hh, lo, hi, ticks, unit, curves, noRating) {
          var m = { l: 20, r: 20, t: 22, b: 36 };
          var X = function (v) { return bx + m.l + (v - lo) / (hi - lo) * (bw - m.l - m.r); };
          var Y = function (v) { return y0 + m.t + (1 - v) * (hh - m.t - m.b); };
          G.svg('line', { x1: X(lo), x2: X(hi), y1: Y(0), y2: Y(0), stroke: 'var(--line)' }, svg);
          ticks.forEach(function (t) {
            G.svg('line', { x1: X(t), x2: X(t), y1: Y(0), y2: Y(0) + 4, stroke: 'var(--line)' }, svg);
            G.text(svg, X(t), Y(0) + 17, (t > 0 ? '+' : '') + G.fmt(t, 0), 'lab-soft', 'middle');
          });
          G.text(svg, X(hi), Y(0) + 32, unit, 'lab-soft', 'end');
          if (!noRating) G.text(svg, X(lo), y0 + 12, L.rating, 'lab-soft', 'start');
          curves.forEach(function (c) {
            var pts = [];
            for (var i = 0; i <= 160; i++) { var v = lo + (hi - lo) * i / 160; pts.push([X(v), Y(bell(v, c.s))]); }
            G.svg('path', { d: G.pathD(pts), fill: 'none', stroke: c.stroke, 'stroke-width': 2 }, svg);
            G.svg('line', { x1: X(c.v), x2: X(c.v), y1: Y(0), y2: Y(bell(c.v, c.s)), stroke: 'var(--accent)', 'stroke-dasharray': '3 3' }, svg);
            G.svg('circle', { cx: X(c.v), cy: Y(bell(c.v, c.s)), r: 5, fill: 'var(--accent)' }, svg);
            var lx = X(c.lab[0]), ly = Y(c.lab[1]);
            G.text(svg, lx, ly, c.label, '', c.lab[2], { style: 'fill: ' + c.stroke });
          });
        }
        var narrow = bw < 420;
        chart(top1, h1, -4, 4, narrow ? [-4, -2, 0, 2, 4] : [-4, -3, -2, -1, 0, 1, 2, 3, 4], L.stops, [
          { s: SE, v: E, stroke: 'var(--ink-soft)', label: L.expo, lab: [narrow ? 1.9 : 2.3, 0.86, 'start'] },
          { s: SS, v: S, stroke: 'var(--next)', label: L.sat, lab: S >= 0 ? [-1.75, 0.22, 'end'] : [1.75, 0.22, 'start'] }
        ]);
        chart(top2, h - top2, -200, 200, [-200, -100, 0, 100, 200], L.mired, [
          { s: SW, v: WB, stroke: 'var(--real)', label: L.wb, lab: [-200, 1.12, 'start'] }
        ], true);
      }

      var stage = G.svgStage(fig.querySelector('.fig-art'), { height: function (w) { return w >= 640 ? 320 : 132 + 16 + 150 + 8 + 150; }, min: 300, max: 480 }, draw);
      function sign(v, d) { return (v > 0 ? '+' : v < 0 ? '−' : '') + G.fmt(Math.abs(v), d); }
      G.bind('real-tolerance-expo', function (v) { return sign(v, 1) + ' stops'; }, function (v) { E = v; stage.redraw(); });
      G.bind('real-tolerance-wb', function (v) { return sign(v, 0) + ' mired'; }, function (v) { WB = v; stage.redraw(); });
      G.bind('real-tolerance-sat', function (v) { return sign(v, 1) + ' stops'; }, function (v) { S = v; stage.redraw(); });
    });
  });
})();
