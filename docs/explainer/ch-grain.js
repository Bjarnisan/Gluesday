/* ch-grain.js: Grain chapter.
   The Wulff rule (Takei 2013; Ibarra 2016) as a polar plot and as a map of all aims, six papers torn at one aim with
   the tooth model, roughness and process zone by direction (Menezes-Sobrinho 2005; Coffin 2013), and Gluesday's
   torn edge today against the plan. Local helpers: tooth-model tear path, sheet split, strip outline. */
(function () {
  'use strict';
  if (!window.G) return;

  G.chapter('grain', function (section, G) {

    /* ================================================================ local helpers (mm in, px out) */

    /* Unit vector for a screen angle in degrees: 0 = +x, positive = counter-clockwise on screen. */
    function dirVec(deg) { var a = G.rad(deg); return [Math.cos(a), -Math.sin(a)]; }

    /* Distance along unit vector u from p (inside or on the edge of rect [x0, y0, x1, y1]) until it leaves. */
    function exitT(p, u, rc) {
      var t = Infinity, e = 1e-9;
      if (u[0] > e) t = Math.min(t, (rc[2] - p[0]) / u[0]); else if (u[0] < -e) t = Math.min(t, (rc[0] - p[0]) / u[0]);
      if (u[1] > e) t = Math.min(t, (rc[3] - p[1]) / u[1]); else if (u[1] < -e) t = Math.min(t, (rc[1] - p[1]) / u[1]);
      return Math.max(0, t);
    }

    /* Tooth model: the crack runs at psi (Wulff rule) for one pull; the hand re-grips and a riser takes the path
       straight back to the aim line, perpendicular to it. The riser is a drawing choice; the documented quantities
       are the deflection and the 7-30 mm tooth length (PAPER_MECHANICS 1.2, 2.4). Returns vertices in mm. */
    function toothPath(start, aimDeg, grainDeg, r, pullMm, rc) {
      var psiRel = G.wulff(aimDeg - grainDeg, r), a = dirVec(aimDeg), c = dirVec(grainDeg + psiRel);
      var pts = [start.slice()], cur = start.slice(), guard = 0;
      while (guard++ < 400) {
        var t = exitT(cur, c, rc);
        if (t <= pullMm) { pts.push([cur[0] + c[0] * t, cur[1] + c[1] * t]); break; }
        cur = [cur[0] + c[0] * pullMm, cur[1] + c[1] * pullMm]; pts.push(cur.slice());
        var along = (cur[0] - start[0]) * a[0] + (cur[1] - start[1]) * a[1];
        var foot = [start[0] + a[0] * along, start[1] + a[1] * along];
        var rv = [foot[0] - cur[0], foot[1] - cur[1]], rl = Math.hypot(rv[0], rv[1]);
        if (rl > 1e-6) {
          var ru = [rv[0] / rl, rv[1] / rl], t2 = exitT(cur, ru, rc);
          if (t2 <= rl) { pts.push([cur[0] + ru[0] * t2, cur[1] + ru[1] * t2]); break; }
          cur = foot; pts.push(cur.slice());
        }
      }
      return pts;
    }

    function densify(poly, dx) {
      var out = [], s = [], acc = 0;
      for (var i = 0; i < poly.length - 1; i++) {
        var a = poly[i], b = poly[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L < 1e-9) continue;
        var m = Math.max(1, Math.ceil(L / dx));
        for (var k = 0; k < m; k++) { var f = k / m; out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); s.push(acc + L * f); }
        acc += L;
      }
      var last = poly[poly.length - 1];
      out.push([last[0], last[1]]); s.push(acc);
      return { pts: out, s: s, len: acc };
    }

    /* Normals to the left of travel (on screen), smoothed over +-w samples. */
    function leftNormals(pts, w) {
      var n = pts.length, out = [];
      for (var i = 0; i < n; i++) {
        var a = pts[Math.max(0, i - w)], b = pts[Math.min(n - 1, i + w)];
        var tx = b[0] - a[0], ty = b[1] - a[1], L = Math.hypot(tx, ty) || 1;
        out.push([ty / L, -tx / L]);
      }
      return out;
    }

    /* A torn-edge profile with its own exponent H and process-zone length (mm); same structure as the shared
       G.edgeProfile('torn'). Amplitudes are drawing choices; H and the process-zone lengths are sourced. */
    function tornProfile(len, dx, H, pzMax, seed, lipMm) {
      var n = G.pow2(Math.ceil(len / dx)), rng = G.rng(G.hash(seed, 'tp')), i;
      var sa = G.selfAffine({ n: n, dx: dx, H: H, lMin: 2.5, lMax: Math.min(len, 60), rms: 0.45, seed: rng.int(1, 1e9) });
      var pz = G.selfAffine({ n: n, dx: dx, H: H, lMin: 0.5, lMax: pzMax, rms: 0.12, seed: rng.int(1, 1e9) });
      var env = G.selfAffine({ n: n, dx: dx, H: 0.8, lMin: 4, lMax: 40, rms: 0.7, seed: rng.int(1, 1e9) });
      var y = new Float64Array(n);
      for (i = 0; i < n; i++) y[i] = sa[i] + pz[i] * Math.exp(env[i]) * 0.8;
      var base = G.movingAvg(y, Math.round(10 / dx)), sd = 0;
      for (i = 0; i < n; i++) sd += Math.pow(y[i] - base[i], 2);
      sd = Math.sqrt(sd / n) || 1;
      var lip = new Float64Array(n);
      for (i = 0; i < n; i++) lip[i] = lipMm * G.clamp(0.45 + 0.55 * (y[i] - base[i]) / sd, 0, 1);
      return { y: y, lip: G.movingAvg(lip, Math.max(1, Math.round(0.6 / dx))), dx: dx, n: n };
    }

    /* Displace a path (mm) by a profile. side +1: positive offsets go to the left of travel (out of a piece lying to
       the right); side -1 the other way. The lip belongs to the piece the offsets point out of. */
    function roughen(path, prof, dx, side) {
      var d = densify(path, dx), n = d.pts.length, nl = leftNormals(d.pts, Math.max(2, Math.round(0.6 / dx)));
      var pts = [], lip = [], out = [];
      for (var i = 0; i < n; i++) {
        var s = d.s[i], taper = Math.max(0, Math.min(1, s / 2, (d.len - s) / 2));
        var k = Math.min(prof.n - 1, Math.round(s / prof.dx)), off = prof.y[k] * taper * side;
        pts.push([d.pts[i][0] + nl[i][0] * off, d.pts[i][1] + nl[i][1] * off]);
        lip.push(prof.lip ? prof.lip[k] * taper : 0);
        out.push([nl[i][0] * side, nl[i][1] * side]);
      }
      return { pts: pts, nl: nl, out: out, lip: lip, s: d.s, len: d.len };
    }

    /* Fibres sticking out of an edge (0.5-0.9 x fibre length, Tanaka 2001). outward: per-point outward normals. */
    function edgeFibres(edge, outward, fibreMm, seed, perMm, lenScale) {
      var list = G.edgeFibres(edge.len, fibreMm, seed, perMm), res = [], j = 0;
      list.sort(function (a, b) { return a.s - b.s; });
      list.forEach(function (f) {
        if (f.s < 1.5 || f.s > edge.len - 1.5) return;
        while (j < edge.s.length - 1 && edge.s[j + 1] < f.s) j++;
        var p = edge.pts[j], o = outward[j], ca = Math.cos(f.ang), sa = Math.sin(f.ang);
        var dx = o[0] * ca - o[1] * sa, dy = o[1] * ca + o[0] * sa, L = f.len * (lenScale || 1);
        res.push({ x: p[0] - o[0] * 0.15, y: p[1] - o[1] * 0.15, x2: p[0] + dx * L, y2: p[1] + dy * L });
      });
      return res;
    }

    /* A drawPiece outline from a polygon in mm whose first m points are the torn edge (with their outward normals
       and lip widths in mm); the rest are straight sides. */
    function pieceOutline(poly, m, normals, lip, fibres, k, ox, oy) {
      var n = poly.length, area = 0, i;
      for (i = 0; i < n; i++) { var p = poly[i], q = poly[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; }
      var sign = area > 0 ? 1 : -1, pts = [], nrm = [], lp = [], tn = [];
      for (i = 0; i < n; i++) {
        pts.push([ox + poly[i][0] * k, oy + poly[i][1] * k]);
        if (i < m) { nrm.push(normals[i]); lp.push(lip ? lip[i] * k : 0); tn.push(true); }
        else {
          var a = poly[i], b = poly[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          nrm.push([(b[1] - a[1]) / L * sign, -(b[0] - a[0]) / L * sign]); lp.push(0); tn.push(false);
        }
      }
      return {
        pts: pts, normals: nrm, lip: lp, torn: tn,
        fibres: (fibres || []).map(function (f) { return { x: ox + f.x * k, y: oy + f.y * k, x2: ox + f.x2 * k, y2: oy + f.y2 * k }; })
      };
    }

    /* Perimeter position of a boundary point, clockwise on screen from the top-left corner. */
    function perimParam(p, rc) {
      var W = rc[2] - rc[0], H = rc[3] - rc[1];
      var d = [Math.abs(p[1] - rc[1]), Math.abs(p[0] - rc[2]), Math.abs(p[1] - rc[3]), Math.abs(p[0] - rc[0])];
      var e = d.indexOf(Math.min.apply(null, d));
      if (e === 0) return p[0] - rc[0];
      if (e === 1) return W + (p[1] - rc[1]);
      if (e === 2) return W + H + (rc[2] - p[0]);
      return 2 * W + H + (rc[3] - p[1]);
    }

    /* Split rect rc along an edge running from one boundary point to another. A lies right of travel, B left. */
    function splitSheet(rc, edgePts) {
      var W = rc[2] - rc[0], H = rc[3] - rc[1], P = 2 * W + 2 * H;
      var corners = [[rc[0], rc[1]], [rc[2], rc[1]], [rc[2], rc[3]], [rc[0], rc[3]]], cp = [0, W, W + H, 2 * W + H];
      function walk(s1, s2) {
        var span = ((s2 - s1) % P + P) % P, list = [];
        corners.forEach(function (c, i) { var d = ((cp[i] - s1) % P + P) % P; if (d > 1e-6 && d < span - 1e-6) list.push({ c: c, d: d }); });
        list.sort(function (a, b) { return a.d - b.d; });
        return list.map(function (o) { return o.c; });
      }
      var sE = perimParam(edgePts[0], rc), sX = perimParam(edgePts[edgePts.length - 1], rc);
      return { A: edgePts.concat(walk(sX, sE)), B: edgePts.slice().reverse().concat(walk(sE, sX)), m: edgePts.length };
    }

    function clipPoly(ctx, pts) { G.ctxPath(ctx, pts, true); ctx.clip(); }
    function rev(a) { return a.slice().reverse(); }
    function neg(a) { return a.map(function (v) { return [-v[0], -v[1]]; }); }

    /* De-collide label positions (sorted by target y) so they keep at least gap px apart, inside [lo, hi]. */
    function spread(items, gap, lo, hi) {
      var i, n = items.length;
      items.sort(function (a, b) { return a.y - b.y; });
      for (i = 0; i < n; i++) items[i].ly = Math.max(items[i].y, lo, i ? items[i - 1].ly + gap : -Infinity);
      for (i = n - 1; i >= 0; i--) items[i].ly = Math.min(items[i].ly, i < n - 1 ? items[i + 1].ly - gap : hi);
      return items;
    }

    /* SVG label with a halo in the figure colour, kept inside the drawing width w. */
    var HALO = { stroke: 'var(--fig)', 'stroke-width': 3, 'stroke-linejoin': 'round', 'paint-order': 'stroke' };
    function lab(svg, x, y, str, cls, anchor, w, extra) {
      var est = str.length * (cls === 'lab-big' ? 7.4 : 6.5), x0 = anchor === 'end' ? x - est : anchor === 'middle' ? x - est / 2 : x, k;
      if (x0 < 2) x += 2 - x0; else if (x0 + est > w - 2) x -= x0 + est - (w - 2);
      var a = {};
      for (k in HALO) a[k] = HALO[k];
      if (extra) for (k in extra) a[k] = extra[k];
      return G.text(svg, x, y, str, cls, anchor, a);
    }

    /* ================================================================ 1. grain-wulff: why the crack turns */

    G.figure('grain-wulff', function (fig, L) {
      var alpha = 45, r = 2;
      var psiOut = document.getElementById('grain-wulff-psi'), devOut = document.getElementById('grain-wulff-dev');

      function gc(psiDeg) { var p = G.rad(psiDeg), c = Math.cos(p), s = Math.sin(p); return c * c + r * s * s; }
      function polar(cx, cy, rad, deg) { var a = G.rad(deg); return [cx + rad * Math.cos(a), cy - rad * Math.sin(a)]; }
      function anchorFor(deg) { var c = Math.cos(G.rad(deg)); return c > 0.35 ? 'start' : c < -0.35 ? 'end' : 'middle'; }

      function draw(svg, w, h) {
        var psi = G.wulff(alpha, r), dev = alpha - psi, pmax = G.psiMax(r), d;
        psiOut.textContent = G.fmt(psi, 1); devOut.textContent = G.fmt(dev, 1);
        /* narrow: shift the centre left so the tip labels fit on the right */
        var nar = w < 560, cx = nar ? w / 2 - 45 : w / 2, cy = h / 2 + 4, R = Math.max(60, Math.min(w / 2 - (nar ? 80 : 70), h / 2 - 26)), K = 0.9 * R;

        /* forbidden sectors (global rule): no crack direction between psiMax and 180 - psiMax */
        if (pmax < 89.5) {
          [[pmax, 180 - pmax], [-180 + pmax, -pmax]].forEach(function (pr) {
            var a = polar(cx, cy, R, pr[0]), b = polar(cx, cy, R, pr[1]);
            G.svg('path', { d: 'M' + cx + ' ' + cy + 'L' + a[0] + ' ' + a[1] + 'A' + R + ' ' + R + ' 0 0 0 ' + b[0] + ' ' + b[1] + 'Z', fill: 'var(--accent)', 'fill-opacity': 0.1, stroke: 'var(--accent)', 'stroke-opacity': 0.35 }, svg);
          });
          var tn = polar(cx, cy, R * 0.66, -90);
          lab(svg, tn[0], tn[1], L.none, '', 'middle', w, { fill: 'var(--accent)' });
        }
        /* grain axis */
        G.svg('line', { x1: cx - R - 10, y1: cy, x2: cx + R + 10, y2: cy, stroke: 'var(--ink-soft)', 'stroke-width': 1 }, svg);
        lab(svg, cx - R - 10, cy - 7, L.grain, 'lab-soft', 'start', w);
        /* toughness Gc(psi): long across the grain */
        var tp = [];
        for (d = 0; d < 360; d += 2) tp.push(polar(cx, cy, R * gc(d) / Math.max(r, 1), d));
        G.svg('path', { d: G.pathD(tp, true), fill: 'var(--ink)', 'fill-opacity': 0.06, stroke: 'var(--ink-soft)', 'stroke-width': 1 }, svg);
        var tl = polar(cx, cy, R * gc(130) / Math.max(r, 1) + 8, 130);
        lab(svg, tl[0], tl[1], L.tough, 'lab-soft', 'end', w);
        /* the pull's driving force cos(psi - alpha): a circle through the centre */
        var pc = polar(cx, cy, K / 2, alpha);
        G.svg('circle', { cx: pc[0], cy: pc[1], r: K / 2, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 1.2, 'stroke-opacity': 0.55 }, svg);
        /* pull / toughness, peak = tear direction */
        var qp = [[cx, cy]];
        for (d = alpha - 90; d <= alpha + 90; d += 1) qp.push(polar(cx, cy, K * Math.max(0, Math.cos(G.rad(d - alpha))) / gc(d), d));
        G.svg('path', { d: G.pathD(qp, true), fill: 'var(--real)', 'fill-opacity': 0.1, stroke: 'var(--real)', 'stroke-width': 2, 'stroke-linejoin': 'round' }, svg);
        /* the ratio label sits outside both shapes, lower right, with a short leader to the lobe */
        var dq = G.clamp(psi - 30, alpha - 80, alpha + 80), qr = K * Math.max(0, Math.cos(G.rad(dq - alpha))) / gc(dq), qpt = polar(cx, cy, qr, dq);
        var rlx = cx + R * 0.72, rly = cy + R * 0.9;
        G.svg('line', { x1: rlx - 2, y1: rly - 10, x2: qpt[0], y2: qpt[1], stroke: 'var(--real)', 'stroke-width': 1 }, svg);
        lab(svg, rlx, rly, L.ratio, '', 'start', w, { fill: 'var(--real)' });
        /* arrows */
        var pa = polar(cx, cy, K, alpha);
        G.arrow(svg, cx, cy, pa[0], pa[1], { stroke: 'var(--accent)', 'stroke-width': 2 });
        var ta = polar(cx, cy, R * 1.02, psi), pk = polar(cx, cy, K * Math.cos(G.rad(psi - alpha)) / gc(psi), psi);
        G.arrow(svg, cx, cy, ta[0], ta[1], { stroke: 'var(--real)', 'stroke-width': 2 });
        G.svg('circle', { cx: pk[0], cy: pk[1], r: 5, fill: 'var(--real)', stroke: 'var(--fig)', 'stroke-width': 1.5 }, svg);
        /* labels at the tips, pushed apart when the two directions are close */
        var sep = Math.max(0, 9 - dev / 2);
        var lp = polar(cx, cy, K + 12, alpha + 3 + sep), lt = polar(cx, cy, R * 1.02 + 12, psi - 3 - sep);
        var aL = anchorFor(alpha + 3 + sep), aT = anchorFor(psi - 3 - sep);
        /* near the vertical, two close directions would put both labels on one spot: send them opposite ways */
        if (dev < 15 && Math.abs(Math.cos(G.rad(alpha))) < 0.6) { if (lp[0] <= lt[0]) { aL = 'end'; aT = 'start'; } else { aL = 'start'; aT = 'end'; } }
        lab(svg, lp[0], lp[1] + 4, L.pull, 'lab-big', aL, w, { fill: 'var(--accent)' });
        lab(svg, lt[0], lt[1] + 4, L.peak, 'lab-big', aT, w);
        /* deflection arc */
        if (dev > 1.5) {
          var rr = R * 0.32, a0 = polar(cx, cy, rr, psi), a1 = polar(cx, cy, rr, alpha);
          G.svg('path', { d: 'M' + a0[0] + ' ' + a0[1] + 'A' + rr + ' ' + rr + ' 0 0 0 ' + a1[0] + ' ' + a1[1], fill: 'none', stroke: 'var(--ink)', 'stroke-width': 1.2 }, svg);
          /* The angle sits just outside the arc's middle. On small figures that spot can reach the tear arrow's dot,
             so it then moves beside the arc's end on the pull side, or on the tear side, whichever is clear of the
             dot and both arrows (box from the label's estimated size: 6.5 px a character, 12 px text). */
          var dstr = G.fmt(dev, 1) + '°', dw = dstr.length * 6.5;
          var box = function (x, y, anc) { var x0 = anc === 'end' ? x - dw : anc === 'middle' ? x - dw / 2 : x; return [x0 - 2, y - 13, x0 + dw + 2, y + 4]; };
          var hitsDot = function (b) { var nx = G.clamp(pk[0], b[0], b[2]), ny = G.clamp(pk[1], b[1], b[3]); return Math.hypot(pk[0] - nx, pk[1] - ny) < 5 + 3; };
          var hitsSeg = function (b, p) {
            for (var t = 0; t <= 1.0001; t += 0.02) { var x = cx + (p[0] - cx) * t, y = cy + (p[1] - cy) * t; if (x > b[0] && x < b[2] && y > b[1] && y < b[3]) return true; }
            return false;
          };
          var mid = (psi + alpha) / 2, am = polar(cx, cy, rr + 8, mid), cands = [[am[0], am[1] + 4, anchorFor(mid)]];
          /* beside the pull end (text running away from the arrow), then the tear end, each a little and then further round */
          [14, 30].forEach(function (off) {
            var ap = polar(cx, cy, rr + 6, alpha + off), at = polar(cx, cy, rr + 6, psi - off);
            cands.push([ap[0], ap[1] + 4, 'end'], [at[0], at[1] + 8, 'start']);
          });
          var pick = cands[0];
          if (hitsDot(box(pick[0], pick[1], pick[2]))) {
            for (var ci = 1; ci < cands.length; ci++) {
              var bx = box(cands[ci][0], cands[ci][1], cands[ci][2]);
              if (!hitsDot(bx) && !hitsSeg(bx, pa) && !hitsSeg(bx, ta)) { pick = cands[ci]; break; }
            }
          }
          lab(svg, pick[0], pick[1], dstr, '', pick[2], w);
        }
      }

      var stage = G.svgStage(fig.querySelector('.fig-art'), { aspect: 0.78, min: 320, max: 460 }, draw);
      G.bind('grain-wulff-alpha', function (v) { return G.fmt(v, 0) + '°'; }, function (v) { alpha = v; stage.redraw(); });
      G.bind('grain-wulff-r', function (v) { return G.fmt(v, 1); }, function (v) { r = v; stage.redraw(); });
    });

    /* ================================================================ 2. grain-map: all aims at once */

    G.figure('grain-map', function (fig, L) {
      var hi = 2.5, RS = [1, 1.3, 1.5, 2, 2.5, 3], AL = [15, 30, 45, 60, 75, 85];
      /* PAPER_MECHANICS 2.1 table (global rule, derived there) */
      var TAB = { 1.3: [9.5, 19.6, 31.2, 45.4, 64.3, 80.8], 1.5: [7.6, 15.8, 25.4, 37.8, 55.9, 75.8], 2: [5.1, 10.6, 17.4, 26.4, 40.2, 56.5], 2.5: [3.8, 8.0, 13.2, 20.4, 31.5, 44.0], 3: [3.1, 6.5, 10.7, 16.7, 26.2, 36.8] };
      var outR = document.getElementById('grain-map-rv'), outP = document.getElementById('grain-map-psi'), outM = document.getElementById('grain-map-max');
      var curves = {};
      RS.forEach(function (r) { var pts = []; for (var a = 0; a <= 90.001; a += 0.5) pts.push([a, G.wulff(a, r)]); curves[r] = pts; });
      var BANDS = [2.2, 2.5, 3].map(function (r) { return { r: r, m: G.psiMax(r) }; });

      function draw(svg, w, h) {
        outR.textContent = G.fmt(hi, 1); outP.textContent = G.fmt(G.wulff(45, hi), 1); outM.textContent = G.fmt(G.psiMax(hi), 0);
        var m = { l: 40, r: 58, t: 30, b: 44 }, pw = w - m.l - m.r, ph = h - m.t - m.b;
        var X = function (a) { return m.l + a / 90 * pw; }, Y = function (p) { return m.t + (1 - p / 90) * ph; };
        var v;
        /* forbidden bands, nested */
        BANDS.forEach(function (b) {
          G.svg('rect', { x: m.l, y: Y(90), width: pw, height: Y(b.m) - Y(90), fill: Math.abs(b.r - hi) < 1e-6 ? 'var(--accent)' : 'var(--ink)', 'fill-opacity': Math.abs(b.r - hi) < 1e-6 ? 0.12 : 0.05 }, svg);
          G.svg('line', { x1: m.l, y1: Y(b.m), x2: m.l + pw, y2: Y(b.m), stroke: 'var(--ink-soft)', 'stroke-dasharray': '1 3', 'stroke-width': 1 }, svg);
          lab(svg, m.l + 6, Y(b.m) - 5, 'r ' + G.fmt(b.r, 1) + ': ' + L.none + ' ' + G.fmt(b.m, 0) + '°', 'lab-soft', 'start', w);
        });
        /* grid and axes */
        for (v = 0; v <= 90; v += 15) {
          G.svg('line', { x1: X(v), y1: Y(0), x2: X(v), y2: Y(90), stroke: 'var(--grid)' }, svg);
          G.svg('line', { x1: X(0), y1: Y(v), x2: X(90), y2: Y(v), stroke: 'var(--grid)' }, svg);
          if (v % 30 === 0) {
            G.text(svg, X(v), Y(0) + 16, G.fmt(v, 0) + '°', 'lab-soft', 'middle');
            G.text(svg, X(0) - 6, Y(v) + 4, G.fmt(v, 0) + '°', 'lab-soft', 'end');
          }
        }
        G.svg('line', { x1: X(0), y1: Y(0), x2: X(90), y2: Y(0), stroke: 'var(--line)' }, svg);
        G.svg('line', { x1: X(0), y1: Y(0), x2: X(0), y2: Y(90), stroke: 'var(--line)' }, svg);
        G.text(svg, X(45), h - 8, L.x, '', 'middle');
        G.text(svg, 4, 14, L.y, '', 'start');
        /* curves: grey, the chosen one in accent on top */
        var order = RS.filter(function (r) { return Math.abs(r - hi) > 1e-6; }).concat([hi]);
        order.forEach(function (r) {
          var on = Math.abs(r - hi) < 1e-6;
          G.svg('path', { d: G.pathD(curves[r].map(function (p) { return [X(p[0]), Y(p[1])]; })), fill: 'none', stroke: on ? 'var(--accent)' : 'var(--ink-soft)', 'stroke-width': on ? 2.6 : (r === 1 ? 1 : 1.3), 'stroke-linejoin': 'round' }, svg);
          if (TAB[r]) AL.forEach(function (a, i) {
            G.svg('circle', { cx: X(a), cy: Y(TAB[r][i]), r: on ? 3.6 : 2.8, fill: 'var(--fig)', stroke: on ? 'var(--accent)' : 'var(--ink)', 'stroke-width': 1.3 }, svg);
          });
        });
        /* top end of the diagonal, left of it, clear of the axis ticks and the band labels */
        lab(svg, X(85) - 4, Y(88), L.nograin, 'lab-soft', 'end', w);
        /* curve names in the right margin, at their 85-degree table values */
        var items = [1.3, 1.5, 2, 2.5, 3].map(function (r) { return { r: r, y: Y(TAB[r][5]) + 4 }; });
        spread(items, 14, m.t + 6, Y(0));
        items.forEach(function (it) {
          var on = Math.abs(it.r - hi) < 1e-6;
          G.svg('path', { d: G.pathD([[X(85) + 4, Y(TAB[it.r][5])], [X(90) + 6, it.ly - 4]]), fill: 'none', stroke: 'var(--line)' }, svg);
          G.text(svg, X(90) + 9, it.ly, 'r ' + G.fmt(it.r, 1), on ? 'lab-big' : 'lab-soft', 'start', on ? { style: 'fill: var(--accent)' } : null);
        });
      }

      var stage = G.svgStage(fig.querySelector('.fig-art'), { aspect: 0.66, min: 300, max: 440 }, draw);
      G.radio('grain-map-r', function (v) { hi = parseFloat(v) / 10; stage.redraw(); });
    });

    /* ================================================================ 3. grain-papers: six papers, one pull */

    G.figure('grain-papers', function (fig, L) {
      var aim = 45, SW = 90, SH = 56, PULL = 15, DX = 0.15, HEAD = 24, LAB = 70, PAD = 14, GAP = 14;
      var KEYS = ['newspaper', 'kraft', 'card', 'printer', 'tissue', 'watercolour'];
      var cache = {}, cacheAim = null;

      function layout(w) {
        var cols = w >= 560 ? 3 : 2, rows = Math.ceil(KEYS.length / cols);
        /* scale to the cell width, but never taller than the 640 px canvas cap */
        var cellW = (w - 2 * PAD - (cols - 1) * GAP) / cols;
        var k = Math.min(cellW / SW, (636 - HEAD - PAD - rows * LAB - (rows - 1) * GAP) / (rows * SH));
        return { cols: cols, rows: rows, cellW: cellW, k: k, cellH: SH * k + LAB, h: HEAD + PAD + rows * (SH * k + LAB) + (rows - 1) * GAP + 4 };
      }

      function tear(key, i) {
        var id = key;
        if (cacheAim !== aim) { cache = {}; cacheAim = aim; }
        if (cache[id]) return cache[id];
        var P = G.PAPERS[key], rc = [0, 0, SW, SH], a = dirVec(aim), back = [-a[0], -a[1]];
        var mid = [SW / 2, SH / 2], t = exitT(mid, back, rc), start = [mid[0] + back[0] * t, mid[1] + back[1] * t];
        var path = toothPath(start, aim, 0, P.r, PULL, rc);
        var len = 0; for (var j = 1; j < path.length; j++) len += Math.hypot(path[j][0] - path[j - 1][0], path[j][1] - path[j - 1][1]);
        var prof = G.edgeProfile('torn', { len: len + 2, dx: 0.1, seed: 40 + i, paper: key });
        var edge = roughen(path, prof, DX, -1);
        var sp = splitSheet(rc, edge.pts);
        var fibA = edgeFibres(edge, edge.nl, P.fibreMm, 70 + i, 1.0), fibB = edgeFibres(edge, neg(edge.nl), P.fibreMm, 90 + i, 1.0);
        var psi = G.wulff(aim, P.r);
        cache[id] = { sp: sp, edge: edge, fibA: fibA, fibB: fibB, psi: psi, start: start, a: a };
        return cache[id];
      }

      function draw(ctx, w, h, col) {
        var lay = layout(w), k = lay.k;
        var all = KEYS.map(function (key, i) { return tear(key, i); });
        /* the swatches lie straight on the band; grain direction key, once */
        var bi = col.bandInk;
        G.ctxArrow(ctx, PAD + 4, HEAD / 2 + 2, PAD + 44, HEAD / 2 + 2, bi, 1.3);
        G.ctxArrow(ctx, PAD + 44, HEAD / 2 + 2, PAD + 4, HEAD / 2 + 2, bi, 1.3);
        G.ctxText(ctx, L.grain, PAD + 52, HEAD / 2 + 2, bi, 'left', 13, 600);
        KEYS.forEach(function (key, i) {
          var T = all[i], P = G.PAPERS[key];
          var ox = PAD + (i % lay.cols) * (lay.cellW + GAP), oy = HEAD + PAD + Math.floor(i / lay.cols) * (lay.cellH + GAP);
          var fill = G.color(fig, P.colorVar), core = P.colorVar === '--p-white' ? col.pCore : G.mix(fill, col.pCore, 0.6);
          var e = T.edge, m = T.sp.m;
          /* A: right of travel, no lip. B: left of travel, the piece pulled away, keeps the lip on its front face */
          var olA = pieceOutline(T.sp.A, m, e.nl, null, T.fibA, k, ox, oy);
          var part = 2.6, pn = [T.a[1], -T.a[0]];
          var olB = pieceOutline(T.sp.B, m, rev(neg(e.nl)), rev(e.lip), T.fibB, k, ox + pn[0] * part, oy + pn[1] * part);
          [olA, olB].forEach(function (ol) {
            G.drawPiece(ctx, ol, { fill: fill, pxPerMm: k, core: core, fibreColor: core });
            ctx.save(); clipPoly(ctx, ol.pts);
            G.drawGrain(ctx, ox - 4, oy - 4, SW * k + 8, SH * k + 8, 0, G.alpha(col.onPaper, 0.09), Math.max(4, 2 * k), 5 + i);
            ctx.restore();
          });
          /* the aim: a dashed line through the sheet */
          var s = T.start, a = T.a, tt = exitT(s, a, [0, 0, SW, SH]);
          ctx.save();
          ctx.setLineDash([5, 4]); ctx.strokeStyle = col.accent; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.moveTo(ox + s[0] * k, oy + s[1] * k); ctx.lineTo(ox + (s[0] + a[0] * tt) * k, oy + (s[1] + a[1] * tt) * k); ctx.stroke();
          ctx.restore();
          /* labels on the desk */
          var ly = oy + SH * k + 14, dev = aim - T.psi, bad = aim > G.psiMax(P.r) + 0.5;
          G.ctxText(ctx, L[key], ox, ly, bi, 'left', 13, 650);
          G.ctxText(ctx, 'r ' + G.fmt(P.r, P.r === 1.05 ? 2 : 1) + ' ' + L.est, ox, ly + 16, bi, 'left', 12);
          G.ctxText(ctx, G.fmt(dev, 0) + '° ' + L.off, ox, ly + 32, bi, 'left', 12);
          if (bad) G.ctxText(ctx, L.forbid, ox, ly + 48, bi, 'left', 12, 700);
        });
      }

      var stage = G.stage(fig.querySelector('.fig-art'), { height: function (w) { return layout(w).h; }, min: 200, max: 640 }, draw);
      G.bind('grain-papers-aim', function (v) { return G.fmt(v, 0) + '°'; }, function (v) { aim = v; stage.redraw(); });
    });

    /* ================================================================ 4. grain-direction: across differs from along */

    G.figure('grain-direction', function (fig, L) {
      /* Menezes-Sobrinho 2005: H across / along */
      var HROWS = [
        { k: 'newsprint', a: 0.73, l: 0.65 }, { k: 'towel', a: 0.78, l: 0.71, n: 'probably' },
        { k: 'silk', a: 0.94, l: 0.90, n: 'probably' }, { k: 'coated', a: 0.74, l: 0.74, n: 'equal' },
        { k: 'sulfite', a: 0.80, l: 0.77, n: 'equal' }
      ];
      /* Coffin 2013: process zone, crack across / along the grain (mm), tensile MD/CD */
      var PROWS = [
        { k: 'copy', a: 2.3, l: 5.0, t: 1.5 }, { k: 'news46', a: 1.8, l: 4.0, t: 4.8 },
        { k: 'board', a: 2.6, l: 6.5, t: 2.7 }, { k: 'tissue22', a: 4.2, l: 7.0, t: 1.3 }
      ];
      var RH = 38, RP = 52, TOP = 26, AX = 34;

      function panelH() { return TOP + HROWS.length * RH + AX; }
      function panelP() { return TOP + PROWS.length * RP + AX; }

      function hPanel(svg, x0, y0, pw) {
        var lw = 104, x1 = x0 + lw, x2 = x0 + pw - 14, X = function (v) { return x1 + (v - 0.6) / 0.4 * (x2 - x1); };
        G.text(svg, x0, y0 + 14, L.htitle, 'lab-big', 'start');
        var yb = y0 + TOP + HROWS.length * RH;
        [0.6, 0.7, 0.8, 0.9, 1.0].forEach(function (v) {
          G.svg('line', { x1: X(v), y1: y0 + TOP, x2: X(v), y2: yb, stroke: 'var(--grid)' }, svg);
          G.text(svg, X(v), yb + 16, G.fmt(v, 1), 'lab-soft', 'middle');
        });
        HROWS.forEach(function (row, i) {
          var y = y0 + TOP + i * RH + RH / 2 - 2;
          G.text(svg, x0, y + (row.n ? -2 : 4), L[row.k], '', 'start');
          if (row.n) G.text(svg, x0, y + 13, L[row.n], 'lab-soft', 'start', { 'font-size': 11 });
          G.svg('line', { x1: X(row.l), y1: y, x2: X(row.a), y2: y, stroke: 'var(--real)', 'stroke-width': 2 }, svg);
          G.svg('circle', { cx: X(row.l), cy: y, r: 5.5, fill: 'var(--fig)', stroke: 'var(--real)', 'stroke-width': 2 }, svg);
          G.svg('circle', { cx: X(row.a), cy: y, r: 5.5, fill: 'var(--real)', stroke: 'var(--real)', 'stroke-width': 2 }, svg);
          if (i === 0) {
            G.text(svg, X(row.l), y - 10, L.along + ' ' + G.fmt(row.l, 2), 'lab-soft', 'end');
            G.text(svg, X(row.a), y - 10, L.across + ' ' + G.fmt(row.a, 2), 'lab-soft', 'start');
          }
        });
      }

      function pPanel(svg, x0, y0, pw) {
        var x1 = x0 + 2, x2 = x0 + pw - 34, X = function (v) { return x1 + v / 8 * (x2 - x1); };
        G.text(svg, x0, y0 + 14, L.pztitle, 'lab-big', 'start');
        var yb = y0 + TOP + PROWS.length * RP;
        [0, 2, 4, 6, 8].forEach(function (v) {
          G.svg('line', { x1: X(v), y1: y0 + TOP + 16, x2: X(v), y2: yb, stroke: 'var(--grid)' }, svg);
          G.text(svg, X(v), yb + 16, G.fmt(v, 0), 'lab-soft', v === 0 ? 'start' : 'middle');
        });
        PROWS.forEach(function (row, i) {
          var y = y0 + TOP + i * RP;
          G.text(svg, x0, y + 12, L[row.k] + ' · ' + L.tensile + ' ' + G.fmt(row.t, 1), '', 'start');
          G.svg('rect', { x: X(0), y: y + 18, width: X(row.a) - X(0), height: 13, fill: 'var(--real)' }, svg);
          G.svg('rect', { x: X(0), y: y + 33, width: X(row.l) - X(0), height: 13, fill: 'var(--real)', 'fill-opacity': 0.2, stroke: 'var(--real)', 'stroke-width': 1.2 }, svg);
          G.text(svg, X(row.a) + 5, y + 29, G.fmt(row.a, 1), '', 'start');
          G.text(svg, X(row.l) + 5, y + 44, G.fmt(row.l, 1), '', 'start');
          if (i === 0) {
            G.text(svg, X(row.a) + 30, y + 29, L.pzacross, 'lab-soft', 'start');
            G.text(svg, X(0) + 5, y + 44, L.pzalong, '', 'start');
          }
        });
      }

      G.svgStage(fig.querySelector('.fig-art'), {
        height: function (w) { return w >= 700 ? Math.max(panelH(), panelP()) + 6 : panelH() + panelP() + 28; }, min: 200, max: 640
      }, function (svg, w) {
        if (w >= 700) { var half = (w - 32) / 2; hPanel(svg, 0, 0, half); pPanel(svg, half + 32, 0, half); }
        else { hPanel(svg, 0, 0, w); pPanel(svg, 0, panelH() + 22, w); }
      });
    });

    /* ================================================================ 5. grain-today: what Gluesday does today */

    G.figure('grain-today', function (fig, L) {
      var mode = 'today', LEN = 160, TALL = 30, HEAD = 4, PAD = 14, LABH = 24, GAP = 10, DX = 0.15;
      var pToday = document.getElementById('grain-today-today'), pPlan = document.getElementById('grain-today-planned');
      var PSI = G.psiMax(G.PAPERS.newspaper.r);
      document.getElementById('grain-today-psi').textContent = G.fmt(PSI, 0);
      var built = {};

      function straight() { return [[0, HEAD], [LEN, HEAD]]; }
      /* An unscaled part a plus a grain-scaled part b; normalised so the along edge keeps the shared amplitude. */
      function mixProfile(a, b, wa, wb) {
        var n = a.n, y = new Float64Array(n), s = Math.hypot(1.87, 0.4);
        for (var i = 0; i < n; i++) y[i] = (wa * a.y[i] + wb * b.y[i]) / s;
        return { y: y, lip: a.lip, dx: a.dx, n: n };
      }
      function build(m) {
        if (built[m]) return built[m];
        var P = G.PAPERS.newspaper, out = {};
        if (m === 'today') {
          /* Gluesday today: grainFactor scales one shape, x0.4 along (newspaper; 0.55 for other papers) and x1.15
             across, on top of an unscaled part */
          var e1 = G.edgeProfile('torn', { len: LEN + 10, dx: 0.1, seed: 31, paper: 'newspaper' });
          var e2 = G.edgeProfile('torn', { len: LEN + 10, dx: 0.1, seed: 32, paper: 'newspaper' });
          out.along = roughen(straight(), mixProfile(e1, e2, 1.87, 0.4), DX, 1);
          out.across = roughen(straight(), mixProfile(e1, e2, 1.87, 1.15), DX, 1);
          out.fAlong = edgeFibres(out.along, out.along.out, P.fibreMm, 61, 1.0, 1);
          out.fAcross = edgeFibres(out.across, out.across.out, P.fibreMm, 61, 1.0, 1);
        } else {
          /* Planned: along the grain a straight pull (alpha 0); across it the Wulff rule with the tooth model.
             Roughness exponent 0.65 along, 0.73 across (newsprint); process zone 4.0 along, 1.8 across (Coffin);
             fringe x0.8 along, x1.2 across (an estimate). */
          var path = toothPath([0, HEAD], 0, 90, P.r, 15, [0, 0, LEN, HEAD + TALL]);
          var plen = 0; for (var j = 1; j < path.length; j++) plen += Math.hypot(path[j][0] - path[j - 1][0], path[j][1] - path[j - 1][1]);
          out.along = roughen(straight(), tornProfile(LEN + 10, 0.1, 0.65, 4.0, 51, P.lipMm), DX, 1);
          out.across = roughen(path, tornProfile(plen + 10, 0.1, 0.73, 1.8, 52, P.lipMm), DX, 1);
          out.fAlong = edgeFibres(out.along, out.along.out, P.fibreMm, 62, 0.8, 0.8);
          out.fAcross = edgeFibres(out.across, out.across.out, P.fibreMm, 63, 1.2, 1.2);
        }
        built[m] = out;
        return out;
      }

      function layout(w) {
        var k = (w - 2 * PAD) / LEN, two = w < 600, lh = two ? LABH + 16 : LABH;
        return { k: k, two: two, lh: lh, blk: lh + (HEAD + TALL) * k, h: 2 * PAD + 2 * (lh + (HEAD + TALL) * k) + GAP };
      }

      function strip(ctx, edge, fib, grainDeg, ox, oy, k, col, seed) {
        var fill = col.pNews, core = G.mix(fill, col.pCore, 0.6);
        var poly = edge.pts.concat([[LEN, HEAD + TALL], [0, HEAD + TALL]]);
        var ol = pieceOutline(poly, edge.pts.length, edge.out, edge.lip, fib, k, ox, oy);
        G.drawPiece(ctx, ol, { fill: fill, pxPerMm: k, core: core, fibreColor: core });
        ctx.save(); clipPoly(ctx, ol.pts);
        G.drawGrain(ctx, ox, oy, LEN * k, (HEAD + TALL) * k, grainDeg, G.alpha(col.onPaper, 0.1), Math.max(4, 1.6 * k), seed);
        ctx.restore();
      }

      function grainKey(ctx, x, y, vertical, col) {
        var c = col.bandInk;
        if (vertical) { G.ctxArrow(ctx, x, y - 8, x, y + 8, c, 1.3); G.ctxArrow(ctx, x, y + 8, x, y - 8, c, 1.3); }
        else { G.ctxArrow(ctx, x - 9, y, x + 9, y, c, 1.3); G.ctxArrow(ctx, x + 9, y, x - 9, y, c, 1.3); }
      }

      function draw(ctx, w, h, col) {
        var lay = layout(w), k = lay.k, B = build(mode);
        /* the strips lie straight on the band */
        var y1 = PAD, y2 = PAD + lay.blk + GAP;
        var d1 = mode === 'today' ? L.times + G.fmt(0.4, 1) : L.hlab + ' ' + G.fmt(0.65, 2);
        var d2 = mode === 'today' ? L.times + G.fmt(1.15, 2) : L.hlab + ' ' + G.fmt(0.73, 2) + ', ' + L.teeth;
        [[y1, L.along, d1, false, B.along, B.fAlong, 0, 7], [y2, L.across, d2, true, B.across, B.fAcross, 90, 8]].forEach(function (s) {
          grainKey(ctx, PAD + 10, s[0] + 9, s[3], col);
          if (lay.two) {
            G.ctxText(ctx, s[1], PAD + 26, s[0] + 9, col.bandInk, 'left', 13, 650);
            G.ctxText(ctx, s[2], PAD + 26, s[0] + 25, col.bandInk, 'left', 12);
          } else {
            G.ctxText(ctx, s[1] + ' · ' + s[2], PAD + 26, s[0] + 9, col.bandInk, 'left', 13, 600);
          }
          strip(ctx, s[4], s[5], s[6], PAD, s[0] + lay.lh, k, col, s[7]);
        });
      }

      var stage = G.stage(fig.querySelector('.fig-art'), { height: function (w) { return layout(w).h; }, min: 180, max: 640 }, draw);
      G.radio('grain-today-mode', function (v) {
        mode = v === 'planned' ? 'planned' : 'today';
        pToday.hidden = mode !== 'today'; pPlan.hidden = mode !== 'planned';
        stage.redraw();
      });
    });
  });
})();
