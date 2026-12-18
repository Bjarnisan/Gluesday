/* ch-blades.js: "Scissors and blades" chapter.
   Figures: blades-section, blades-strokes, blades-closeup, blades-precision.
   Local helpers (not in site.js): line intersection and a mitred offset polygon for the star; a lognormal draw from
   a median and a 10-90 % range; 180-degree point rotation for the mirror-image halves. */
(function () {
  'use strict';
  if (!window.G) return;

  G.chapter('blades', function (section, G) {
    var byId = function (id) { return document.getElementById(id); };
    var CSS_PX_PER_MM = 96 / 25.4;

    /* ------------------------------------------------------------ local helpers */
    function cross(a, b) { return a[0] * b[1] - a[1] * b[0]; }
    function intersect(p, d, q, e) {
      var den = cross(d, e);
      if (Math.abs(den) < 1e-9) return [q[0], q[1]];
      var t = cross([q[0] - p[0], q[1] - p[1]], e) / den;
      return [p[0] + d[0] * t, p[1] + d[1] * t];
    }
    function signedArea(pts) {
      var a = 0;
      for (var i = 0; i < pts.length; i++) { var p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
      return a / 2;
    }
    /* Lognormal draw with a given median and 10th/90th percentiles. */
    function logn(r, med, p10, p90) {
      var sig = Math.log(p90 / p10) / 2.563;
      return med * Math.exp(r.gauss() * sig);
    }
    function normalsOf(pts) {
      var sg = signedArea(pts) > 0 ? 1 : -1, n = pts.length, out = [];
      for (var i = 0; i < n; i++) {
        var p = pts[(i - 1 + n) % n], q = pts[(i + 1) % n], tx = q[0] - p[0], ty = q[1] - p[1], l = Math.hypot(tx, ty) || 1;
        out.push([ty / l * sg, -tx / l * sg]);
      }
      return out;
    }
    function olFrom(pts) {
      var lip = [], torn = [];
      for (var i = 0; i < pts.length; i++) { lip.push(0); torn.push(false); }
      return { pts: pts, lip: lip, normals: normalsOf(pts), torn: torn, fibres: [] };
    }

    /* ------------------------------------------------------------ blades-section: press, then crack */
    G.figure('blades-section', function (fig, L) {
      var travel = 0.3, tMm = 0.3;
      var SEP0 = 0.68, SEP1 = 0.73, ROLL = 0.4;     /* Mitsomwang & Nagasawa 2014 */
      var oRoll = byId('blades-section-roll'), oMax = byId('blades-section-rollmax');
      var M = 400;                                    /* px per mm, same for both sheets */
      var H = 420;

      function rot(p, c) { return [2 * c[0] - p[0], 2 * c[1] - p[1]]; }
      function jag(a, b, n, amp, seed) {
        var r = G.rng(seed), out = [];
        for (var i = 1; i < n; i++) {
          var t = i / n, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
          var o = (r() - 0.5) * 2 * amp;
          out.push([a[0] + dx * t - dy / l * o, a[1] + dy * t + dx / l * o]);
        }
        return out;
      }
      function rollCurve(xe, yTop, R, a, reverse) {
        /* quarter ellipse from (xe, yTop + R) to (xe + a, yTop): the rounded top corner of the right part */
        var pts = [];
        for (var i = 0; i <= 12; i++) {
          var th = i / 12 * Math.PI / 2;
          pts.push([xe + a - a * Math.cos(th), yTop + R - R * Math.sin(th)]);
        }
        return reverse ? pts.reverse() : pts;
      }

      function draw(svg, w, h) {
        var t = tMm * M, x0 = Math.round(w / 2), g = 3, p = travel, d = p * t;
        var y0 = Math.round((h - 2 * t) / 2) - 6, Wl = -20, Wr = w + 20;
        var R = Math.min(p, ROLL) * t, R0 = ROLL * t, a = Math.max(4, 1.5 * R), a0 = 1.5 * R0;
        var defs = G.svg('defs', null, svg);
        var grad = G.svg('linearGradient', { id: 'blades-section-steel', x1: 0, y1: 0, x2: 1, y2: 1 }, defs);
        G.svg('stop', { offset: 0, style: 'stop-color: var(--p-news)' }, grad);
        G.svg('stop', { offset: 1, style: 'stop-color: var(--p-black); stop-opacity: 0.75' }, grad);
        var separated = p >= SEP1;
        var shapes = [];                                /* [{ poly, fibres }] */
        var nF = Math.max(4, Math.round(t / 7));

        if (!separated) {
          var top = [[Wl, y0 + d], [x0 - g, y0 + d]].concat(rollCurve(x0 - g, y0, R, a)).concat([[Wr, y0]]);
          var C = [x0, y0 + (t + d) / 2];
          var bot = top.map(function (q) { return rot(q, C); });
          var poly = top.concat(bot);
          var s = 0.35 * t + 4, fib = [];
          for (var k = 1; k < nF; k++) {
            var z = k / nF, line = [];
            for (var x = Wl; x <= Wr; x += 3) {
              var u = 1 - G.smooth(x0 - g - s, x0 + g + s, x);
              line.push([x, y0 + d * u + z * t]);
            }
            fib.push(line);
          }
          shapes.push({ poly: poly, fibres: fib });
        } else {
          var yS = y0 + SEP1 * t, frac = jag([x0 - g, yS], [x0 + g, y0 + t], 6, 2.2, 7);
          var right = [[Wr, y0]].concat(rollCurve(x0 - g, y0, R0, a0, true)).concat([[x0 - g, yS]]).concat(frac).concat([[x0 + g, y0 + t], [Wr, y0 + t]]);
          var Cs = [x0, y0 + (t + SEP1 * t) / 2], shift = (p - SEP1) * t;
          var left = right.map(function (q) { var r2 = rot(q, Cs); return [r2[0], r2[1] + shift]; });
          var fr = [], fl = [];
          for (var k2 = 1; k2 < nF; k2++) {
            var z2 = k2 / nF, ln = [];
            for (var x2 = x0 - g - 2; x2 <= Wr; x2 += 3) {
              var bump = 1 - G.smooth(x0 - g, x0 - g + a0 + 0.3 * t, x2);
              ln.push([x2, y0 + z2 * t + R0 * (1 - z2) * bump * 0.9]);
            }
            fr.push(ln);
            fl.push(ln.map(function (q) { var r3 = rot(q, Cs); return [r3[0], r3[1] + shift]; }));
          }
          shapes.push({ poly: right, fibres: fr }, { poly: left, fibres: fl });
        }

        /* blades (steel, lit from the upper left) */
        var bw = Math.min(x0 - 6, 300);
        var upper = [[x0 - g, y0 + d], [x0 - g, -10], [x0 - g - bw, -10], [x0 - g - bw, y0 + d - 26], [x0 - g - bw + 30, y0 + d]];
        var lower = [[x0 + g, y0 + t], [x0 + g + bw - 30, y0 + t], [x0 + g + bw, y0 + t + 26], [x0 + g + bw, h + 10], [x0 + g, h + 10]];

        /* the sheet(s) */
        shapes.forEach(function (sh, i) {
          var cid = 'blades-section-clip-' + i;
          var cp = G.svg('clipPath', { id: cid }, defs);
          G.svg('path', { d: G.pathD(sh.poly, true) }, cp);
          G.svgPiece(svg, { pts: sh.poly }, { fill: 'var(--p-white)', offPx: 1.2 });
          var gF = G.svg('g', { 'clip-path': 'url(#' + cid + ')', stroke: 'var(--p-ink)', 'stroke-opacity': 0.28, 'stroke-width': 1, fill: 'none' }, svg);
          sh.fibres.forEach(function (ln) { G.svg('path', { d: G.pathD(ln) }, gF); });
          /* a fine outline so the white sheet reads on a white figure */
          G.svg('path', { d: G.pathD(sh.poly, true), fill: 'none', stroke: 'var(--p-ink)', 'stroke-opacity': 0.55, 'stroke-width': 1, 'stroke-linejoin': 'round' }, svg);
        });
        if (!separated && p >= SEP0) {
          var f = G.clamp((p - SEP0) / (SEP1 - SEP0), 0, 1), A = [x0 - g, y0 + d], B = [x0 + g, y0 + t];
          var end = [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f];
          G.svg('path', { d: G.pathD([A].concat(jag(A, end, 5, 1.8, 7)).concat([end])), stroke: 'var(--crevice)', 'stroke-width': 1.6, fill: 'none' }, svg);
        }
        [upper, lower].forEach(function (bl) {
          G.svg('path', { d: G.pathD(bl, true), fill: 'url(#blades-section-steel)', stroke: 'var(--crevice)', 'stroke-width': 1 }, svg);
        });
        /* a highlight on the upper-left of each blade face */
        G.svg('path', { d: 'M' + (x0 - g - bw + 2) + ' ' + (y0 + d - 26) + 'V-10', stroke: '#fff', 'stroke-opacity': 0.5, 'stroke-width': 1.5 }, svg);
        G.svg('path', { d: 'M' + (x0 + g + 1.5) + ' ' + (h + 10) + 'V' + (y0 + t + 1.5) + 'H' + (x0 + g + bw - 30), stroke: '#fff', 'stroke-opacity': 0.5, 'stroke-width': 1.5, fill: 'none' }, svg);

        /* labels in place */
        var stage = p < ROLL ? L.stage1 : p < SEP0 ? L.stage2 : p < SEP1 ? L.stage3 : L.stage4;
        G.text(svg, x0 + 12, 20, stage, 'lab-big', 'start', { style: 'fill: var(--accent)' });
        G.text(svg, x0 + 12, 44, L.upper, '', 'start');
        G.arrow(svg, x0 + 10, 40, x0 - g - 8, 40);
        G.text(svg, x0 - 12, h - 18, L.lower, '', 'end');
        G.arrow(svg, x0 - 10, h - 22, x0 + g + 8, h - 22);
        var onPaperHalo = { style: 'paint-order: stroke; stroke: var(--p-white); stroke-width: 4px; stroke-linejoin: round' };
        G.text(svg, w - 12, y0 + t / 2 + 4, separated ? L.piece : L.fibres, 'lab-paper', 'end', onPaperHalo);
        if (R > 3 || separated) {
          var rr = separated ? R0 : R, aa = separated ? a0 : a;
          var rx = x0 - g + aa * 0.35, ry = y0 + rr * 0.2;
          G.text(svg, x0 + aa + 24, y0 - 16, L.roll, '', 'start');
          G.svg('line', { x1: x0 + aa + 22, y1: y0 - 19, x2: rx + 2, y2: ry - 2, stroke: 'currentColor', 'stroke-width': 1 }, svg);
        }
        if (!separated && p >= SEP0) {
          var cy = y0 + (d + t) / 2;
          G.text(svg, x0 - 24, y0 + t + d + 30, L.crack, 'lab-big', 'end');
          G.svg('line', { x1: x0 - 22, y1: y0 + t + d + 22, x2: x0 - 3, y2: cy + 3, stroke: 'currentColor', 'stroke-width': 1 }, svg);
        }
        if (separated) {
          var shift2 = (p - SEP1) * t, lb = y0 + t + SEP1 * t + shift2;
          /* the offcut's roll-over is on its underside, the mirror of the piece's */
          G.text(svg, x0 - 24, lb + 28, L.roll, '', 'end');
          G.svg('line', { x1: x0 - 22, y1: lb + 20, x2: x0 + g - a0 * 0.35, y2: lb - R0 * 0.2, stroke: 'currentColor', 'stroke-width': 1 }, svg);
          G.text(svg, 12, y0 + SEP1 * t + shift2 + t / 2 + 4, L.offcut, 'lab-paper', 'start', onPaperHalo);
          var ry2 = y0 + Math.max(0.3 * t, 14);
          G.text(svg, x0 + 22, ry2, L.rough, 'lab-paper', 'start', onPaperHalo);
          G.svg('line', { x1: x0 + 20, y1: ry2 + 2, x2: x0 + 3, y2: y0 + (1 + SEP1) / 2 * t, stroke: 'var(--p-ink)', 'stroke-width': 1 }, svg);
        }
        /* scale */
        var sb = 0.1 * M, sx = 12, sy = h - 46;
        G.svg('path', { d: 'M' + sx + ' ' + sy + 'h' + sb + 'M' + sx + ' ' + (sy - 4) + 'v8M' + (sx + sb) + ' ' + (sy - 4) + 'v8', stroke: 'currentColor', 'stroke-width': 1.5, fill: 'none' }, svg);
        G.text(svg, sx + sb + 6, sy + 4, '0.1 ' + L.mm + '  ×' + G.fmt(M / CSS_PX_PER_MM, 0), 'lab-soft', 'start');

        oRoll.textContent = G.fmt(Math.min(p, ROLL) * tMm * 1000, 0);
        oMax.textContent = G.fmt(ROLL * tMm * 1000, 0);
      }
      var stage = G.svgStage(fig.querySelector('.fig-art'), { height: function () { return H; }, min: H, max: H }, draw);
      G.bind('blades-section-travel', function (v) { return G.fmt(v, 0) + ' % of t'; }, function (v) { travel = v / 100; stage.redraw(); });
      G.radio('blades-section-stock', function (v) { tMm = parseFloat(v); stage.redraw(); });
    });

    /* ------------------------------------------------------------ blades-strokes: strokes, restarts, overcuts */
    G.figure('blades-strokes', function (fig, L) {
      var skill = '0';
      /* Gluesday today, measured on its own cuts (measure-edges tables) [M] */
      var DATA = {
        '0': { sd: 1.709, bias: 2.802, spacing: [8.1, 5, 17.6], step: [0.468, 0.2, 1.209], oc: 0.97, ocLen: [4.02, 2.21, 5.77] },
        '0.5': { sd: 0.499, bias: 0.385, spacing: [20.1, 13.3, 48.8], step: [0.208, 0.09, 0.476], oc: 0.69, ocLen: [2.02, 1.25, 2.75] },
        '1': { sd: 0.032, bias: -0.086, spacing: [62.8, 25.3, 74.5], step: [0.041, 0.02, 0.06], oc: 0.16, ocLen: [0.34, 0.24, 0.42] }
      };
      var says = { '0': byId('blades-strokes-say-0'), '0.5': byId('blades-strokes-say-05'), '1': byId('blades-strokes-say-1') };
      var RO = 40, RI = RO / Math.sqrt(3);
      var target = [];
      for (var k = 0; k < 12; k++) { var an = G.rad(-90 + k * 30), rr = k % 2 ? RI : RO; target.push([rr * Math.cos(an), rr * Math.sin(an)]); }
      var cache = {};

      function build(key) {
        if (cache[key]) return cache[key];
        var D = DATA[key], r = G.rng(G.hash(11, key)), n = target.length;
        var sg = signedArea(target) > 0 ? 1 : -1, dirs = [], nrm = [], i;
        for (i = 0; i < n; i++) {
          var A = target[i], B = target[(i + 1) % n], l = Math.hypot(B[0] - A[0], B[1] - A[1]);
          dirs.push([(B[0] - A[0]) / l, (B[1] - A[1]) / l]);
          nrm.push([dirs[i][1] * sg, -dirs[i][0] * sg]);
        }
        var perim = 0, Ls = [];
        for (i = 0; i < n; i++) { var Li = Math.hypot(target[(i + 1) % n][0] - target[i][0], target[(i + 1) % n][1] - target[i][1]); Ls.push(Li); perim += Li; }
        /* the hand's wander, scaled to the measured SD around the measured mean bias; its shape is a drawing choice */
        var wob = G.selfAffine({ n: 2048, dx: perim / 2048, H: 0.6, lMin: 10, lMax: 100, rms: 1, seed: G.hash(5, key) });
        /* each edge is a run of straight strokes in (u along the line, o out from it) */
        var edges = [], s0 = 0;
        for (i = 0; i < n; i++) {
          var Le = Ls[i], u = 0, strokes = [], first = true;
          while (u < Le - 1e-6) {
            var len = Math.min(Le - u, Math.max(1.5, logn(r, D.spacing[0], D.spacing[1], D.spacing[2])));
            if (Le - (u + len) < 1.5) len = Le - u;
            var stp = first ? 0 : (r() < 0.5 ? -1 : 1) * logn(r, D.step[0], D.step[1], D.step[2]);
            var oa = D.bias + D.sd * G.sampleLoop(wob, (s0 + u) / perim), ob = D.bias + D.sd * G.sampleLoop(wob, (s0 + u + len) / perim);
            strokes.push({ u0: u, o0: oa + stp, u1: u + len, o1: ob, step: stp });
            u += len; first = false;
          }
          edges.push(strokes); s0 += Le;
        }
        function world(i, uu, o) { var A = target[i]; return [A[0] + dirs[i][0] * uu + nrm[i][0] * o, A[1] + dirs[i][1] * uu + nrm[i][1] * o]; }
        function strokeLine(i, s) { var a = world(i, s.u0, s.o0), b = world(i, s.u1, s.o1), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { p: a, d: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }; }
        /* corners: where the last stroke of one edge meets the first stroke of the next. When the two strokes are
           nearly parallel that point runs far out into a needle, so the corner is chopped straight across instead. */
        var V = [], chop = [];
        for (i = 0; i < n; i++) {
          var j = (i - 1 + n) % n, sj = edges[j][edges[j].length - 1], si = edges[i][0];
          var la = strokeLine(j, sj), lb = strokeLine(i, si), P = intersect(la.p, la.d, lb.p, lb.d);
          var lim = 2.2 * Math.max(Math.abs(sj.o1), Math.abs(si.o0)) + 1;
          if (Math.hypot(P[0] - target[i][0], P[1] - target[i][1]) > lim) {
            var A2 = world(j, sj.u1, sj.o1), B2 = world(i, si.u0, si.o0);
            V.push([(A2[0] + B2[0]) / 2, (A2[1] + B2[1]) / 2]); chop.push([A2, B2]);
          } else { V.push(P); chop.push(null); }
        }
        var pts = [], steps = [];
        for (i = 0; i < n; i++) {
          var st = edges[i];
          if (chop[i]) pts.push(chop[i][0], chop[i][1]); else pts.push(V[i]);
          for (var q = 0; q < st.length; q++) {
            if (q > 0) {
              var a0 = world(i, st[q].u0, st[q].o0);
              pts.push(a0);
              steps.push({ at: world(i, st[q].u0, st[q].o0 - st[q].step / 2), h: Math.abs(st[q].step), n: nrm[i], edge: i });
            }
            if (q < st.length - 1) pts.push(world(i, st[q].u1, st[q].o1));
          }
        }
        /* overcuts: at concave corners (odd vertices), the blade runs on along the incoming edge */
        var overcuts = [];
        for (i = 1; i < n; i += 2) {
          var rOc = r(), lOc = Math.min(8.92, logn(r, D.ocLen[0], D.ocLen[1], D.ocLen[2]));
          if (rOc < D.oc) { var din = dirs[(i - 1 + n) % n]; overcuts.push({ a: V[i], b: [V[i][0] + din[0] * lOc, V[i][1] + din[1] * lOc], len: lOc, corner: i }); }
        }
        cache[key] = { pts: pts, steps: steps, overcuts: overcuts, V: V };
        return cache[key];
      }

      function draw(ctx, w, h, col) {
        ctx.fillStyle = col.pKraft; ctx.fillRect(0, 0, w, h);
        var c = build(skill), k = Math.min(w * 0.76, h - 24) / 100, cx = w / 2, cy = h / 2;
        var px = function (p) { return [cx + p[0] * k, cy + p[1] * k]; };
        var pts = c.pts.map(px);
        G.drawPiece(ctx, olFrom(pts), { fill: col.pWhite, pxPerMm: k, lift: 0.1, mottle: 0.3 });
        ctx.save(); G.ctxPath(ctx, pts, true); ctx.clip();
        ctx.strokeStyle = G.alpha(col.onPaper, 0.6); ctx.lineWidth = 1;
        G.ctxPath(ctx, target.map(px), true); ctx.stroke();
        ctx.restore();
        /* slits: a hairline crevice with a faint lit lip on the light side */
        c.overcuts.forEach(function (o) {
          var a = px(o.a), b = px(o.b);
          ctx.save(); ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(11, 10, 9, 0.9)'; ctx.lineWidth = 1.3;
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
          ctx.restore();
        });
        /* labels sit in the notches between the star's arms (right: restart, left: overcut) */
        var lc = col.onPaper;
        function leader(x1, y1, x2, y2) {
          ctx.save(); ctx.strokeStyle = lc; ctx.lineWidth = 1; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
          ctx.beginPath(); ctx.arc(x2, y2, 2.2, 0, 2 * Math.PI); ctx.fillStyle = lc; ctx.fill(); ctx.restore();
        }
        var best = null;
        c.steps.forEach(function (s) { if ((s.edge === 2 || s.edge === 3) && (!best || s.h > best.h)) best = s; });
        if (!best) c.steps.forEach(function (s) { var p = px(s.at); if (p[0] > cx && (!best || s.h > best.h)) best = s; });
        /* a big star: labels in the side notches; a small one: in the canvas corners */
        var wide = k >= 4;
        if (best && best.h * k >= 1.5) {
          var bp = px(best.at), nx = wide ? cx + (c.V[3][0] + 4) * k : w - 8, ny = wide ? cy - 2 : 16;
          G.ctxText(ctx, L.restart, nx, ny, lc, wide ? 'left' : 'right', 13, 650);
          leader(wide ? nx + 12 : nx - 26, ny + 9, bp[0] + best.n[0] * 2, bp[1] + best.n[1] * 2);
        }
        var oc = null;
        c.overcuts.forEach(function (o) { if (o.corner === 9) oc = o; });
        if (!oc) c.overcuts.forEach(function (o) { if (!oc || o.len > oc.len) oc = o; });
        if (oc && oc.len * k >= 3) {
          var oa2 = px(oc.a), ob2 = px(oc.b), mx = (oa2[0] + ob2[0]) / 2, my = (oa2[1] + ob2[1]) / 2;
          var inNotch = wide && oc.corner === 9;
          var lx = inNotch ? cx + (c.V[9][0] - 4) * k : 8, ly = inNotch ? cy - 2 : h - 16;
          G.ctxText(ctx, L.overcut, lx, ly, lc, inNotch ? 'right' : 'left', 13, 650);
          leader(inNotch ? lx - 12 : lx + 26, ly + (ly > my ? -9 : 9), mx, my);
        }
        /* printed-line label: top left, pointing at the line inside the piece */
        var lp = px([target[11][0] * 0.55 + target[0][0] * 0.45, target[11][1] * 0.55 + target[0][1] * 0.45]);
        var lx2 = wide ? Math.max(8, cx - 0.62 * RO * k - 60) : 8, ly2 = wide ? Math.max(16, cy - RO * k * 0.92) : 16;
        G.ctxText(ctx, L.line, lx2, ly2, lc, 'left', 12);
        leader(lx2 + 40, ly2 + 8, lp[0], lp[1]);
        /* 10 mm bar */
        var bx = w - 14 - 10 * k, by = h - 16;
        ctx.save(); ctx.strokeStyle = lc; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + 10 * k, by); ctx.moveTo(bx, by - 4); ctx.lineTo(bx, by + 4); ctx.moveTo(bx + 10 * k, by - 4); ctx.lineTo(bx + 10 * k, by + 4); ctx.stroke(); ctx.restore();
        G.ctxText(ctx, L.ten, bx + 5 * k, by - 11, lc, 'center', 12);
      }
      var stage = G.stage(fig.querySelector('.fig-art'), { height: function (w) { return w < 560 ? w * 0.95 : w * 0.56; }, min: 300, max: 540 }, draw);
      G.radio('blades-strokes-skill', function (v) {
        skill = v;
        Object.keys(says).forEach(function (key) { if (says[key]) says[key].hidden = key !== v; });
        stage.redraw();
      });
    });

    /* ------------------------------------------------------------ blades-closeup: each tool's mark, side by side */
    G.figure('blades-closeup', function (fig, L) {
      var loose = false;
      var K = 20 * CSS_PX_PER_MM, T_MM = 0.3;          /* x20, card 0.3 mm */
      var TOOLS = ['scissors', 'knife', 'laser', 'torn'];
      var cache = {};

      function edgeFor(tool, w, ye) {
        var key = tool + '|' + w + '|' + ye;
        if (cache[key]) return cache[key];
        var ext = 4 * K, kind = tool === 'laser' ? 'straight' : tool;
        var poly = [[-ext, -20], [w + ext, -20], [w + ext, ye], [-ext, ye]];
        var ol = G.outline(poly, { sides: ['straight', 'straight', kind, 'straight'], pxPerMm: K, seed: 23, skill: 2, paper: 'card', sizeMm: 100, fibreDensity: 1.4 });
        /* the cut edge alone, left to right, for rims and marks */
        var edge = [];
        ol.pts.forEach(function (p, i) { if (Math.abs(p[1] - ye) < 3 * K && p[1] > -10 && p[0] > -K && p[0] < w + K && ol.normals[i][1] > 0.5) edge.push({ p: p, n: ol.normals[i] }); });
        edge.sort(function (a, b) { return a.p[0] - b.p[0]; });
        cache[key] = { ol: ol, edge: edge };
        return cache[key];
      }

      function layout(w) {
        var cols = w >= 760 ? 4 : 2, gap = 10, pw = (w - (cols - 1) * gap) / cols, ph = cols === 4 ? 270 : 236;
        return { cols: cols, gap: gap, pw: pw, ph: ph, h: (4 / cols) * ph + (4 / cols - 1) * gap };
      }

      /* One tool's 3 mm stretch at x20 in a panel w x h with its own origin; labels in place, two short lines each. */
      function panel(ctx, tool, w, h, col, first, last) {
        ctx.fillStyle = col.pKraft; ctx.fillRect(0, 0, w, h);
        var ye = Math.round(h * (tool === 'torn' ? 0.46 : 0.4)), E = edgeFor(tool, Math.round(w), ye), lc = col.onPaper, i;
        G.drawPiece(ctx, E.ol, { fill: col.pWhite, core: col.pCore, pxPerMm: K, lift: 0.15, mottle: 0.4 });
        var line = E.edge.map(function (e) { return e.p; });
        var feat = null, featLab = null;
        ctx.save(); G.ctxPath(ctx, E.ol.pts, true); ctx.clip();
        if (tool === 'scissors' && !loose) {
          /* the rounded rim faces away from the lamp, so it reads a little darker toward the edge */
          var rim = 0.4 * T_MM * K;
          ctx.lineJoin = 'round';
          ctx.strokeStyle = G.alpha(col.crevice, 0.14); ctx.lineWidth = 2 * rim; G.ctxPath(ctx, line); ctx.stroke();
          ctx.strokeStyle = G.alpha(col.crevice, 0.16); ctx.lineWidth = rim; G.ctxPath(ctx, line); ctx.stroke();
          ctx.strokeStyle = G.alpha(col.crevice, 0.2); ctx.lineWidth = rim * 0.4; G.ctxPath(ctx, line); ctx.stroke();
          feat = line[Math.floor(line.length * 0.5)]; featLab = [L.rim, L.rimv];
        } else if (tool === 'scissors' && loose) {
          ctx.strokeStyle = G.alpha(col.crevice, 0.08); ctx.lineWidth = 0.5 * K; G.ctxPath(ctx, line); ctx.stroke();
        } else if (tool === 'laser') {
          /* char line, width wandering between 0.05 and 0.2 mm [E], with a paler scorch behind it; filled bands */
          var band = function (widthMm) {
            var top = E.edge.map(function (e) { var wv = widthMm(e.p[0] / K); return [e.p[0] - e.n[0] * wv * K, e.p[1] - e.n[1] * wv * K]; });
            return line.concat(top.reverse());
          };
          var charW = function (xm) { return G.clamp(0.05 + 0.15 * (0.5 + 0.5 * G.fbm1(xm / 1.5, 9, 3, 0.6)), 0.05, 0.2); };
          G.ctxPath(ctx, band(function (xm) { return charW(xm) + 0.12 + 0.06 * G.fbm1(xm / 2, 13, 2, 0.6); }), true);
          ctx.fillStyle = G.alpha(col.pScorch, 0.4); ctx.fill();
          G.ctxPath(ctx, band(charW), true);
          ctx.fillStyle = col.pChar; ctx.fill();
          feat = line[Math.floor(line.length * 0.5)]; featLab = [L.char, L.charv];
        }
        ctx.restore();
        if (tool === 'scissors' && loose) {
          /* single-fibre whiskers 0.2-0.4 mm, pulled out of the edge */
          var rw = G.rng(41), xMm = 0, wl = [];
          while (xMm * K < w) {
            xMm += rw.range(0.15, 0.6);
            var idx = Math.min(E.edge.length - 1, Math.max(0, Math.round(xMm * K / w * (E.edge.length - 1))));
            var e = E.edge[idx]; if (!e) break;
            var lenW = rw.range(0.2, 0.4) * K, ang = rw.range(-0.7, 0.7), nx = e.n[0], ny = e.n[1];
            var dx = nx * Math.cos(ang) - ny * Math.sin(ang), dy = ny * Math.cos(ang) + nx * Math.sin(ang);
            var bend = rw.range(-0.25, 0.25) * lenW;
            wl.push([e.p[0] - nx * 2, e.p[1] - ny * 2, e.p[0] + dx * lenW * 0.5 - dy * bend, e.p[1] + dy * lenW * 0.5 + dx * bend, e.p[0] + dx * lenW, e.p[1] + dy * lenW]);
          }
          ctx.save(); ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(11, 10, 9, 0.28)'; ctx.lineWidth = 1.6;
          wl.forEach(function (f) { ctx.beginPath(); ctx.moveTo(f[0] + 1, f[1] + 1.2); ctx.quadraticCurveTo(f[2] + 1, f[3] + 1.2, f[4] + 1, f[5] + 1.2); ctx.stroke(); });
          ctx.strokeStyle = col.pCore; ctx.lineWidth = 1.6;
          wl.forEach(function (f) { ctx.beginPath(); ctx.moveTo(f[0], f[1]); ctx.quadraticCurveTo(f[2], f[3], f[4], f[5]); ctx.stroke(); });
          ctx.restore();
          var wf = wl[Math.floor(wl.length * 0.5)];
          feat = wf ? [wf[4], wf[5]] : null; featLab = [L.whiskers, L.whiskersv];
        }
        if (tool === 'knife') { feat = line[Math.floor(line.length * 0.5)]; featLab = [L.clean, L.cleanv]; }
        function labelAt(text, pt, row) {
          /* centred under its feature, clamped inside the panel */
          var ty = h - 50 + row * 32;
          ctx.save(); ctx.font = '650 13px Figtree, system-ui, sans-serif';
          var tw = Math.max(ctx.measureText(text[0]).width, text[1] ? ctx.measureText(text[1]).width * 0.95 : 0); ctx.restore();
          var tx = G.clamp(pt[0], 6 + tw / 2, w - 6 - tw / 2);
          ctx.save(); ctx.strokeStyle = lc; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(tx, ty - 10); ctx.lineTo(pt[0], pt[1] + 3); ctx.stroke();
          ctx.beginPath(); ctx.arc(pt[0], pt[1], 2.5, 0, 2 * Math.PI); ctx.fillStyle = lc; ctx.fill();
          ctx.restore();
          G.ctxText(ctx, text[0], tx, ty, lc, 'center', 13, 650);
          if (text[1]) G.ctxText(ctx, text[1], tx, ty + 15, lc, 'center', 12);
        }
        if (tool === 'torn') {
          var li = 0, lv = 0;
          for (i = 0; i < E.ol.pts.length; i++) { var pp = E.ol.pts[i]; if (E.ol.torn[i] && pp[0] > w * 0.1 && pp[0] < w * 0.45 && E.ol.lip[i] > lv) { lv = E.ol.lip[i]; li = i; } }
          var lp = E.ol.pts[li], ln = E.ol.normals[li];
          var fb = E.ol.fibres.filter(function (f) { return f.x > w * 0.6 && f.x < w * 0.9; })[0];
          labelAt([L.lip], [lp[0] - ln[0] * lv * 0.5, lp[1] - ln[1] * lv * 0.5], 0);
          if (fb) labelAt([L.fibres], [fb.x2, fb.y2], 1);
        } else if (feat) {
          labelAt(featLab, feat, 0);
        }
        /* tool name on the paper; magnification in the first panel, scale bar in the last */
        G.ctxText(ctx, L['t' + tool] + (tool === 'scissors' ? (loose ? L.tloose : L.ttight) : ''), 10, 16, lc, 'left', 13, 650);
        if (first) G.ctxText(ctx, '×20 · ' + L.stock, 10, 34, lc, 'left', 12);
        if (last) {
          var bx = w - 12 - K, by = 34;
          ctx.save(); ctx.strokeStyle = lc; ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx + K, by); ctx.moveTo(bx, by - 4); ctx.lineTo(bx, by + 4); ctx.moveTo(bx + K, by - 4); ctx.lineTo(bx + K, by + 4); ctx.stroke(); ctx.restore();
          G.ctxText(ctx, L.mm1, bx + K / 2, by - 12, lc, 'center', 12);
        }
      }

      function draw(ctx, w, h, col) {
        var lay = layout(w);
        TOOLS.forEach(function (t, i) {
          var ox = (i % lay.cols) * (lay.pw + lay.gap), oy = Math.floor(i / lay.cols) * (lay.ph + lay.gap);
          ctx.save(); ctx.translate(ox, oy);
          ctx.beginPath(); ctx.rect(0, 0, lay.pw, lay.ph); ctx.clip();
          panel(ctx, t, lay.pw, lay.ph, col, i === 0, i === TOOLS.length - 1);
          ctx.restore();
        });
      }
      var stage = G.stage(fig.querySelector('.fig-art'), { height: function (w) { return layout(w).h; }, min: 260, max: 500 }, draw);
      G.bind('blades-closeup-loose', null, function (v) { loose = !!v; stage.redraw(); });
    });

    /* ------------------------------------------------------------ blades-precision: one log axis */
    G.figure('blades-precision', function (fig, L) {
      var LO = 0.005, HI = 10;
      /* a halo in the figure's colour keeps labels readable where they cross a line */
      var HALO = { style: 'paint-order: stroke; stroke: var(--fig); stroke-width: 4px; stroke-linejoin: round' };
      function draw(svg, w, h) {
        var x0 = 14, x1 = w - 16, lx = function (v) { return x0 + (Math.log(v) - Math.log(LO)) / (Math.log(HI) - Math.log(LO)) * (x1 - x0); };
        var rowY = [42, 104, 166, 228], axY = 276;
        /* grid and axis */
        [0.01, 0.1, 1, 10].forEach(function (v) {
          G.svg('line', { x1: lx(v), y1: 18, x2: lx(v), y2: axY, stroke: 'var(--grid)' }, svg);
          G.svg('line', { x1: lx(v), y1: axY, x2: lx(v), y2: axY + 5, stroke: 'var(--line)' }, svg);
          G.text(svg, lx(v), axY + 18, G.fmt(v, v < 0.1 ? 2 : v < 1 ? 1 : 0), 'lab-soft', 'middle');
        });
        G.svg('line', { x1: x0, y1: axY, x2: x1, y2: axY, stroke: 'var(--line)' }, svg);
        G.text(svg, x1, axY + 36, L.axis, 'lab-soft', 'end');
        /* the steadiest real hand, through every row */
        G.svg('line', { x1: lx(0.17), y1: 22, x2: lx(0.17), y2: axY, stroke: 'var(--real)', 'stroke-width': 2 }, svg);
        function row(i, label) {
          G.svg('line', { x1: x0, y1: rowY[i], x2: x1, y2: rowY[i], stroke: 'var(--grid)' }, svg);
          G.text(svg, x0, rowY[i] - 14, label, '', 'start', HALO);
        }
        function dots(i, vals, labs, color, dashed) {
          if (dashed) G.svg('line', { x1: lx(vals[vals.length - 1]), y1: rowY[i], x2: lx(vals[0]), y2: rowY[i], stroke: color, 'stroke-width': 2, 'stroke-dasharray': '6 4' }, svg);
          vals.forEach(function (v, j) {
            G.svg('circle', { cx: lx(v), cy: rowY[i], r: 5, fill: color }, svg);
            /* the middle name drops a line so neighbouring names never touch; names near an end are anchored inwards */
            var xv = lx(v), anc = xv < x0 + 60 ? 'start' : xv > x1 - 60 ? 'end' : 'middle';
            G.text(svg, anc === 'start' ? Math.max(x0, xv - 8) : anc === 'end' ? xv + 8 : xv, rowY[i] + (j === 1 ? 33 : 19), labs[j], 'lab-soft', anc, HALO);
          });
        }
        row(0, L.rowS); dots(0, [1.71, 0.50, 0.032], [L.s0, L.s05, L.s1], 'var(--today)', true);
        row(1, L.rowK); dots(1, [0.234, 0.100, 0.009], [L.s0, L.s05, L.s1], 'var(--today)', true);
        row(2, L.rowP);
        G.svg('line', { x1: lx(3), y1: rowY[2], x2: lx(6), y2: rowY[2], stroke: 'var(--next)', 'stroke-width': 8, 'stroke-linecap': 'round' }, svg);
        G.svg('circle', { cx: lx(1), cy: rowY[2], r: 5, fill: 'var(--next)' }, svg);
        G.svg('circle', { cx: lx(0.25), cy: rowY[2], r: 5, fill: 'var(--next)' }, svg);
        var tP0 = G.text(svg, lx(Math.sqrt(18)), rowY[2] + 19, L.p0, 'lab-soft', 'middle', HALO);
        G.text(svg, lx(1), rowY[2] + 33, L.p05, 'lab-soft', 'middle', HALO);
        /* the top level's name runs right from its dot; on narrow screens that reaches Daycare's name, so it then
           ends left of the dot instead */
        var tP1 = G.text(svg, lx(0.25) + 4, rowY[2] + 19, L.p1, 'lab-soft', 'start', HALO);
        var len = function (t, n) { return t.getComputedTextLength ? t.getComputedTextLength() || n * 6.2 : n * 6.2; };
        if (lx(0.25) + 4 + len(tP1, L.p1.length) > lx(Math.sqrt(18)) - len(tP0, L.p0.length) / 2 - 6) {
          tP1.setAttribute('x', lx(0.25) - 8); tP1.setAttribute('text-anchor', 'end');
        }
        /* the planned floor for every level below God-like */
        G.svg('line', { x1: lx(0.15), y1: rowY[2] - 8, x2: lx(0.15), y2: rowY[2] + 8, stroke: 'var(--next)', 'stroke-width': 3 }, svg);
        G.text(svg, lx(0.15) - 7, rowY[2] + 4, L.pfloor, 'lab-soft', 'end', HALO);
        row(3, L.rowR);
        [[3, L.practice, 33], [1, L.allowed, 19]].forEach(function (m) {
          G.svg('line', { x1: lx(m[0]), y1: rowY[3] - 7, x2: lx(m[0]), y2: rowY[3] + 7, stroke: 'var(--real)', 'stroke-width': 3 }, svg);
          G.text(svg, Math.min(lx(m[0]) + 30, x1), rowY[3] + m[2], m[1], 'lab-soft', 'end', HALO);
        });
        G.text(svg, lx(0.17) - 6, rowY[3] + 19, L.floor, 'lab-soft', 'end', HALO);
      }
      G.svgStage(fig.querySelector('.fig-art'), { height: function () { return 320; }, min: 320, max: 320 }, draw);
    });
  });
})();
