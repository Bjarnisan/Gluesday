/* ch-hand.js: "Cutting by hand" chapter.
   Figures: hand-sizes, hand-tunnel, hand-floor, hand-detail, hand-ladder.
   Local helpers (not in site.js): closed-polygon resampling with smoothed outward normals; a binary distance
   transform (Felzenszwalb) for morphological opening and closing; marching squares for outlines. */
(function () {
  'use strict';
  if (!window.G) return;

  G.chapter('hand', function (section, G) {
    var byId = function (id) { return document.getElementById(id); };
    var CSS_PX_PER_MM = 96 / 25.4;

    /* ------------------------------------------------------------ local helpers */

    function signedArea(pts) {
      var a = 0;
      for (var i = 0; i < pts.length; i++) { var p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
      return a / 2;
    }
    /* Outward unit normals of a closed polyline, from neighbours k samples away (smooth round corners). */
    function normalsOf(pts, k) {
      var sg = signedArea(pts) > 0 ? 1 : -1, n = pts.length, out = [];
      for (var i = 0; i < n; i++) {
        var p = pts[(i - k + n) % n], q = pts[(i + k) % n], tx = q[0] - p[0], ty = q[1] - p[1], l = Math.hypot(tx, ty) || 1;
        out.push([ty / l * sg, -tx / l * sg]);
      }
      return out;
    }
    /* Resample a closed polygon (mm) at a power-of-two count so an edge profile wraps without a seam. */
    function resample(poly, step) {
      var segs = [], perim = 0, i;
      for (i = 0; i < poly.length; i++) {
        var a = poly[i], b = poly[(i + 1) % poly.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        segs.push({ a: a, b: b, L: L, s0: perim }); perim += L;
      }
      var n = G.pow2(Math.ceil(perim / step)), d = perim / n, pts = [], si = 0;
      for (i = 0; i < n; i++) {
        var s = i * d;
        while (si < segs.length - 1 && s > segs[si].s0 + segs[si].L) si++;
        var sg = segs[si], t = sg.L ? G.clamp((s - sg.s0) / sg.L, 0, 1) : 0;
        pts.push([sg.a[0] + (sg.b[0] - sg.a[0]) * t, sg.a[1] + (sg.b[1] - sg.a[1]) * t]);
      }
      return { pts: pts, nrm: normalsOf(pts, Math.max(1, Math.round(1 / d))), d: d, perim: perim };
    }
    /* A site.js-style outline object for G.drawPiece from px points. */
    function olFrom(pts, lipPx, tornFlag, fibres) {
      var n = pts.length, lip = [], torn = [];
      for (var i = 0; i < n; i++) { lip.push(lipPx ? lipPx[i] : 0); torn.push(!!tornFlag); }
      return { pts: pts, lip: lip, normals: normalsOf(pts, 2), torn: torn, fibres: fibres || [] };
    }
    function fmtTrim(v) {
      var s = G.fmt(v, v >= 10 ? 0 : v >= 1 ? 1 : 2);
      if (s.indexOf('.') >= 0) s = s.replace(/0+$/, '').replace(/\.$/, '');
      return s;
    }
    function rangeText(lo, hi) {
      var a = fmtTrim(lo), b = fmtTrim(hi);
      return a === b ? a : a + '–' + b;
    }
    function skillName(v) { return G.skillAt(v).name; }
    /* A scale bar with end ticks. */
    function bar(ctx, x, y, len, c, lw) {
      ctx.save(); ctx.strokeStyle = c; ctx.lineWidth = lw || 1.5; ctx.beginPath();
      ctx.moveTo(x, y); ctx.lineTo(x + len, y); ctx.moveTo(x, y - 4); ctx.lineTo(x, y + 4); ctx.moveTo(x + len, y - 4); ctx.lineTo(x + len, y + 4);
      ctx.stroke(); ctx.restore();
    }

    /* ------------------------------------------------------------ hand-sizes: same hand, three sizes */
    G.figure('hand-sizes', function (fig, L) {
      var skill = 2, trueSize = false, seed = 3;
      var SIZES = [25, 50, 100];
      var o25 = byId('hand-sizes-w25'), o100 = byId('hand-sizes-w100');
      var cache = {};

      function star(size) {
        var R = size / 2, r = R / Math.sqrt(3), pts = [];
        for (var k = 0; k < 12; k++) { var a = G.rad(-90 + k * 30), rr = k % 2 ? r : R; pts.push([rr * Math.cos(a), rr * Math.sin(a)]); }
        return pts;
      }
      function cut(size) {
        var key = size + '|' + skill + '|' + seed;
        if (cache[key]) return cache[key];
        var tgt = star(size), res = resample(tgt, 0.1);
        var prof = G.edgeProfile('scissors', { len: res.perim, dx: res.d, seed: G.hash(seed, size), skill: skill, sizeMm: size });
        var pts = res.pts.map(function (p, i) { var o = prof.y[i % prof.n]; return [p[0] + res.nrm[i][0] * o, p[1] + res.nrm[i][1] * o]; });
        cache[key] = { tgt: tgt, pts: pts };
        return cache[key];
      }
      function band(size) { var s = G.skillAt(skill); return G.scissorsBandMm(s.r) * G.sizeScale(size) * (s.grossScale == null ? 1 : s.grossScale); }

      function draw(ctx, w, h, col) {
        /* the stars lie straight on the green band */
        var gap = 12, labH = 46, avail = h - labH - 14, cy = 10 + avail / 2, i, xs = [], ks = [], bi = col.bandInk;
        if (trueSize) {
          var kk = Math.min((w - 4 * gap) / 175, avail / 100);
          var x = gap;
          for (i = 0; i < 3; i++) { xs.push(x + SIZES[i] * kk / 2); ks.push(kk); x += SIZES[i] * kk + gap; }
          var spare = w - x; for (i = 0; i < 3; i++) xs[i] += spare / 2;
        } else {
          var cw = (w - 4 * gap) / 3, dia = Math.min(cw, avail) * 0.92;
          for (i = 0; i < 3; i++) { xs.push(gap + cw * (i + 0.5) + gap * i); ks.push(dia / SIZES[i]); }
        }
        for (i = 0; i < 3; i++) {
          var c = cut(SIZES[i]), k = ks[i], cx = xs[i];
          var px = c.pts.map(function (p) { return [cx + p[0] * k, cy + p[1] * k]; });
          var ol = olFrom(px);
          G.drawPiece(ctx, ol, { fill: col.pWhite, pxPerMm: k, lift: 0.1 });
          /* the printed line, visible only where it lies on the piece */
          ctx.save(); G.ctxPath(ctx, px, true); ctx.clip();
          ctx.strokeStyle = G.alpha(col.onPaper, 0.55); ctx.lineWidth = 1;
          G.ctxPath(ctx, c.tgt.map(function (p) { return [cx + p[0] * k, cy + p[1] * k]; }), true); ctx.stroke();
          ctx.restore();
          /* size label and a 10 mm bar */
          var ly = 10 + avail + 18;
          G.ctxText(ctx, G.fmt(SIZES[i], 0) + ' ' + L.mm, cx, ly, bi, 'center', 13, 650);
          var bw = 10 * k, by = ly + 17;
          bar(ctx, cx - bw / 2, by, bw, bi);
          G.ctxText(ctx, L.ten, cx + bw / 2 + 6, by, bi, 'left', 12);
        }
        o25.textContent = G.fmt(band(25), 2);
        o100.textContent = G.fmt(band(100), 2);
      }

      var stage = G.stage(fig.querySelector('.fig-art'), { height: function (w) { return w < 560 ? w * 0.42 + 70 : w * 0.3 + 60; }, min: 220, max: 400 }, draw);
      G.bind('hand-sizes-skill', skillName, function (v) { skill = v | 0; stage.redraw(); });
      G.bind('hand-sizes-true', null, function (v) { trueSize = !!v; stage.redraw(); });
      G.button('hand-sizes-new', function () { seed += 1; stage.redraw(); });
    });

    /* ------------------------------------------------------------ hand-tunnel: the steering law */
    G.figure('hand-tunnel', function (fig, L) {
      var who = 'novice';
      var WIDTHS = [1, 5, 9, 13, 17], D = 100;          /* Higashi & Kanai 2020: tunnels 100 mm long (the study also used 50 mm) */
      var FIT = { novice: [4.02, 0.0322], expert: [3.21, 0.0057] };
      var oMin = byId('hand-tunnel-tmin'), oMax = byId('hand-tunnel-tmax');
      function T(g, x) { return FIT[g][0] + FIT[g][1] * x; }
      function layout(w) {
        var wide = w >= 680, tw = wide ? Math.min(w * 0.46, 470) : w;
        var k = G.clamp((tw - 64) / D, 1.4, 3.6), tun = 0;
        WIDTHS.forEach(function (x) { tun += x * k + 18; });
        var paperH = tun + 10, chartH = 250;
        return { wide: wide, tw: tw, k: k, paperH: paperH, chartH: chartH, h: wide ? Math.max(paperH + 34, chartH + 24) : paperH + 40 + chartH };
      }
      function draw(svg, w, h) {
        var Ly = layout(w), k = Ly.k, px0 = 2, py0 = 26, pw = 100 * k + 58, ph = Ly.paperH, i;
        G.text(svg, px0, 14, L.len, 'lab-soft');
        G.svgPiece(svg, { pts: [[px0, py0], [px0 + pw, py0], [px0 + pw, py0 + ph], [px0, py0 + ph]] }, { fill: 'var(--p-white)' });
        var y = py0 + 12, ax = px0 + 46;
        WIDTHS.forEach(function (wd, j) {
          var hh = wd * k;
          G.svg('path', { d: 'M' + ax + ' ' + y + 'H' + (ax + 100 * k) + 'M' + ax + ' ' + (y + hh) + 'H' + (ax + 100 * k), stroke: 'var(--p-ink)', 'stroke-width': 1, fill: 'none' }, svg);
          G.text(svg, ax - 7, y + hh / 2 + 4, G.fmt(wd, 0) + ' ' + L.mm, 'lab-paper', 'end');
          /* an illustrative cut path: it uses more of the tunnel as the tunnel narrows (no data behind the wobble) */
          var f = who === 'novice' ? 0.35 + 0.5 * (1 - wd / 17) : 0.15 + 0.3 * (1 - wd / 17);
          var amp = f * wd / 2, pts = [];
          for (var xm = 0; xm <= 100; xm += 0.5) {
            var nz = G.clamp(G.fbm1(xm / 7 + j * 13.7, who === 'novice' ? 41 : 43, 4, 0.55) * 1.7, -1, 1);
            pts.push([ax + xm * k, y + hh / 2 + nz * amp * k]);
          }
          G.svg('path', { d: G.pathD(pts), stroke: 'var(--p-red)', 'stroke-width': 1.4, fill: 'none', 'stroke-linejoin': 'round' }, svg);
          y += hh + 18;
        });

        /* chart */
        var cx0, cy0, cw, ch;
        if (Ly.wide) { cx0 = Ly.tw + 70; cy0 = 30; cw = w - cx0 - 14; ch = Ly.h - cy0 - 46; }
        else { cx0 = 40; cy0 = py0 + ph + 40; cw = w - cx0 - 12; ch = Ly.chartH - 64; }
        var X = function (v) { return cx0 + v / 105 * cw; }, Y = function (t) { return cy0 + ch - t / 8 * ch; };
        var gAx = G.svg('g', { stroke: 'var(--line)', 'stroke-width': 1 }, svg);
        G.svg('line', { x1: cx0, y1: Y(0), x2: cx0 + cw, y2: Y(0) }, gAx);
        G.svg('line', { x1: cx0, y1: Y(0), x2: cx0, y2: Y(8) }, gAx);
        for (i = 0; i <= 100; i += 20) {
          G.svg('line', { x1: X(i), y1: Y(0), x2: X(i), y2: Y(0) + 4 }, gAx);
          G.text(svg, X(i), Y(0) + 17, G.fmt(i, 0), 'lab-soft', 'middle');
        }
        for (i = 0; i <= 8; i += 2) {
          G.svg('line', { x1: cx0 - 4, y1: Y(i), x2: cx0, y2: Y(i) }, gAx);
          if (i) G.svg('line', { x1: cx0, y1: Y(i), x2: cx0 + cw, y2: Y(i), stroke: 'var(--grid)' }, svg);
          G.text(svg, cx0 - 7, Y(i) + 4, G.fmt(i, 0), 'lab-soft', 'end');
        }
        G.text(svg, cx0 + cw, Y(0) + 34, L.xlab, 'lab-soft', 'end');
        G.text(svg, cx0 - 30, cy0 - 12, L.ylab, 'lab-soft', 'start');
        ['expert', 'novice'].forEach(function (g) {
          var on = g === who, stroke = on ? 'var(--accent)' : 'var(--ink-soft)';
          G.svg('line', { x1: X(0), y1: Y(T(g, 0)), x2: X(105), y2: Y(T(g, 105)), stroke: stroke, 'stroke-width': on ? 2.5 : 1.5 }, svg);
          WIDTHS.forEach(function (wd) { G.svg('circle', { cx: X(D / wd), cy: Y(T(g, D / wd)), r: on ? 4.5 : 3.5, fill: stroke }, svg); });
        });
        /* line labels, right-aligned under each line where the lines are far apart */
        var nOn = who === 'novice', eOn = !nOn;
        var yN = Y(T('novice', 56)) + 18, yE = Y(T('expert', 103)) + 20;
        G.text(svg, X(103), yN, L.nov, nOn ? 'lab-big' : '', 'end', nOn ? { style: 'fill: var(--accent)' } : null);
        G.text(svg, X(103), yN + 15, L.novs, 'lab-soft', 'end');
        G.text(svg, X(103), yE, L.exp, eOn ? 'lab-big' : '', 'end', eOn ? { style: 'fill: var(--accent)' } : null);
        G.text(svg, X(103), yE + 15, L.exps, 'lab-soft', 'end');
        G.text(svg, X(100) - 4, Y(T('novice', 100)) - 10, L.w1, '', 'end');
        G.text(svg, X(20), Y(T('novice', 20)) - 10, L.w5, '', 'middle');
        G.text(svg, X(8.5), Y(T('expert', 8.5)) + 40, L.w917, '', 'start');
        G.svg('line', { x1: X(8.5), y1: Y(T('expert', 8.5)) + 8, x2: X(8.5), y2: Y(T('expert', 8.5)) + 28, stroke: 'var(--ink-soft)' }, svg);

        oMin.textContent = G.fmt(T(who, D / 17), 1);
        oMax.textContent = G.fmt(T(who, D / 1), 1);
      }
      var stage = G.svgStage(fig.querySelector('.fig-art'), { height: function (w) { return layout(w).h; }, min: 260, max: 900 }, draw);
      G.radio('hand-tunnel-who', function (v) { who = v; stage.redraw(); });
    });

    /* ------------------------------------------------------------ hand-floor: the human floor */
    G.figure('hand-floor', function (fig, L) {
      var src = 'hand';
      var SIG = { hand: 0.17, tremor: 0.10, today: 0.032 };   /* mm RMS; tremor drawn at the middle of 0.04-0.16 */
      var says = { hand: byId('hand-floor-say-hand'), tremor: byId('hand-floor-say-tremor'), today: byId('hand-floor-say-today') };
      var LEN = 13.1;
      /* jitter shape is a drawing choice; only its RMS comes from the sources */
      var base = G.selfAffine({ n: 2048, dx: LEN / 2048, H: 0.7, lMin: 0.25, lMax: 6, rms: 1, seed: 17 });

      function draw(ctx, w, h, col) {
        ctx.fillStyle = col.pKraft; ctx.fillRect(0, 0, w, h);
        /* x40 on every screen: as much of the 10 mm stretch as fits */
        var k = 40 * CSS_PX_PER_MM, ye = Math.round(h * 0.47), sig = SIG[src], bh = 0.17 * k, x, lc = col.onPaper;
        var x0 = Math.max(0, (w - 10 * k) / 2), x1 = Math.min(w, x0 + 10 * k);
        var pts = [[-10, -10], [w + 10, -10]];
        /* clipped at 2.4 sigma so the steadiest hand never passes its measured 0.41 mm maximum */
        for (x = w + 10; x >= -10; x -= 1) pts.push([x, ye + sig * G.clamp(G.sampleLoop(base, (x / k + 0.3) / LEN), -2.4, 2.4) * k]);
        G.drawPiece(ctx, olFrom(pts), { fill: col.pWhite, pxPerMm: k, lift: 0.1, mottle: 0.35 });
        ctx.fillStyle = G.alpha(col.pGreen, 0.14); ctx.fillRect(x0, ye - bh, x1 - x0, 2 * bh);
        ctx.save();
        ctx.strokeStyle = col.pGreen; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x0, ye - bh); ctx.lineTo(x1, ye - bh); ctx.moveTo(x0, ye + bh); ctx.lineTo(x1, ye + bh); ctx.stroke();
        ctx.setLineDash([6, 4]); ctx.strokeStyle = G.alpha(lc, 0.7); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x0, ye); ctx.lineTo(x1, ye); ctx.stroke();
        ctx.restore();
        function leader(xa, ya, xb, yb) {
          ctx.save(); ctx.strokeStyle = lc; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(xa, ya); ctx.lineTo(xb, yb); ctx.stroke();
          ctx.beginPath(); ctx.arc(xb, yb, 2.2, 0, 2 * Math.PI); ctx.fillStyle = lc; ctx.fill(); ctx.restore();
        }
        var lx = x0 + 10;
        G.ctxText(ctx, L.aim, lx, 16, lc, 'left', 12);
        leader(lx + 30, 25, lx + 50, ye);
        G.ctxText(ctx, L.band, lx, h - 44, lc, 'left', 13, 650);
        leader(lx + 70, h - 54, lx + 90, ye + bh);
        /* scale bar and magnification */
        var bx = x1 - 14 - k, by = h - 18;
        bar(ctx, bx, by, k, lc, 2);
        G.ctxText(ctx, L.mm1, bx + k / 2, by - 13, lc, 'center', 12);
        G.ctxText(ctx, '×40', lx, h - 18, lc, 'left', 13, 650);
      }
      var stage = G.stage(fig.querySelector('.fig-art'), { aspect: 0.42, min: 230, max: 330 }, draw);
      G.radio('hand-floor-src', function (v) {
        src = v;
        Object.keys(says).forEach(function (key) { if (says[key]) says[key].hidden = key !== v; });
        stage.redraw();
      });
    });

    /* ------------------------------------------------------------ hand-detail: detail limits */
    G.figure('hand-detail', function (fig, L) {
      var skill = 2, tool = 'scissors';
      var out = { radius: byId('hand-detail-radius'), spike: byId('hand-detail-spike'), gap: byId('hand-detail-gap'), hole: byId('hand-detail-hole') };
      var SKIP = Infinity;
      /* Midpoints of the verify-hand-precision table at research index 0, 0.5, 1 [E]; tearing holes have no data. */
      var LIM = {
        scissors: { radius: [13.5, 5.5, 2.25], spike: [11, 3.5, 0.9], gap: [9, 3, 1.25], hole: [SKIP, 12, 4] },
        knife: { radius: [3.5, 1.25, 0.4], spike: [4.5, 1.75, 0.5], gap: [1, 0.6, 0.3], hole: [4, 1.5, 0.8] },
        tear: { radius: [27.5, 12.5, 6.5], spike: [17.5, 9, 5], gap: [SKIP, SKIP, 5], hole: [SKIP, SKIP, SKIP] }
      };
      var FLOOR = 0.3;
      /* God-like goes slightly past the physical limits: x G.beyondPhysicsScale (0.75 at God-like, 1 below Master). */
      function limit(kind, r, phys) {
        var v = LIM[tool][kind], i = r < 0.5 ? 0 : 1, a = v[i], b = v[i + 1], t = (r - 0.5 * i) / 0.5;
        if (isFinite(a) && isFinite(b)) return Math.max(FLOOR, G.lerp(a, b, t)) * phys;
        return t >= 1 && isFinite(b) ? b * phys : SKIP;
      }

      /* Template in mm (arm along +x before rotation). */
      var RES = 0.3, EXT = 58, N = Math.ceil(2 * EXT / RES);
      var BRANCH = [{ rb: 24, w: 7, L: 11 }, { rb: 33.5, w: 3.4, L: 8 }, { rb: 40.5, w: 1.5, L: 5 }];
      var SLOTS = [5, 3, 2, 1.2, 0.6, 0.35];          /* one forked tip per arm */
      var HOLES = [{ x: 21, d: 4.5 }, { x: 30, d: 2.2 }, { x: 36.5, d: 1.0 }];
      var HUB_HOLE = 12;
      function armAngle(a) { return G.rad(-90 + 60 * a); }
      function rot(p, ang) { var c = Math.cos(ang), s = Math.sin(ang); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c]; }

      function raster(paint) {
        var c = document.createElement('canvas'); c.width = N; c.height = N;
        var x = c.getContext('2d');
        x.setTransform(1 / RES, 0, 0, 1 / RES, N / 2, N / 2); x.fillStyle = '#fff';
        paint(x);
        var d = x.getImageData(0, 0, N, N).data, m = new Uint8Array(N * N);
        for (var i = 0; i < N * N; i++) m[i] = d[i * 4 + 3] > 127 ? 1 : 0;
        return m;
      }
      function paintBase(x) {
        x.beginPath(); x.arc(0, 0, 17, 0, 2 * Math.PI); x.fill();
        for (var a = 0; a < 6; a++) {
          x.save(); x.rotate(armAngle(a));
          x.beginPath(); x.moveTo(0, -6); x.lineTo(46, -6); x.lineTo(56, 0); x.lineTo(46, 6); x.lineTo(0, 6); x.closePath(); x.fill();
          BRANCH.forEach(function (b) {
            [1, -1].forEach(function (sd) {
              var hb = 0.7071 * b.w;
              x.beginPath(); x.moveTo(b.rb - hb, sd * 5.5); x.lineTo(b.rb + hb, sd * 5.5);
              x.lineTo(b.rb + b.L * 0.7071, sd * (6 + b.L * 0.7071)); x.closePath(); x.fill();
            });
          });
          x.restore();
        }
      }
      function paintSlots(x, minW) {
        for (var a = 0; a < 6; a++) {
          if (SLOTS[a] < minW) continue;
          x.save(); x.rotate(armAngle(a)); x.fillRect(42, -SLOTS[a] / 2, 17, SLOTS[a]); x.restore();
        }
      }
      function paintHoles(x, minD) {
        if (HUB_HOLE >= minD) { x.beginPath(); x.arc(0, 0, HUB_HOLE / 2, 0, 2 * Math.PI); x.fill(); }
        for (var a = 0; a < 6; a++) HOLES.forEach(function (hl) {
          if (hl.d < minD) return;
          var p = rot([hl.x, 0], armAngle(a));
          x.beginPath(); x.arc(p[0], p[1], hl.d / 2, 0, 2 * Math.PI); x.fill();
        });
      }

      /* Squared Euclidean distance transform (Felzenszwalb & Huttenlocher 2012) to pixels where mask === want. */
      var bufCol = new Float64Array(N), bufD = new Float64Array(N), bufV = new Int32Array(N), bufZ = new Float64Array(N + 1), bufF = new Float32Array(N * N);
      function dt1(f, n) {
        var k = 0, q, s; bufV[0] = 0; bufZ[0] = -1e30; bufZ[1] = 1e30;
        for (q = 1; q < n; q++) {
          s = ((f[q] + q * q) - (f[bufV[k]] + bufV[k] * bufV[k])) / (2 * q - 2 * bufV[k]);
          while (s <= bufZ[k]) { k--; s = ((f[q] + q * q) - (f[bufV[k]] + bufV[k] * bufV[k])) / (2 * q - 2 * bufV[k]); }
          k++; bufV[k] = q; bufZ[k] = s; bufZ[k + 1] = 1e30;
        }
        k = 0;
        for (q = 0; q < n; q++) { while (bufZ[k + 1] < q) k++; var dq = q - bufV[k]; bufD[q] = dq * dq + f[bufV[k]]; }
      }
      function edt(mask, want) {
        var f = bufF, x, y, i;
        for (i = 0; i < N * N; i++) f[i] = mask[i] === want ? 0 : 1e20;
        for (x = 0; x < N; x++) {
          for (y = 0; y < N; y++) bufCol[y] = f[y * N + x];
          dt1(bufCol, N);
          for (y = 0; y < N; y++) f[y * N + x] = bufD[y];
        }
        for (y = 0; y < N; y++) {
          var o = y * N;
          for (x = 0; x < N; x++) bufCol[x] = f[o + x];
          dt1(bufCol, N);
          for (x = 0; x < N; x++) f[o + x] = bufD[x];
        }
        return f;
      }
      function erode(m, rMm) { var r = rMm / RES, r2 = r * r, d = edt(m, 0), o = new Uint8Array(N * N); for (var i = 0; i < o.length; i++) o[i] = m[i] && d[i] > r2 ? 1 : 0; return o; }
      function dilate(m, rMm) { var r = rMm / RES, r2 = r * r, d = edt(m, 1), o = new Uint8Array(N * N); for (var i = 0; i < o.length; i++) o[i] = d[i] <= r2 ? 1 : 0; return o; }
      function opening(m, r) { return r * 2 < RES ? m : dilate(erode(m, r), r); }
      function closing(m, r) { return r * 2 < RES ? m : erode(dilate(m, r), r); }
      function minus(m, cut) { var o = new Uint8Array(N * N); for (var i = 0; i < o.length; i++) o[i] = m[i] && !cut[i] ? 1 : 0; return o; }
      function keepComponent(m, sx, sy) {
        var o = new Uint8Array(N * N), st = [sy * N + sx];
        if (!m[st[0]]) return o;
        o[st[0]] = 1;
        while (st.length) {
          var p = st.pop(), x = p % N, y = (p - x) / N;
          if (x > 0 && m[p - 1] && !o[p - 1]) { o[p - 1] = 1; st.push(p - 1); }
          if (x < N - 1 && m[p + 1] && !o[p + 1]) { o[p + 1] = 1; st.push(p + 1); }
          if (y > 0 && m[p - N] && !o[p - N]) { o[p - N] = 1; st.push(p - N); }
          if (y < N - 1 && m[p + N] && !o[p + N]) { o[p + N] = 1; st.push(p + N); }
        }
        return o;
      }
      /* Marching squares on the mask after two passes of a 1-4-6-4-1 blur (hides the pixel staircase); loops in mm. */
      function blurPass(src, dst, step) {
        for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) {
          var o = y * N + x, xx = step === 1 ? x : y;
          dst[o] = xx < 2 || xx > N - 3 ? src[o] : (src[o - 2 * step] + 4 * src[o - step] + 6 * src[o] + 4 * src[o + step] + src[o + 2 * step]) / 16;
        }
      }
      /* cell case -> edge pairs; edges: 0 top, 1 bottom, 2 left, 3 right */
      var CASES = { 1: [2, 1], 14: [2, 1], 2: [1, 3], 13: [1, 3], 3: [2, 3], 12: [2, 3], 4: [0, 3], 11: [0, 3], 6: [0, 1], 9: [0, 1], 7: [2, 0], 8: [2, 0], 5: [2, 1, 0, 3], 10: [2, 0, 1, 3] };
      function contours(m) {
        var f = new Float32Array(N * N), g = new Float32Array(N * N), x, y, i;
        for (i = 0; i < N * N; i++) f[i] = m[i];
        for (var pass = 0; pass < 2; pass++) { blurPass(f, g, 1); blurPass(g, f, N); }
        for (i = 0; i < N; i++) { f[i] = 0; f[(N - 1) * N + i] = 0; f[i * N] = 0; f[i * N + N - 1] = 0; }
        var segs = [], pos = {};
        function eH(ix, iy) { var a = f[iy * N + ix], b = f[iy * N + ix + 1], t = (0.5 - a) / (b - a); pos[2 * (iy * N + ix)] = [ix + t, iy]; return 2 * (iy * N + ix); }
        function eV(ix, iy) { var a = f[iy * N + ix], b = f[(iy + 1) * N + ix], t = (0.5 - a) / (b - a); pos[2 * (iy * N + ix) + 1] = [ix, iy + t]; return 2 * (iy * N + ix) + 1; }
        for (y = 0; y < N - 1; y++) for (x = 0; x < N - 1; x++) {
          var tl = f[y * N + x] > 0.5, tr = f[y * N + x + 1] > 0.5, br = f[(y + 1) * N + x + 1] > 0.5, bl = f[(y + 1) * N + x] > 0.5;
          var cs = CASES[(tl ? 8 : 0) | (tr ? 4 : 0) | (br ? 2 : 0) | (bl ? 1 : 0)];
          if (!cs) continue;
          var ed = function (e) { return e === 0 ? eH(x, y) : e === 1 ? eH(x, y + 1) : e === 2 ? eV(x, y) : eV(x + 1, y); };
          for (var ci = 0; ci < cs.length; ci += 2) segs.push([ed(cs[ci]), ed(cs[ci + 1])]);
        }
        var byEdge = {};
        segs.forEach(function (sg, k) { (byEdge[sg[0]] = byEdge[sg[0]] || []).push(k); (byEdge[sg[1]] = byEdge[sg[1]] || []).push(k); });
        var used = new Uint8Array(segs.length), loops = [];
        for (var s0 = 0; s0 < segs.length; s0++) {
          if (used[s0]) continue;
          used[s0] = 1;
          var loop = [segs[s0][0]], cur = segs[s0][1], guard = 0;
          while (cur !== loop[0] && guard++ < 200000) {
            loop.push(cur);
            var nx = -1, list = byEdge[cur] || [];
            for (var q = 0; q < list.length; q++) if (!used[list[q]]) { nx = list[q]; break; }
            if (nx < 0) break;
            used[nx] = 1;
            cur = segs[nx][0] === cur ? segs[nx][1] : segs[nx][0];
          }
          if (loop.length > 8) loops.push(loop.map(function (e) { var p = pos[e]; return [(p[0] + 0.5) * RES - EXT, (p[1] + 0.5) * RES - EXT]; }));
        }
        return loops;
      }

      var baseMask = null, template = null, cache = {};
      function result(key, lim) {
        if (cache[key]) return cache[key];
        if (!baseMask) baseMask = raster(paintBase);
        var b1 = opening(baseMask, lim.spike / 2);
        var b2 = closing(b1, lim.radius);
        var b3 = minus(b2, raster(function (x) { paintSlots(x, lim.gap); }));
        var b4 = opening(b3, lim.spike / 2);
        var b5 = minus(b4, raster(function (x) { paintHoles(x, lim.hole); }));
        var keep = keepComponent(b5, Math.round(N / 2), Math.round(N / 2 - 14 / RES));
        var loops = contours(keep);
        loops.sort(function (a, b) { return Math.abs(signedArea(b)) - Math.abs(signedArea(a)); });
        cache[key] = loops;
        return loops;
      }
      function templateLoops() {
        if (!template) {
          if (!baseMask) baseMask = raster(paintBase);
          var t = minus(minus(baseMask, raster(function (x) { paintSlots(x, 0); })), raster(function (x) { paintHoles(x, 0); }));
          template = contours(t);
        }
        return template;
      }
      function tornLoop(loop, seedN) {
        var res = resample(loop, 0.15);
        var prof = G.edgeProfile('torn', { len: res.perim, dx: res.d, seed: seedN, paper: 'printer' });
        var pts = [], lip = [];
        res.pts.forEach(function (p, i) {
          var o = prof.y[i % prof.n];
          pts.push([p[0] + res.nrm[i][0] * o, p[1] + res.nrm[i][1] * o]); lip.push(prof.lip ? prof.lip[i % prof.n] : 0);
        });
        var fib = G.edgeFibres(res.perim, G.PAPERS.printer.fibreMm, seedN, 0.8).map(function (fb) {
          var i = Math.min(res.pts.length - 1, Math.floor(fb.s / res.d)), n = res.nrm[i], p = pts[i];
          var ca = Math.cos(fb.ang), sa = Math.sin(fb.ang), dx = n[0] * ca - n[1] * sa, dy = n[1] * ca + n[0] * sa;
          return { x0: p[0] - n[0] * 0.15, y0: p[1] - n[1] * 0.15, x1: p[0] + dx * fb.len, y1: p[1] + dy * fb.len };
        });
        return { pts: pts, lip: lip, fib: fib };
      }

      function draw(ctx, w, h, col) {
        /* the snowflake lies straight on the green band */
        var r = G.skillAt(skill).r, ph = G.beyondPhysicsScale(G.skillAt(skill).v);
        var lim = { radius: limit('radius', r, ph), spike: limit('spike', r, ph), gap: limit('gap', r, ph), hole: limit('hole', r, ph) };
        Object.keys(out).forEach(function (kk) { out[kk].textContent = isFinite(lim[kk]) ? fmtTrim(lim[kk]) + ' ' + L.mm : L.skip; });
        var key = tool + '|' + skill, loops = result(key, lim);
        var k = Math.min(w, h - 56) / 118, cx = w / 2, cy = h / 2;
        var toPx = function (p) { return [cx + p[0] * k, cy + p[1] * k]; };
        if (!loops.length) return;
        var outer, holes = loops.slice(1).map(function (lp) { return lp.map(toPx); });
        if (tool === 'tear') {
          var tl = tornLoop(loops[0], 29 + skill);
          var opx = tl.pts.map(toPx);
          outer = olFrom(opx, tl.lip.map(function (v) { return v * k; }), true,
            tl.fib.map(function (fb) { var a = toPx([fb.x0, fb.y0]), b = toPx([fb.x1, fb.y1]); return { x: a[0], y: a[1], x2: b[0], y2: b[1] }; }));
        } else {
          outer = olFrom(loops[0].map(toPx));
        }
        G.drawPiece(ctx, outer, { fill: col.pWhite, core: col.pCore, pxPerMm: k, lift: 0.1, mottle: 0.25 });
        /* holes: the green card shows through, with the paper's shadow on the hole's upper-left rim */
        holes.forEach(function (hp) {
          ctx.save(); G.ctxPath(ctx, hp, true); ctx.clip();
          ctx.fillStyle = col.band; ctx.fillRect(0, 0, w, h);
          [[2.2, 'rgba(11, 10, 9, 0.35)'], [1.1, 'rgb(11, 10, 9)']].forEach(function (s) {
            ctx.beginPath(); ctx.rect(-10, -10, w + 20, h + 20);
            hp.forEach(function (p, i) { var q = [p[0] + s[0] * G.LIGHT.dx, p[1] + s[0] * G.LIGHT.dy]; if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
            ctx.closePath(); ctx.fillStyle = s[1]; ctx.fill('evenodd');
          });
          ctx.restore();
        });
        /* printed template lines that stayed on the piece */
        ctx.save();
        ctx.beginPath();
        [outer.pts].concat(holes).forEach(function (lp) { lp.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); }); ctx.closePath(); });
        ctx.clip('evenodd');
        ctx.strokeStyle = G.alpha(col.onPaper, 0.42); ctx.lineWidth = 0.9;
        templateLoops().forEach(function (lp) { G.ctxPath(ctx, lp.map(toPx), true); ctx.stroke(); });
        ctx.restore();
        /* labels on the green next to their features (positions in mm, chosen in the gaps between arms), short leaders */
        var light = col.bandInk;
        function lab(text, at, align, feat) {
          var f = toPx(feat), p = toPx(at), tx = p[0], ty = p[1];
          ctx.save();
          ctx.font = '650 13px Figtree, system-ui, sans-serif';
          var tw = ctx.measureText(text).width;
          tx = align === 'left' ? G.clamp(tx, 4, w - 4 - tw) : align === 'right' ? G.clamp(tx, 4 + tw, w - 4) : G.clamp(tx, 4 + tw / 2, w - 4 - tw / 2);
          var mx = align === 'left' ? tx - 3 : align === 'right' ? tx + 3 : tx, my = align === 'center' ? ty + (f[1] > ty ? 8 : -8) : ty;
          /* two-tone leader: a dark casing shows on the paper, the light core on the green */
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(f[0], f[1]);
          ctx.strokeStyle = G.alpha(col.crevice, 0.55); ctx.lineWidth = 3; ctx.stroke();
          ctx.strokeStyle = light; ctx.lineWidth = 1; ctx.stroke();
          ctx.beginPath(); ctx.arc(f[0], f[1], 3, 0, 2 * Math.PI); ctx.fillStyle = light; ctx.fill();
          ctx.strokeStyle = G.alpha(col.crevice, 0.7); ctx.lineWidth = 1.2; ctx.stroke(); ctx.restore();
          G.ctxText(ctx, text, tx, ty, light, align, 13, 650);
        }
        var b0 = BRANCH[0];
        lab(L.slots, [52, -24.5], 'left', rot([49, 0], armAngle(1)));
        lab(L.spikes, [-44, -4.7], 'right', rot([b0.rb + b0.L * 0.7071 - 1, -(6 + b0.L * 0.7071 - 1.5)], armAngle(5)));
        lab(L.holes, rot([49, 0], G.rad(60)), 'center', rot([HOLES[0].x, 0], armAngle(2)));
        lab(L.corners, rot([49, 0], G.rad(120)), 'center', rot([17.3, 0], G.rad(129.3)));
      }

      var stage = G.stage(fig.querySelector('.fig-art'), { height: function (w) { return w < 560 ? w * 1.08 : Math.min(600, w * 0.6); }, min: 300, max: 600 }, draw);
      G.bind('hand-detail-skill', skillName, function (v) { skill = v | 0; stage.redraw(); });
      G.radio('hand-detail-tool', function (v) { tool = v; stage.redraw(); });
    });

    /* ------------------------------------------------------------ hand-ladder: one ladder, five names */
    G.figure('hand-ladder', function (fig, L) {
      var sel = 2;
      var R5 = [0, 0.25, 0.5, 0.75, 1];
      var EV_LO = [4, 1.5, 0.25, 0.15, 0.02], EV_HI = [6, 4, 0.7, 0.25, 0.02];   /* gross events per 100 mm [E] */
      var HB_LO = [3, 2, 1, 0.5, 0.25], HB_HI = [6, 3, 1, 1, 0.25];             /* scissors half-band, mm [E] */
      var oName = byId('hand-ladder-name'), oR = byId('hand-ladder-r'), oEv = byId('hand-ladder-events'), oHb = byId('hand-ladder-band');
      function measure(svg, str, cls) { var t = G.text(svg, -999, -999, str, cls); var l = t.getComputedTextLength ? t.getComputedTextLength() : str.length * 7; svg.removeChild(t); return l; }

      function draw(svg, w, h) {
        var top = 40, bot = 22, Y = function (v) { return top + (1 - v) * (h - top - bot); };
        var nameW = 0, anchW = 0;
        G.SKILLS.forEach(function (s) { nameW = Math.max(nameW, measure(svg, s.name, 'lab-big')); });
        [L.a5, L.a7, L.adult1, L.adult2, L.expert].forEach(function (s) { anchW = Math.max(anchW, measure(svg, s, '')); });
        var lw = Math.min(w, 620), ox = (w - lw) / 2;
        var xr = ox + anchW + 12, xNum = xr + 6, xName = ox + lw - nameW - 2, rulR = xName - 8, rulL = rulR - 18, xc0 = xNum + 32;
        G.text(svg, xr, 14, L.rlab, 'lab-soft', 'middle');
        G.text(svg, (rulL + rulR) / 2, 14, L.llab, 'lab-soft', 'middle');
        /* research index axis */
        G.svg('line', { x1: xr, y1: Y(0), x2: xr, y2: Y(1), stroke: 'var(--ink)', 'stroke-width': 1.5 }, svg);
        R5.forEach(function (rv) {
          G.svg('line', { x1: xr - 4, y1: Y(rv), x2: xr + 4, y2: Y(rv), stroke: 'var(--ink)' }, svg);
          G.text(svg, xNum, Y(rv) + 4, G.fmt(rv, 2), 'lab-soft', 'start');
        });
        [[0.25, [L.a5]], [0.5, [L.a7]], [0.75, [L.adult1, L.adult2]], [1, [L.expert]]].forEach(function (a) {
          a[1].forEach(function (str, i) { G.text(svg, xr - 9, Y(a[0]) + 4 + (i - (a[1].length - 1) / 2) * 14, str, '', 'end'); });
        });
        /* the ruler: a strip of card with ticks */
        G.svgPiece(svg, { pts: [[rulL, Y(1) - 10], [rulR, Y(1) - 10], [rulR, Y(0) + 10], [rulL, Y(0) + 10]] }, { fill: 'var(--p-white)' });
        var ticks = '';
        for (var t = 0; t <= 50; t++) { var v = t / 50, len = t % 5 ? 4 : 7; ticks += 'M' + (rulR - len) + ' ' + Y(v).toFixed(2) + 'H' + rulR; }
        G.svg('path', { d: ticks, stroke: 'var(--p-ink)', 'stroke-width': 0.8, opacity: 0.55 }, svg);
        G.SKILLS.forEach(function (s, i) {
          var on = i === sel, yv = Y(s.v);
          G.svg('line', { x1: xc0, y1: Y(s.r), x2: rulL, y2: yv, stroke: on ? 'var(--accent)' : 'var(--line)', 'stroke-width': on ? 2.5 : 1 }, svg);
          G.svg('line', { x1: rulL + 2, y1: yv, x2: rulR, y2: yv, stroke: 'var(--p-ink)', 'stroke-width': on ? 2 : 1.2 }, svg);
          G.text(svg, xName, yv + 4, s.name, on ? 'lab-big' : '', 'start', on ? { style: 'fill: var(--accent)' } : null);
        });
        var s0 = G.SKILLS[sel];
        G.svg('circle', { cx: xr, cy: Y(s0.r), r: 5, fill: 'var(--accent)' }, svg);
        G.svg('path', { d: 'M' + (rulL - 1) + ' ' + Y(s0.v) + 'l-9 -6v12z', fill: 'var(--accent)' }, svg);
      }
      function update() {
        var s = G.SKILLS[sel], gs = s.grossScale == null ? 1 : s.grossScale;
        oName.textContent = s.name;
        oR.textContent = G.fmt(s.r, 2);
        oEv.textContent = rangeText(G.interp(R5, EV_LO, s.r) * gs, G.interp(R5, EV_HI, s.r) * gs);
        oHb.textContent = rangeText(G.interp(R5, HB_LO, s.r) * gs, G.interp(R5, HB_HI, s.r) * gs);
      }
      var stage = G.svgStage(fig.querySelector('.fig-art'), { height: function () { return 450; }, min: 420, max: 470 }, draw);
      G.bind('hand-ladder-skill', skillName, function (v) { sel = v | 0; update(); stage.redraw(); });
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { stage.redraw(); });
    });
  });
})();
