/* ch-ink.js: "Ink" chapter (id ink).
   Figures: ink-halftone, ink-mtf, ink-newsprint, ink-layers.
   Local helpers (not in site.js): sRGB <-> linear colour conversion, a three-pass box blur that approximates a
   Gaussian on a Float32Array, a canvas label with a halo, and an SVG label with a halo. */
(function () {
  'use strict';
  if (!window.G) return;

  /* ---------------------------------------------------------------- local helpers */

  var toLin = G.toLin, enc = G.encSrgb;   /* shared sRGB curve (site.js) */
  function lin(css) { return G.rgb(css).map(toLin); }
  function rgbLin(c) { return 'rgb(' + enc(c[0]) + ', ' + enc(c[1]) + ', ' + enc(c[2]) + ')'; }
  function luma(c) { return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }

  function boxRadii(s) {
    if (s < 0.4) return [0, 0, 0];
    var n = 3, wl = Math.floor(Math.sqrt(12 * s * s / n + 1));
    if (wl % 2 === 0) wl--;
    var m = Math.round((12 * s * s - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4)), out = [];
    for (var i = 0; i < n; i++) out.push(((i < m ? wl : wl + 2) - 1) / 2);
    return out;
  }
  function boxPass(a, b, w, h, r, horiz) {
    var n = horiz ? w : h, lines = horiz ? h : w, step = horiz ? 1 : w, inv = 1 / (2 * r + 1);
    for (var ln = 0; ln < lines; ln++) {
      var o = horiz ? ln * w : ln, first = a[o], last = a[o + (n - 1) * step], v = (r + 1) * first, i;
      for (i = 0; i < r; i++) v += a[o + Math.min(i, n - 1) * step];
      for (i = 0; i < n; i++) {
        var ia = i + r, ib = i - r - 1;
        v += (ia < n ? a[o + ia * step] : last) - (ib >= 0 ? a[o + ib * step] : first);
        b[o + i * step] = v * inv;
      }
    }
  }
  function blur(src, w, h, sx, sy) {
    var a = new Float32Array(src), b = new Float32Array(src.length), t, k, rx = boxRadii(sx), ry = boxRadii(sy);
    for (k = 0; k < 3; k++) {
      if (rx[k] > 0) { boxPass(a, b, w, h, rx[k], true); t = a; a = b; b = t; }
      if (ry[k] > 0) { boxPass(a, b, w, h, ry[k], false); t = a; a = b; b = t; }
    }
    return a;
  }

  var FONT = 'px Figtree, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  function label(ctx, str, x, y, color, o) {
    o = o || {};
    ctx.save();
    ctx.font = (o.weight || 400) + ' ' + (o.size || 12) + FONT;
    var al = o.align || 'left', tw = ctx.measureText(str).width;
    if (o.cw) {
      var x0 = al === 'left' ? x : al === 'right' ? x - tw : x - tw / 2;
      x += G.clamp(x0, 4, o.cw - 4 - tw) - x0;
    }
    ctx.textAlign = al; ctx.textBaseline = 'middle';
    if (o.halo) { ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = o.halo; ctx.strokeText(str, x, y); }
    ctx.fillStyle = color; ctx.fillText(str, x, y);
    ctx.restore();
    return tw;
  }
  function slab(svg, x, y, str, cls, anchor, extra) {
    var a = { 'paint-order': 'stroke', stroke: 'var(--fig)', 'stroke-width': 3.5, 'stroke-linejoin': 'round' };
    if (extra) for (var k in extra) a[k] = extra[k];
    return G.text(svg, x, y, str, cls, anchor, a);
  }

  G.chapter('ink', function (section, G) {

    /* ============================================================ ink-halftone: optical and physical dot gain */
    G.figure('ink-halftone', function (fig, L) {
      var tone = 50, lpi = 150, paper = 'gloss', stage = null;
      /* d: paper light spread (Ukishima 2009). K: solid black as linear transmittance relative to paper (FOGRA39,
         FOGRA29, IFRA26). tvi: total gain at 50 % (FOGRA/IFRA data). g: physical-gain factor in a + g a (1 - a), from
         RENDER_REALISM (coated 0.25-0.3, newsprint 0.6-0.8); the uncoated g is a drawing choice. Newsprint d is
         not measured (open question Q2): the uncoated value is used. */
      var P = {
        gloss: { d: 0.041, K: [0.024, 0.024, 0.024], g: 0.275, tvi: '64-67', paper: '--p-white' },
        uncoated: { d: 0.083, K: [0.089, 0.076, 0.069], g: 0.43, tvi: '69-72', paper: '--p-white' },
        news: { d: 0.083, K: [0.150, 0.140, 0.132], g: 0.7, tvi: '76', paper: '--p-news', noD: true }
      };
      var N = 380, WMM = 1.0, cache = { key: '', canvas: null, mean: null, r: 0 };
      var oTvi = document.getElementById('ink-halftone-tvi'), oOpt = document.getElementById('ink-halftone-opt');
      var note = document.getElementById('ink-halftone-dnote');

      /* Area of round dots of radius r (in cells) on a square lattice, overlapping past r = 0.5. */
      function areaOf(r) {
        if (r <= 0.5) return Math.PI * r * r;
        if (r >= Math.SQRT1_2) return 1;
        var lens = 2 * r * r * Math.acos(1 / (2 * r)) - 0.5 * Math.sqrt(4 * r * r - 1);
        return Math.min(1, Math.PI * r * r - 2 * lens);
      }
      function radiusFor(a) {
        if (a <= 0) return 0;
        if (a >= 1) return 1;
        var lo = 0, hi = Math.SQRT1_2;
        for (var i = 0; i < 40; i++) { var m = (lo + hi) / 2; if (areaOf(m) < a) lo = m; else hi = m; }
        return (lo + hi) / 2;
      }
      /* Optical gain at 50 % (RENDER_REALISM): T = M T_md + (1 - M) tbar^2, M = 1/sqrt(1 + (2 pi d / cell)^2). Derived. */
      function opticalPts(p) {
        var cell = 25.4 / lpi, M = 1 / Math.sqrt(1 + Math.pow(2 * Math.PI * p.d / cell, 2));
        var Ts = luma(p.K), st = Math.sqrt(Ts), a = 0.5;
        var Tmd = 1 - a * (1 - Ts), tb = 1 - a * (1 - st), T = M * Tmd + (1 - M) * tb * tb;
        return ((1 - T) / (1 - Ts) - a) * 100;
      }
      function render(paperLin) {
        var p = P[paper], key = [tone, lpi, paper, paperLin.join()].join('|');
        if (cache.key === key) return cache;
        var cell = 25.4 / lpi, a = tone / 100, r = radiusFor(a + p.g * a * (1 - a)), r2 = r * r;
        var pxmm = N / WMM, s = Math.SQRT1_2 / cell, cov = new Float32Array(N * N), sub = [0.25, 0.75];
        for (var j = 0; j < N; j++) for (var i = 0; i < N; i++) {
          var c = 0;
          for (var sj = 0; sj < 2; sj++) for (var si = 0; si < 2; si++) {
            var x = (i + sub[si]) / pxmm, y = (j + sub[sj]) / pxmm;
            var u = (x + y) * s, v = (y - x) * s, du = u - Math.round(u), dv = v - Math.round(v);
            if (du * du + dv * dv < r2) c += 0.25;
          }
          cov[j * N + i] = c;
        }
        /* Light entering the paper beside a dot spreads by about d and part of it comes up through the ink: a grey
           ring in the paper around each dot. The dots themselves are drawn flat (solid ink at K), a drawing
           simplification so the halo reads; the sharp image is the ink alone. */
        var cb = blur(cov, N, N, p.d * pxmm, p.d * pxmm), k = p.K.map(function (t) { return 1 - Math.sqrt(t); });
        var cv = cache.canvas || document.createElement('canvas'), cs = cache.sharp || document.createElement('canvas');
        cv.width = N; cv.height = N; cs.width = N; cs.height = N;
        var x2 = cv.getContext('2d'), img = x2.createImageData(N, N), d = img.data, sum = [0, 0, 0];
        var x3 = cs.getContext('2d'), im3 = x3.createImageData(N, N), d3 = im3.data;
        for (var q = 0; q < N * N; q++) {
          for (var ch = 0; ch < 3; ch++) {
            var Rs = paperLin[ch] * (1 - cov[q] * (1 - p.K[ch]));
            var R = Rs * (1 - (1 - cov[q]) * cb[q] * k[ch]);
            sum[ch] += R; d[q * 4 + ch] = enc(R); d3[q * 4 + ch] = enc(Rs);
          }
          d[q * 4 + 3] = 255; d3[q * 4 + 3] = 255;
        }
        x2.putImageData(img, 0, 0); x3.putImageData(im3, 0, 0);
        cache = { key: key, canvas: cv, sharp: cs, mean: sum.map(function (v) { return v / (N * N); }), r: r, cell: cell, s: s, d: p.d };
        return cache;
      }
      function layout(w) {
        var wide = w >= 560, S = wide ? Math.min(Math.round(w * 0.5), 380) : Math.min(w, 320);
        return { wide: wide, S: S, px: wide ? 0 : Math.round((w - S) / 2), py: 28, h: wide ? 28 + S + 60 : 28 + S + 60 + 122 };
      }

      function draw(ctx, w, h, col) {
        var lo = layout(w), p = P[paper], paperLin = lin(G.color(fig, p.paper)), c = render(paperLin), S = lo.S, half = Math.round(S / 2);
        /* left half: the ink alone; right half: the same dots with the light spread in the paper */
        ctx.save();
        ctx.imageSmoothingEnabled = true;
        if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(c.sharp, 0, 0, N / 2, N, lo.px, lo.py, half, S);
        ctx.drawImage(c.canvas, N / 2, 0, N / 2, N, lo.px + half, lo.py, S - half, S);
        ctx.restore();
        ctx.strokeStyle = col.line; ctx.lineWidth = 1; ctx.strokeRect(lo.px + 0.5, lo.py + 0.5, S - 1, S - 1);
        ctx.strokeStyle = col.ink; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(lo.px + half, lo.py); ctx.lineTo(lo.px + half, lo.py + S); ctx.stroke();
        label(ctx, L.sharp, lo.px, lo.py + S + 14, col.ink, { weight: 650 });
        label(ctx, L.eye, lo.px + half + 6, lo.py + S + 14, col.ink, { weight: 650 });

        /* leader from the halo label to the grey ring just outside one dot in the right half */
        var tx = lo.px + 4, ty = 12;
        label(ctx, L.halo, tx, ty, col.ink, { halo: col.fig, cw: w });
        if (c.r > 0.08 && c.r < 0.47) {
          var best = null;
          for (var uu = 0; uu < 12; uu++) for (var vv = -12; vv < 12; vv++) {
            var cxm = (uu - vv) / (2 * c.s), cym = (uu + vv) / (2 * c.s);
            if (cxm < 0.62 || cxm > 0.92 || cym < 0.12 || cym > 0.5) continue;
            if (!best || cym < best[1]) best = [cxm, cym];
          }
          if (best) {
            var rr = c.r * c.cell + 0.6 * c.d, ex = lo.px + (best[0] - rr * 0.71) * S / WMM, ey = lo.py + (best[1] - rr * 0.71) * S / WMM;
            ctx.strokeStyle = col.ink; ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.moveTo(Math.min(ex - 20, tx + 200), ty + 8); ctx.lineTo(ex, ey); ctx.stroke();
            ctx.fillStyle = col.ink; ctx.beginPath(); ctx.arc(ex, ey, 2.2, 0, 2 * Math.PI); ctx.fill();
          }
        }
        /* scale bar under the patch */
        var sb = 0.1 * S / WMM, yb = lo.py + S + 38;
        ctx.strokeStyle = col.ink; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(lo.px, yb); ctx.lineTo(lo.px + sb, yb); ctx.moveTo(lo.px, yb - 4); ctx.lineTo(lo.px, yb + 4);
        ctx.moveTo(lo.px + sb, yb - 4); ctx.lineTo(lo.px + sb, yb + 4); ctx.stroke();
        label(ctx, L.scale + ', ' + L.mag, lo.px + sb + 8, yb, col.inkSoft);

        /* the two tones at reading distance */
        var a = tone / 100, setC = paperLin.map(function (v, i) { return v * (1 - a * (1 - p.K[i])); });
        var sx, sy, sw, shh;
        if (lo.wide) { sx = S + 32; sy = lo.py + 8; sw = Math.min(190, Math.floor((w - sx - 16) / 2)); shh = sw; }
        else { sx = 0; sy = lo.py + S + 60; sw = Math.floor((w - 16) / 2); shh = 66; }
        [[setC, [L.set + ' ' + G.fmt(tone, 0) + ' %']], [c.mean, [L.printed, L.printed2]]].forEach(function (it, i) {
          var x = sx + i * (sw + 16);
          ctx.fillStyle = rgbLin(it[0]); ctx.fillRect(x, sy, sw, shh);
          ctx.strokeStyle = col.line; ctx.strokeRect(x + 0.5, sy + 0.5, sw - 1, shh - 1);
          it[1].forEach(function (s, j) { label(ctx, s, x, sy + shh + 16 + j * 16, col.ink); });
        });
      }

      function update() {
        var p = P[paper];
        oTvi.textContent = p.tvi;
        oOpt.textContent = G.fmt(opticalPts(p), 0);
        note.hidden = !p.noD;
        if (stage) stage.redraw();
      }
      stage = G.stage(fig.querySelector('.fig-art'), { height: function (w) { return layout(w).h; }, min: 240, max: 520 }, draw);
      G.bind('ink-halftone-tone', function (v) { return G.fmt(v, 0) + ' %'; }, function (v) { tone = v; update(); });
      G.radio('ink-halftone-lpi', function (v) { lpi = parseFloat(v) || 150; update(); });
      G.radio('ink-halftone-paper', function (v) { paper = P[v] ? v : 'gloss'; update(); });
    });

    /* ============================================================ ink-mtf: the paper's modulation transfer */
    G.figure('ink-mtf', function (fig, L) {
      var sel = 'gloss', stage = null;
      var PP = [{ k: 'gloss', d: 0.041 }, { k: 'matte', d: 0.047 }, { k: 'semi', d: 0.051 }, { k: 'uncoated', d: 0.083 }, { k: 'inkjet', d: 0.106, est: true }];
      var F85 = 85 / 25.4, F150 = 150 / 25.4;
      var o150 = document.getElementById('ink-mtf-150'), o85 = document.getElementById('ink-mtf-85'), oCtf = document.getElementById('ink-mtf-ctf');
      function mtf(f, d) { return 1 / Math.sqrt(1 + Math.pow(2 * Math.PI * f * d, 2)); }   /* Ukishima 2009 */

      function draw(svg, w, h) {
        var wide = w >= 560, colW = wide ? 190 : 122, m = { l: 40, r: colW, t: 44, b: 42 };
        var pw = w - m.l - m.r, ph = h - m.t - m.b, i;
        var X = function (f) { return m.l + f / 10 * pw; }, Y = function (v) { return m.t + (1 - v) * ph; };
        [0.25, 0.5, 0.75, 1].forEach(function (v) {
          G.svg('line', { x1: X(0), y1: Y(v), x2: X(10), y2: Y(v), stroke: 'var(--grid)' }, svg);
          G.text(svg, X(0) - 6, Y(v) + 4, G.fmt(v, 2), 'lab-soft', 'end');
        });
        G.svg('line', { x1: X(0), y1: Y(0), x2: X(10), y2: Y(0), stroke: 'var(--line)' }, svg);
        for (i = 0; i <= 10; i += 2) G.text(svg, X(i), Y(0) + 16, String(i), 'lab-soft', 'middle');
        G.text(svg, X(10), Y(0) + 34, L.x, 'lab-soft', 'end');
        G.text(svg, 4, 14, L.y, 'lab-soft');
        [[F85, L.l85], [F150, L.l150]].forEach(function (mk) {
          G.svg('line', { x1: X(mk[0]), y1: Y(1) - 2, x2: X(mk[0]), y2: Y(0), stroke: 'var(--line)', 'stroke-width': 1.5 }, svg);
          slab(svg, X(mk[0]), Y(1) - 8, mk[1], 'lab-soft', 'middle');
        });
        var curve = function (fn) { var pts = []; for (var f = 0; f <= 10.001; f += 0.1) pts.push([X(f), Y(fn(f))]); return G.pathD(pts); };
        PP.forEach(function (p) {
          if (p.k === sel) return;
          G.svg('path', { d: curve(function (f) { return mtf(f, p.d); }), fill: 'none', stroke: p.est ? 'var(--est)' : 'var(--ink-soft)', 'stroke-width': p.est ? 2 : 1.3, 'stroke-dasharray': p.est ? '2 3' : null, opacity: 0.85 }, svg);
        });
        var sp = PP.filter(function (p) { return p.k === sel; })[0] || PP[0];
        var ctf = function (f) { return (1 + mtf(f, sp.d)) / 2; };
        G.svg('path', { d: curve(ctf), fill: 'none', stroke: 'var(--accent)', 'stroke-width': 1.3, opacity: 0.7 }, svg);
        G.svg('path', { d: curve(function (f) { return mtf(f, sp.d); }), fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2.6, 'stroke-dasharray': sp.est ? '2 3' : null }, svg);
        [F85, F150].forEach(function (f) { G.svg('circle', { cx: X(f), cy: Y(mtf(f, sp.d)), r: 4.5, fill: 'var(--fig)', stroke: 'var(--accent)', 'stroke-width': 2 }, svg); });

        /* labels in a column at the right end of the curves, with leaders */
        var items = PP.map(function (p) {
          var lines = wide ? [L[p.k] + ', ' + L.d + ' ' + G.fmt(p.d, 3) + ' ' + L.mm] : [L[p.k], L.d + ' ' + G.fmt(p.d, 3) + ' ' + L.mm];
          if (p.est) lines.push(L.unconf);
          return { k: p.k, y0: Y(mtf(10, p.d)), lines: lines };
        });
        var cp = L.ctf.indexOf(', ');
        items.push({ k: 'ctf', y0: Y(ctf(10)), lines: wide || cp < 0 ? [L.ctf] : [L.ctf.slice(0, cp + 1), L.ctf.slice(cp + 2)] });
        items.sort(function (a, b) { return a.y0 - b.y0; });
        var lh = 15, y = -1e9;
        items.forEach(function (it) { it.y = Math.max(it.y0, y); y = it.y + it.lines.length * lh + 4; });
        var over = y - (h - 6);
        if (over > 0) items.forEach(function (it) { it.y -= over; });
        items.forEach(function (it) {
          var on = it.k === sel, yy = it.y + 4;
          G.svg('line', { x1: X(10) + 2, y1: it.y0, x2: X(10) + 10, y2: it.y, stroke: on || it.k === 'ctf' ? 'var(--accent)' : 'var(--line)', 'stroke-width': 1 }, svg);
          it.lines.forEach(function (s, j) {
            G.text(svg, X(10) + 13, yy + j * lh, s, on ? null : 'lab-soft', 'start', on ? { style: 'fill: var(--accent); font-weight: 650' } : null);
          });
        });

        o150.textContent = G.fmt(mtf(F150, sp.d), 2);
        o85.textContent = G.fmt(mtf(F85, sp.d), 2);
        oCtf.textContent = G.fmt(ctf(F150), 2);
      }
      stage = G.svgStage(fig.querySelector('.fig-art'), { height: function (w) { return w >= 560 ? G.clamp(Math.round(w * 0.4), 280, 360) : 310; }, min: 280, max: 400 }, draw);
      G.radio('ink-mtf-paper', function (v) { sel = v; stage.redraw(); });
    });

    /* ============================================================ ink-newsprint: grey blacks and misregistration */
    G.figure('ink-newsprint', function (fig, L) {
      var today = false, mis = 150, stage = null;
      /* IFRA26 newsprint solids as linear transmittance relative to paper (RENDER_REALISM §3.9). */
      var INK = { C: [0.026, 0.501, 0.852], M: [0.882, 0.175, 0.399], Y: [1, 0.861, 0.124], K: [0.150, 0.140, 0.132] };
      var TODAY_PAPER = '#e2dccd', TODAY_K = [0.035, 0.035, 0.035], COATED_K = [0.024, 0.024, 0.024];

      function layout(w) {
        var H1 = G.clamp(Math.round(w * 0.28), 150, 210), k = G.clamp(w / 22, 14, 30), H2 = Math.round(k * 7.4);
        var table = 12 + H1 + 12 + H2 + 14;
        return { H1: H1, k: k, H2: H2, table: table, h: table + 62 };
      }
      function sheet(ctx, col, x, y, sw, sh, fill, K, title, kLab) {
        var ol = G.outline([[x, y], [x + sw, y], [x + sw, y + sh], [x, y + sh]], { kind: 'straight', pxPerMm: 4 });
        G.drawPiece(ctx, ol, { fill: fill, pxPerMm: 4, mottle: 0.35, mottleSeed: 7 });
        var bs = Math.round(Math.min(sw * 0.42, sh * 0.52)), pl = lin(fill);
        ctx.fillStyle = rgbLin(pl.map(function (v, i) { return v * K[i]; }));
        ctx.fillRect(x + 12, y + 12, bs, bs);
        var right = sw - bs - 36 >= 110, lx = right ? x + 24 + bs : x + 12, ly = right ? y + 22 : y + 12 + bs + 14;
        label(ctx, title, lx, ly, col.onPaper, { weight: 650 });
        label(ctx, kLab, lx, ly + 17, col.onPaper);
      }

      function draw(ctx, w, h, col) {
        var lo = layout(w), sw = Math.floor((w - 48) / 2);
        /* the sheets lie straight on the band */
        sheet(ctx, col, 16, 12, sw, lo.H1, col.pWhite, COATED_K, L.coated, L.coatedK);
        if (today) sheet(ctx, col, 32 + sw, 12, sw, lo.H1, TODAY_PAPER, TODAY_K, L.today, L.todayK);
        else sheet(ctx, col, 32 + sw, 12, sw, lo.H1, col.pNews, INK.K, L.news, L.newsK);

        /* the headline, magnified, printed in four plates that land out of register */
        var hy = 12 + lo.H1 + 12, k = lo.k;
        var ol = G.outline([[16, hy], [w - 16, hy], [w - 16, hy + lo.H2], [16, hy + lo.H2]], { kind: 'straight', pxPerMm: 4 });
        G.drawPiece(ctx, ol, { fill: col.pNews, pxPerMm: 4, mottle: 0.35, mottleSeed: 9 });
        ctx.save();
        G.ctxPath(ctx, ol.pts, true); ctx.clip();
        ctx.font = '800 ' + Math.round(k * 5.6) + 'px Archivo, Figtree, system-ui, sans-serif';
        ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
        var tw = ctx.measureText(L.word).width, tx = Math.round((w - tw) / 2), base = hy + k * 5.2, d = mis / 1000 * k;
        var OFF = { C: [d, 0], M: [-0.5 * d, 0.866 * d], Y: [-0.5 * d, -0.866 * d], K: [0, 0] };
        ctx.globalCompositeOperation = 'multiply';
        ['C', 'M', 'Y', 'K'].forEach(function (pl) {
          var o = OFF[pl];
          ctx.fillStyle = 'rgb(' + INK[pl].map(enc).join(', ') + ')';
          ctx.fillText(L.word, tx + o[0], base + o[1]);
          if (pl === 'M' || pl === 'Y') ctx.fillRect(tx + o[0], base + k * 0.9 + o[1], tw, k * 1.1);
        });
        ctx.restore();
        /* the scale bar sits at the bottom left of the headline strip, clear of the word at every offset */
        ctx.strokeStyle = col.onPaper; ctx.lineWidth = 1.5;
        var sy = hy + lo.H2 - 9;
        ctx.beginPath(); ctx.moveTo(26, sy); ctx.lineTo(26 + k, sy); ctx.moveTo(26, sy - 4); ctx.lineTo(26, sy + 4);
        ctx.moveTo(26 + k, sy - 4); ctx.lineTo(26 + k, sy + 4); ctx.stroke();
        label(ctx, L.scale, 32 + k, sy, col.onPaper);

        /* ruler of expected maximum misregistration */
        var rx = function (um) { return 20 + um / 250 * (w - 40); }, by = lo.table + 32, bi = col.bandInk, bs2 = col.bandInkSoft;
        ctx.fillStyle = G.alpha(col.real, 0.3); ctx.strokeStyle = col.real; ctx.lineWidth = 1.5;
        [[80, 100], [200, 250]].forEach(function (b) {
          ctx.fillRect(rx(b[0]), by - 9, rx(b[1]) - rx(b[0]), 9);
          ctx.strokeRect(rx(b[0]), by - 9, rx(b[1]) - rx(b[0]), 9);
        });
        ctx.beginPath(); ctx.moveTo(rx(150), by - 11); ctx.lineTo(rx(150), by); ctx.stroke();
        label(ctx, L.rc, rx(90), by - 25, bi, { align: 'center' });
        label(ctx, L.rn, rx(150), by - 25, bi, { align: 'center' });
        label(ctx, L.rf, rx(225), by - 25, bi, { align: 'center', cw: w });
        ctx.strokeStyle = bs2; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(rx(0), by + 0.5); ctx.lineTo(rx(250), by + 0.5);
        for (var u = 0; u <= 250; u += 50) { ctx.moveTo(rx(u), by); ctx.lineTo(rx(u), by + 5); }
        ctx.stroke();
        for (var t = 0; t <= 250; t += 50) {
          label(ctx, t === 250 ? t + ' ' + L.um : String(t), rx(t), by + 15, bs2, { align: t === 0 ? 'left' : t === 250 ? 'right' : 'center' });
        }
        ctx.strokeStyle = col.accent; ctx.fillStyle = col.accent; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(rx(mis), by - 12); ctx.lineTo(rx(mis), by + 4); ctx.stroke();
        ctx.beginPath(); ctx.arc(rx(mis), by - 12, 4, 0, 2 * Math.PI); ctx.fill();
      }

      stage = G.stage(fig.querySelector('.fig-art'), { height: function (w) { return layout(w).h; }, min: 300, max: 560 }, draw);
      G.bind('ink-newsprint-today', null, function (v) { today = v; stage.redraw(); });
      G.bind('ink-newsprint-mis', function (v) { return G.fmt(v, 0) + ' µm'; }, function (v) { mis = v; stage.redraw(); });
    });

    /* ============================================================ ink-layers: where ink sits (static) */
    G.figure('ink-layers', function (fig, L) {
      /* Edge shape in µm: a rough profile rescaled below to SD 20 µm (Briggs, Klein & Tse 1999). The shape is a
         drawing choice; only the 20 µm is measured. */
      var edge = G.selfAffine({ n: 1024, dx: 1, H: 0.5, lMin: 12, lMax: 150, rms: 20, seed: 23 });

      function fibreRows(seed, wum, zTop, zMax, topFn) {
        var r = G.rng(seed), out = [];
        for (var layer = 0; layer < 8; layer++) {
          for (var x = -20 + (layer % 2) * 12; x < wum + 20; x += r.range(20, 28)) {
            var z = (topFn ? topFn(x) : zTop) + 4 + layer * 8 + r.range(-1.2, 1.2);
            if (z > zMax + 5) continue;
            out.push({ x: x, z: z, rx: r.range(10.5, 13.5), ry: r.range(3, 4.3) });
          }
        }
        return out;
      }
      function paperBlock(svg, X, Y, wum, z0, z1, fibres, id) {
        var clip = G.svg('clipPath', { id: id }, G.svg('defs', null, svg));
        G.svg('rect', { x: X(0), y: Y(z0), width: X(wum) - X(0), height: Y(z1) - Y(z0) }, clip);
        var g = G.svg('g', { 'clip-path': 'url(#' + id + ')' }, svg);
        G.svg('rect', { x: X(0), y: Y(Math.max(z0, 1)), width: X(wum) - X(0), height: Y(z1) - Y(Math.max(z0, 1)), fill: 'var(--p-white)' }, g);
        G.svg('rect', { x: X(0), y: Y(Math.max(z0, 1)), width: X(wum) - X(0), height: Y(z1) - Y(Math.max(z0, 1)), fill: 'var(--on-paper)', opacity: 0.12 }, g);
        fibres.forEach(function (f) {
          G.svg('ellipse', { cx: X(f.x), cy: Y(f.z), rx: f.rx * (X(1) - X(0)), ry: f.ry * (X(1) - X(0)), fill: 'var(--p-white)', stroke: 'var(--on-paper)', 'stroke-opacity': 0.3, 'stroke-width': 0.8 }, g);
        });
        return g;
      }

      /* The magnified views sit on a fixed light field, like a microscope slide, so black ink reads in both themes. */
      var AIR = '#e8e5de';
      function field(svg, x, y, w, h) { G.svg('rect', { x: x, y: y, width: w, height: h, rx: 3, fill: AIR }, svg); }
      function plab(svg, x, y, str, anchor, cls) {
        return G.text(svg, x, y, str, cls || 'lab-paper', anchor, { 'paint-order': 'stroke', stroke: AIR, 'stroke-width': 3.5, 'stroke-linejoin': 'round' });
      }

      function draw(svg, w, h) {
        var two = w >= 760, colW = two ? Math.floor((w - 32) / 2) : w, k = G.clamp(colW / 240, 1.4, 2.0), wum = colW / k;
        var ray = G.mix(G.color(fig, '--lamp'), 'rgb(31, 26, 22)', 0.3), onP = 'var(--on-paper)';

        /* 1. offset ink on a coating skin */
        var y0 = 0, s1 = y0 + 46, X1 = function (x) { return x * k; }, Y1 = function (z) { return s1 + z * k; };
        G.text(svg, 0, y0 + 13, L.t1, 'lab-big');
        field(svg, 0, y0 + 20, colW, Y1(46) - y0 - 20);
        var coat = function (x) { return 15.5 + 8.5 * G.clamp(G.fbm1(x / 45, 3, 3, 0.6) / 0.55, -1, 1); };
        paperBlock(svg, X1, Y1, wum, 0, 46, fibreRows(31, wum, 0, 46, coat), 'ink-layers-c1');
        var top = [], bot = [];
        for (var x = 0; x <= wum + 0.01; x += 2) { top.push([X1(x), Y1(0.25 * Math.sin(x / 9))]); bot.push([X1(x), Y1(coat(x))]); }
        G.svg('path', { d: G.pathD(top.concat(bot.reverse()), true), fill: 'var(--p-glue)', stroke: 'var(--on-paper)', 'stroke-opacity': 0.4, 'stroke-width': 1 }, svg);
        var i0 = wum * 0.42, i1 = wum * 0.97;
        G.svg('rect', { x: X1(i0), y: Y1(-0.6), width: X1(i1) - X1(i0), height: Math.max(1.6, k), fill: 'var(--p-ink)' }, svg);
        var cxm = wum * 0.16;
        G.svg('line', { x1: X1(cxm), y1: Y1(0), x2: X1(cxm), y2: Y1(coat(cxm)), stroke: 'var(--accent)', 'stroke-width': 1.5 }, svg);
        G.svg('line', { x1: X1(cxm) - 4, y1: Y1(coat(cxm)), x2: X1(cxm) + 4, y2: Y1(coat(cxm)), stroke: 'var(--accent)', 'stroke-width': 1.5 }, svg);
        plab(svg, 6, s1 - 11, L.coat, 'start');
        G.svg('line', { x1: X1(cxm) - 14, y1: s1 - 7, x2: X1(cxm) - 1, y2: Y1(2), stroke: onP, 'stroke-width': 1 }, svg);
        plab(svg, colW - 6, s1 - 11, L.ink, 'end');
        G.svg('line', { x1: colW - 40, y1: s1 - 7, x2: X1(wum * 0.8), y2: Y1(-0.8), stroke: onP, 'stroke-width': 1 }, svg);
        G.text(svg, 6, Y1(41), L.fibre, 'lab-paper', 'start', { 'paint-order': 'stroke', stroke: 'var(--p-white)', 'stroke-width': 3 });
        /* scale bar, on the title row */
        G.svg('path', { d: 'M' + (colW - 20 * k) + ' ' + (y0 + 5) + 'v8M' + (colW - 20 * k) + ' ' + (y0 + 9) + 'h' + 20 * k + 'M' + colW + ' ' + (y0 + 5) + 'v8', stroke: 'var(--ink)', 'stroke-width': 1.5, fill: 'none' }, svg);
        G.text(svg, colW - 20 * k - 6, y0 + 13, L.scale, 'lab-soft', 'end');
        var end1 = Y1(46);

        /* 2. toner standing on paper, with a glint */
        var y2 = end1 + 26, s2 = y2 + 74, Y2 = function (z) { return s2 + z * k; };
        G.text(svg, 0, y2 + 13, L.t2, 'lab-big');
        field(svg, 0, y2 + 20, colW, Y2(32) - y2 - 20);
        paperBlock(svg, X1, Y2, wum, -3, 32, fibreRows(57, wum, -1.5, 32), 'ink-layers-c2');
        var t0 = wum * 0.36, t1 = wum * 0.86, tt = [], tb = [];
        for (x = t0; x <= t1 + 0.01; x += 2) { tt.push([X1(x), Y2(-4.3 + 0.3 * Math.sin(x / 13))]); tb.push([X1(x), Y2(1.2)]); }
        G.svg('path', { d: G.pathD(tt.concat(tb.reverse()), true), fill: 'var(--p-black)' }, svg);
        G.svg('path', { d: G.pathD(tt.slice(3, Math.round(tt.length * 0.5))), fill: 'none', stroke: 'rgba(255, 255, 255, 0.7)', 'stroke-width': 1.5, 'stroke-linecap': 'round' }, svg);
        var lmx = X1(wum * 0.09), lmy = y2 + 44, px = X1(wum * 0.47), py = Y2(-4.4), rxe = 2 * px - lmx;
        G.svg('circle', { cx: lmx, cy: lmy, r: 10, fill: 'var(--lamp)', opacity: 0.45 }, svg);
        G.svg('circle', { cx: lmx, cy: lmy, r: 6, fill: 'var(--lamp)', stroke: 'var(--p-black)', 'stroke-width': 0.8 }, svg);
        plab(svg, lmx, lmy - 15, L.lamp, 'middle');
        G.arrow(svg, lmx + 6, lmy + 3, px, py, { stroke: ray, 'stroke-width': 1.6 });
        G.arrow(svg, px, py, rxe, lmy, { stroke: ray, 'stroke-width': 2.2 });
        plab(svg, rxe > colW - 60 ? colW - 6 : rxe, lmy - 15, L.gloss, rxe > colW - 60 ? 'end' : 'middle');
        G.text(svg, X1(t1), Y2(9), L.toner, 'lab-paper', 'end', { 'paint-order': 'stroke', stroke: 'var(--p-white)', 'stroke-width': 3.5, 'stroke-linejoin': 'round' });
        var end2 = Y2(32);

        /* 3. inkjet edge from above */
        var pad = 8, cx0 = two ? colW + 32 : 0, y3 = two ? 0 : end2 + 26, f3 = y3 + 20, s3 = f3 + pad;
        var hum = two ? (end2 - 30 - 2 * pad - f3) / k : 130;
        field(svg, cx0, f3, colW, hum * k + 2 * pad);
        wum = (colW - 2 * pad) / k;
        var X3 = function (x) { return cx0 + pad + x * k; }, mid = s3 + hum * k / 2, n3 = Math.floor(wum);
        G.text(svg, cx0, y3 + 13, L.t3, 'lab-big');
        var clip = G.svg('clipPath', { id: 'ink-layers-c3' }, G.svg('defs', null, svg));
        G.svg('rect', { x: X3(0), y: s3, width: wum * k, height: hum * k }, clip);
        var g3 = G.svg('g', { 'clip-path': 'url(#ink-layers-c3)' }, svg);
        G.svg('rect', { x: X3(0), y: s3, width: wum * k, height: hum * k, fill: 'var(--p-white)' }, g3);
        var fr = G.rng(5);
        for (var f = 0; f < 18; f++) {
          var fy = s3 + fr.range(0, hum * k), fx = X3(fr.range(-60, wum));
          G.svg('path', { d: 'M' + fx + ' ' + fy + 'q' + 30 * k + ' ' + fr.range(-8, 8) * k + ' ' + fr.range(70, 140) * k + ' ' + fr.range(-6, 6) * k, fill: 'none', stroke: 'var(--on-paper)', 'stroke-opacity': 0.07, 'stroke-width': 22 * k, 'stroke-linecap': 'round' }, g3);
        }
        /* the edge: residual from a straight line with SD 20 µm over the visible length */
        var sx = 0, sy = 0, sxx = 0, sxy = 0, i, e = [];
        for (i = 0; i <= n3; i++) { var v = edge[i]; sx += i; sy += v; sxx += i * i; sxy += i * v; }
        var bb = ((n3 + 1) * sxy - sx * sy) / ((n3 + 1) * sxx - sx * sx), aa = (sy - bb * sx) / (n3 + 1), ss = 0;
        for (i = 0; i <= n3; i++) { e.push(edge[i] - aa - bb * i); ss += e[i] * e[i]; }
        var sc = 20 / (Math.sqrt(ss / (n3 + 1)) || 1), ed = [[X3(-2), s3 - 2]];
        for (i = 0; i <= n3; i++) ed.push([X3(i), mid + G.clamp(e[i] * sc, -hum / 2 + 2, hum / 2 - 2) * k]);
        ed.push([X3(wum + 2), mid + G.clamp(e[n3] * sc, -hum / 2 + 2, hum / 2 - 2) * k], [X3(wum + 2), s3 - 2]);
        G.svg('path', { d: G.pathD(ed, true), fill: 'var(--p-ink)' }, g3);
        G.svg('line', { x1: X3(0), y1: mid, x2: X3(wum), y2: mid, stroke: 'var(--accent)', 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }, svg);
        var bx = X3(wum) - 12;
        G.svg('path', { d: 'M' + (bx - 4) + ' ' + mid + 'h8M' + bx + ' ' + mid + 'V' + (mid + 20 * k) + 'M' + (bx - 4) + ' ' + (mid + 20 * k) + 'h8', stroke: 'var(--accent)', 'stroke-width': 2, fill: 'none' }, svg);
        slab(svg, cx0 + colW, s3 + hum * k + pad + 16, L.rag, null, 'end');
      }

      function height(w) {
        var two = w >= 760, colW = two ? Math.floor((w - 32) / 2) : w, k = G.clamp(colW / 240, 1.4, 2.0);
        var end2 = 46 + 46 * k + 26 + 74 + 32 * k;
        return two ? Math.round(end2 + 8) : Math.round(end2 + 26 + 20 + 16 + 130 * k + 26);
      }
      G.svgStage(fig.querySelector('.fig-art'), { height: height, min: 300, max: 760 }, draw);
    });
  });
})();
