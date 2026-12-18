/* ch-hero.js: the hero. A sheet you tear by dragging.
   The crack runs at psi = G.wulff(alpha, r), nearer the grain than the pull (Takei 2013; PAPER_MECHANICS §2).
   Each tooth is one pull of length p (Gluesday's pulls run 7-30 mm, PAPER_MECHANICS §3.2); the hand then re-grips and a
   short riser takes the path back onto the aim line (the riser shape is a drawing choice). Roughness comes from the
   shared torn generator at real millimetre scale; the white lip shows on the pulled piece only (PAPER_MECHANICS §3.3).
   The sheet lies straight on the green band (the band is the desk). After a tear the pulled piece slides away, turns a
   little about its far end and lifts at the torn edge, so it touches the desk only at the far end: a near-black crevice
   there, a soft shadow that widens toward the torn edge. */
(function () {
  'use strict';
  if (!window.G) return;

  G.chapter('top', function (section, G) {
    G.figure('hero-tear', function (fig, L) {
      /* ------------------------------------------------------------ state */
      var grain = 0, paper = 'newspaper', pull = 15, aimSlider = 45;
      var tear = { u: 0, v: 0.5, aim: 45, seed: 11, fromButton: true };  // start point as a fraction of the sheet
      var torn = true;                 // false after "New sheet"
      var preview = null;              // { P0: [mm], aim, end: [px] } while dragging or aiming
      var anim = null;                 // { t, crack, dur, times, tips }
      var modelCache = { key: '', m: null };
      var layerCache = { key: '', L: null };
      var art = fig.querySelector('.hero-art');
      var canvas = art.querySelector('canvas');
      var aimEl = document.getElementById('hero-tear-aim');
      var aimOut = document.querySelector('output[for~="hero-tear-aim"]');
      var out = {
        alpha: document.getElementById('hero-tear-alpha'),
        psi: document.getElementById('hero-tear-psi'),
        dev: document.getElementById('hero-tear-dev'),
        psimax: document.getElementById('hero-tear-psimax'),
        forbid: document.getElementById('hero-tear-forbid'),
        forbidAim: document.getElementById('hero-tear-forbid-aim'),
        open: document.getElementById('hero-tear-open')
      };
      var stage = null, animator = null;
      var SEP_PX = 16, TURN_DEG = 1.8, LIFT_MM = 2;   // how far the pulled piece moves: drawing choices

      /* ------------------------------------------------------------ small helpers */
      function dirOf(deg) { var a = G.rad(deg); return [Math.cos(a), -Math.sin(a)]; }   // screen, CCW positive
      function fold90(a) { a = ((a % 180) + 180) % 180; return a > 90 ? 180 - a : a; }
      function sub(a, b) { return [a[0] - b[0], a[1] - b[1]]; }
      function dot(a, b) { return a[0] * b[0] + a[1] * b[1]; }
      function norm(a) { var l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; }

      function geom(w, h) {
        var portrait = h > w * 1.05;
        var W = portrait ? 140 : 200, H = portrait ? 200 : 140;
        var k = Math.min((w * 0.94) / W, (h * 0.9) / H);
        return { W: W, H: H, k: k, ox: (w - W * k) / 2 - 4, oy: (h - H * k) / 2 - 4 };
      }

      function angles(aimDeg) {
        var r = G.PAPERS[paper].r, alpha = aimDeg - grain, psi = G.wulff(alpha, r);
        var aF = fold90(alpha), pF = fold90(psi);
        return { r: r, facetDeg: grain + psi, aFold: aF, pFold: pF, dev: aF - pF, psiMax: G.psiMax(r) };
      }

      /* A torn profile on the shared generator, with the process zone kept on one power law and the law continued
         past 60 mm, so the wander follows H 0.64 from fibres to the whole sheet (PAPER_MECHANICS §3.1).
         fine: the 0.05-60 mm part, laid along the local edge normal. big: the part above 50 mm, laid across the aim line
         so the teeth keep sharp corners. */
      function paperProfile(len, dx, seed) {
        var p = G.edgeProfile('torn', { len: len, dx: dx, seed: seed, paper: paper, pzRms: 0.04 });
        var n = p.n, Lp = n * dx, hi = Math.min(Lp, 400);
        var big = hi > 60 ? G.selfAffine({ n: n, dx: dx, H: 0.64, lMin: 50, lMax: hi, rms: 0.036 * Math.sqrt(Math.pow(hi, 1.28) - Math.pow(50, 1.28)), seed: G.hash(seed, 'long') }) : null;
        return { fine: p.y, big: big, lip: p.lip, dx: dx, n: n };
      }

      /* Largest t in [0,1] with P + t (Q - P) inside the sheet (P inside). */
      function exitT(P, Q, W, H) {
        var t = 1, dx = Q[0] - P[0], dy = Q[1] - P[1];
        if (dx > 1e-12) t = Math.min(t, (W - P[0]) / dx); else if (dx < -1e-12) t = Math.min(t, -P[0] / dx);
        if (dy > 1e-12) t = Math.min(t, (H - P[1]) / dy); else if (dy < -1e-12) t = Math.min(t, -P[1] / dy);
        return Math.max(0, t);
      }

      /* The tooth skeleton through P0 (mm), from sheet edge to sheet edge. Facets run p mm along the crack direction;
         risers go straight back onto the aim line. Backwards from P0 the same teeth are laid in reverse. */
      function skeleton(P0, aimDeg, W, H, p, oneWay) {
        var A = angles(aimDeg), a = dirOf(aimDeg), f = dirOf(A.facetDeg), cosd = dot(f, a);
        function proj(Q) { var t = dot(sub(Q, P0), a); return [P0[0] + a[0] * t, P0[1] + a[1] * t]; }
        function seg(list, P, Q) {
          if (Math.hypot(Q[0] - P[0], Q[1] - P[1]) < 1e-7) return false;
          var t = exitT(P, Q, W, H);
          if (t < 1) { list.push([P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]); return true; }
          list.push(Q); return false;
        }
        var fwd = [], cur = P0.slice(), starts = [P0.slice()], g = 0;
        while (g++ < 400) {
          var Q = [cur[0] + f[0] * p, cur[1] + f[1] * p];
          if (seg(fwd, cur, Q)) break;
          var R = proj(Q);
          if (seg(fwd, Q, R)) break;
          cur = R; starts.push(R.slice());
        }
        var back = [], c2 = P0.slice(); g = 0;
        while (!oneWay && g++ < 400) {
          var S = [c2[0] - a[0] * p * cosd, c2[1] - a[1] * p * cosd], Qb = [S[0] + f[0] * p, S[1] + f[1] * p];
          if (seg(back, c2, Qb)) break;
          if (seg(back, Qb, S)) break;
          c2 = S; starts.unshift(S.slice());
        }
        var pts = back.reverse().concat([P0.slice()], fwd), clean = [pts[0]];
        for (var i = 1; i < pts.length; i++) { var q = clean[clean.length - 1]; if (Math.hypot(pts[i][0] - q[0], pts[i][1] - q[1]) > 1e-6) clean.push(pts[i]); }
        return { pts: clean, starts: starts, A: A, a: a, f: f };
      }

      /* Perimeter parameter (clockwise on screen from the top-left corner) of a point on the sheet edge. */
      function perimT(P, W, H) {
        var e = 1e-6 * (W + H);
        if (Math.abs(P[1]) < e) return G.clamp(P[0], 0, W);
        if (Math.abs(P[0] - W) < e) return W + G.clamp(P[1], 0, H);
        if (Math.abs(P[1] - H) < e) return W + H + (W - G.clamp(P[0], 0, W));
        return 2 * W + H + (H - G.clamp(P[1], 0, H));
      }
      var SIDE_N = [[0, -1], [1, 0], [0, 1], [-1, 0]];
      function sideOf(t, W, H) { var P = 2 * (W + H); t = ((t % P) + P) % P; return t < W ? 0 : t < W + H ? 1 : t < 2 * W + H ? 2 : 3; }
      function cornersBetween(t0, t1, cw, W, H) {
        var P = 2 * (W + H), cs = [[0, [0, 0]], [W, [W, 0]], [W + H, [W, H]], [2 * W + H, [0, H]]], outL = [];
        cs.forEach(function (c) {
          var d = cw ? ((c[0] - t0) % P + P) % P : ((t0 - c[0]) % P + P) % P, span = cw ? ((t1 - t0) % P + P) % P : ((t0 - t1) % P + P) % P;
          if (d > 1e-9 && d < span - 1e-9) outL.push({ d: d, t: c[0], P: c[1] });
        });
        outL.sort(function (x, y) { return x.d - y.d; });
        return outL;
      }
      function pathLen(pts) { var s = 0; for (var i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return s; }
      function area(poly) { var s = 0; for (var i = 0; i < poly.length; i++) { var p = poly[i], q = poly[(i + 1) % poly.length]; s += p[0] * q[1] - q[0] * p[1]; } return Math.abs(s) / 2; }

      /* Everything needed to draw one tear, in sheet millimetres. Cached by its inputs. */
      function model(gm) {
        var key = [gm.W, gm.H, tear.u, tear.v, tear.aim, tear.seed, grain, paper, pull].join('|');
        if (modelCache.key === key) return modelCache.m;
        var W = gm.W, H = gm.H, P0 = [G.clamp(tear.u, 0, 1) * W, G.clamp(tear.v, 0, 1) * H], sk;
        if (tear.fromButton) {
          /* from the edge, through the middle, teeth forward only; if the first tooth would leave the sheet, start one tooth in */
          P0 = edgeStart(tear.aim, W, H);
          sk = skeleton(P0, tear.aim, W, H, pull, true);
          if (pathLen(sk.pts) < 5) {
            var a0 = dirOf(tear.aim); P0 = [G.clamp(P0[0] + a0[0] * pull, 0, W), G.clamp(P0[1] + a0[1] * pull, 0, H)];
            sk = skeleton(P0, tear.aim, W, H, pull, false);
          }
        } else sk = skeleton(P0, tear.aim, W, H, pull, false);
        var pts = sk.pts;
        var m = { sk: sk, ok: false };
        modelCache = { key: key, m: m };
        if (pts.length < 2) return m;
        var E = pts[0], X = pts[pts.length - 1], tE = perimT(E, W, H), tX = perimT(X, W, H);
        /* resample the skeleton every 0.1 mm */
        var step = 0.1, rs = [E.slice()], ss = [0], acc = 0, i, j;
        for (i = 1; i < pts.length; i++) {
          var A0 = pts[i - 1], B0 = pts[i], Ls = Math.hypot(B0[0] - A0[0], B0[1] - A0[1]), ns = Math.max(1, Math.ceil(Ls / step));
          for (j = 1; j <= ns; j++) { var tt = j / ns; rs.push([A0[0] + (B0[0] - A0[0]) * tt, A0[1] + (B0[1] - A0[1]) * tt]); ss.push(acc + Ls * tt); }
          acc += Ls;
        }
        if (acc < 3) return m;
        /* which side is the smaller (pulled) piece? */
        var cwC = cornersBetween(tX, tE, true, W, H), ccwC = cornersBetween(tX, tE, false, W, H);
        var polyCw = pts.concat(cwC.map(function (c) { return c.P; })), polyCcw = pts.concat(ccwC.map(function (c) { return c.P; }));
        var bIsCw = area(polyCw) <= area(polyCcw);
        /* B's outward normal along the path (left of the path direction if B is the clockwise piece), smoothed over
           about 1 mm; and one fixed direction across the aim line for the long wander */
        var nb = [], mwin = 10, n = rs.length;
        for (i = 0; i < n; i++) {
          var d = norm(sub(rs[Math.min(n - 1, i + mwin)], rs[Math.max(0, i - mwin)]));
          nb.push(bIsCw ? [d[1], -d[0]] : [-d[1], d[0]]);
        }
        var perpB = bIsCw ? [sk.a[1], -sk.a[0]] : [-sk.a[1], sk.a[0]];
        var prof = paperProfile(acc, 0.1, tear.seed), P = G.PAPERS[paper], Lp = prof.n * prof.dx;
        var path = [], lip = [], corner = [];
        for (i = 0; i < n; i++) {
          var s = ss[i], taper = Math.min(1, s / 3, (acc - s) / 3);
          var yf = G.sampleLoop(prof.fine, s / Lp) * taper, yb = prof.big ? G.sampleLoop(prof.big, s / Lp) * taper : 0;
          path.push([G.clamp(rs[i][0] + nb[i][0] * yf + perpB[0] * yb, 0, W), G.clamp(rs[i][1] + nb[i][1] * yf + perpB[1] * yb, 0, H)]);
          lip.push(G.sampleLoop(prof.lip, s / Lp) * taper);
        }
        /* where the normal turns fast (tooth corners), the lip narrows and no fibres stick out */
        for (i = 0; i < n; i++) {
          var na = nb[Math.max(0, i - 4)], nc = nb[Math.min(n - 1, i + 4)];
          corner.push(G.smooth(0.97, 0.75, dot(na, nc)));
        }
        /* the fibre fringe: 0.5-0.9 x fibre length (Tanaka 2001), 3 per mm on each edge; thin, varied strokes */
        function fringe(seedKey, sign) {
          var r = G.rng(G.hash(tear.seed, seedKey)), outF = [], count = Math.round(acc * 3);
          for (var q = 0; q < count; q++) {
            var sq = r() * acc; if (sq < 2 || sq > acc - 2) continue;
            var idx = Math.min(n - 1, Math.round(sq / step));
            if (corner[idx] > 0.5) continue;
            var b = path[idx], nn = [nb[idx][0] * sign, nb[idx][1] * sign], ang = r.range(-0.8, 0.8), len = P.fibreMm * r.range(0.5, 0.9);
            var ca = Math.cos(ang), sa = Math.sin(ang), dd = [nn[0] * ca - nn[1] * sa, nn[1] * ca + nn[0] * sa];
            outF.push({ x: b[0] - nn[0] * 0.1, y: b[1] - nn[1] * 0.1, x2: b[0] + dd[0] * len, y2: b[1] + dd[1] * len, a: r.range(0.5, 0.8) });
          }
          return outF;
        }
        /* how the pulled piece moves: away from the other piece across both the facets and the risers */
        var fN = null, rN = null;
        for (i = 1; i < pts.length && !(fN && rN); i++) {
          var dseg = norm(sub(pts[i], pts[i - 1])), nseg = bIsCw ? [dseg[1], -dseg[0]] : [-dseg[1], dseg[0]];
          if (Math.abs(dot(dseg, sk.a)) < 0.3) { if (!rN) rN = nseg; } else if (!fN) fN = nseg;
        }
        fN = fN || [0, 0];
        var away = norm([-(fN[0] + (rN ? rN[0] * 0.8 : 0)), -(fN[1] + (rN ? rN[1] * 0.8 : 0))]);
        m.ok = true;
        m.E = E; m.X = X; m.len = acc; m.path = path; m.lip = lip; m.nb = nb; m.away = away; m.corner = corner;
        m.cornersB = (bIsCw ? cwC : ccwC); m.cornersA = (bIsCw ? ccwC : cwC); m.bIsCw = bIsCw;
        m.tE = tE; m.tX = tX; m.fibB = fringe('b', 1); m.fibA = fringe('a', -1); m.P0 = P0;
        m.mid = rs[Math.floor(n / 2)];
        return m;
      }

      /* Build the outline object G.drawPiece expects, in px (no shift). */
      function pieceOutline(m, gm, isB) {
        var k = gm.k, ox = gm.ox, oy = gm.oy, pts = [], lip = [], normals = [], tornF = [], i;
        var corners = isB ? m.cornersB : m.cornersA, cw = isB ? m.bIsCw : !m.bIsCw, sgn = isB ? 1 : -1;
        for (i = 0; i < m.path.length; i++) {
          pts.push([ox + m.path[i][0] * k, oy + m.path[i][1] * k]);
          lip.push(0);
          normals.push([m.nb[i][0] * sgn, m.nb[i][1] * sgn]);
          tornF.push(i < m.path.length - 1);
        }
        normals[normals.length - 1] = SIDE_N[sideOf(m.tX + (cw ? 1e-4 : -1e-4), gm.W, gm.H)];
        corners.forEach(function (c) {
          pts.push([ox + c.P[0] * k, oy + c.P[1] * k]); lip.push(0); tornF.push(false);
          normals.push(SIDE_N[sideOf(c.t + (cw ? 1e-4 : -1e-4), gm.W, gm.H)]);
        });
        return { pts: pts, lip: lip, normals: normals, torn: tornF, fibres: [] };
      }
      function rectOutline(gm) {
        var x0 = gm.ox, y0 = gm.oy, x1 = gm.ox + gm.W * gm.k, y1 = gm.oy + gm.H * gm.k;
        return { pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], lip: [0, 0, 0, 0], normals: [[0, -1], [1, 0], [0, 1], [-1, 0]], torn: [false, false, false, false], fibres: [] };
      }

      /* ------------------------------------------------------------ drawing */
      function paperFill() { return G.color(fig, G.PAPERS[paper].colorVar); }
      function coreFill(col) { var f = paperFill(); return paper === 'printer' ? col.pCore : G.mix(f, col.pCore, paper === 'newspaper' ? 0.75 : 0.5); }

      /* Surface marks that move with a piece: grain streaks and, on newspaper, a crisp page of type. */
      function sheetMarks(ctx, gm, col) {
        var x = gm.ox, y = gm.oy, k = gm.k;
        G.drawGrain(ctx, x, y, gm.W * k, gm.H * k, grain, G.alpha(col.onPaper, 0.06), 7, 5);
        if (paper !== 'newspaper') return;
        var r = G.rng(23), cols = gm.W > gm.H ? 4 : 3, m0 = 9, gut = 4, cw = (gm.W - 2 * m0 - (cols - 1) * gut) / cols;
        var ink = col.onPaper, px = function (v) { return Math.round(v) + 0.5; };
        /* masthead and its double rule */
        ctx.save();
        ctx.fillStyle = G.alpha(ink, 0.78);
        ctx.font = '800 ' + Math.max(12, Math.round(7.5 * k)) + 'px Archivo, "Arial Narrow", system-ui, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
        ctx.fillText(L.mast, x + gm.W * k / 2, y + 14 * k);
        ctx.restore();
        ctx.fillStyle = G.alpha(ink, 0.7);
        ctx.fillRect(Math.round(x + m0 * k), Math.round(y + 16.5 * k), Math.round((gm.W - 2 * m0) * k), Math.max(2, Math.round(0.55 * k)));
        ctx.fillRect(Math.round(x + m0 * k), Math.round(y + 18 * k), Math.round((gm.W - 2 * m0) * k), 1);
        /* column rules */
        ctx.strokeStyle = G.alpha(ink, 0.28); ctx.lineWidth = 1;
        ctx.beginPath();
        for (var c = 1; c < cols; c++) { var gx = px(x + (m0 + c * (cw + gut) - gut / 2) * k); ctx.moveTo(gx, y + 21 * k); ctx.lineTo(gx, y + (gm.H - 8) * k); }
        ctx.stroke();
        /* headlines and lines of type, broken into words; 1-1.5 px tall, no blur */
        var lineH = Math.max(1, Math.round(0.5 * k)), pitch = Math.max(lineH + 2, 2.2 * k);
        for (c = 0; c < cols; c++) {
          var cx = x + (m0 + c * (cw + gut)) * k, cwp = cw * k, ly = y + 22 * k;
          ctx.fillStyle = G.alpha(ink, 0.62);
          var hl = r.int(1, 2);
          for (var hh = 0; hh < hl; hh++) { ctx.fillRect(Math.round(cx), Math.round(ly), Math.round(cwp * r.range(0.55, 0.95)), Math.max(2, Math.round(1.6 * k))); ly += 3.2 * k; }
          ly += 1.2 * k;
          ctx.fillStyle = G.alpha(ink, 0.4);
          while (ly < y + (gm.H - 8) * k) {
            if (r() < 0.06) { ly += pitch * 1.6; continue; }   // paragraph gap
            var end = r() < 0.12 ? cwp * r.range(0.3, 0.8) : cwp, wx = 0;
            while (wx < end - 2) {
              var ww = Math.min(end - wx, k * r.range(1.6, 5.5));
              ctx.fillRect(Math.round(cx + wx), Math.round(ly), Math.max(1, Math.round(ww)), lineH);
              wx += ww + Math.max(2, 0.9 * k);
            }
            ly += pitch;
          }
        }
      }

      /* A piece drawn into its own layer, flat (no shadow): paper, mottle, marks, and on the pulled piece the bare-core
         lip and the fibre fringe. */
      function drawPieceLayer(x, gm, col, ol, m, isB) {
        var fill = paperFill(), core = coreFill(col);
        G.drawPiece(x, ol, { fill: fill, pxPerMm: gm.k, shadow: false, crevice: false, mottle: paper === 'newspaper' ? 0.18 : 0.3, litEdge: true });
        x.save(); G.ctxPath(x, ol.pts, true); x.clip(); sheetMarks(x, gm, col); x.restore();
        if (!m) return;
        var k = gm.k, i;
        if (isB) {
          /* the white lip: bare core, at most about 3 px, widest on tongues, gone in notches and at sharp corners */
          x.save(); x.fillStyle = core; x.beginPath();
          for (i = 0; i < m.path.length - 1; i++) {
            var w1 = Math.min(3, m.lip[i] * k * 1.4) * (1 - m.corner[i]), w2 = Math.min(3, m.lip[i + 1] * k * 1.4) * (1 - m.corner[i + 1]);
            if (w1 < 0.2 && w2 < 0.2) continue;
            var p = ol.pts[i], q = ol.pts[i + 1], n1 = m.nb[i], n2 = m.nb[i + 1];
            x.moveTo(p[0], p[1]); x.lineTo(q[0], q[1]); x.lineTo(q[0] - n2[0] * w2, q[1] - n2[1] * w2); x.lineTo(p[0] - n1[0] * w1, p[1] - n1[1] * w1); x.closePath();
          }
          x.fill(); x.restore();
        }
        /* the fringe of loose fibres, 1 px strokes */
        var fib = isB ? m.fibB : m.fibA;
        x.save(); x.lineCap = 'round'; x.lineWidth = 1;
        fib.forEach(function (f) {
          x.strokeStyle = G.alpha(core, f.a);
          x.beginPath(); x.moveTo(gm.ox + f.x * k, gm.oy + f.y * k); x.lineTo(gm.ox + f.x2 * k, gm.oy + f.y2 * k); x.stroke();
        });
        x.restore();
      }

      function newLayer(w, h, dpr) {
        var c = document.createElement('canvas');
        c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
        var x = c.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
        return { c: c, x: x };
      }

      /* Cached layers for the current tear: the whole sheet, or piece A and piece B apart. */
      function layers(w, h, col, gm, state) {
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        var key = [w, h, dpr, state, paper, grain, pull, tear.u, tear.v, tear.aim, tear.seed, col.onPaper, col.pCore].join('|');
        if (layerCache.key === key) return layerCache.L;
        var Ls = { state: state };
        if (state === 'whole') {
          var ol = rectOutline(gm), lw = newLayer(w, h, dpr);
          drawPieceLayer(lw.x, gm, col, ol, null, false);
          Ls.whole = lw.c; Ls.ol = ol;
        } else {
          var m = model(gm), la = newLayer(w, h, dpr), lb = newLayer(w, h, dpr);
          var olA = pieceOutline(m, gm, false), olB = pieceOutline(m, gm, true);
          drawPieceLayer(la.x, gm, col, olA, m, false);
          drawPieceLayer(lb.x, gm, col, olB, m, true);
          Ls.A = la.c; Ls.B = lb.c; Ls.olA = olA; Ls.olB = olB;
          /* the far end of B (the side away from the tear) is where it still touches the desk */
          var sv = olB.pts.map(function (p) { return dot(p, m.away); }), sMax = -Infinity, sTear = Infinity, i;
          for (i = 0; i < sv.length; i++) { if (sv[i] > sMax) sMax = sv[i]; if (i < m.path.length && sv[i] < sTear) sTear = sv[i]; }
          var piv = olB.pts[0], best = -Infinity;
          olB.pts.forEach(function (p, q) { if (sv[q] > best) { best = sv[q]; piv = p; } });
          var mid = olB.pts[Math.floor(m.path.length / 2)], rel = sub(mid, piv);
          /* turn so the torn edge swings away from piece A */
          var turn = dot([-rel[1], rel[0]], m.away) >= 0 ? 1 : -1;
          Ls.piv = piv; Ls.sv = sv; Ls.sMax = sMax; Ls.span = Math.max(1, sMax - sTear); Ls.turn = turn; Ls.away = m.away;
        }
        layerCache = { key: key, L: Ls };
        return Ls;
      }

      /* Where a point of B lands for a separation e in [0,1], and how high it is lifted (mm). */
      function placeB(Ls, p, i, e, gm) {
        var th = G.rad(TURN_DEG) * Ls.turn * e, c = Math.cos(th), s = Math.sin(th);
        var dx = p[0] - Ls.piv[0], dy = p[1] - Ls.piv[1];
        var x = Ls.piv[0] + dx * c - dy * s + Ls.away[0] * SEP_PX * e, y = Ls.piv[1] + dx * s + dy * c + Ls.away[1] * SEP_PX * e;
        var f = G.clamp((Ls.sMax - Ls.sv[i]) / Ls.span, 0, 1);
        return { x: x, y: y, h: LIFT_MM * e * Math.pow(f, 1.4) };
      }

      function drawPieces(ctx, w, h, col, gm, state, e) {
        var Ls = layers(w, h, col, gm, state), dpr = Math.min(window.devicePixelRatio || 1, 2);
        var cot = 1 / Math.tan(G.rad(42));
        if (state === 'whole') {
          /* lying flat: a tight contact shadow and a thin crevice on the shadow side */
          shadowOf(ctx, Ls.ol.pts, 0.55, 1.6, 0.9);
          ctx.drawImage(Ls.whole, 0, 0, w, h);
          return;
        }
        /* piece A, flat */
        shadowOf(ctx, Ls.olA.pts, 0.55, 1.6, 0.9);
        ctx.drawImage(Ls.A, 0, 0, w, h);
        /* piece B: shadow from its lifted outline, offset along the light by h cot(42°) */
        var placed = Ls.olB.pts.map(function (p, i) { return placeB(Ls, p, i, e, gm); });
        var sh = placed.map(function (q) { var o = q.h * gm.k * cot; return [q.x + o * G.LIGHT.dx, q.y + o * G.LIGHT.dy]; });
        var sc = devScale(ctx);
        ctx.save();
        ctx.shadowColor = 'rgba(11, 10, 9, 0.42)'; ctx.shadowBlur = (3 + 7 * e) * sc;
        ctx.shadowOffsetX = 10000 * sc; ctx.shadowOffsetY = 0;
        ctx.fillStyle = '#000';
        G.ctxPath(ctx, sh.map(function (p) { return [p[0] - 10000, p[1]]; }), true); ctx.fill();
        ctx.restore();
        /* the crevice where B still touches: a near-black line on its shadow side, only near the far end */
        ctx.save(); ctx.strokeStyle = 'rgba(11, 10, 9, 0.85)'; ctx.lineWidth = 1.2; ctx.lineCap = 'round';
        ctx.beginPath();
        for (var i = 0; i < placed.length; i++) {
          var a = placed[i], b = placed[(i + 1) % placed.length], nn = Ls.olB.normals[i];
          if (a.h > 0.25 || b.h > 0.25 || nn[0] * G.LIGHT.dx + nn[1] * G.LIGHT.dy < 0.2) continue;
          ctx.moveTo(a.x + 0.6, a.y + 0.8); ctx.lineTo(b.x + 0.6, b.y + 0.8);
        }
        ctx.stroke(); ctx.restore();
        /* B itself, moved and turned */
        var th = G.rad(TURN_DEG) * Ls.turn * e;
        ctx.save();
        ctx.translate(Ls.piv[0] + Ls.away[0] * SEP_PX * e, Ls.piv[1] + Ls.away[1] * SEP_PX * e);
        ctx.rotate(th);
        ctx.translate(-Ls.piv[0], -Ls.piv[1]);
        ctx.drawImage(Ls.B, 0, 0, w, h);
        ctx.restore();
      }

      /* A shadow of a flat piece: offset px along the light, blur px, alpha. */
      /* Shadow offsets and blur are in bitmap pixels, not affected by the transform: scale them by the device ratio. */
      function devScale(ctx) { var t = ctx.getTransform ? ctx.getTransform() : null; return t ? Math.hypot(t.a, t.b) || 1 : 1; }
      function shadowOf(ctx, pts, alpha, blur, off) {
        var sc = devScale(ctx);
        ctx.save();
        ctx.shadowColor = 'rgba(11, 10, 9, ' + alpha + ')'; ctx.shadowBlur = blur * sc;
        ctx.shadowOffsetX = (10000 + off * G.LIGHT.dx) * sc; ctx.shadowOffsetY = off * G.LIGHT.dy * sc;
        ctx.fillStyle = '#000';
        G.ctxPath(ctx, pts.map(function (p) { return [p[0] - 10000, p[1]]; }), true); ctx.fill();
        ctx.restore();
      }

      function haloText(ctx, str, x, y, fill, halo, align, size, weight) {
        ctx.save();
        ctx.font = (weight || 600) + ' ' + (size || 13) + 'px Figtree, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
        ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round'; ctx.lineWidth = 3.5; ctx.strokeStyle = halo; ctx.strokeText(str, x, y);
        ctx.fillStyle = fill; ctx.fillText(str, x, y);
        ctx.restore();
      }
      function dashedArrow(ctx, x1, y1, x2, y2, colr, halo) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.setLineDash([7, 5]);
        ctx.strokeStyle = halo; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.strokeStyle = colr; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.setLineDash([]);
        var a = Math.atan2(y2 - y1, x2 - x1), Lh = 10;
        ctx.beginPath();
        ctx.moveTo(x2 - Lh * Math.cos(a - 0.45), y2 - Lh * Math.sin(a - 0.45)); ctx.lineTo(x2, y2); ctx.lineTo(x2 - Lh * Math.cos(a + 0.45), y2 - Lh * Math.sin(a + 0.45));
        ctx.strokeStyle = halo; ctx.lineWidth = 4; ctx.stroke();
        ctx.strokeStyle = colr; ctx.lineWidth = 2; ctx.stroke();
        ctx.restore();
      }

      /* The aim line through the start point, clipped to the canvas, as a pull arrow. */
      function pullHead(gm, P0, aimDeg, endPx) {
        if (endPx) return endPx;
        var d = dirOf(aimDeg), t = exitT(P0, [P0[0] + d[0] * 1000, P0[1] + d[1] * 1000], gm.W, gm.H) * 1000, lenMm = Math.max(12, t * 0.82);
        return [gm.ox + (P0[0] + d[0] * lenMm) * gm.k, gm.oy + (P0[1] + d[1] * lenMm) * gm.k];
      }
      function pullArrow(ctx, w, h, col, gm, P0, aimDeg, endPx) {
        var A = angles(aimDeg), forb = A.aFold > A.psiMax + 0.01;
        var colr = forb ? col.pRed : col.onPaper, halo = 'rgba(255, 253, 248, 0.8)';
        var sx = gm.ox + P0[0] * gm.k, sy = gm.oy + P0[1] * gm.k, d = dirOf(aimDeg), hd = pullHead(gm, P0, aimDeg, endPx), ex = hd[0], ey = hd[1];
        if (Math.hypot(ex - sx, ey - sy) < 6) return;
        dashedArrow(ctx, sx, sy, ex, ey, colr, halo);
        /* label beside the arrow head, on the side away from the crack */
        var nx = -d[1], ny = d[0];
        var f = dirOf(A.facetDeg); if (nx * f[0] + ny * f[1] > 0) { nx = -nx; ny = -ny; }
        var al = nx > 0.35 ? 'left' : nx < -0.35 ? 'right' : 'center';
        ctx.save(); ctx.font = '650 13px Figtree, system-ui, sans-serif'; var tw = ctx.measureText(L.pull).width; ctx.restore();
        var x0 = al === 'left' ? 6 : al === 'right' ? 6 + tw : 6 + tw / 2;
        var lx = G.clamp(ex + nx * 14 - d[0] * 6, x0, x0 + w - 12 - tw), ly = G.clamp(ey + ny * 14 - d[1] * 6, 12, h - 12);
        haloText(ctx, L.pull, lx, ly, colr, halo, al, 13, 650);
      }

      function annotate(ctx, w, h, col, gm, m, showArc, head) {
        var halo = 'rgba(255, 253, 248, 0.8)', ink = col.onPaper;
        /* grain arrow in the sheet corner farthest (on screen) from the tear and from the "your pull" label */
        var corners = [[0.8, 0.82], [0.2, 0.82], [0.8, 0.28], [0.2, 0.28]], best = corners[0], bd = -1;
        var pts = [];
        if (m && m.ok) for (var q = 0; q < m.path.length; q += 5) pts.push([gm.ox + m.path[q][0] * gm.k, gm.oy + m.path[q][1] * gm.k, 0]);
        if (preview) { var sp = skeleton(preview.P0, preview.aim, gm.W, gm.H, pull).pts; sp.forEach(function (p) { pts.push([gm.ox + p[0] * gm.k, gm.oy + p[1] * gm.k, 0]); }); }
        if (head) pts.push([head[0], head[1], 70]);
        if (head && pts.length > 1) {          /* the dashed pull line, from its start to the head */
          var st = preview ? preview.P0 : (tear.drag ? tear.drag.P0 : m.P0), sx0 = gm.ox + st[0] * gm.k, sy0 = gm.oy + st[1] * gm.k;
          for (var u = 0; u <= 1; u += 0.1) pts.push([sx0 + (head[0] - sx0) * u, sy0 + (head[1] - sy0) * u, 0]);
        }
        if (pts.length) corners.forEach(function (c) {
          var cx0 = gm.ox + c[0] * gm.W * gm.k, cy0 = gm.oy + c[1] * gm.H * gm.k, dmin = 1e9;
          pts.forEach(function (p) { dmin = Math.min(dmin, Math.hypot(p[0] - cx0, p[1] - cy0) - p[2]); });
          if (dmin > bd + 6) { bd = dmin; best = c; }
        });
        var cx = gm.ox + best[0] * gm.W * gm.k, cy = gm.oy + best[1] * gm.H * gm.k, g = dirOf(grain);
        var half = G.clamp(15 * gm.k, 18, 40);
        ctx.save(); ctx.globalAlpha = 0.85;
        G.ctxArrow(ctx, cx, cy, cx + g[0] * half, cy + g[1] * half, ink, 1.6);
        G.ctxArrow(ctx, cx, cy, cx - g[0] * half, cy - g[1] * half, ink, 1.6);
        ctx.restore();
        var lnx = -g[1], lny = g[0]; if (lny > 0) { lnx = -lnx; lny = -lny; }
        haloText(ctx, L.grain, cx + lnx * 13, cy + lny * 13, ink, halo, 'center', 13, 600);
        /* the deviation at one tooth, near the middle of the tear */
        if (!showArc || !m || !m.ok || m.sk.A.dev < 1.5) return;
        var a0 = m.sk.a, P0 = m.P0, reach = exitT(P0, [P0[0] + a0[0] * 1000, P0[1] + a0[1] * 1000], gm.W, gm.H) * 1000 * 0.82;
        if (tear.drag) reach = Math.min(reach, dot(sub(tear.drag.end, tear.drag.P0), a0));
        var target = [P0[0] + a0[0] * reach * 0.45, P0[1] + a0[1] * reach * 0.45], T = null, td = 1e9;
        m.sk.starts.forEach(function (S) {
          if (S[0] < 4 || S[1] < 4 || S[0] > gm.W - 4 || S[1] > gm.H - 4) return;
          var along = dot(sub(S, P0), a0);
          if (along < -0.01 || along > reach) return;
          var dd = Math.hypot(S[0] - target[0], S[1] - target[1]); if (dd < td) { td = dd; T = S; }
        });
        if (!T) return;
        var tx = gm.ox + T[0] * gm.k, ty = gm.oy + T[1] * gm.k, a = m.sk.a, f = m.sk.f;
        var R = G.clamp(pull * gm.k * 0.75, 22, 60);
        var aa = Math.atan2(a[1], a[0]), af = Math.atan2(f[1], f[0]), dA = af - aa;
        while (dA > Math.PI) dA -= 2 * Math.PI; while (dA < -Math.PI) dA += 2 * Math.PI;
        ctx.save();
        ctx.strokeStyle = halo; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(tx, ty, R, aa, af, dA < 0); ctx.stroke();
        ctx.strokeStyle = col.pRed; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(tx, ty, R, aa, af, dA < 0); ctx.stroke();
        ctx.restore();
        var nf = [-a[1], a[0]]; if (dot(nf, f) > 0) nf = [-nf[0], -nf[1]];
        var lx = tx + a[0] * R + nf[0] * 14, ly = ty + a[1] * R + nf[1] * 14;
        var al = nf[0] > 0.35 ? 'left' : nf[0] < -0.35 ? 'right' : 'center', str = G.fmt(m.sk.A.dev, 0) + '° ' + L.off;
        ctx.save(); ctx.font = '650 13px Figtree, system-ui, sans-serif'; var tw = ctx.measureText(str).width; ctx.restore();
        var x0 = al === 'left' ? 6 : al === 'right' ? 6 + tw : 6 + tw / 2;
        haloText(ctx, str, G.clamp(lx, x0, x0 + w - 12 - tw), G.clamp(ly, 12, h - 12), col.pRed, halo, al, 13, 650);
      }

      function draw(ctx, w, h, col) {
        var gm = geom(w, h);
        var cracking = anim && anim.t < anim.crack;
        var state = (torn && !cracking && !preview) ? 'torn' : 'whole';
        var e = 1;
        if (anim && !cracking) e = G.smooth(0, 1, (anim.t - anim.crack) / (anim.dur - anim.crack));
        if (state === 'torn' && !model(gm).ok) state = 'whole';
        drawPieces(ctx, w, h, col, gm, state, e);
        var m = (torn && !preview) ? model(gm) : null;
        if (cracking && m && m.ok) {
          /* the crack opening, tip advancing in jumps */
          var tip = 0;
          for (var i = 0; i < anim.times.length && anim.times[i] <= anim.t; i++) tip = anim.tips[i];
          var upto = Math.min(m.path.length - 1, Math.round(tip / 0.1));
          ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(11, 10, 9, 0.85)'; ctx.lineWidth = 1.3; ctx.beginPath();
          for (var j = 0; j <= upto; j++) { var p = m.path[j], X = gm.ox + p[0] * gm.k, Y = gm.oy + p[1] * gm.k; if (j) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }
          ctx.stroke(); ctx.restore();
        }
        var head = preview ? pullHead(gm, preview.P0, preview.aim, preview.end)
          : (torn && m && m.ok) ? pullHead(gm, tear.drag ? tear.drag.P0 : m.P0, tear.aim, tear.drag ? [gm.ox + tear.drag.end[0] * gm.k, gm.oy + tear.drag.end[1] * gm.k] : null) : null;
        annotate(ctx, w, h, col, gm, m, !anim, head);
        if (preview) {
          var sk = skeleton(preview.P0, preview.aim, gm.W, gm.H, pull);
          ctx.save(); ctx.setLineDash([2, 4]); ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(255, 253, 248, 0.8)'; ctx.lineWidth = 3.5;
          G.ctxPath(ctx, sk.pts.map(function (q) { return [gm.ox + q[0] * gm.k, gm.oy + q[1] * gm.k]; })); ctx.stroke();
          ctx.strokeStyle = col.crevice; ctx.lineWidth = 1.6; ctx.stroke(); ctx.restore();
          pullArrow(ctx, w, h, col, gm, preview.P0, preview.aim, preview.end);
        } else if (torn && m && m.ok) {
          pullArrow(ctx, w, h, col, gm, tear.drag ? tear.drag.P0 : m.P0, tear.aim, tear.drag ? [gm.ox + tear.drag.end[0] * gm.k, gm.oy + tear.drag.end[1] * gm.k] : null);
        }
        if (!torn && !preview) haloText(ctx, L.hint, w / 2, gm.oy + gm.H * gm.k * 0.5, col.onPaper, 'rgba(255, 253, 248, 0.8)', 'center', 15, 650);
      }

      /* ------------------------------------------------------------ readout */
      function readout(aimDeg) {
        var A = angles(aimDeg), forb = A.psiMax < 89.95;
        out.alpha.textContent = G.fmt(A.aFold, 0);
        out.psi.textContent = G.fmt(A.pFold, 1);
        out.dev.textContent = G.fmt(A.dev, 0);
        out.psimax.textContent = G.fmt(A.psiMax, 0);
        out.forbid.hidden = !forb; out.open.hidden = forb;
        out.forbidAim.hidden = !(forb && A.aFold > A.psiMax + 0.01);
      }
      function currentAim() { return preview ? preview.aim : (torn ? tear.aim : aimSlider); }

      /* ------------------------------------------------------------ actions */
      function jumpSchedule(len) {
        /* tip jumps of 0.1-10 mm, p(s) ~ s^-1.5 e^(-s/xi): a style model only (Santucci 2004) */
        var r = G.rng(G.hash(tear.seed, 'jumps')), a = Math.pow(0.1, -0.5), b = Math.pow(10, -0.5), tot = 0, waits = [], tips = [], g = 0;
        while (tot < len && g++ < 20000) {
          var s = Math.pow(a - r() * (a - b), -2);
          if (r() > Math.exp(-s / 4)) continue;
          tot += s; tips.push(Math.min(len, tot)); waits.push(-Math.log(1 - r() * 0.999));
        }
        var sum = waits.reduce(function (x, y) { return x + y; }, 0) || 1, t = 0, times = [];
        waits.forEach(function (wv) { t += wv / sum * 0.8; times.push(t); });
        return { t: 0, crack: 0.85, dur: 1.25, times: times, tips: tips };
      }
      function startTear() {
        torn = true; preview = null;
        var gm = geom(stage.w, stage.h), m = model(gm);
        readout(tear.aim);
        /* on a phone the buttons may sit below the sheet: bring the sheet into view first */
        var rc = art.getBoundingClientRect();
        if (rc.bottom < 40 || rc.top > window.innerHeight - 40) art.scrollIntoView({ block: 'nearest', behavior: G.reducedMotion ? 'auto' : 'smooth' });
        if (G.reducedMotion || !m.ok) { anim = null; stage.redraw(); return; }
        anim = jumpSchedule(m.len);
        animator.start();
        stage.redraw();
      }
      function setAimSlider(v) {
        var f = Math.round(((v + 90) % 180 + 180) % 180 - 90);
        aimSlider = f; aimEl.value = f;
        if (aimOut) aimOut.textContent = G.fmt(f, 0) + '°';
        aimEl.setAttribute('aria-valuetext', G.fmt(f, 0) + '°');
      }
      function edgeStart(aimDeg, W, H) {
        /* where a pull through the middle of the sheet enters it: the left edge for shallow aims */
        var C = [W / 2, H / 2], d = dirOf(aimDeg), t = exitT(C, [C[0] - d[0] * 1000, C[1] - d[1] * 1000], W, H) * 1000;
        return [C[0] - d[0] * t, C[1] - d[1] * t];
      }

      /* ------------------------------------------------------------ stage and bindings */
      stage = G.stage(art, { height: function () { return art.clientHeight || 300; }, min: 200, max: 720 }, draw);
      if ('ResizeObserver' in window) new ResizeObserver(function () { stage.redraw(); }).observe(art);
      animator = G.animate(canvas, function (t, dt) {
        if (!anim) return false;
        anim.t += dt;
        if (anim.t >= anim.dur) { anim = null; stage.drawNow(); return false; }
        stage.drawNow();
        return true;
      });
      G.onMotionChange(function (red) { if (red && anim) { anim = null; stage.redraw(); } });

      function toMm(p) { var gm = geom(stage.w, stage.h); return { gm: gm, x: (p.x - gm.ox) / gm.k, y: (p.y - gm.oy) / gm.k }; }
      var dragStart = null;
      G.drag(canvas, {
        start: function (p) {
          var q = toMm(p);
          if (q.x < -1 || q.y < -1 || q.x > q.gm.W + 1 || q.y > q.gm.H + 1) { dragStart = null; return; }
          dragStart = { x: G.clamp(q.x, 0, q.gm.W), y: G.clamp(q.y, 0, q.gm.H), px: p.x, py: p.y };
        },
        move: function (p) {
          if (!dragStart) return;
          var dx = p.x - dragStart.px, dy = p.y - dragStart.py;
          if (Math.hypot(dx, dy) < 8) return;
          var aim = G.deg(Math.atan2(-dy, dx));
          preview = { P0: [dragStart.x, dragStart.y], aim: aim, end: [p.x, p.y] };
          readout(aim); stage.redraw();
        },
        end: function (p) {
          if (!dragStart) return;
          var dx = p.x - dragStart.px, dy = p.y - dragStart.py, ds = dragStart;
          dragStart = null;
          if (Math.hypot(dx, dy) < 10) { preview = null; readout(currentAim()); stage.redraw(); return; }
          var gm = geom(stage.w, stage.h), aim = G.deg(Math.atan2(-dy, dx));
          tear = { u: ds.x / gm.W, v: ds.y / gm.H, aim: aim, seed: tear.seed + 1, fromButton: false,
                   drag: { P0: [ds.x, ds.y], end: [(p.x - gm.ox) / gm.k, (p.y - gm.oy) / gm.k] } };
          setAimSlider(aim);
          startTear();
        }
      });

      G.bind('hero-tear-grain', function (v) { return G.fmt(v, 0) + '°'; }, function (v) { grain = v; readout(currentAim()); stage.redraw(); });
      G.radio('hero-tear-paper', function (v) { paper = v; readout(currentAim()); stage.redraw(); });
      G.bind('hero-tear-pull', function (v) { return G.fmt(v, 0) + ' mm'; }, function (v) { pull = v; stage.redraw(); });
      var aimReady = false;
      G.bind('hero-tear-aim', function (v) { return G.fmt(v, 0) + '°'; }, function (v) {
        aimSlider = v;
        if (!aimReady) return;
        /* preview the pull from the button's start point; "Tear it" makes it */
        var gm = geom(stage.w, stage.h);
        preview = { P0: edgeStart(v, gm.W, gm.H), aim: v, end: null };
        readout(v); stage.redraw();
      });
      aimReady = true;
      G.button('hero-tear-go', function () {
        tear = { u: 0, v: 0.5, aim: aimSlider, seed: tear.seed + 1, fromButton: true };
        startTear();
      });
      G.button('hero-tear-reset', function () {
        anim = null; animator.stop(); torn = false; preview = null;
        readout(aimSlider); stage.redraw();
      });
      readout(tear.aim);
      stage.redraw();
    });
  });
})();
