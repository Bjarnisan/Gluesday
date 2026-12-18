/* ch-fold.js: Folding chapter. Fold springback, crumple facets, the crumpled-ball size law, wet cockle and curl, droop.
   Numbers: PAPER_MECHANICS §10-§13 and insights_contact / insights_marks (springback angles, facet statistics, ball law,
   Kajanto cockle cells, gravity length). Light from the upper left everywhere; shadows fall down and to the right. */
(function () {
  'use strict';
  if (!window.G) return;

  G.chapter('fold', function (section, G) {
    /* ---------------------------------------------------------------- shared helpers */
    function polyArea(p) {
      var a = 0;
      for (var i = 0, n = p.length; i < n; i++) { var q = p[(i + 1) % n]; a += p[i][0] * q[1] - q[0] * p[i][1]; }
      return Math.abs(a) / 2;
    }
    /* Drop points closer than eps to the one before. */
    function cleanPoly(p) {
      var out = [];
      p.forEach(function (v) { var u = out[out.length - 1]; if (!u || Math.abs(u[0] - v[0]) + Math.abs(u[1] - v[1]) > 1e-9) out.push(v); });
      while (out.length > 1 && Math.abs(out[0][0] - out[out.length - 1][0]) + Math.abs(out[0][1] - out[out.length - 1][1]) < 1e-9) out.pop();
      return out;
    }
    /* Keep the part of a convex polygon where nx*x + ny*y <= c. */
    function clipHalf(p, nx, ny, c) {
      var out = [], n = p.length;
      for (var i = 0; i < n; i++) {
        var a = p[i], b = p[(i + 1) % n], da = nx * a[0] + ny * a[1] - c, db = nx * b[0] + ny * b[1] - c;
        if (da <= 0) out.push(a);
        if ((da < 0 && db > 0) || (da > 0 && db < 0)) { var t = da / (da - db); out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]); }
      }
      return cleanPoly(out);
    }
    /* Split a convex polygon by the line nx*x + ny*y = c; returns one or two polygons. */
    function splitPoly(p, nx, ny, c) {
      var a = clipHalf(p, nx, ny, c), b = clipHalf(p, -nx, -ny, -c);
      return [a, b].filter(function (q) { return q.length >= 3 && polyArea(q) > 1e-9; });
    }
    /* Corners: vertices where the outline turns by more than 8 degrees. */
    function corners(p) {
      var n = p.length, c = 0;
      for (var i = 0; i < n; i++) {
        var a = p[(i + n - 1) % n], b = p[i], d = p[(i + 1) % n];
        var ux = b[0] - a[0], uy = b[1] - a[1], vx = d[0] - b[0], vy = d[1] - b[1];
        if (Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)) > G.rad(8)) c++;
      }
      return c;
    }
    function stats(polys) {
      var sc = 0, tri = 0, ln = polys.map(function (p) { var k = corners(p); sc += k; if (k === 3) tri++; return Math.log(polyArea(p)); });
      var mu = ln.reduce(function (s, v) { return s + v; }, 0) / ln.length;
      var sd = Math.sqrt(ln.reduce(function (s, v) { return s + (v - mu) * (v - mu); }, 0) / ln.length);
      return { corners: sc / polys.length, tri: tri / polys.length, sigma: sd };
    }
    /* Ease a value toward a target over dur seconds with G.animate; jumps under reduced motion. */
    function tweener(el, dur, apply) {
      var from = 0, to = 0, cur = 0, t0 = -1;
      var anim = G.animate(el, function (t) {
        if (t0 < 0) t0 = t;
        var k = G.clamp((t - t0) / dur, 0, 1);
        cur = from + (to - from) * (1 - Math.pow(1 - k, 3));
        apply(cur);
        return k < 1;
      });
      return function (v, jump) {
        to = v;
        anim.stop();
        if (jump || G.reducedMotion) { cur = v; apply(cur); return; }
        from = cur; t0 = -1; anim.start();
      };
    }
    function edgeStrip(parent, pts, width, fill) {
      var d = G.pathD(pts);
      G.svg('path', { d: d, fill: 'none', stroke: 'var(--on-paper)', 'stroke-width': width + 1.6, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', opacity: 0.85 }, parent);
      G.svg('path', { d: d, fill: 'none', stroke: fill || 'var(--p-white)', 'stroke-width': width, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, parent);
    }
    function mottle(ctx, w, h, seed) {
      ctx.save(); ctx.globalAlpha = 0.5; ctx.fillStyle = G.mottlePattern(ctx, seed); ctx.fillRect(0, 0, w, h); ctx.restore();
    }

    /* ---------------------------------------------------------------- fold-spring: springback */
    G.figure('fold-spring', function (fig, L) {
      var MAT = { paper: 36, mylar: 50, pe: 118, foil: 0 };
      var mat = 'paper', released = true, phi = 36, ready = false, stage = null;
      var out = document.getElementById('fold-spring-angle');
      var setPhi = tweener(fig, 0.35, function (v) { phi = v; if (stage) stage.redraw(); });
      function sideScale(sw, sh) { return Math.min((sw - 40) / 62, (sh - 60) / 36, 6); }
      function sideH(w) { return 36 * Math.min((w - 40) / 62, 6) + 60; }
      function panelsH(w) { return 40 * Math.min((w - 12) / 2 / 50, 5) + 44; }

      /* A red strip glued on white card, seen at an angle: the lower half glued flat, the upper half folded back over
         it from a crease on the left and lifted at its free end by liftMm. Card mm: x right, y away from the viewer,
         z up. The free edge's shadow falls liftMm / tan 42 deg along the light; under a small gap it is a crevice. */
      var spanId = 0;
      function panel(svg, x0, y0, s3, liftMm, l1, l2) {
        var P = function (x, y, z) { return [x0 + (x + 0.5 * y) * s3, y0 + (36 - 0.5 * y - (z || 0)) * s3]; };
        var red = G.color(fig, '--p-red'), xc = 8, ya = 8, yb = 18;
        var th = Math.asin(G.clamp(liftMm / 20, 0, 1)), xf = xc + 20 * Math.cos(th), zf = liftMm;
        var off = zf / Math.tan(G.rad(42)), sx = off * G.LIGHT.dx, sy = -off * G.LIGHT.dy;
        var card = [P(0, 0), P(36, 0), P(36, 26), P(0, 26)], cid = 'fold-spring-card-' + (spanId++);
        G.svg('path', { d: G.pathD(card, true), fill: 'rgba(11,10,9,0.2)', transform: 'translate(2 2.6)' }, svg);
        G.svg('path', { d: G.pathD(card, true), fill: 'var(--p-white)', stroke: 'rgba(11,10,9,0.25)', 'stroke-width': 0.8 }, svg);
        var cp = G.svg('clipPath', { id: cid }, G.svg('defs', null, svg));
        G.svg('path', { d: G.pathD(card, true) }, cp);
        var g = G.svg('g', { 'clip-path': 'url(#' + cid + ')' }, svg);
        /* the glued half, flat on the card */
        G.svg('path', { d: G.pathD([P(xc, ya), P(xc + 20, ya), P(xc + 20, yb), P(xc, yb)], true), fill: 'var(--p-red)' }, g);
        /* the flap's shadow on the glued half and the card */
        G.svg('path', { d: G.pathD([P(xc, ya), P(xf + sx, ya + sy), P(xf + sx, yb + sy), P(xc, yb)], true), fill: 'rgba(11,10,9,' + (liftMm > 5 ? 0.24 : 0.4) + ')' }, g);
        /* the flap, lit from the upper left, with its crease and free edge */
        G.svg('path', { d: G.pathD([P(xc, ya), P(xf, ya, zf), P(xf, yb, zf), P(xc, yb)], true), fill: G.mix(red, 'rgb(255,255,255)', liftMm > 5 ? 0.12 : 0.04), stroke: 'rgba(11,10,9,0.4)', 'stroke-width': 0.8 }, svg);
        G.svg('line', { x1: P(xc, ya)[0], y1: P(xc, ya)[1], x2: P(xc, yb)[0], y2: P(xc, yb)[1], stroke: 'rgba(11,10,9,0.55)', 'stroke-width': 1.2 }, svg);
        var e0 = P(xf, ya, zf), e1 = P(xf, yb, zf);
        if (liftMm > 5) {
          /* the lift, measured from the glued half straight up to the free edge */
          var b0 = P(xf, ya, 0);
          G.svg('path', { d: 'M' + b0[0] + ' ' + b0[1] + 'L' + e0[0] + ' ' + e0[1], stroke: 'var(--ink)', 'stroke-width': 1.2, 'stroke-dasharray': '3 2' }, svg);
          G.text(svg, e0[0] + 6, (e0[1] + b0[1]) / 2 + 4, G.fmt(liftMm, 0) + ' ' + L.mm, 'halo', 'start', { 'font-weight': 650 });
        } else {
          G.svg('line', { x1: e0[0] + 1, y1: e0[1] + 1, x2: e1[0] + 1, y2: e1[1] + 1, stroke: 'rgba(11,10,9,0.75)', 'stroke-width': 1.4 }, svg);
          var lp = P(36, 4, 0);
          G.svg('line', { x1: (e0[0] + e1[0]) / 2 + 2, y1: (e0[1] + e1[1]) / 2 + 2, x2: lp[0] - 4, y2: lp[1] + 6, stroke: 'var(--ink)', 'stroke-width': 1 }, svg);
          G.text(svg, lp[0] - 2, lp[1] + 18, L.gap, 'halo', 'end', { 'font-weight': 650 });
        }
        var cx = x0 + 25 * s3, ty = y0 + 40 * s3 + 17;
        G.text(svg, cx, ty, l1, '', 'middle', { 'font-weight': 650 });
        G.text(svg, cx, ty + 16, l2, 'lab-soft', 'middle');
      }

      function draw(svg, w, h) {
        var wide = w >= 760, sw = wide ? Math.round(w * 0.56) : w, sh = wide ? h : Math.round(sideH(w));
        var s = sideScale(sw, sh), deskTop = sh - 26, tpx = 3, rc = 2.4, yb = deskTop - tpx / 2 - 0.6;
        var Lh = 40 * s, cx = Math.round(sw - 24 - 20 * s), x0 = cx - Lh, pr = G.rad(phi);
        G.svg('rect', { x: 0, y: deskTop, width: sw, height: 18, fill: 'var(--p-kraft)' }, svg);
        G.text(svg, 8, deskTop + 13, L.desk, 'lab-paper', 'start');
        /* where the flap lay when pressed */
        if (phi > 2) G.svg('line', { x1: cx, y1: yb - 2 * rc, x2: x0, y2: yb - 2 * rc, stroke: 'var(--ink-soft)', 'stroke-width': 1.2, 'stroke-dasharray': '5 4' }, svg);
        G.text(svg, x0, yb - 2 * rc - 9, L.pressed, phi > 2 ? 'lab-soft' : '', 'start');
        /* the strip: lower half on the desk, the crease's rounded shoulder, then the flap at angle phi */
        var pts = [[x0, yb], [cx, yb]], a0 = Math.PI / 2, a1 = pr - Math.PI / 2;
        for (var i = 1; i <= 12; i++) { var a = a0 + (a1 - a0) * i / 12; pts.push([cx + rc * Math.cos(a), yb - rc + rc * Math.sin(a)]); }
        var e = pts[pts.length - 1];
        pts.push([e[0] - Lh * Math.cos(pr), e[1] - Lh * Math.sin(pr)]);
        edgeStrip(svg, pts, tpx);
        /* the opening angle */
        if (phi > 1) {
          var ra = Math.min(Lh * 0.5, 90);
          G.svg('path', { d: 'M' + (cx - ra) + ' ' + yb + 'A' + ra + ' ' + ra + ' 0 0 1 ' + (cx - ra * Math.cos(pr)).toFixed(2) + ' ' + (yb - ra * Math.sin(pr)).toFixed(2), fill: 'none', stroke: 'var(--real)', 'stroke-width': 1.8 }, svg);
          var am = Math.PI + pr / 2, rr = ra + 18;
          G.text(svg, cx + rr * Math.cos(am), yb + rr * Math.sin(am) + 4, G.fmt(phi, 0) + '°', 'lab-big', 'middle', { style: 'fill: var(--real)' });
        } else if (released && mat === 'foil') {
          G.text(svg, cx - 10, yb - 2 * rc - 9, L.shut, '', 'end', { 'font-weight': 650 });
        }
        G.svg('line', { x1: cx + 12, y1: deskTop + 4, x2: cx + rc + 1, y2: yb - rc, stroke: 'var(--on-paper)', 'stroke-width': 1 }, svg);
        G.text(svg, cx + 14, deskTop + 13, L.crease, 'lab-paper', 'start');

        /* the two top views */
        var ix = wide ? sw + 20 : 0, iy = wide ? 8 : sh + 12, iw = wide ? w - ix : w, ih = h - iy;
        var slot = (iw - 12) / 2, s3 = Math.min(slot / 50, (ih - 44) / 40, 5), pw = 50 * s3;
        if (wide) iy += Math.max(0, (ih - 40 * s3 - 44) / 2);
        panel(svg, ix + (slot - pw) / 2, iy, s3, 20 * Math.sin(G.rad(36)), L.liftA, L.liftB);
        panel(svg, ix + slot + 12 + (slot - pw) / 2, iy, s3, 1, L.gapA, L.gapB);
      }

      stage = G.svgStage(fig.querySelector('.fig-art'), {
        height: function (w) { return w >= 760 ? 300 : sideH(w) + 12 + panelsH(w); }, min: 300, max: 640
      }, draw);
      function target() { return released ? MAT[mat] : 0; }
      G.bind('fold-spring-release', null, function (v) { released = !!v; setPhi(target(), !ready); });
      G.radio('fold-spring-mat', function (v) {
        mat = v; out.textContent = G.fmt(MAT[v], 0);
        document.getElementById('fold-spring-opens').hidden = !MAT[v];
        document.getElementById('fold-spring-shut').hidden = !!MAT[v];
        setPhi(target(), !ready);
      });
      ready = true;
    });

    /* ---------------------------------------------------------------- fold-crumple: facets */
    G.figure('fold-crumple', function (fig, L) {
      var n = 10, seed = 1, cache = null, outs = {};
      ['c-corners', 'c-tri', 'c-sigma', 'v-corners', 'v-tri', 'v-sigma'].forEach(function (k) { outs[k] = document.getElementById('fold-crumple-' + k); });

      function build() {
        var rg = G.rng(G.hash('fold-crumple', seed)), polys = [[[0, 0], [1, 0], [1, 1], [0, 1]]], i, j;
        /* isotropic random straight creases across the unit square */
        for (i = 0; i < n; i++) {
          var th = rg() * Math.PI, nx = Math.cos(th), ny = Math.sin(th), pr = [0, nx, ny, nx + ny];
          var c = G.lerp(Math.min.apply(null, pr), Math.max.apply(null, pr), rg()), next = [];
          polys.forEach(function (p) { splitPoly(p, nx, ny, c).forEach(function (q) { next.push(q); }); });
          polys = next;
        }
        /* Voronoi of a jittered k x k grid with about as many cells */
        var k = Math.max(2, Math.round(Math.sqrt(polys.length))), sites = [], vor = [];
        for (i = 0; i < k; i++) for (j = 0; j < k; j++) sites.push([(i + 0.5 + 0.7 * (rg() - 0.5)) / k, (j + 0.5 + 0.7 * (rg() - 0.5)) / k]);
        sites.forEach(function (si, a) {
          var cell = [[0, 0], [1, 0], [1, 1], [0, 1]];
          sites.forEach(function (sj, b) {
            if (a === b || cell.length < 3) return;
            cell = clipHalf(cell, 2 * (sj[0] - si[0]), 2 * (sj[1] - si[1]), sj[0] * sj[0] + sj[1] * sj[1] - si[0] * si[0] - si[1] * si[1]);
          });
          if (cell.length >= 3) vor.push(cell);
        });
        function tilts(ps) { return ps.map(function () { return [rg.range(-0.45, 0.45), rg.range(-0.45, 0.45)]; }); }
        var sc = stats(polys), sv = stats(vor);
        outs['c-corners'].textContent = G.fmt(sc.corners, 1); outs['c-tri'].textContent = G.fmt(sc.tri * 100, 0); outs['c-sigma'].textContent = G.fmt(sc.sigma, 2);
        outs['v-corners'].textContent = G.fmt(sv.corners, 1); outs['v-tri'].textContent = G.fmt(sv.tri * 100, 0); outs['v-sigma'].textContent = G.fmt(sv.sigma, 2);
        return [{ polys: polys, tilt: tilts(polys) }, { polys: vor, tilt: tilts(vor) }];
      }
      /* Lambert shading for a facet with surface slope (gx, gy), lamp up and to the left at 45 degrees. */
      function shade(t, white) {
        var nx = -t[0], ny = -t[1], nl = Math.sqrt(nx * nx + ny * ny + 1);
        var b = ((-0.424 * nx - 0.566 * ny + 0.707) / nl) / 0.707;
        return b < 1 ? G.mix(white, 'rgb(112,106,96)', Math.min(1, (1 - b) * 1.1)) : G.mix(white, 'rgb(255,255,255)', Math.min(1, (b - 1) * 2));
      }

      function draw(ctx, w, h, col) {
        if (!cache) cache = build();
        var m = 14, P = Math.min((w - 3 * m) / 2, 320), xo = (w - 2 * P - m) / 2, y0 = 12;
        /* straight on the band: each sheet casts its own shadow */
        cache.forEach(function (set, k) {
          var x = xo + k * (P + m);
          ctx.fillStyle = 'rgba(11,10,9,0.18)'; ctx.fillRect(x + 3.2, y0 + 4.2, P, P);
          ctx.fillStyle = 'rgba(11,10,9,0.3)'; ctx.fillRect(x + 1, y0 + 1.4, P, P);
          set.polys.forEach(function (poly, i) {
            G.ctxPath(ctx, poly.map(function (p) { return [x + p[0] * P, y0 + p[1] * P]; }), true);
            ctx.fillStyle = shade(set.tilt[i], col.pWhite); ctx.fill();
            ctx.strokeStyle = 'rgba(11,10,9,0.2)'; ctx.lineWidth = 0.8; ctx.stroke();
          });
          G.ctxText(ctx, k ? L.voronoi : L.creases, x + P / 2, y0 + P + 20, col.bandInk, 'center', 13, 600);
        });
      }

      var stage = G.stage(fig.querySelector('.fig-art'), {
        height: function (w) { return Math.min((w - 42) / 2, 320) + 46; }, min: 200, max: 380
      }, draw);
      G.bind('fold-crumple-n', function (v) { return G.fmt(v, 0); }, function (v) { n = v; cache = null; stage.redraw(); });
      G.button('fold-crumple-new', function () { seed++; cache = null; stage.redraw(); });
    });

    /* ---------------------------------------------------------------- fold-ball: ball size law */
    G.figure('fold-ball', function (fig, L) {
      var len = 150;
      var dOut = document.getElementById('fold-ball-d'), loOut = document.getElementById('fold-ball-lo'), hiOut = document.getElementById('fold-ball-hi');
      function dia(l) { return l >= 66 ? 36 * Math.pow(l / 212, 0.8) : 14 * l / 66; }
      function f1(v) { return G.fmt(v, v < 10 ? 1 : 0); }
      /* A crumpled ball in unit radius: an irregular rim and an inner ring of points, joined into triangles. Each
         facet is shaded by Lambert from a normal tilted out from the centre, light up and to the left. */
      var FACETS = (function () {
        var rg = G.rng(77), n = 11, rim = [], inner = [], out = [], i;
        for (i = 0; i < n; i++) { var a = (i + rg.range(-0.3, 0.3)) / n * 6.283, rr = rg.range(0.9, 1.06); rim.push([rr * Math.cos(a), rr * Math.sin(a)]); }
        for (i = 0; i < 5; i++) { var b = (i + rg.range(-0.25, 0.25)) / 5 * 6.283 + 0.4, ri = rg.range(0.38, 0.52); inner.push([ri * Math.cos(b), ri * Math.sin(b)]); }
        var c0 = [rg.range(-0.08, 0.08), rg.range(-0.08, 0.08)];
        function nearest(p) { var best = 0, bd = 1e9; inner.forEach(function (q, j) { var d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < bd) { bd = d; best = j; } }); return best; }
        for (i = 0; i < n; i++) {
          var p = rim[i], q = rim[(i + 1) % n], jp = nearest(p), jq = nearest(q);
          out.push([p, q, inner[jq]]);
          if (jp !== jq) out.push([p, inner[jq], inner[jp]]);
        }
        for (i = 0; i < 5; i++) out.push([inner[i], inner[(i + 1) % 5], c0]);
        return out.map(function (t) {
          var mx = (t[0][0] + t[1][0] + t[2][0]) / 3, my = (t[0][1] + t[1][1] + t[2][1]) / 3, rr2 = Math.min(0.95, Math.hypot(mx, my));
          var nz = Math.sqrt(1 - rr2 * rr2), nx = mx + rg.range(-0.25, 0.25), ny = my + rg.range(-0.25, 0.25), nl = Math.hypot(nx, ny, nz);
          var b = (-0.424 * nx - 0.566 * ny + 0.707 * nz) / nl / 0.707;
          return { p: t, b: b };
        });
      })();

      function draw(svg, w, h) {
        var d = dia(len);
        dOut.textContent = f1(d); loOut.textContent = f1(0.75 * d); hiOut.textContent = f1(1.25 * d);
        var wide = w >= 700, dw = wide ? Math.round(w * 0.46) : w, dh = wide ? h : 230;
        var white = G.color(fig, '--p-white');

        /* sheet and ball at one scale, on the desk */
        G.svg('rect', { x: 0, y: 0, width: dw, height: dh, fill: 'var(--p-kraft)' }, svg);
        var sd = Math.min((dw - 36) / 362, (dh - 52) / 300), base = dh - 30;
        var ox = (dw - 362 * sd) / 2, side = len * sd;
        G.svgPiece(svg, { pts: [[ox, base - side], [ox + side, base - side], [ox + side, base], [ox, base]] }, { offPx: 1.5 });
        G.text(svg, ox, dh - 11, L.sheet + ' ' + G.fmt(len, 0) + ' ' + L.mm, 'lab-paper', 'start');
        var r = d / 2 * sd, bx = ox + 302 * sd + 30 * sd, by = base - r;
        var defs = G.svg('defs', null, svg), gr = G.svg('radialGradient', { id: 'fold-ball-shade', cx: '0.36', cy: '0.32', r: '0.75' }, defs);
        G.svg('stop', { offset: '0', 'stop-color': white }, gr);
        G.svg('stop', { offset: '1', 'stop-color': G.mix(white, 'rgb(90,84,76)', 0.55) }, gr);
        G.svg('path', { d: 'M' + (bx - 1.25 * r) + ' ' + by + 'a' + 1.25 * r + ' ' + 1.25 * r + ' 0 1 0 ' + 2.5 * r + ' 0a' + 1.25 * r + ' ' + 1.25 * r + ' 0 1 0 ' + (-2.5 * r) + ' 0' +
          'M' + (bx - 0.75 * r) + ' ' + by + 'a' + 0.75 * r + ' ' + 0.75 * r + ' 0 1 0 ' + 1.5 * r + ' 0a' + 0.75 * r + ' ' + 0.75 * r + ' 0 1 0 ' + (-1.5 * r) + ' 0',
          'fill-rule': 'evenodd', fill: 'rgba(255,253,248,0.38)', stroke: 'var(--on-paper)', 'stroke-width': 0.8, 'stroke-dasharray': '3 2' }, svg);
        /* contact shadow, then the ball as a faceted white crumple lit from the upper left */
        G.svg('ellipse', { cx: bx + 0.45 * r, cy: base - 0.12 * r, rx: r * 0.95, ry: r * 0.26, fill: 'rgba(11,10,9,0.3)' }, svg);
        G.svg('ellipse', { cx: bx + 0.12 * r, cy: base - 0.04 * r, rx: r * 0.55, ry: r * 0.1, fill: 'rgba(11,10,9,0.35)' }, svg);
        FACETS.forEach(function (f) {
          var pts = f.p.map(function (q) { return [bx + q[0] * r, by + q[1] * r]; });
          G.svg('path', { d: G.pathD(pts, true), fill: G.mix(white, f.b < 1 ? 'rgb(96,90,82)' : 'rgb(255,255,255)', f.b < 1 ? Math.min(0.85, (1 - f.b) * 0.9) : Math.min(1, (f.b - 1) * 2)), stroke: 'rgba(11,10,9,0.22)', 'stroke-width': 0.6, 'stroke-linejoin': 'round' }, svg);
        });
        G.text(svg, Math.max(bx - 1.25 * r, ox + side + 8), by - 1.25 * r - 8, L.ball + ' ' + f1(d) + ' ' + L.mm, 'lab-paper', 'start', { 'font-weight': 650 });
        G.text(svg, bx + 1.25 * r + 6, by + 4, L.spread, 'lab-paper', 'start');

        /* the law on log-log axes */
        var cx0 = wide ? dw + 24 : 0, cy0 = wide ? 0 : dh + 14, cw = wide ? w - cx0 : w, ch = wide ? h : h - cy0;
        var pl = cx0 + 40, pr = cx0 + cw - 12, pt = cy0 + 26, pb = cy0 + ch - 40;
        var X = function (v) { return pl + Math.log(v / 25) / Math.log(330 / 25) * (pr - pl); };
        var Y = function (v) { return pb - Math.log(v / 4) / Math.log(70 / 4) * (pb - pt); };
        var gd = '';
        [30, 50, 100, 150, 300].forEach(function (v) { gd += 'M' + X(v) + ' ' + pt + 'V' + pb; G.text(svg, X(v), pb + 16, String(v), 'lab-soft', 'middle'); });
        [5, 10, 20, 50].forEach(function (v) { gd += 'M' + pl + ' ' + Y(v) + 'H' + pr; G.text(svg, pl - 6, Y(v) + 4, String(v), 'lab-soft', 'end'); });
        G.svg('path', { d: gd, stroke: 'var(--grid)', fill: 'none' }, svg);
        G.svg('path', { d: 'M' + pl + ' ' + pt + 'V' + pb + 'H' + pr, stroke: 'var(--ink-soft)', fill: 'none' }, svg);
        G.text(svg, pr, pb + 32, L.xaxis, 'lab-soft', 'end');
        G.text(svg, cx0 + 4, pt - 12, L.yaxis, 'lab-soft', 'start');
        var up = [], dn = [], line = [];
        for (var i = 0; i <= 48; i++) { var v = 30 * Math.pow(10, i / 48); up.push([X(v), Y(1.25 * dia(v))]); dn.push([X(v), Y(0.75 * dia(v))]); line.push([X(v), Y(dia(v))]); }
        G.svg('path', { d: G.pathD(up.concat(dn.reverse()), true), fill: 'var(--real)', 'fill-opacity': 0.16 }, svg);
        G.svg('path', { d: G.pathD(line), fill: 'none', stroke: 'var(--real)', 'stroke-width': 2 }, svg);
        G.svg('line', { x1: X(66), y1: pt, x2: X(66), y2: pb, stroke: 'var(--ink-soft)', 'stroke-dasharray': '4 3' }, svg);
        G.text(svg, X(66) + 5, pt + 10, L.kink, 'lab-soft', 'start');
        /* slope labels sit below the band, clear of the reader's value, which runs along the top of its line */
        var s1x = X(40), s1y = Y(0.75 * dia(40)) + 18;
        G.text(svg, s1x, s1y, L.slope1, '', 'middle');
        G.text(svg, X(190), Y(0.75 * dia(190)) + 18, L.slope08, '', 'middle');
        /* the reader's sheet */
        var mx = X(len), my = Y(d), vt = f1(d) + ' ' + L.mm, vy = my - 6;
        if (Math.abs(vy - s1y) < 16 && pl + 4 + vt.length * 7 > s1x - 24) vy = my + 16;
        G.svg('path', { d: 'M' + mx + ' ' + pb + 'V' + my + 'H' + pl, stroke: 'var(--accent)', 'stroke-dasharray': '3 3', fill: 'none' }, svg);
        G.svg('circle', { cx: mx, cy: my, r: 5, fill: 'var(--accent)' }, svg);
        G.text(svg, pl + 4, vy, vt, 'halo', 'start', { 'font-weight': 650 });
      }

      var stage = G.svgStage(fig.querySelector('.fig-art'), {
        height: function (w) { return w >= 700 ? G.clamp(w * 0.27, 290, 340) : 230 + 14 + 250; }, min: 260, max: 520
      }, draw);
      G.bind('fold-ball-l', function (v) { return G.fmt(v, 0) + ' mm'; }, function (v) { len = v; stage.redraw(); });
    });

    /* ---------------------------------------------------------------- fold-wet: cockle and curl */
    G.figure('fold-wet', function (fig, L) {
      var GSM = { 60: [30.7, 0.145], 80: [32.4, 0.136], 100: [33.5, 0.125] };
      var CURL = { dry: 0, wet: 1, soaked: 0, dried: -1 };
      var gsm = '80', step = 'wet', curl = 1, ready = false, stage = null, mapCache = { key: '', img: null };
      var cellOut = document.getElementById('fold-wet-cell'), hOut = document.getElementById('fold-wet-height');
      var waves = (function () {
        var rg = G.rng(G.hash('fold-wet', 3)), out = [];
        /* three main waves 60 degrees apart make rounded cells; three weaker, slightly shorter ones break the lattice */
        var a0 = rg() * Math.PI;
        for (var i = 0; i < 6; i++) { var a = a0 + (i % 3) * Math.PI / 3 + (i < 3 ? 0 : Math.PI / 6) + rg.range(-0.12, 0.12), kk = i < 3 ? rg.range(0.95, 1.05) : rg.range(1.1, 1.25); out.push([kk * Math.cos(a), kk * Math.sin(a), rg() * 6.283, i < 3 ? 1 : 0.45]); }
        return out;
      })();
      var setCurl = tweener(fig, 0.5, function (v) { curl = v; if (stage) stage.redraw(); });
      function mapH(w) { return G.clamp(w * 0.3, 130, 230); }

      /* Shaded height field: six plane waves of about one wavelength (the cell size), inside the wet patch, lit from the
         upper left. Cached; the slope is exaggerated so the cells show. */
      /* height of the cockled sheet at (x, y) px, in units of the wave sum, and the patch envelope */
      function envAt(x, y, mw, mh) {
        var dx = (x - mw / 2) / (0.4 * mw), dy = (y - mh / 2) / (0.36 * mh);
        var r = Math.sqrt(dx * dx + dy * dy) * (1 + 0.06 * Math.sin(3 * Math.atan2(dy, dx) + 1));
        return step === 'dry' ? 0 : 1 - G.smooth(0.72, 1, r);
      }
      function heightAt(X, Y, k) {
        var hz = 0;
        for (var i = 0; i < waves.length; i++) { var wv = waves[i]; hz += wv[3] * Math.cos(k * (wv[0] * X + wv[1] * Y) + wv[2]); }
        return hz / 1.9;
      }
      /* Rendered at device resolution (at most 1.5x) with no smoothing, so the ripples stay crisp. */
      function mapImage(mw, mh, col, lam, hi, dpr) {
        var key = [mw, mh, gsm, step, col.pWhite, dpr].join('|');
        if (mapCache.key === key) return mapCache.img;
        var s = G.clamp(mw / 150, 2.2, 4.5), cw = Math.ceil(mw * dpr), chh = Math.ceil(mh * dpr);
        var off = document.createElement('canvas'); off.width = cw; off.height = chh;
        var octx = off.getContext('2d'), im = octx.createImageData(cw, chh), dat = im.data;
        var base = G.rgb(col.pWhite), wetc = [150, 160, 172], k = 2 * Math.PI / lam;
        var amp = step === 'dry' ? 0 : 0.085 * hi / 0.136, tint = step === 'wet' ? 0.1 : step === 'soaked' ? 0.16 : 0;
        var rx = 0.4 * mw, ry = 0.36 * mh;
        for (var py = 0; py < chh; py++) {
          for (var px = 0; px < cw; px++) {
            var x = (px + 0.5) / dpr, y = (py + 0.5) / dpr, dx = (x - mw / 2) / rx, dy = (y - mh / 2) / ry;
            var r = Math.sqrt(dx * dx + dy * dy) * (1 + 0.06 * Math.sin(3 * Math.atan2(dy, dx) + 1));
            var env = step === 'dry' ? 0 : 1 - G.smooth(0.72, 1, r), b = 1;
            if (env > 0 && amp > 0) {
              var X = x / s, Y = y / s, gx = 0, gy = 0, hz = 0;
              for (var i = 0; i < waves.length; i++) {
                var wv = waves[i], ph = k * (wv[0] * X + wv[1] * Y) + wv[2], sn = -Math.sin(ph) * wv[3];
                gx += sn * wv[0]; gy += sn * wv[1]; hz += Math.cos(ph) * wv[3];
              }
              /* slopes facing the lamp (upper left) bright, slopes facing away shaded */
              /* ridged: the sheet buckles into rounded cells meeting along sharper ridges (h' = -|h|) */
              var sg = hz >= 0 ? -1 : 1, sl = sg * (0.6 * gx + 0.8 * gy) / 1.9 * env * hi / 0.136;
              b = 1 - 0.02 * env + 0.22 * Math.tanh(1.3 * sl) - 0.04 * env * (1 - Math.min(1, Math.abs(hz)));
            }
            var hh = Math.imul(px ^ Math.imul(py, 0x27d4eb2d), 0x165667b1); hh ^= hh >>> 15;
            b += 0.01 * (((hh >>> 0) % 1000) / 500 - 1);
            var o = (py * cw + px) * 4, t = tint * env;
            for (var c = 0; c < 3; c++) dat[o + c] = G.clamp((base[c] * (1 - t) + wetc[c] * t) * b, 0, 255);
            dat[o + 3] = 255;
          }
        }
        octx.putImageData(im, 0, 0);
        mapCache = { key: key, img: off };
        return off;
      }

      function draw(ctx, w, h, col) {
        var lam = GSM[gsm][0], hi = GSM[gsm][1];
        cellOut.textContent = G.fmt(lam, 1); hOut.textContent = G.fmt(hi, 3);
        var m = 12, my = 10, mh = Math.round(mapH(w)), mw = w - 2 * m, s = G.clamp(mw / 150, 2.2, 4.5), ink = col.onPaper;
        var tf = ctx.getTransform ? ctx.getTransform() : null, dpr = Math.min(1.5, tf ? (tf.a || 1) : 1);
        /* top view: the sheet on the desk */
        ctx.fillStyle = col.pKraft; ctx.fillRect(0, 0, w, mh + 2 * my);
        mottle(ctx, w, mh + 2 * my, 17);
        ctx.fillStyle = 'rgba(11,10,9,0.22)'; ctx.fillRect(m + 1.8, my + 2.4, mw, mh);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(mapImage(mw, mh, col, lam, hi, dpr), m, my, mw, mh);
        ctx.imageSmoothingEnabled = true;
        if (step !== 'dry') {
          G.ctxText(ctx, L.patch, m + mw / 2, my + 0.14 * mh - 6, ink, 'center', 12, 600);
          G.ctxText(ctx, L.exag, m + 8, my + 12, ink, 'left', 12, 400);
        }
        /* a section through the middle of the patch, height exaggerated, with one cell bracketed */
        var secTop = mh + 2 * my, mid = secTop + 34, k2 = 2 * Math.PI / lam, prof = [], ex = (step === 'dry' ? 0 : 9 * hi / 0.136);
        for (var qx = 0; qx <= mw; qx += 1) prof.push([m + qx, mid - ex * envAt(qx, mh / 2, mw, mh) * (0.7 - Math.abs(heightAt(qx / s, (mh / 2) / s, k2)))]);
        ctx.save(); ctx.lineJoin = 'round';
        G.ctxPath(ctx, prof); ctx.strokeStyle = G.alpha(col.ink, 0.85); ctx.lineWidth = 4.2; ctx.stroke();
        G.ctxPath(ctx, prof); ctx.strokeStyle = col.pWhite; ctx.lineWidth = 2.6; ctx.stroke();
        ctx.restore();
        G.ctxText(ctx, L.section, m, secTop + 12, col.ink, 'left', 12, 400);
        if (ex > 0) {
          /* the bracket spans one cell from the crest nearest the middle */
          var c0 = Math.round(mw / 2), best = c0, bv = -1e9;
          for (qx = Math.round(mw * 0.3); qx < Math.round(mw * 0.5); qx++) { var hv = mid - prof[qx][1]; if (hv > bv && hv >= mid - prof[qx - 1][1] && hv >= mid - prof[qx + 1][1]) { bv = hv; best = qx; } }
          var bx = m + best, bl = lam * s, byb = mid + 16;
          ctx.save(); ctx.strokeStyle = col.ink; ctx.lineWidth = 1.5; ctx.beginPath();
          ctx.moveTo(bx, byb - 5); ctx.lineTo(bx, byb); ctx.lineTo(bx + bl, byb); ctx.lineTo(bx + bl, byb - 5); ctx.stroke(); ctx.restore();
          G.ctxText(ctx, L.cell + ' ' + G.fmt(lam, 1) + ' ' + L.mm, bx + bl + 6, byb + 4, col.ink, 'left', 12, 600);
        }
        /* side view: a strip on the desk, wet face down */
        var sy = secTop + 58, deskTop = h - 22, Ls = Math.min(w - 130, 520), x0 = Math.round((w - Ls) / 2 - 26);
        ctx.fillStyle = col.pKraft; ctx.fillRect(0, deskTop, w, 22);
        G.ctxText(ctx, L['s-' + step], w / 2, sy + 18, col.ink, 'center', 13, 600);
        var A = Math.min(0.12 * Ls, deskTop - sy - 46), pts = [], lifts = [];
        for (var i = 0; i <= 48; i++) {
          var u = i / 48, q = 2 * u - 1, lift = curl >= 0 ? curl * A * q * q : -curl * 0.8 * A * (1 - q * q);
          lifts.push(lift); pts.push([x0 + u * Ls, deskTop - 2.6 - lift]);
        }
        /* shadow and contact on the desk */
        for (i = 0; i < 48; i++) {
          var lf = (lifts[i] + lifts[i + 1]) / 2;
          ctx.strokeStyle = lf < 0.8 ? col.crevice : 'rgba(11,10,9,' + (0.3 / (1 + lf / 5)).toFixed(3) + ')';
          ctx.lineWidth = lf < 0.8 ? 1.6 : 2.5;
          ctx.beginPath(); ctx.moveTo(pts[i][0] + lf * 0.5, deskTop + 1); ctx.lineTo(pts[i + 1][0] + lf * 0.5, deskTop + 1); ctx.stroke();
        }
        var wet = step === 'wet' || step === 'soaked';
        ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        G.ctxPath(ctx, pts); ctx.strokeStyle = G.alpha(ink, 0.85); ctx.lineWidth = 5.6; ctx.stroke();
        G.ctxPath(ctx, pts); ctx.strokeStyle = step === 'soaked' ? G.mix(col.pWhite, col.pBlue, 0.3) : col.pWhite; ctx.lineWidth = 4; ctx.stroke();
        if (wet) { G.ctxPath(ctx, pts.map(function (p) { return [p[0], p[1] + 1.4]; })); ctx.strokeStyle = col.pBlue; ctx.lineWidth = 1.6; ctx.stroke(); }
        ctx.restore();
        if (wet) {
          var e = pts[pts.length - 1];
          G.ctxText(ctx, L.wetface, e[0] + 10, Math.min(e[1] + 2, deskTop - 10), col.ink, 'left', 12, 600);
        }
      }

      stage = G.stage(fig.querySelector('.fig-art'), { height: function (w) { return mapH(w) + 20 + 58 + 132; }, min: 300, max: 460 }, draw);
      G.radio('fold-wet-gsm', function (v) { gsm = v; stage.redraw(); });
      G.radio('fold-wet-step', function (v) { step = v; setCurl(CURL[v], !ready); stage.redraw(); });
      ready = true;
    });

    /* ---------------------------------------------------------------- fold-droop: sag under its own weight */
    G.figure('fold-droop', function (fig, L) {
      var PAPER = { copy: [47, 86], tissue: [24, 65], card: [110, 190] };
      var len = 80, paper = 'copy';
      var pctOut = document.getElementById('fold-droop-pct'), lgOut = document.getElementById('fold-droop-lg'), rangeOut = document.getElementById('fold-droop-range');
      var okSpan = document.getElementById('fold-droop-ok'), flopSpan = document.getElementById('fold-droop-floppy');
      function scale(w) { return Math.min((w - 74) / 200, 3.2); }
      function cm(v) { return G.fmt(v / 10, v >= 100 ? 0 : 1); }
      /* uniform-load cantilever: tip droop / L = (L / lg)^3 / 8, shape xi^2 (6 - 4 xi + xi^2) / 3 (derived) */
      function ratio(l, lg) { return Math.pow(l / lg, 3) / 8; }
      function curve(xh, y0, s, rt, yMax) {
        var pts = [];
        for (var i = 0; i <= 40; i++) { var xi = i / 40; pts.push([xh + xi * len * s, Math.min(yMax, y0 + rt * len * s * xi * xi * (6 - 4 * xi + xi * xi) / 3)]); }
        return pts;
      }

      function draw(svg, w, h) {
        var r = PAPER[paper], lg = (r[0] + r[1]) / 2, rt = ratio(len, lg), floppy = rt > 0.5;
        okSpan.hidden = floppy; flopSpan.hidden = !floppy;
        pctOut.textContent = G.fmt(rt * 100, rt < 0.1 ? 1 : 0); lgOut.textContent = cm(lg); rangeOut.textContent = cm(r[0]) + '-' + cm(r[1]);
        var s = scale(w), deskTop = h - 26, xh = 12 + 40, y0 = 44;
        G.svg('rect', { x: 0, y: deskTop, width: w, height: 18, fill: 'var(--p-kraft)' }, svg);
        G.text(svg, w - 8, deskTop + 13, L.desk, 'lab-paper', 'end');
        /* the holder: a block on the desk with the strip clipped on top */
        G.svg('rect', { x: 12, y: y0 + 2, width: 40, height: deskTop - y0 - 2, fill: 'var(--p-kraft)', stroke: 'var(--on-paper)', 'stroke-opacity': 0.5 }, svg);
        G.svg('rect', { x: 18, y: y0 - 9, width: 34, height: 8, rx: 2, fill: 'var(--ink-soft)' }, svg);
        G.text(svg, 12, y0 - 16, L.held, '', 'start');
        /* reference line, gravity-length range and tick */
        G.svg('line', { x1: xh, y1: y0, x2: xh + 200 * s, y2: y0, stroke: 'var(--ink-soft)', 'stroke-dasharray': '4 4' }, svg);
        var ga = xh + Math.min(r[0], 200) * s, gb = xh + Math.min(r[1], 200) * s, gm = xh + Math.min(lg, 200) * s;
        G.svg('line', { x1: ga, y1: y0 - 12, x2: gb, y2: y0 - 12, stroke: 'var(--ink-soft)', 'stroke-width': 4, 'stroke-opacity': 0.35 }, svg);
        G.svg('line', { x1: gm, y1: y0 - 18, x2: gm, y2: y0 - 6, stroke: 'var(--ink)', 'stroke-width': 1.5 }, svg);
        G.text(svg, Math.min(gm, w - 50), y0 - 22, L.lg + ' ' + cm(lg) + ' ' + L.cm, '', 'middle', { 'font-weight': 650 });
        if (floppy) {
          G.text(svg, xh + 12, y0 + 34, L.floppy, '', 'start', { 'font-weight': 650 });
          return;
        }
        /* pale fan for the range of lg, then the strip at its middle */
        var yMax = deskTop - 3, lo = curve(xh, y0, s, ratio(len, r[1]), yMax), hi = curve(xh, y0, s, ratio(len, r[0]), yMax);
        G.svg('path', { d: G.pathD(lo.concat(hi.slice().reverse()), true), fill: 'var(--ink-soft)', 'fill-opacity': 0.13 }, svg);
        edgeStrip(svg, curve(xh, y0, s, rt, yMax), 3);
      }

      var stage = G.svgStage(fig.querySelector('.fig-art'), { height: function (w) { return 56 + 62 * scale(w) + 34; }, min: 200, max: 330 }, draw);
      G.bind('fold-droop-len', function (v) { return G.fmt(v, 0) + ' mm'; }, function (v) { len = v; stage.redraw(); });
      G.radio('fold-droop-paper', function (v) { paper = v; stage.redraw(); });
    });
  });
})();
