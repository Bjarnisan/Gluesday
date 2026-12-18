/* ch-torn.js: Torn edges. Three bands fixed in millimetres (PAPER_MECHANICS §1.1, §1.2, §3).
   Local helper paperEdge(): the shared torn generator with its process-zone band set to sit on one power law
   (pzRms 0.04), roughness continued below 0.5 mm (Mallick 2007 measured H 0.64-0.70 down to 0.16 mm) and the
   self-affine law continued past 60 mm. Measured on this profile: zeta(0.1-1 mm) about 0.71, zeta(1-10) about 0.66,
   zeta(3-30) about 0.66, zeta(10-100) about 0.66. Amplitudes are drawing choices and are never printed. */
(function () {
  'use strict';
  if (!window.G) return;

  function longRms(hi) { return hi > 60 ? 0.036 * Math.sqrt(Math.pow(hi, 1.28) - Math.pow(50, 1.28)) : 0; }
  function paperEdge(len, dx, seed, paperKey, lipMm) {
    var p = G.edgeProfile('torn', { len: len, dx: dx, seed: seed, paper: paperKey, pzRms: 0.04, lipMm: lipMm });
    var n = p.n, Lp = n * dx, hi = Math.min(Lp, 400), y = new Float64Array(n), i;
    var fine = 2 * dx <= 0.3 ? G.selfAffine({ n: n, dx: dx, H: 0.64, lMin: Math.max(0.04, 2 * dx), lMax: 0.6, rms: 0.025, seed: G.hash(seed, 'fine') }) : null;
    var big = hi > 60 ? G.selfAffine({ n: n, dx: dx, H: 0.64, lMin: 50, lMax: hi, rms: longRms(hi), seed: G.hash(seed, 'long') }) : null;
    for (i = 0; i < n; i++) y[i] = p.y[i] + (fine ? fine[i] : 0) + (big ? big[i] : 0);
    return { y: y, lip: p.lip, n: n, dx: dx, len: Lp };
  }
  function at(arr, dx, s) { var x = s / dx, i = Math.floor(x), f = x - i, n = arr.length; i = ((i % n) + n) % n; return arr[i] * (1 - f) + arr[(i + 1) % n] * f; }
  function desk(col) { return G.mix(col.pGreen, col.pBlack, 0.32); }
  function deskFill(ctx, w, h, col) {
    ctx.fillStyle = desk(col); ctx.fillRect(0, 0, w, h);
    ctx.save(); ctx.globalAlpha = 0.5; ctx.fillStyle = G.mottlePattern(ctx, 9); ctx.fillRect(0, 0, w, h); ctx.restore();
  }
  function textW(ctx, s, size, weight) {
    ctx.save(); ctx.font = (weight || 400) + ' ' + (size || 12) + 'px Figtree, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    var v = ctx.measureText(s).width; ctx.restore(); return v;
  }
  function niceLen(target) {
    var c = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50], best = c[0];
    c.forEach(function (v) { if (v <= target) best = v; });
    return best;
  }

  /* One long torn edge of printer paper, shared by the zoom and the log-log chart. */
  var shared = null;
  function sharedEdge() {
    if (!shared) {
      var e = paperEdge(200, 0.02, 5, 'printer');
      var r = G.rng(G.hash(5, 'zoomfibres')), fib = [], count = Math.round(200 * 5);
      /* thin, varied fibres: most stick out, about a third lie along the edge */
      for (var i = 0; i < count; i++) {
        var lying = r() < 0.32, side = r() < 0.5 ? -1 : 1;
        fib.push({ s: r() * 200, len: 0.86 * r.range(0.5, 0.9), ang: lying ? side * r.range(1.15, 1.45) : r.range(-0.9, 0.9), curl: r.range(-0.3, 0.3), wj: r.range(0.5, 1), aj: r.range(0.4, 1) });
      }
      fib.sort(function (a, b) { return a.s - b.s; });
      shared = { e: e, fib: fib, ref3: G.windowWidth(e.y, 3 / e.dx) };
    }
    return shared;
  }

  G.chapter('torn', function (section, G) {

    /* ------------------------------------------------------------ zoom into one edge */
    G.figure('torn-zoom', function (fig, L) {
      var winMm = 5;
      var outW = document.getElementById('torn-zoom-w'), outX = document.getElementById('torn-zoom-x');
      var S = sharedEdge(), E = S.e;

      /* A log ruler from 0.05 to 100 mm, just under the edge: the three bands and the current window on one scale. */
      function ruler(ctx, w, y, col) {
        var x0 = 14, x1 = w - 14, lo = Math.log10(0.05), hi = 2, ink = col.onPaper;
        function X(mm) { return x0 + (Math.log10(mm) - lo) / (hi - lo) * (x1 - x0); }
        var zones = [[0.05, 0.5, L.fringe, 0.22], [0.5, 3, L.pz, 0.42], [3, 100, L.wander, 0.62]], rowEnd = -1e9;
        zones.forEach(function (z) {
          ctx.fillStyle = G.alpha(ink, z[3]); ctx.fillRect(X(z[0]), y - 3, X(z[1]) - X(z[0]) - 1, 6);
          var tw = textW(ctx, z[2], 12, 600), cx = G.clamp((X(z[0]) + X(z[1])) / 2, x0 + tw / 2, x1 - tw / 2), up = cx - tw / 2 < rowEnd + 6 ? 14 : 0;
          G.ctxText(ctx, z[2], cx, y - 12 - up, ink, 'center', 12, 600);
          if (!up) rowEnd = cx + tw / 2;
        });
        var wx = X(winMm), wl = L.win + ', ' + G.fmt(winMm, winMm < 10 ? 1 : 0) + ' ' + L.mm, wtw = textW(ctx, wl, 12, 650);
        [0.1, 1, 10, 100].forEach(function (v) {
          var x = X(v);
          ctx.fillStyle = ink; ctx.fillRect(Math.round(x) - 0.5, y + 3, 1, 4);
          var str = String(v) + (v === 100 ? ' ' + L.mm : ''), tw = textW(ctx, str, 12);
          if (Math.abs(x - wx) > (tw + wtw) / 2 + 6) G.ctxText(ctx, str, G.clamp(x, x0 + tw / 2, x1 - tw / 2), y + 15, ink, 'center', 12);
        });
        ctx.save(); ctx.fillStyle = col.accent; ctx.beginPath(); ctx.moveTo(wx, y + 4); ctx.lineTo(wx - 5, y - 6); ctx.lineTo(wx + 5, y - 6); ctx.closePath(); ctx.fill(); ctx.restore();
        G.ctxText(ctx, wl, G.clamp(wx, x0 + wtw / 2, x1 - wtw / 2), y + 15, col.accent, 'center', 12, 650);
      }

      function draw(ctx, w, h, col) {
        var Wmm = winMm, k = w / Wmm, c0 = 100 - Wmm / 2, dx = E.dx;
        var i0 = Math.floor(c0 / dx), i1 = Math.ceil((c0 + Wmm) / dx), i;
        /* remove the window's own straight-line trend, as a microscope following the edge would */
        var sx = 0, sy = 0, sxx = 0, sxy = 0, cnt = 0;
        for (i = i0; i <= i1; i++) { var xv = i * dx, yv = E.y[i]; sx += xv; sy += yv; sxx += xv * xv; sxy += xv * yv; cnt++; }
        var slope = (cnt * sxy - sx * sy) / (cnt * sxx - sx * sx || 1), icpt = (sy - slope * sx) / cnt;
        function yAt(s) { return at(E.y, dx, s) - (icpt + slope * s); }
        var baseY = h * 0.4;
        deskFill(ctx, w, h, col);
        /* the paper */
        var step = Math.max(1, Math.floor((i1 - i0) / (w / 1.2)));
        ctx.beginPath(); ctx.moveTo(-4, h + 4); ctx.lineTo(-4, baseY - yAt(c0) * k);
        for (i = i0; i <= i1 + step; i += step) { var s = i * dx; ctx.lineTo((s - c0) * k, baseY - yAt(s) * k); }
        ctx.lineTo(w + 4, h + 4); ctx.closePath();
        ctx.fillStyle = col.pWhite; ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)'; ctx.lineWidth = 0.8; ctx.stroke();
        /* fibres sticking out: 0.5-0.9 x 0.86 mm (TMP). Thin (0.5-1.2 px) and varied in width and opacity; they fade
           in wide windows, where they are far below a pixel. */
        var fw = G.clamp(0.012 * k, 0.5, 1.2), fa = G.clamp(0.03 * k, 0.15, 0.85);
        ctx.save(); ctx.lineCap = 'round';
        var lowest = baseY;
        for (i = i0; i <= i1; i += step) lowest = Math.max(lowest, baseY - yAt(i * dx) * k);
        S.fib.forEach(function (f) {
          if (f.s < c0 - 1 || f.s > c0 + Wmm + 1) return;
          var bx = (f.s - c0) * k, by = baseY - yAt(f.s) * k + 0.1 * k;
          var dxn = Math.sin(f.ang), dyn = -Math.cos(f.ang), Lp = f.len * k;
          var ex = bx + dxn * Lp, ey = by + dyn * Lp, cx = bx + dxn * Lp * 0.5 - dyn * f.curl * Lp, cy = by + dyn * Lp * 0.5 + dxn * f.curl * Lp;
          ctx.strokeStyle = G.alpha(col.pCore, fa * f.aj); ctx.lineWidth = fw * f.wj;
          ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(cx, cy, ex, ey); ctx.stroke();
        });
        ctx.restore();
        /* the three bands and this window on a log ruler right under the edge */
        var ink = col.onPaper, ry = G.clamp(lowest + 40, baseY + 40, h - 58);
        ruler(ctx, w, ry, col);
        /* scale bar and paper name, at the foot of the paper */
        var len = niceLen(Wmm / 5), lp = len * k, xr = w - 14, yb = h - 16;
        ctx.save(); ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.beginPath();
        ctx.moveTo(xr - lp, yb); ctx.lineTo(xr, yb); ctx.moveTo(xr - lp, yb - 5); ctx.lineTo(xr - lp, yb + 5); ctx.moveTo(xr, yb - 5); ctx.lineTo(xr, yb + 5); ctx.stroke(); ctx.restore();
        G.ctxText(ctx, G.fmt(len, len < 1 ? 1 : 0) + ' ' + L.mm, xr - lp - 8, yb, ink, 'right', 12, 600);
        G.ctxText(ctx, L.paper, 14, yb, ink, 'left', 12, 600);
      }

      var outLaw = document.getElementById('torn-zoom-law');
      var stage = G.stage(fig.querySelector('.fig-art'), { aspect: 0.34, min: 230, max: 300 }, draw);
      G.bind('torn-zoom-win', function (v) { var m = Math.pow(10, v); return G.fmt(m, m < 10 ? 1 : 0) + ' mm'; }, function (v) {
        winMm = Math.pow(10, v);
        outW.textContent = G.fmt(winMm, winMm < 10 ? 1 : 0);
        outX.textContent = G.fmt(G.windowWidth(E.y, winMm / E.dx) / S.ref3, 2);
        if (outLaw) outLaw.textContent = G.fmt(Math.pow(winMm / 3, 0.64), 2);
        stage.redraw();
      });
    });

    /* ------------------------------------------------------------ the scaling law */
    G.figure('torn-loglog', function (fig, L) {
      var showToday = true, skill = '1', jumps = false;
      var TODAY = { '0': [0.77, 0.61], '05': [0.68, 0.64], '1': [0.44, 0.57] }, NAME = { '0': G.skillLabel(G.researchToLadder(0)), '05': G.skillLabel(G.researchToLadder(0.5)), '1': G.skillLabel(G.researchToLadder(1)) };
      /* measured on the research index the cut code receives (PAPER_MECHANICS §3.2: 0, 0.5, 1), named on the ladder */
      var S = sharedEdge(), E = S.e, pts = [];
      for (var e = -1; e <= 2.0001; e += 0.125) pts.push([e, Math.log10(G.windowWidth(E.y, Math.pow(10, e) / E.dx) / S.ref3)]);
      var out = { s: document.getElementById('torn-loglog-s'), f: document.getElementById('torn-loglog-fine'), m: document.getElementById('torn-loglog-mid') };
      var todayEl = document.getElementById('torn-loglog-today');
      function mainH(w) { return Math.round(w < 520 ? 330 : G.clamp(w * 0.56, 300, 400)); }

      function draw(svg, w, h) {
        var narrow = w < 700, stag = w < 520;
        var H0 = mainH(w), m = { l: 46, r: 14, t: stag ? 92 : 62, b: 40 }, yLo = Math.log10(0.05), yHi = Math.log10(14);
        function X(lg) { return m.l + (lg + 1) / 3 * (w - m.l - m.r); }
        function Y(lg) { return H0 - m.b - (lg - yLo) / (yHi - yLo) * (H0 - m.t - m.b); }
        var lg05 = Math.log10(0.5), lg3 = Math.log10(3);
        /* zones */
        G.svg('rect', { x: X(lg05), y: m.t - 30, width: X(lg3) - X(lg05), height: H0 - m.b - m.t + 30, fill: 'var(--grid)' }, svg);
        [lg05, lg3].forEach(function (v) { G.svg('line', { x1: X(v), y1: m.t - 30, x2: X(v), y2: H0 - m.b, stroke: 'var(--line)', 'stroke-dasharray': '3 3' }, svg); });
        var zc = [[(-1 + lg05) / 2, L.z1, L.z1r], [(lg05 + lg3) / 2, L.z2, L.z2r], [(lg3 + 2) / 2, L.z3, L.z3r]];
        zc.forEach(function (z, i) {
          /* on narrow screens the fringe label starts at the axis, and on phones it sits one row higher */
          var left = narrow && i === 0, zx = left ? X(-1) + 3 : X(z[0]), anc = left ? 'start' : 'middle', up = stag && i === 0 ? 30 : 0;
          G.text(svg, zx, m.t - 18 - up, z[1], 'lab-big', anc); G.text(svg, zx, m.t - 4 - up, z[2], 'lab-soft', anc);
        });
        G.text(svg, 4, 14, L.y, 'lab-soft', 'start');
        /* axes */
        G.svg('line', { x1: m.l, y1: H0 - m.b, x2: w - m.r, y2: H0 - m.b, stroke: 'var(--line)' }, svg);
        G.svg('line', { x1: m.l, y1: m.t - 30, x2: m.l, y2: H0 - m.b, stroke: 'var(--line)' }, svg);
        [0.1, 0.3, 1, 3, 10, 30, 100].forEach(function (v) {
          var x = X(Math.log10(v));
          G.svg('line', { x1: x, y1: H0 - m.b, x2: x, y2: H0 - m.b + 4, stroke: 'var(--line)' }, svg);
          G.text(svg, x, H0 - m.b + 16, String(v), 'lab-soft', 'middle');
        });
        G.text(svg, w - m.r, H0 - 6, L.x, 'lab-soft', 'end');
        [0.1, 0.3, 1, 3, 10].forEach(function (v) {
          var y = Y(Math.log10(v));
          G.svg('line', { x1: m.l - 4, y1: y, x2: m.l, y2: y, stroke: 'var(--line)' }, svg);
          G.svg('line', { x1: m.l, y1: y, x2: w - m.r, y2: y, stroke: 'var(--grid)' }, svg);
          G.text(svg, m.l - 7, y + 4, String(v), 'lab-soft', 'end');
        });
        /* real paper: one line of slope 0.64 through the 3 mm point */
        function realY(lg) { return 0.64 * (lg - lg3); }
        G.svg('line', { x1: X(-1), y1: Y(realY(-1)), x2: X(2), y2: Y(realY(2)), stroke: 'var(--real)', 'stroke-width': 2 }, svg);
        /* its label below the line's right end: the line rises to the right, so clear it at the label's left end */
        var rTw = 150, rxL = X(2) - rTw, rlg = (rxL - m.l) / (w - m.l - m.r) * 3 - 1;
        /* narrow screens: above the line, left of its end, so the right end stays free for Gluesday today's label */
        if (narrow) G.text(svg, X(1.1), Y(realY(1.1)) - 12, L.real, 'lab-big halo', 'end', { style: 'fill: var(--real)' });
        else G.text(svg, X(2), Y(realY(rlg)) + 20, L.real, 'lab-big halo', 'end', { style: 'fill: var(--real)' });
        /* the drawn edge, measured */
        G.svg('path', { d: G.pathD(pts.map(function (p) { return [X(p[0]), Y(p[1])]; })), fill: 'none', stroke: 'var(--ink)', 'stroke-width': 1, opacity: 0.6 }, svg);
        pts.forEach(function (p) { G.svg('circle', { cx: X(p[0]), cy: Y(p[1]), r: 2.6, fill: 'var(--ink)' }, svg); });
        var dl = Math.log10(0.35);
        G.text(svg, X(dl) + 6, Y(realY(dl)) + 26, L.drawn, 'halo', 'start');
        /* Gluesday today: measured slopes, drawn from the real line at 1 mm (only the slopes are measured) */
        if (showToday) {
          var z = TODAY[skill], y1 = realY(0);
          var a = [X(-1), Y(y1 - z[0])], b = [X(0), Y(y1)], c = [X(1), Y(y1 + z[1])];
          G.svg('path', { d: G.pathD([a, b, c]), fill: 'none', stroke: 'var(--today)', 'stroke-width': 2, 'stroke-dasharray': '6 4' }, svg);
          /* below the segment the value moves left along it, clear of the drawn edge's label at 0.35 mm */
          var above = z[0] < 0.64, fx = above ? -0.5 : -0.72;
          G.text(svg, X(fx), Y(y1 + z[0] * fx) + (above ? -10 : 18), G.fmt(z[0], 2), 'lab-big halo', 'middle', { style: 'fill: var(--today)' });
          G.text(svg, X(0.5), Y(y1 + z[1] / 2) + 18, G.fmt(z[1], 2), 'lab-big halo', 'middle', { style: 'fill: var(--today)' });
          /* named at the segment's end at every width (on narrow screens the real line's label moves above the line) */
          G.text(svg, Math.min(c[0] + 6, w - m.r - 100), c[1] + 16, L.today, 'lab-big halo', 'start', { style: 'fill: var(--today)' });
        }
        /* big jumps: zeta_n = 0.64 n - 0.026 n^2 below 2-3 mm, against 0.64 n above (Bouchbinder 2006) */
        if (jumps) {
          var top = H0 + 26, bot = h - 34, l = m.l, r = Math.min(w - m.r, l + 440);
          function jx(n) { return l + (n - 1) / 5 * (r - l - 8); }
          function jy(v) { return bot - v / 4 * (bot - top - 10); }
          G.text(svg, l - 36, top - 8, L.jt, 'lab-big', 'start');
          G.svg('line', { x1: l, y1: bot, x2: r, y2: bot, stroke: 'var(--line)' }, svg);
          G.svg('line', { x1: l, y1: top, x2: l, y2: bot, stroke: 'var(--line)' }, svg);
          [1, 2, 3, 4, 5, 6].forEach(function (n) { G.text(svg, jx(n), bot + 15, String(n), 'lab-soft', 'middle'); });
          [0, 1, 2, 3, 4].forEach(function (v) { G.text(svg, l - 7, jy(v) + 4, String(v), 'lab-soft', 'end'); G.svg('line', { x1: l, y1: jy(v), x2: r, y2: jy(v), stroke: 'var(--grid)' }, svg); });
          G.text(svg, r, bot + 30, L.jx, 'lab-soft', 'end');
          var plain = [], bent = [];
          for (var n = 1; n <= 6.001; n += 0.25) { plain.push([jx(n), jy(0.64 * n)]); bent.push([jx(n), jy(0.64 * n - 0.026 * n * n)]); }
          G.svg('path', { d: G.pathD(plain), fill: 'none', stroke: 'var(--ink-soft)', 'stroke-width': 1.5 }, svg);
          G.svg('path', { d: G.pathD(bent), fill: 'none', stroke: 'var(--real)', 'stroke-width': 2 }, svg);
          G.svg('circle', { cx: jx(4), cy: jy(2.56), r: 3.5, fill: 'var(--ink-soft)' }, svg);
          G.svg('circle', { cx: jx(4), cy: jy(2.14), r: 3.5, fill: 'var(--real)' }, svg);
          G.text(svg, jx(4) - 8, jy(2.56) - 6, G.fmt(2.56, 2), 'lab-big', 'end');
          G.text(svg, jx(4) + 8, jy(2.14) + 16, G.fmt(2.14, 2), 'lab-big', 'start', { style: 'fill: var(--real)' });
          G.text(svg, jx(1) + 8, jy(3.5), L.jplain, 'lab-soft', 'start');
          G.text(svg, jx(6), bot - 12, L.jbent, '', 'end', { style: 'fill: var(--real)' });
        }
      }

      var stage = G.svgStage(fig.querySelector('.fig-art'), { height: function (w) { return mainH(w) + (jumps ? 230 : 0); }, min: 270, max: 640 }, draw);
      function readout() { out.s.textContent = NAME[skill]; out.f.textContent = G.fmt(TODAY[skill][0], 2); out.m.textContent = G.fmt(TODAY[skill][1], 2); }
      G.bind('torn-loglog-today', null, function (v) { showToday = v; stage.redraw(); });
      G.radio('torn-loglog-skill', function (v) {
        skill = v; readout();
        if (!showToday && todayEl) { todayEl.checked = true; showToday = true; }
        stage.redraw();
      });
      G.bind('torn-loglog-jumps', null, function (v) { jumps = v; stage.redraw(); });
    });

    /* ------------------------------------------------------------ the white lip */
    G.figure('torn-lip', function (fig, L) {
      var paperSel = 'printer', over = false;
      /* lip widths are drawing choices (not measured; photos show 0-4 mm), kept inside the photos' range */
      var SPEC = {
        printer: { lip: 1.0, fibre: 0.86, base: 'printer', fibTxt: [0.43, 0.77] },
        kraft: { lip: 1.8, fibre: 1.69, base: 'kraft', fibTxt: [0.70, 1.78] },
        red: { lip: 1.8, fibre: 1.69, base: 'kraft', fibTxt: [0.70, 1.78] }
      };
      var profiles = {};
      var outFib = document.getElementById('torn-lip-fib');
      function prof(key) {
        if (!profiles[key]) {
          var sp = SPEC[key];
          profiles[key] = { e: paperEdge(120, 0.05, 21, sp.base, sp.lip), fib: G.edgeFibres(120, sp.fibre, G.hash(21, key), 3) };
        }
        return profiles[key];
      }
      function colours(col) {
        /* printer paper is white stock printed red on its front, so the bare white core reads as the paper's inside */
        var front = paperSel === 'printer' ? G.mix(col.pRed, col.pWhite, 0.12) : paperSel === 'kraft' ? col.pKraft : col.pRed;
        var back = paperSel === 'printer' ? col.pWhite : front;
        var core = paperSel === 'printer' ? col.pCore : G.mix(front, col.pCore, 0.6);
        return { front: front, back: back, core: core };
      }
      function draw(ctx, w, h, col) {
        var P = prof(paperSel), E = P.e, k = w / 80, s0 = 20, baseY = h * 0.46, dx = E.dx, i;
        var cl = colours(col), fill = over ? cl.back : cl.front;
        deskFill(ctx, w, h, col);
        function sx(s) { var x = (s - s0) * k; return over ? w - x : x; }
        var steps = Math.ceil(84 / 0.1), pts = [], lip = [], normals = [], tornF = [], raw = [];
        for (i = 0; i <= steps; i++) {
          var s = s0 - 2 + i * 0.1;
          raw.push([sx(s), baseY - at(E.y, dx, s) * k, at(E.lip, dx, s) * k, s]);
        }
        for (i = 0; i < raw.length; i++) {
          var p0 = raw[Math.max(0, i - 3)], p1 = raw[Math.min(raw.length - 1, i + 3)];
          var tx = p1[0] - p0[0], ty = p1[1] - p0[1], ln = Math.hypot(tx, ty) || 1;
          var nx = ty / ln, ny = -tx / ln;
          if (ny > 0) { nx = -nx; ny = -ny; }                 // outward = up, into the gap
          pts.push([raw[i][0], raw[i][1]]); lip.push(over ? 0 : raw[i][2]); normals.push([nx, ny]); tornF.push(true);
        }
        var xa = over ? w + 20 : -20, xb = over ? -20 : w + 20;
        pts.push([xb, h + 20]); lip.push(0); normals.push([0, 1]); tornF.push(false);
        pts.push([xa, h + 20]); lip.push(0); normals.push([over ? 1 : -1, 0]); tornF.push(false);
        tornF[raw.length - 1] = false;
        var fib = [];
        P.fib.forEach(function (f) {
          var s = f.s;
          if (s < s0 + 1 || s > s0 + 79) return;
          var j = Math.round((s - (s0 - 2)) / 0.1), b = pts[j], nn = normals[j];
          var ca = Math.cos(f.ang), sa = Math.sin(f.ang), ddx = nn[0] * ca - nn[1] * sa, ddy = nn[1] * ca + nn[0] * sa;
          fib.push({ x: b[0] - nn[0] * 0.15 * k, y: b[1] - nn[1] * 0.15 * k, x2: b[0] + ddx * f.len * k, y2: b[1] + ddy * f.len * k, s: s });
        });
        var piece = { pts: pts, lip: lip, normals: normals, torn: tornF, fibres: fib };
        G.drawPiece(ctx, piece, { fill: fill, pxPerMm: k, lift: 0.1, core: cl.core, fibreColor: cl.core });
        /* labels on the desk, with leader lines to the edge */
        var light = col.pCore, lo = Math.floor(raw.length * 0.18), hi = Math.floor(raw.length * 0.82);
        var best = lo, bv = -1;
        for (i = lo; i < hi; i++) if (raw[i][2] > bv) { bv = raw[i][2]; best = i; }
        /* the notch: no lip, and cut deepest into the paper compared with the edge 5 mm either side */
        var notch = -1, nd = -1e9, hw = 50;
        for (i = lo; i < hi; i++) {
          if (Math.abs(raw[i][0] - raw[best][0]) < w * 0.22) continue;
          var bare = true;
          for (var j1 = Math.max(0, i - 5); j1 <= Math.min(raw.length - 1, i + 5); j1++) if (raw[j1][2] > 0.05 * k) { bare = false; break; }
          if (!bare) continue;
          var avg = 0, c = 0;
          for (var j2 = Math.max(0, i - hw); j2 <= Math.min(raw.length - 1, i + hw); j2 += 5) { avg += raw[j2][1]; c++; }
          var depth = raw[i][1] - avg / c;
          if (depth > nd) { nd = depth; notch = i; }
        }
        var fibPick = null, fd = -1;
        fib.forEach(function (f) {
          var fx = f.x2, d1 = Math.abs(fx - raw[best][0]), d2 = notch >= 0 ? Math.abs(fx - raw[notch][0]) : 1e9, d = Math.min(d1, d2);
          if (f.y2 < f.y - 0.3 * k && fx > 30 && fx < w - 30 && d > fd) { fd = d; fibPick = f; }
        });
        var labs = [];
        labs.push({ x: raw[best][0], y: raw[best][1] - (over ? 2 : 0), t: over ? L.back : L.tongue });
        if (!over && notch >= 0) labs.push({ x: raw[notch][0], y: raw[notch][1], t: L.notch });
        if (fibPick) labs.push({ x: fibPick.x2, y: fibPick.y2, t: L.fibres });
        labs.sort(function (a, b) { return a.x - b.x; });
        var rowEnd = [-1e9, -1e9];
        labs.forEach(function (lb) {
          var tw = textW(ctx, lb.t, 12, 600), lx = G.clamp(lb.x, tw / 2 + 6, w - tw / 2 - 6), row = (lx - tw / 2 > rowEnd[0] + 10) ? 0 : 1;
          if (row === 1 && lx - tw / 2 <= rowEnd[1] + 10) lx = rowEnd[1] + 10 + tw / 2;
          rowEnd[row] = lx + tw / 2;
          var ly = 16 + row * 20;
          ctx.save(); ctx.strokeStyle = G.alpha(light, 0.8); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(lx, ly + 7); ctx.lineTo(lb.x, lb.y - 4); ctx.stroke(); ctx.restore();
          G.ctxText(ctx, lb.t, lx, ly, light, 'center', 12, 600);
        });
        var onP = col.onPaper, face = over ? L.backface : (paperSel === 'printer' ? L.printed : L.front);
        var faceC = (paperSel === 'red' || (paperSel === 'printer' && !over)) ? col.pCore : onP;
        /* x3 magnifiers below a tongue and a notch, so the lip's width difference is visible */
        if (!over) {
          var R = G.clamp((h - baseY - 54) / 2.4, 22, 54), mags = [best];
          if (notch >= 0) mags.push(notch);
          mags.forEach(function (idx) {
            var fx = raw[idx][0], fy = raw[idx][1], cx = G.clamp(fx, R + 8, w - R - 8), cy = baseY + 16 + R, Z = 3;
            ctx.save();
            ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
            ctx.translate(cx, cy - R * 0.3); ctx.scale(Z, Z); ctx.translate(-fx, -fy);
            deskFill(ctx, w, h, col);
            G.drawPiece(ctx, piece, { fill: fill, pxPerMm: k, lift: 0.1, core: cl.core, fibreColor: cl.core });
            ctx.restore();
            ctx.save();
            ctx.strokeStyle = 'rgba(11, 10, 9, 0.35)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(cx + 1, cy + 1.5, R + 1, 0, Math.PI * 2); ctx.stroke();
            ctx.strokeStyle = col.pCore; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
            ctx.restore();
            G.ctxText(ctx, L.mag, cx + R * 0.78 + 12, cy - R * 0.62, faceC, 'center', 12, 650);
          });
        }
        /* face label and scale bar on the paper */
        G.ctxText(ctx, face, 14, h - 22, faceC, 'left', 13, 650);
        var lp = 10 * k, xr = w - 14, yb = h - 22, barC = faceC;
        ctx.save(); ctx.strokeStyle = barC; ctx.lineWidth = 2; ctx.beginPath();
        ctx.moveTo(xr - lp, yb); ctx.lineTo(xr, yb); ctx.moveTo(xr - lp, yb - 5); ctx.lineTo(xr - lp, yb + 5); ctx.moveTo(xr, yb - 5); ctx.lineTo(xr, yb + 5); ctx.stroke(); ctx.restore();
        G.ctxText(ctx, '10 ' + L.mm, xr - lp / 2, yb - 12, barC, 'center', 12, 600);
      }
      function readout() {
        var sp = SPEC[paperSel];
        if (outFib) outFib.textContent = G.fmt(sp.fibTxt[0], 1) + '-' + G.fmt(sp.fibTxt[1], 1);
      }
      var stage = G.stage(fig.querySelector('.fig-art'), { aspect: 0.46, min: 280, max: 380 }, draw);
      G.radio('torn-lip-paper', function (v) { paperSel = v; readout(); stage.redraw(); });
      G.bind('torn-lip-over', null, function (v) { over = v; stage.redraw(); });
    });

    /* ------------------------------------------------------------ same tear, smaller piece */
    G.figure('torn-sizes', function (fig, L) {
      var mid = 50, trueSize = false, cache = {};
      var outRel = document.getElementById('torn-sizes-rel');

      /* A square torn on all four sides: one periodic profile around the whole perimeter, so it closes cleanly. */
      function tornSquare(sideMm, k, seed) {
        var key = sideMm + '|' + k.toFixed(3) + '|' + seed;
        if (cache[key]) return cache[key];
        var perim = 4 * sideMm, dxT = Math.max(0.05, 0.6 / k), N = G.pow2(Math.ceil(perim / dxT)), dx = perim / N;
        var E = paperEdge(perim, dx, seed, 'printer'), half = sideMm * k / 2;
        var cs = [[-half, -half], [half, -half], [half, half], [-half, half]], NS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
        var pts = [], lip = [], normals = [], tornF = [], fib = [], sideStep = Math.max(1, Math.round(sideMm / dxT));
        for (var sd = 0; sd < 4; sd++) {
          var a = cs[sd], b = cs[(sd + 1) % 4], n = NS[sd];
          for (var j = 0; j < sideStep; j++) {
            var u = j / sideStep, sMm = u * sideMm, s = sd * sideMm + sMm, taper = Math.min(1, sMm / 3, (sideMm - sMm) / 3);
            var off = at(E.y, dx, s) * taper * k;
            pts.push([a[0] + (b[0] - a[0]) * u + n[0] * off, a[1] + (b[1] - a[1]) * u + n[1] * off]);
            lip.push(at(E.lip, dx, s) * taper * k); normals.push(n); tornF.push(true);
          }
          G.edgeFibres(sideMm, 0.86, G.hash(seed, sd), 1.6).forEach(function (f) {
            if (f.s < 2 || f.s > sideMm - 2) return;
            var u2 = f.s / sideMm, off2 = at(E.y, dx, sd * sideMm + f.s) * k;
            var bx = a[0] + (b[0] - a[0]) * u2 + n[0] * off2, by = a[1] + (b[1] - a[1]) * u2 + n[1] * off2;
            var ca = Math.cos(f.ang), sa = Math.sin(f.ang), ddx = n[0] * ca - n[1] * sa, ddy = n[1] * ca + n[0] * sa;
            fib.push({ x: bx - n[0] * 0.15 * k, y: by - n[1] * 0.15 * k, x2: bx + ddx * f.len * k, y2: by + ddy * f.len * k });
          });
        }
        cache[key] = { pts: pts, lip: lip, normals: normals, torn: tornF, fibres: fib };
        return cache[key];
      }
      function shift(ol, cx, cy) {
        return { pts: ol.pts.map(function (p) { return [p[0] + cx, p[1] + cy]; }), lip: ol.lip, normals: ol.normals, torn: ol.torn,
                 fibres: ol.fibres.map(function (f) { return { x: f.x + cx, y: f.y + cy, x2: f.x2 + cx, y2: f.y2 + cy }; }) };
      }
      function cellSize(w) { return (w - 24 - 2 * 16) / 3; }
      function draw(ctx, w, h, col) {
        /* the pieces lie straight on the kraft band */
        var cell = cellSize(w), S = Math.min(cell, h - 44) * 0.8, sizes = [25, mid, 100];
        var kTrue = S / Math.max(25, mid, 100);
        sizes.forEach(function (sz, i) {
          var cx = 12 + cell / 2 + i * (cell + 16), cy = (h - 30) / 2 + 2;
          var k = trueSize ? kTrue : S / sz;
          var ol = shift(tornSquare(sz, k, 31), cx, cy);
          G.drawPiece(ctx, ol, { fill: col.pWhite, pxPerMm: k, lift: 0.1, core: col.pCore });
          G.ctxText(ctx, G.fmt(sz, 0) + ' ' + L.mm, cx, h - 14, col.bandInk, 'center', 13, 650);
        });
        /* keep the cache small */
        var keys = Object.keys(cache); if (keys.length > 24) cache = {};
      }
      var stage = G.stage(fig.querySelector('.fig-art'), { height: function (w) { return cellSize(w) * 0.92 + 44; }, min: 170, max: 420 }, draw);
      G.bind('torn-sizes-size', function (v) { return G.fmt(v, 0) + ' mm'; }, function (v) {
        mid = v; outRel.textContent = G.fmt(Math.pow(mid / 100, 0.64 - 1), 2); stage.redraw();
      });
      G.bind('torn-sizes-true', null, function (v) { trueSize = v; stage.redraw(); });
    });
  });
})();
