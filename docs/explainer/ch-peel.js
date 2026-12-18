/* ch-peel.js: Peeling chapter. Peel-front radius, torn tongues, the width rule, peel speed and Gluesday's modes.
   Numbers: PAPER_MECHANICS §9; insights_marks M1-M8 (derived values, gates); markdesign contract (outcomes, UI text).
   Light from the upper left everywhere; shadows fall down and to the right. */
(function () {
  'use strict';
  if (!window.G) return;

  G.chapter('peel', function (section, G) {
    var B = 2.2e-4;            /* N m: printer paper bending stiffness (PM §9) */
    var T_MM = 0.1;            /* printer paper thickness in mm */
    var PX_PER_MM = 96 / 25.4; /* CSS px per mm at real size */
    var G_STEPS = [20, 25, 30, 35, 40, 50, 60, 70, 80, 100, 120, 150, 175, 200, 250];

    /* R0 = sqrt(B / 2G) in mm (PM §9, derived) */
    function r0mm(g) { return Math.sqrt(B / (2 * g)) * 1000; }
    /* Kruglova 2011 Eq. 5 in SI units: sin(theta) = (alpha / gt) sqrt(B (2 gt + tau W) / (2 W)) */
    function tongueSin(wMm, tau, gt, angDeg) {
      var W = wMm / 1000;
      return (G.rad(angDeg) / gt) * Math.sqrt(B * (2 * gt + tau * W) / (2 * W));
    }
    function arcPts(cx, cy, r, a0, a1, n) {
      var out = [];
      for (var i = 0; i <= n; i++) { var a = a0 + (a1 - a0) * i / n; out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
      return out;
    }
    /* A paper strip seen edge-on: a dark outline under a paper-coloured stroke. */
    function edgeStrip(parent, pts, width, fill) {
      var d = G.pathD(pts);
      G.svg('path', { d: d, fill: 'none', stroke: 'var(--on-paper)', 'stroke-width': width + 1.6, 'stroke-linejoin': 'round', opacity: 0.85 }, parent);
      G.svg('path', { d: d, fill: 'none', stroke: fill || 'var(--p-white)', 'stroke-width': width, 'stroke-linejoin': 'round' }, parent);
    }
    /* Paper shape with holes (evenodd) in SVG: shadow, crevice on the shadow side, paper. */
    function svgShape(parent, rings, fill, offPx) {
      var d = rings.map(function (r) { return G.pathD(r, true); }).join('');
      var g = G.svg('g', null, parent), off = offPx == null ? 1.4 : offPx;
      G.svg('path', { d: d, 'fill-rule': 'evenodd', fill: 'rgba(11,10,9,0.24)', transform: 'translate(' + (off * 2 * G.LIGHT.dx) + ' ' + (off * 2 * G.LIGHT.dy) + ')' }, g);
      G.svg('path', { d: d, 'fill-rule': 'evenodd', fill: 'none', stroke: 'var(--crevice)', 'stroke-width': 1.3, 'stroke-linejoin': 'round', transform: 'translate(' + (0.6 * G.LIGHT.dx) + ' ' + (0.6 * G.LIGHT.dy) + ')' }, g);
      G.svg('path', { d: d, 'fill-rule': 'evenodd', fill: fill }, g);
      return g;
    }
    /* Closed blob with seeded radial wobble, as path data. */
    function blobD(cx, cy, r, seed, wob) {
      var rg = G.rng(seed), n = 22, ph = [rg() * 6.28, rg() * 6.28, rg() * 6.28], pts = [];
      for (var i = 0; i < n; i++) {
        var a = i / n * Math.PI * 2;
        var k = 1 + (wob == null ? 0.22 : wob) * (0.6 * Math.sin(2 * a + ph[0]) + 0.3 * Math.sin(3 * a + ph[1]) + 0.25 * Math.sin(5 * a + ph[2]));
        pts.push([cx + r * k * Math.cos(a), cy + r * k * 0.8 * Math.sin(a)]);
      }
      return G.pathD(pts, true);
    }
    /* Rough text width for 12 px labels, used to keep labels apart. */
    function textW(str, size) { return str.length * (size || 12) * 0.56; }

    /* ------------------------------------------------------------ peel-front: the bend at the front */
    G.figure('peel-front', function (fig, L) {
      var g = 100;
      var rOut = document.getElementById('peel-front-r'), sOut = document.getElementById('peel-front-strain');
      var INSET_H = 250;

      /* Centre line of a strip glued along y = yc for x > xf, bending up round radius R, then straight up to yTop. */
      function peelLine(xf, yc, R, xRight, yTop) {
        var pts = [[xRight, yc], [xf, yc]];
        pts = pts.concat(arcPts(xf, yc - R, R, Math.PI / 2, Math.PI, 24).slice(1));
        pts.push([xf - R, yTop]);
        return pts;
      }

      function draw(svg, w, h) {
        var R0 = r0mm(g);
        rOut.textContent = G.fmt(R0, 2);
        sOut.textContent = G.fmt(100 * T_MM / (2 * R0), 1);
        var wide = w >= 620;
        var mw = wide ? Math.round(w * 0.56) : w, mh = wide ? h : h - INSET_H;
        /* inset geometry first, so the main view can outline what it shows */
        var ix = wide ? mw + 24 : 0, iy = wide ? 0 : mh + 12, iw = wide ? w - ix : w, ih = wide ? h : INSET_H - 12;
        var s2 = 10 * PX_PER_MM, t2 = T_MM * s2, R2 = R0 * s2;
        var card2 = 0.3 * s2, cardTop2 = iy + ih - 18 - card2;
        var xf2 = ix + Math.round(Math.max(iw * 0.42, 2.35 * s2 + 34)), yc2 = cardTop2 - t2 / 2;

        /* main view: about x2 */
        var s = mw / 46, cardTop = mh - 40, slab = 18;
        G.svg('rect', { x: 0, y: cardTop, width: mw, height: slab, fill: 'var(--p-kraft)' }, svg);
        G.svg('line', { x1: 0, y1: cardTop + slab, x2: mw, y2: cardTop + slab, stroke: 'var(--crevice)', 'stroke-opacity': 0.5 }, svg);
        G.text(svg, mw - 8, cardTop + slab / 2 + 4, L.card, 'lab-paper', 'end');
        var xf = Math.round(mw * 0.42), R = R0 * s, yc = cardTop - 1.6;
        edgeStrip(svg, peelLine(xf, yc, R, mw - 4, 40), 3);
        G.arrow(svg, xf - R, 46, xf - R, 14, { stroke: 'var(--accent)' });
        G.text(svg, xf - R + 10, 26, L.pull, '', 'start');
        G.text(svg, Math.min(mw - 40, xf + (mw - xf) / 2), yc - 10, L.glued, 'lab-soft', 'middle');
        /* the radius, marked on the bend */
        var cy = yc - R;
        G.svg('circle', { cx: xf, cy: cy, r: R, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 1, 'stroke-dasharray': '3 3' }, svg);
        var lx = xf + 22, ly = Math.min(cy - 30, yc + (iy + 26 - yc2) / s2 * s - 8);
        G.svg('line', { x1: xf - R * 0.62, y1: cy + R * 0.62, x2: lx - 4, y2: ly + 4, stroke: 'var(--ink-soft)', 'stroke-width': 1 }, svg);
        G.text(svg, lx, ly, L.front + ', ' + L.r0 + ' ' + G.fmt(R0, 2) + ' ' + L.mm, '', 'start');
        G.text(svg, 6, 16, L.side + ' ×' + G.fmt(s / PX_PER_MM, 0), 'lab-soft', 'start');
        /* the inset's field of view, drawn in the main view */
        var bx0 = xf + (ix + 2 - xf2) / s2 * s, bx1 = xf + (ix + iw - 2 - xf2) / s2 * s;
        var by0 = yc + (iy + 26 - yc2) / s2 * s, by1 = yc + (iy + ih - yc2) / s2 * s;
        G.svg('rect', { x: bx0, y: by0, width: bx1 - bx0, height: by1 - by0, fill: 'none', stroke: 'var(--ink-soft)', 'stroke-width': 1, 'stroke-dasharray': '2 3' }, svg);

        /* inset: ten times real size, the paper at its true 0.1 mm thickness */
        G.svg('rect', { x: ix + 0.5, y: iy + 0.5, width: iw - 1, height: ih - 1, fill: 'none', stroke: 'var(--line)' }, svg);
        G.svg('rect', { x: ix + 1, y: cardTop2, width: iw - 2, height: card2, fill: 'var(--p-kraft)' }, svg);
        G.svg('circle', { cx: xf2, cy: yc2 - R2, r: R2, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 1.2, 'stroke-dasharray': '4 3' }, svg);
        edgeStrip(svg, peelLine(xf2, yc2, R2, ix + iw - 2, iy + 30), t2);
        G.svg('line', { x1: xf2, y1: yc2 - R2, x2: xf2 - R2 * 0.707, y2: yc2 - R2 + R2 * 0.707, stroke: 'var(--accent)', 'stroke-width': 1.2 }, svg);
        G.svg('circle', { cx: xf2, cy: yc2 - R2, r: 2, fill: 'var(--accent)' }, svg);
        G.text(svg, Math.min(xf2 + R2 + 8, ix + iw - 92), yc2 - R2 - (R2 < 40 ? 22 : 4), L.r0 + ' ' + G.fmt(R0, 2) + ' ' + L.mm, 'lab-big', 'start');
        G.text(svg, ix + iw - 10, yc2 - t2 - 8, L.paper, 'lab-soft', 'end');
        G.text(svg, ix + 10, iy + 20, '×10', 'lab-big', 'start');
        /* 1 mm scale bar */
        var bx = ix + iw - 12 - s2, by = iy + 18;
        G.svg('path', { d: 'M' + bx + ' ' + (by - 4) + 'V' + by + 'H' + (bx + s2) + 'V' + (by - 4), fill: 'none', stroke: 'var(--ink)', 'stroke-width': 1.2 }, svg);
        G.text(svg, bx + s2 / 2, by + 14, '1 ' + L.mm, '', 'middle');
      }

      var stage = G.svgStage(fig.querySelector('.fig-art'), {
        height: function (w) { return w >= 620 ? G.clamp(w * 0.36, 300, 380) : G.clamp(w * 0.6, 200, 280) + INSET_H; },
        min: 260, max: 640
      }, draw);
      G.bind('peel-front-g', function (v) { return G_STEPS[v | 0] + ' J/m²'; }, function (v) { g = G_STEPS[v | 0]; stage.redraw(); });
    });

    /* ------------------------------------------------------------ peel-tongue: tongues */
    G.figure('peel-tongue', function (fig, L) {
      var W = 20, tau = 100, gt = 1, ang = 90;
      var thOut = document.getElementById('peel-tongue-theta'), lenOut = document.getElementById('peel-tongue-len');
      var okSpan = document.getElementById('peel-tongue-ok'), acrossSpan = document.getElementById('peel-tongue-across');

      /* The tongue gets its outline (and lip) from the generator; the strip that stays glued shares the same torn
         points, shifted down, so the two edges match. The lip sits on the lifted part only. */
      function pieces(ton, sides, shiftY, xR, yS, Wp, s) {
        var olT = G.outline(ton, { sides: sides, pxPerMm: s, seed: 23, paper: 'printer' });
        var chain = [], nrm = [], fib = [];
        olT.pts.forEach(function (p, i) { if (olT.torn[i]) { chain.push([p[0], p[1] + shiftY]); nrm.push([-olT.normals[i][0], -olT.normals[i][1]]); } });
        olT.fibres.forEach(function (f) { fib.push({ x: f.x, y: f.y + shiftY, x2: 2 * f.x - f.x2, y2: 2 * (f.y + shiftY) - (f.y2 + shiftY) }); });
        var pts = chain.slice().reverse(), normals = nrm.slice().reverse();
        normals[normals.length - 1] = [0, -1];
        pts.push([xR, yS], [xR, yS + Wp]);
        normals.push([1, 0], [0, 1]);
        var torn = pts.map(function (p, i) { return i < chain.length; });
        var olR = { pts: pts, lip: pts.map(function () { return 0; }), normals: normals, torn: torn, fibres: fib };
        return { tongue: olT, rest: olR };
      }

      function draw(ctx, w, h, col) {
        var sn = tongueSin(W, tau, gt, ang), across = sn >= 1;
        var th = across ? 90 : G.deg(Math.asin(sn));
        var Lt = across ? 0 : W / (2 * Math.tan(G.rad(th)));
        okSpan.hidden = across; acrossSpan.hidden = !across;
        if (!across) { thOut.textContent = G.fmt(th, 1); lenOut.textContent = G.fmt(Lt, Lt < 100 ? 1 : 0); }

        ctx.fillStyle = col.pKraft; ctx.fillRect(0, 0, w, h);
        ctx.save(); ctx.globalAlpha = 0.55; ctx.fillStyle = G.mottlePattern(ctx, 11); ctx.fillRect(0, 0, w, h); ctx.restore();

        var m = 14, arrowRoom = 46, gapMm = 7, top = m + 16, bottomRoom = 30;
        var cut = across ? Math.max(3, W * 0.2) : 0;
        var spanX = (across ? cut : Lt) + Math.max(18, W * 0.6);
        var s = Math.min((w - m - arrowRoom - m) / spanX, (h - top - bottomRoom - m) / (2 * W + gapMm));
        var x0 = m + arrowRoom, Wp = W * s;
        var yT = top + Math.max(0, (h - top - bottomRoom - m - (2 * W + gapMm) * s) / 2), yS = yT + Wp + gapMm * s;
        var xR = w + 40, xA = x0 + Lt * s, yMid = yS + Wp / 2, ton, sides, xc = x0 + cut * s;
        if (!across) { ton = [[x0, yT], [xA, yT + Wp / 2], [x0, yT + Wp]]; sides = ['torn', 'torn', 'straight']; }
        else { ton = [[x0, yT], [xc, yT], [xc, yT + Wp], [x0, yT + Wp]]; sides = ['straight', 'torn', 'straight', 'straight']; }
        var pc = pieces(ton, sides, yS - yT, xR, yS, Wp, s);
        G.drawPiece(ctx, pc.rest, { fill: col.pWhite, pxPerMm: s, core: col.pCore });
        G.drawPiece(ctx, pc.tongue, { fill: col.pWhite, pxPerMm: s, core: col.pCore, lift: 3 });

        var ink = col.onPaper;
        /* pull arrow from the lifted part */
        G.ctxArrow(ctx, x0 - 6, yT + Wp / 2, x0 - arrowRoom + 6, yT + Wp / 2, ink, 2);
        G.ctxText(ctx, L.pull, x0 - arrowRoom + 6, yT + Wp / 2 - 12, ink, 'left', 12, 600);
        G.ctxText(ctx, across ? L.lifted : L.tongue, x0 + 2, yT - 10, ink, 'left', 13, 600);
        G.ctxText(ctx, L.stays, w - m, yS - Math.min(9, gapMm * s / 2), ink, 'right', 12, 600);
        if (!across) {
          /* centre line and the half-angle at the tip of the notch */
          ctx.save(); ctx.setLineDash([4, 4]); ctx.strokeStyle = G.alpha(ink, 0.6); ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(x0, yMid); ctx.lineTo(xA, yMid); ctx.stroke(); ctx.restore();
          var tr = G.rad(th), rA = Math.max(18, Math.min(46, Lt * s * 0.45));
          ctx.save(); ctx.strokeStyle = col.pRed; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(xA, yMid, rA, Math.PI, Math.PI + tr); ctx.stroke(); ctx.restore();
          G.ctxText(ctx, L.theta + ' ' + G.fmt(th, 0) + '°', xA - (rA + 8) * Math.cos(tr), yMid - (rA + 8) * Math.sin(tr) - 10, ink, 'right', 13, 600);
          /* length of the tongue */
          var yd = yS + Wp + 16;
          ctx.save(); ctx.strokeStyle = ink; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(x0, yd - 5); ctx.lineTo(x0, yd + 5); ctx.moveTo(xA, yd - 5); ctx.lineTo(xA, yd + 5);
          ctx.moveTo(x0, yd); ctx.lineTo(xA, yd); ctx.stroke(); ctx.restore();
          var lab = G.fmt(Lt, Lt < 100 ? 1 : 0) + ' mm';
          var lxp = (x0 + xA) / 2;
          if (xA - x0 < textW(lab) + 12) lxp = xA + 6 + textW(lab) / 2;
          ctx.fillStyle = col.pKraft; ctx.fillRect(lxp - textW(lab) / 2 - 4, yd - 8, textW(lab) + 8, 16);
          G.ctxText(ctx, lab, lxp, yd, ink, 'center', 12, 600);
        } else {
          G.ctxText(ctx, L.across, xc + 8, yS + Wp + 16, ink, 'left', 12, 600);
        }
      }

      var stage = G.stage(fig.querySelector('.fig-art'), { aspect: 0.5, min: 280, max: 420 }, draw);
      G.bind('peel-tongue-w', function (v) { return G.fmt(v, 0) + ' mm'; }, function (v) { W = v; stage.redraw(); });
      G.bind('peel-tongue-tau', function (v) { return G.fmt(v, 0) + ' J/m²'; }, function (v) { tau = v; stage.redraw(); });
      G.bind('peel-tongue-angle', function (v) { return G.fmt(v, 0) + '°'; }, function (v) { ang = v; stage.redraw(); });
      G.radio('peel-tongue-gamma', function (v) { gt = parseFloat(v); stage.redraw(); });
    });

    /* ------------------------------------------------------------ peel-width: width decides */
    G.figure('peel-width', function (fig, L) {
      var wstar = 10;
      function ellipse(cx, cy, rx, ry, n) {
        var out = [];
        for (var i = 0; i < n; i++) { var a = -Math.PI / 2 + i / n * Math.PI * 2; out.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]); }
        return out;
      }
      /* Block letters in mm, 70 mm tall; strokes 2, 6, 12 and 30 mm. */
      var LETTERS = [
        { stroke: 2, x: 0, w: 36, tear: 3, rings: [[[0, 70], [0, 0], [2.22, 0], [34, 65.86], [34, 0], [36, 0], [36, 70], [33.78, 70], [2, 4.14], [2, 70]]] },
        { stroke: 6, x: 44, w: 46, tear: 4, rings: [ellipse(23, 35, 23, 35, 72), ellipse(23, 35, 17, 29, 64)] },
        { stroke: 12, x: 98, w: 40, tear: 4.5, rings: [[[0, 0], [40, 0], [40, 12], [12, 12], [12, 29], [34, 29], [34, 41], [12, 41], [12, 58], [40, 58], [40, 70], [0, 70]]] },
        { stroke: 30, x: 146, w: 56, tear: 5, rings: [[[0, 0], [30, 0], [30, 40], [56, 40], [56, 70], [0, 70]]] }
      ];
      var WORD_W = 202, LET_H = 70;
      /* Keep the part of a polygon below y = c; edges on the line are torn. */
      function clipBelow(poly, c) {
        var out = [], n = poly.length, i;
        for (i = 0; i < n; i++) {
          var p = poly[i], q = poly[(i + 1) % n], pin = p[1] >= c, qin = q[1] >= c;
          if (pin) out.push(p);
          if (pin !== qin) { var t = (c - p[1]) / (q[1] - p[1]); out.push([p[0] + t * (q[0] - p[0]), c]); }
        }
        var sides = out.map(function (p, j) { var q = out[(j + 1) % out.length]; return (Math.abs(p[1] - c) < 1e-9 && Math.abs(q[1] - c) < 1e-9) ? 'torn' : 'straight'; });
        return { pts: out, sides: sides };
      }

      function draw(svg, w, h) {
        var s = Math.min((w - 24) / WORD_W, 3.2), ox = (w - WORD_W * s) / 2, oy = 52;
        var red = G.color(fig, '--p-red');
        /* straight on the band: the band is the card the word was glued to */
        G.arrow(svg, ox + 6, 24, ox + 6, 8, { stroke: 'var(--band-ink)', 'stroke-width': 2 });
        G.text(svg, ox + 16, 20, L.pulled, 'lab-paper', 'start');
        var px = function (p, Lt) { return [ox + (Lt.x + p[0]) * s, oy + p[1] * s]; };
        var status = [];
        LETTERS.forEach(function (Lt, idx) {
          var rings = Lt.rings.map(function (r) { return r.map(function (p) { return px(p, Lt); }); });
          var d = rings.map(function (r) { return G.pathD(r, true); }).join('');
          var cx = ox + (Lt.x + Lt.w / 2) * s;
          G.text(svg, cx, oy - 10, G.fmt(Lt.stroke, 0) + ' ' + L.mm, 'lab-paper', 'middle');
          var torn = Lt.stroke < wstar;
          /* the footprint: glue left where the letter was */
          G.svg('path', { d: d, 'fill-rule': 'evenodd', fill: 'var(--band-ink)', 'fill-opacity': 0.07, stroke: 'var(--band-ink)', 'stroke-opacity': 0.5, 'stroke-width': 1, 'stroke-dasharray': '3 3' }, svg);
          if (torn) {
            var cl = clipBelow(Lt.rings[0], Lt.tear), ptsPx = cl.pts.map(function (p) { return px(p, Lt); });
            var ol = G.outline(ptsPx, { sides: cl.sides, pxPerMm: s, seed: 40 + idx, paper: 'printer', lipMm: 0, fibreDensity: 0.8 });
            var holes = rings.slice(1);
            svgShape(svg, [ol.pts].concat(holes), red);
            if (ol.fibres.length) {
              var fd = '';
              ol.fibres.forEach(function (f) { fd += 'M' + f.x.toFixed(1) + ' ' + f.y.toFixed(1) + 'L' + f.x2.toFixed(1) + ' ' + f.y2.toFixed(1); });
              G.svg('path', { d: fd, stroke: G.mix(red, 'rgb(255,253,248)', 0.55), 'stroke-width': 0.7, fill: 'none' }, svg);
            }
          }
          status.push({ x: cx, str: torn ? L.tears : L.peels, torn: torn });
        });
        /* status under each letter; stagger into two rows if they would touch */
        var y1 = oy + LET_H * s + 18, y2 = y1 + 16, clash = false;
        for (var i = 1; i < status.length; i++) {
          if (status[i].x - textW(status[i].str) / 2 < status[i - 1].x + textW(status[i - 1].str) / 2 + 6) clash = true;
        }
        status.forEach(function (st, j) {
          var tx = G.clamp(st.x, 6 + textW(st.str) / 2, w - 6 - textW(st.str) / 2);
          G.text(svg, tx, clash && j % 2 ? y2 : y1, st.str, 'lab-paper', 'middle', { 'font-weight': st.torn ? 650 : 400 });
        });
        /* W* to scale */
        var yb = y2 + 22, bw = wstar * s;
        G.svg('path', { d: 'M' + ox + ' ' + (yb - 5) + 'V' + (yb + 5) + 'M' + ox + ' ' + yb + 'H' + (ox + bw) + 'M' + (ox + bw) + ' ' + (yb - 5) + 'V' + (yb + 5), stroke: 'var(--band-ink)', 'stroke-width': 2, fill: 'none' }, svg);
        G.text(svg, ox + bw + 8, yb + 4, L.wstar + ' ' + G.fmt(wstar, 0) + ' ' + L.mm, 'lab-paper', 'start', { 'font-weight': 650 });
      }

      var stage = G.svgStage(fig.querySelector('.fig-art'), {
        height: function (w) { return LET_H * Math.min((w - 24) / WORD_W, 3.2) + 52 + 74; }, min: 200, max: 520
      }, draw);
      G.bind('peel-width-wstar', function (v) { return G.fmt(v, 0) + ' mm'; }, function (v) { wstar = v; stage.redraw(); });
    });

    /* ------------------------------------------------------------ peel-speed: speed and the mixed zone */
    G.figure('peel-speed', function (fig, L) {
      var vt = 51, flip = false;
      var dtOut = document.getElementById('peel-speed-dt');
      var paperSpan = document.getElementById('peel-speed-paper'), cleanSpan = document.getElementById('peel-speed-clean');
      var rg = G.rng(G.hash('peel-speed', 1)), blobs = [], fibres = [], i;
      for (i = 0; i < 140; i++) blobs.push({ x: rg() * 62, y: rg.range(0.08, 0.92), r: rg.range(1, 5), u: rg(), seed: rg.int(1, 1e6) });
      for (i = 0; i < 260; i++) fibres.push({ x: rg() * 62, y: rg(), a: rg.range(-0.6, 0.6), l: rg.range(0.5, 1.6) });
      var edge = G.edgeProfile('torn', { len: 26, dx: 0.1, seed: 5, tornRms: 0.6 });
      /* filter paper: clean at 2 and 5 mm/min, paper failure at 25 and 500 (Zhao 2005). The switch is put at their
         geometric mean; between 5 and 25 the peel direction decides. */
      function speed() { return 2 * Math.pow(250, vt / 100); }
      function tears(v) { var p = v >= Math.sqrt(125); if (flip && v >= 5 && v <= 25) p = !p; return p; }
      var flipBox = document.getElementById('peel-speed-flip'), flipNote = document.getElementById('peel-speed-flipnote');
      /* the direction only matters between 5 and 25 mm/min, so the checkbox is off elsewhere */
      function flipUi(v) {
        var on = v >= 5 && v <= 25;
        if (flipBox) flipBox.disabled = !on;
        if (flipNote) flipNote.hidden = on;
      }

      function draw(svg, w, h) {
        var v = speed(), paper = tears(v), t = Math.log(v / 2) / Math.log(250), Dt = 35 + (3 - 35) * t;
        flipUi(v);
        dtOut.textContent = G.fmt(Dt, 0);
        paperSpan.hidden = !paper; cleanSpan.hidden = paper;
        var ml = 16, s = (w - 2 * ml) / 60, top = 40, bh = G.clamp(20 * s, 56, 120), bw = 60 * s;
        /* newsprint, one of the papers tested; the torn surface shows its paler inner fibres */
        var news = G.color(fig, '--p-news'), torn = G.mix(news, 'rgb(255,253,248)', 0.62);
        var defs = G.svg('defs', null, svg), cp = G.svg('clipPath', { id: 'peel-speed-clip' }, defs);
        G.svg('rect', { x: ml, y: top, width: bw, height: bh }, cp);
        G.svg('rect', { x: ml + 1.5, y: top + 2, width: bw, height: bh, fill: 'rgba(11,10,9,0.25)' }, svg);
        G.svg('rect', { x: ml, y: top, width: bw, height: bh, fill: 'var(--p-news)' }, svg);
        var gr = G.svg('g', { 'clip-path': 'url(#peel-speed-clip)' }, svg);
        var X = function (mm) { return ml + mm * s; }, Y = function (f) { return top + f * bh; };
        if (paper) {
          /* islands of torn fibres (floc scale, 2-20 mm) grow more common toward the end of the zone */
          blobs.forEach(function (b) {
            if (b.x - b.r > Dt) return;
            if (b.u > 0.05 + 0.5 * Math.pow(G.clamp(b.x / Dt, 0, 1), 1.5)) return;
            G.svg('path', { d: blobD(X(b.x), Y(b.y), Math.max(2, b.r * s), b.seed), fill: torn }, gr);
          });
          /* full paper failure after D_t, with a torn boundary */
          var pts = [], n = 60;
          for (var j = 0; j <= n; j++) { var f = j / n; pts.push([X(Dt + edge.y[Math.min(edge.n - 1, Math.round(f * 20 / edge.dx))]), Y(f)]); }
          pts.push([X(64), Y(1)], [X(64), Y(0)]);
          G.svg('path', { d: G.pathD(pts, true), fill: torn }, gr);
          G.svg('path', { d: G.pathD(pts.slice(0, n + 1)), fill: 'none', stroke: 'rgba(11,10,9,0.35)', 'stroke-width': 0.8 }, gr);
          var fd = '', fl = '';
          fibres.forEach(function (fb, q) {
            if (fb.x < Dt + 0.5) return;
            var x1 = X(fb.x), y1 = Y(fb.y), L2 = Math.min(fb.l * s, 9), seg = 'M' + x1.toFixed(1) + ' ' + y1.toFixed(1) + 'l' + (L2 * Math.cos(fb.a)).toFixed(1) + ' ' + (L2 * Math.sin(fb.a)).toFixed(1);
            if (q % 3) fl += seg; else fd += seg;
          });
          G.svg('path', { d: fl, stroke: 'rgba(255,253,248,0.9)', 'stroke-width': 0.8, fill: 'none' }, gr);
          G.svg('path', { d: fd, stroke: 'rgba(90,80,70,0.45)', 'stroke-width': 0.7, fill: 'none' }, gr);
          /* the zone bracket */
          var bx = Math.max(X(Dt), X(0) + 2);
          G.svg('path', { d: 'M' + X(0) + ' ' + (top - 4) + 'V' + (top - 10) + 'H' + bx + 'V' + (top - 4), stroke: 'var(--accent)', 'stroke-width': 1.6, fill: 'none' }, svg);
          G.text(svg, X(0), top - 16, L.mixed + ' ' + G.fmt(Dt, 0) + ' mm', '', 'start', { 'font-weight': 650 });
        }
        /* the tape, pulled back over the strip at its far end */
        var tl = Math.min(14, 60 - (paper ? Dt : 0) - 2) * s, ty = top + bh * 0.2, th = bh * 0.6, tx0 = X(60) - tl;
        G.svg('rect', { x: tx0 + 2, y: ty + 3, width: tl, height: th, fill: 'rgba(11,10,9,0.18)' }, svg);
        G.svg('rect', { x: tx0, y: ty, width: tl, height: th, fill: 'rgba(238,226,178,0.62)', stroke: 'rgba(140,120,70,0.7)', 'stroke-width': 1 }, svg);
        G.svg('path', { d: 'M' + X(60) + ' ' + ty + 'q5 ' + (th / 2) + ' 0 ' + th, fill: 'none', stroke: 'rgba(140,120,70,0.8)', 'stroke-width': 1.4 }, svg);
        G.arrow(svg, tx0 + 4, ty + th / 2, tx0 - 22, ty + th / 2, { stroke: 'var(--on-paper)', 'stroke-width': 1.6 });
        G.text(svg, tx0 + tl / 2, ty + th / 2 + 4, L.tape, 'lab-paper', 'middle', { 'font-weight': 600 });
        /* each surface named in place, on a chip of its own paper */
        function chip(x0, x1, str, fillC) {
          var tw = textW(str), cx = (x0 + x1) / 2;
          if (x1 - x0 < tw + 12) return false;
          G.svg('rect', { x: cx - tw / 2 - 5, y: top + bh * 0.82 - 13, width: tw + 10, height: 18, rx: 3, fill: fillC, 'fill-opacity': 0.92 }, svg);
          G.text(svg, cx, top + bh * 0.82, str, 'lab-paper', 'middle', { 'font-weight': 650 });
          return true;
        }
        if (paper) {
          chip(X(0), X(Dt), L.letgo, news);
          if (!chip(X(Dt) + 4, tx0 - 26, L.tears, torn)) chip(X(Dt) + 4, X(60), L.tears, torn);
        } else {
          chip(X(0), tx0 - 26, L.clean, news);
        }
        /* axis */
        var ya = top + bh + 8, ad = 'M' + X(0) + ' ' + ya + 'H' + X(60);
        for (var k = 0; k <= 60; k += 10) {
          ad += 'M' + X(k) + ' ' + ya + 'v5';
          G.text(svg, X(k), ya + 18, String(k), 'lab-soft', k === 0 ? 'start' : k === 60 ? 'end' : 'middle');
        }
        G.svg('path', { d: ad, stroke: 'var(--ink-soft)', fill: 'none' }, svg);
        G.text(svg, X(60), ya + 34, L.axis, 'lab-soft', 'end');
      }

      var stage = G.svgStage(fig.querySelector('.fig-art'), {
        height: function (w) { return 40 + G.clamp(20 * (w - 32) / 60, 56, 120) + 48; }, min: 150, max: 300
      }, draw);
      G.bind('peel-speed-v', function (v) { var x = 2 * Math.pow(250, v / 100); return G.fmt(x, x < 10 ? 1 : 0) + ' mm/min'; }, function (v) { vt = v; stage.redraw(); });
      G.bind('peel-speed-flip', null, function (v) { flip = !!v; stage.redraw(); });
    });

    /* ------------------------------------------------------------ peel-modes: Gluesday's three modes */
    G.figure('peel-modes', function (fig, L) {
      var mode = 'stuck';
      /* footprint in unit coordinates; the tear-through chunk is a tongue at the left edge */
      var NOTCH = [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0.64], [0.33, 0.46], [0, 0.27]];
      var NOTCH_SIDES = ['straight', 'straight', 'straight', 'straight', 'torn', 'torn', 'straight'];
      var MARKS = {
        clean: [0.3, 0.14], remnant: [0.56, 0.26], residue: [0.86, 0.3], split: [0.82, 0.76],
        fibre: [0.48, 0.76], coat: [0.17, 0.86], through: [0.1, 0.45]
      };
      var TOP = ['through', 'clean', 'remnant', 'residue'], BOTTOM = ['coat', 'fibre', 'split'];

      /* Move an outline: scale k and rotate a about (cx, cy), then shift; lip widths and normals follow. */
      function xform(ol, cx, cy, a, dx, dy, k) {
        var c = Math.cos(a), sn = Math.sin(a);
        return {
          pts: ol.pts.map(function (p) { var x = (p[0] - cx) * k, y = (p[1] - cy) * k; return [cx + dx + x * c - y * sn, cy + dy + x * sn + y * c]; }),
          lip: ol.lip ? ol.lip.map(function (v) { return v * k; }) : null,
          normals: ol.normals ? ol.normals.map(function (n) { return [n[0] * c - n[1] * sn, n[0] * sn + n[1] * c]; }) : null,
          torn: ol.torn || ol.pts.map(function () { return false; })
        };
      }

      function draw(svg, w, h) {
        var red = G.color(fig, '--p-red'), green = G.color(fig, '--p-green'), core = 'rgb(255,253,248)';
        var m = 12, rowH = 34;
        var cx0 = m, cy0 = rowH + 10, cw = w - 2 * m, ch = h - 2 * rowH - 20;
        var card = G.outline([[cx0, cy0], [cx0 + cw, cy0], [cx0 + cw, cy0 + ch], [cx0, cy0 + ch]], { kind: 'straight', pxPerMm: 3 });
        G.svgPiece(svg, card, { fill: 'var(--p-green)', offPx: 2 });
        var fx = cx0 + cw * 0.07, fy = cy0 + ch * 0.14, fw = cw * 0.5, fh = ch * 0.72;
        var P = function (u, v) { return [fx + u * fw, fy + v * fh]; };
        var pxmm = fw / 90;
        var notchPx = NOTCH.map(function (p) { return P(p[0], p[1]); });
        var olPiece = G.outline(notchPx, { sides: NOTCH_SIDES, pxPerMm: pxmm, seed: 61, paper: 'printer' });
        var chunk = [];
        olPiece.pts.forEach(function (p, i) { if (olPiece.torn[i]) chunk.push(p); });
        var mk = G.svg('g', null, svg);

        if (mode !== 'dry') {
          /* the outline dent where the piece's edge pressed in */
          G.svg('rect', { x: fx + 0.6, y: fy + 0.8, width: fw, height: fh, fill: 'none', stroke: 'rgba(11,10,9,0.35)', 'stroke-width': 1 }, mk);
          G.svg('rect', { x: fx - 0.4, y: fy - 0.4, width: fw, height: fh, fill: 'none', stroke: 'rgba(255,255,255,0.28)', 'stroke-width': 1 }, mk);
          var R = Math.min(fw, fh);
          /* residue: a glossy glue film */
          var c = P(MARKS.residue[0], MARKS.residue[1]);
          G.svg('path', { d: blobD(c[0], c[1], R * 0.11, 3, 0.3), fill: 'rgba(255,255,255,0.22)', stroke: 'rgba(255,255,255,0.55)', 'stroke-width': 1 }, mk);
          G.svg('path', { d: 'M' + (c[0] - R * 0.06) + ' ' + (c[1] - R * 0.03) + 'q' + (R * 0.04) + ' ' + (-R * 0.04) + ' ' + (R * 0.09) + ' ' + (-R * 0.03), stroke: 'rgba(255,255,255,0.8)', 'stroke-width': 1.5, fill: 'none', 'stroke-linecap': 'round' }, mk);
          /* split: the film came apart, half of it here */
          c = P(MARKS.split[0], MARKS.split[1]);
          for (var i = 0; i < 6; i++) {
            var a = i * 1.7, rr = R * (0.03 + 0.05 * ((i * 37) % 10) / 10);
            G.svg('path', { d: blobD(c[0] + Math.cos(a) * R * 0.07, c[1] + Math.sin(a) * R * 0.05, rr, 20 + i, 0.4), fill: 'rgba(255,255,255,0.26)', stroke: 'rgba(255,255,255,0.45)', 'stroke-width': 0.8 }, mk);
          }
          /* fibre tear: the card's own fibres torn up, a shallow pit showing its paler core */
          c = P(MARKS.fibre[0], MARKS.fibre[1]);
          var fdP = blobD(c[0], c[1], R * 0.12, 8, 0.35);
          G.svg('path', { d: fdP, fill: G.mix(green, core, 0.42) }, mk);
          G.svg('path', { d: fdP, fill: 'none', stroke: 'rgba(11,10,9,0.55)', 'stroke-width': 1.2, transform: 'translate(-0.5 -0.7)', 'clip-path': null }, mk);
          var rg = G.rng(9), fd = '';
          for (i = 0; i < 26; i++) { var fx1 = c[0] + rg.range(-1, 1) * R * 0.1, fy1 = c[1] + rg.range(-1, 1) * R * 0.08, an = rg.range(0, 3.14); fd += 'M' + fx1.toFixed(1) + ' ' + fy1.toFixed(1) + 'l' + (Math.cos(an) * 5).toFixed(1) + ' ' + (Math.sin(an) * 5).toFixed(1); }
          G.svg('path', { d: fd, stroke: G.mix(green, core, 0.7), 'stroke-width': 0.8, fill: 'none' }, mk);
          /* coat pick: small flecks of coating pulled off */
          c = P(MARKS.coat[0], MARKS.coat[1]);
          for (i = 0; i < 6; i++) {
            G.svg('path', { d: blobD(c[0] + ((i * 53) % 17 - 8) * R * 0.009, c[1] + ((i * 29) % 13 - 6) * R * 0.008, R * 0.016, 30 + i, 0.3), fill: G.mix(green, core, 0.72) }, mk);
          }
          /* remnant: a thin layer of the piece left behind, partial cover */
          c = P(MARKS.remnant[0], MARKS.remnant[1]);
          G.svg('path', { d: blobD(c[0], c[1], R * 0.13, 12, 0.3), fill: G.mix(red, core, 0.45), opacity: 0.85 }, mk);
          for (i = 0; i < 14; i++) {
            G.svg('circle', { cx: c[0] + Math.cos(i * 2.3) * R * 0.09 * ((i % 4) / 4 + 0.2), cy: c[1] + Math.sin(i * 2.3) * R * 0.07 * ((i % 3) / 3 + 0.3), r: 1.2, fill: G.mix(red, core, 0.2) }, mk);
          }
          /* tear-through: a chunk of the piece itself, matching the notch */
          if (chunk.length > 2) {
            var chunkPts = chunk.concat([P(0, 0.27)]);
            G.svgPiece(mk, { pts: chunkPts, torn: chunkPts.map(function () { return false; }) }, { fill: 'var(--p-red)', offPx: 1 });
          }
        }

        /* the piece: lifted aside, or put back by hand */
        if (mode === 'keeps') {
          G.svgPiece(svg, xform(olPiece, fx + fw / 2, fy + fh / 2, G.rad(1.6), 2.5, -2, 1), { fill: 'var(--p-red)', offPx: 1.2 });
        } else {
          var src = mode === 'dry' ? { pts: NOTCH.slice(0, 4).map(function (p) { return P(p[0], p[1]); }) } : olPiece;
          var k = 0.74, lx = cx0 + cw * 0.79 - (fx + fw / 2), ly = -ch * 0.02;
          G.svgPiece(svg, xform(src, fx + fw / 2, fy + fh / 2, G.rad(-8), lx, ly, k), { fill: 'var(--p-red)', offPx: 7 });
          G.text(svg, cx0 + cw * 0.79, cy0 + ch * 0.5 + 4, L.lifted, '', 'middle', { style: 'fill: var(--p-white); font-weight: 600' });
        }

        /* labels in two rows on the desk, with leader lines */
        function leader(x1, y1, x2, y2) {
          G.svg('line', { x1: x1, y1: y1, x2: x2, y2: y2, stroke: 'var(--band)', 'stroke-opacity': 0.6, 'stroke-width': 3 }, svg);
          G.svg('line', { x1: x1, y1: y1, x2: x2, y2: y2, stroke: 'var(--band-ink)', 'stroke-width': 1 }, svg);
          G.svg('circle', { cx: x2, cy: y2, r: 2.4, fill: 'var(--p-white)', stroke: 'var(--on-paper)', 'stroke-width': 1 }, svg);
        }
        var spanR = Math.max(fx + fw + 40, Math.min(w - m, m + 4 * 95));
        function row(keys, y, toward) {
          keys.forEach(function (key, j) {
            var lxp = m + (j + 0.5) * (spanR - m) / keys.length, pt = P(MARKS[key][0], MARKS[key][1]);
            leader(lxp, y + (toward > 0 ? 5 : -14), pt[0], pt[1]);
            G.text(svg, lxp, y, L[key], 'lab-paper', 'middle', { 'font-weight': 600 });
          });
        }
        if (mode === 'stuck') {
          row(TOP, 22, 1);
          row(BOTTOM, h - 10, -1);
        } else {
          var pt = mode === 'dry' ? P(0.5, 0.5) : P(0.12, 0.45);
          var lab = mode === 'dry' ? L.none : L.keeps;
          leader(fx + fw * 0.3, 27, pt[0], pt[1]);
          G.text(svg, Math.max(m, fx + fw * 0.3 - 20), 22, lab, 'lab-paper', 'start', { 'font-weight': 600 });
        }
      }

      var stage = G.svgStage(fig.querySelector('.fig-art'), { aspect: 0.52, min: 300, max: 400 }, draw);
      G.radio('peel-modes-mode', function (v) { mode = v; stage.redraw(); });
    });
  });
})();
