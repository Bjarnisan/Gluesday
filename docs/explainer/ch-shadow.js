/* ch-shadow.js: "Shadows and lights" chapter (builder B6).
   Numbers: RENDER_REALISM §1, §3.6-3.8 (crevice profile, view factor, penumbra, falloff) and contactdesign S0/S1 (drape).
   Light comes from the upper left in every drawing; shadows fall down and to the right. */
(function () {
  'use strict';
  if (!window.G) return;

  G.chapter('shadow', function (section, G) {

    /* ---------- local helpers (colour space, ladder names) ---------- */
    var toSrgb = G.toSrgb, toLin = G.toLin;   /* shared sRGB curve (site.js) */
    function linOf(css) { return G.rgb(css).map(toLin); }
    function cssOfLin(l, k) {
      return 'rgb(' + Math.round(toSrgb(l[0] * k) * 255) + ', ' + Math.round(toSrgb(l[1] * k) * 255) + ', ' + Math.round(toSrgb(l[2] * k) * 255) + ')';
    }
    /* Ladder names: the nearest named stop, or "between X and Y" (shared in site.js). */
    var skillLabel = G.skillLabel;
    function tcol(name) { return { style: 'fill: var(' + name + ')' }; }

    /* ================================================================ 1. the crevice profile */
    G.figure('shadow-crevice', function (fig, L) {
      var view = 'photo';
      /* Photo profile (RENDER_REALISM §3.6, §3.7): open 0.70 -> lit lip 0.87 (1.25x) -> crevice 0.03 (about 0.04 of open)
         -> recovery 50 % at about 1.5 mm and 90 % at about 3 mm. The recovery curve is a smooth fit through those two points. */
      var B = Math.log(Math.log(10) / Math.LN2) / Math.LN2, A = 1.5 / Math.pow(Math.LN2, 1 / B);
      var CREV = 0.04, LIP = 1.25, LIPW = 0.1, OPEN_Y = 0.70;
      function recover(x) { return 1 - Math.exp(-Math.pow(Math.max(0, x) / A, B)); }
      function photo(x) { if (x < -LIPW) return 1; if (x < 0) return LIP; return CREV + (1 - CREV) * recover(x); }
      /* Gluesday today: crevice 0.71-0.81 of open paper (drawn at the middle), a raised plateau, a hard 0.17-0.25 mm edge.
         The plateau width is a drawing choice; the doc gives only the levels and the edge width. */
      var TODAY = 0.76, PLAT = 0.4, HARD = 0.21;
      function today(x) { if (x < 0) return 1; if (x < PLAT) return TODAY; if (x < PLAT + HARD) return TODAY + (1 - TODAY) * (x - PLAT) / HARD; return 1; }

      function draw(svg, w, h) {
        var m = { l: 46, r: 14 }, x0 = -2, x1 = 4;
        var X = function (v) { return m.l + (v - x0) / (x1 - x0) * (w - m.l - m.r); };
        var white = linOf(G.color(fig, '--p-white'));
        var fn = view === 'photo' ? photo : today;
        /* swatch: the profile as brightness, open paper at 0.70 linear as in the photo */
        var sy = 24, sh = 54;
        var defs = G.svg('defs', null, svg);
        var grad = G.svg('linearGradient', { id: 'shadow-crevice-grad', gradientUnits: 'userSpaceOnUse', x1: X(x0), x2: X(x1), y1: 0, y2: 0 }, defs);
        var xs = [-2, -1, -LIPW - 0.001, -LIPW, -0.001, 0, PLAT - 0.001, PLAT, PLAT + HARD];
        for (var s = 0.02; s < 1; s += 0.02) xs.push(s);
        for (s = 1; s <= 4.001; s += 0.1) xs.push(s);
        xs.sort(function (a, b) { return a - b; });
        xs.forEach(function (x) {
          G.svg('stop', { offset: G.clamp((x - x0) / (x1 - x0), 0, 1), 'stop-color': cssOfLin(white, OPEN_Y * fn(x)) }, grad);
        });
        G.text(svg, m.l, sy - 8, view === 'photo' ? L.swphoto : L.swtoday, 'lab-soft', 'start');
        G.svg('rect', { x: X(x0), y: sy, width: X(x1) - X(x0), height: sh, fill: 'url(#shadow-crevice-grad)' }, svg);
        G.svg('rect', { x: X(x0), y: sy, width: X(x1) - X(x0), height: sh, fill: 'none', stroke: 'var(--line)' }, svg);
        G.text(svg, X(-1), sy + sh / 2 + 4, L.piece, 'lab-paper', 'middle');
        G.text(svg, X(3), sy + sh / 2 + 4, L.card, 'lab-paper', 'middle');

        /* chart */
        var cy0 = sy + sh + 28, cy1 = h - 40;
        var Y = function (v) { return cy1 - v / 1.3 * (cy1 - cy0); };
        [0.5, 1].forEach(function (v) {
          G.svg('line', { x1: m.l, x2: w - m.r, y1: Y(v), y2: Y(v), stroke: 'var(--grid)' }, svg);
          G.text(svg, m.l - 6, Y(v) + 4, G.pct(v), 'lab-soft', 'end');
        });
        G.svg('line', { x1: m.l, x2: w - m.r, y1: Y(0), y2: Y(0), stroke: 'var(--line)' }, svg);
        for (var t = x0; t <= x1; t++) {
          G.svg('line', { x1: X(t), x2: X(t), y1: Y(0), y2: Y(0) + 5, stroke: 'var(--line)' }, svg);
          G.text(svg, X(t), Y(0) + 18, G.fmt(t, 0), 'lab-soft', 'middle');
        }
        G.text(svg, w - m.r, Y(0) + 33, L.x, 'lab-soft', 'end');
        G.svg('line', { x1: X(0), x2: X(0), y1: cy0 - 6, y2: Y(0), stroke: 'var(--line)', 'stroke-dasharray': '3 3' }, svg);

        /* bands for the measured ranges */
        G.svg('rect', { x: X(0), y: Y(0.81), width: X(PLAT) - X(0), height: Y(0.71) - Y(0.81), fill: 'var(--today)', 'fill-opacity': 0.18 }, svg);
        G.svg('rect', { x: X(0) - 2, y: Y(0.12), width: 6, height: Y(0.02) - Y(0.12), fill: 'var(--real)', 'fill-opacity': 0.3 }, svg);

        function curve(f, stroke, dash, sel) {
          var pts = [];
          for (var x = x0; x <= x1 + 1e-9; x += 0.01) pts.push([X(x), Y(f(x))]);
          G.svg('path', { d: G.pathD(pts), fill: 'none', stroke: stroke, 'stroke-width': sel ? 2.6 : 1.6, 'stroke-dasharray': dash, 'stroke-opacity': sel ? 1 : 0.6, 'stroke-linejoin': 'round' }, svg);
        }
        curve(today, 'var(--today)', '6 4', view === 'today');
        curve(photo, 'var(--real)', null, view === 'photo');
        [[1.5, 0.5], [3, 0.9]].forEach(function (p) {
          G.svg('circle', { cx: X(p[0]), cy: Y(photo(p[0])), r: 3.5, fill: 'var(--real)' }, svg);
          G.text(svg, X(p[0]) + 7, Y(photo(p[0])) + 13, G.pct(p[1]), '', 'start', tcol('--real'));
        });

        /* labels in place */
        G.text(svg, X(-1.95), Y(1) - 7, L.open, 'lab-soft', 'start');
        G.text(svg, X(-0.16), Y(LIP) + 4, L.lip, '', 'end', tcol('--real'));
        G.text(svg, X(-0.14), Y(0.22), L.crev1, 'lab-big', 'end');
        G.text(svg, X(-0.14), Y(0.22) + 15, L.crev2, '', 'end', tcol('--real'));
        G.svg('line', { x1: X(-0.12), y1: Y(0.22) + 10, x2: X(0) - 3, y2: Y(0.06), stroke: 'var(--ink-soft)' }, svg);
        G.text(svg, X(0.95) - 6, Y(0.42), L.photo, 'lab-big', 'end', tcol('--real'));
        G.text(svg, X(0.7), Y(1.24), L.today1, '', 'start', tcol('--today'));
        G.text(svg, X(0.7), Y(1.24) + 15, L.today2, '', 'start', tcol('--today'));
        G.text(svg, w - m.r, Y(0.2), L.rec1, 'lab-soft', 'end');
        G.text(svg, w - m.r, Y(0.2) + 15, L.rec2, 'lab-soft', 'end');
      }

      var stage = G.svgStage(fig.querySelector('.fig-art'), { height: function () { return 336; }, min: 300, max: 360 }, draw);
      G.radio('shadow-crevice-view', function (v) { view = v; stage.redraw(); });
    });

    /* ================================================================ 2. half the sky */
    G.figure('shadow-sky', function (fig, L) {
      var hmm = 1, xmm = 1;
      var fOut = document.getElementById('shadow-sky-f');
      /* RENDER_REALISM §3.7 table: rows x = 0, 0.1, 0.3, 1, 3 mm; one column per h. */
      var TX = [0, 0.1, 0.3, 1, 3];
      var TABLE = { '0.1': [0.5, 0.15, 0.03, 0, 0], '0.3': [0.5, 0.34, 0.15, 0.02, 0], '1': [0.5, 0.45, 0.36, 0.15, 0.03], '3': [0.5, 0.48, 0.45, 0.34, 0.15] };

      function draw(svg, w, h) {
        var wide = w >= 600;
        var side = wide ? { x: 0, y: 0, w: w * 0.58, h: h } : { x: 0, y: 0, w: w, h: 224 };
        var ch = wide ? { x: w * 0.62, y: 8, w: w * 0.38, h: h - 8 } : { x: 0, y: 236, w: w, h: h - 236 };
        var F = G.viewFactor(xmm, hmm);
        fOut.textContent = G.pct(F);

        /* ---- side view ---- */
        var R = Math.min(80, side.h * 0.36, side.w * 0.25);
        var gy = side.y + side.h - 36, wallX = side.x + 44;
        var k = Math.min((side.w - 44 - R - 14) / 3, (gy - side.y - 34) / hmm);
        var px = wallX + xmm * k, topY = gy - hmm * k;
        /* card */
        G.svg('rect', { x: side.x, y: gy, width: side.w, height: 12, fill: 'var(--p-white)', stroke: 'var(--line)' }, svg);
        G.text(svg, side.x + side.w - 4, gy + 30, L.card, 'lab-soft', 'end');
        /* sky dome over the point, and the part the step hides */
        var beta = Math.atan2(hmm, xmm);
        G.svg('path', { d: 'M' + (px - R) + ' ' + gy + 'A' + R + ' ' + R + ' 0 0 1 ' + (px + R) + ' ' + gy + 'Z', fill: 'var(--p-blue)', 'fill-opacity': 0.4, stroke: 'var(--line)' }, svg);
        var ex = px - R * Math.cos(beta), ey = gy - R * Math.sin(beta);
        G.svg('path', { d: 'M' + px + ' ' + gy + 'L' + (px - R) + ' ' + gy + 'A' + R + ' ' + R + ' 0 0 1 ' + ex + ' ' + ey + 'Z', fill: 'var(--crevice)', 'fill-opacity': 0.5 }, svg);
        G.svg('line', { x1: px, y1: gy, x2: ex, y2: ey, stroke: 'var(--ink-soft)', 'stroke-dasharray': '4 3' }, svg);
        /* the step: a piece of paper h thick */
        G.svg('rect', { x: side.x - 2, y: topY, width: wallX - side.x + 2, height: gy - topY, fill: 'var(--p-white)', stroke: 'var(--ink-soft)' }, svg);
        G.text(svg, side.x + 4, gy + 30, L.step, 'lab-soft', 'start');
        /* point and its distance */
        G.svg('circle', { cx: px, cy: gy, r: 4, fill: 'var(--accent)' }, svg);
        if (px - wallX > 6) {
          G.svg('path', { d: 'M' + wallX + ' ' + (gy + 17) + 'v-4M' + wallX + ' ' + (gy + 15) + 'H' + px + 'M' + px + ' ' + (gy + 13) + 'v4', stroke: 'var(--accent)', fill: 'none' }, svg);
        }
        G.text(svg, (wallX + px) / 2, gy + 30, 'x', 'lab-big', 'middle');
        /* labels */
        var am = beta / 2 + 0.02;
        var cxh = px - 0.62 * R * Math.cos(am), cyh = gy - 0.62 * R * Math.sin(am);
        var ly = Math.max(side.y + 14, gy - R - 14);
        G.text(svg, wallX + 6, ly, L.hidden, '', 'start');
        G.svg('line', { x1: wallX + 34, y1: ly + 4, x2: cxh, y2: cyh, stroke: 'var(--ink-soft)' }, svg);
        G.text(svg, px + 0.5 * R * Math.cos(0.6), gy - 0.5 * R * Math.sin(0.6), L.sky, '', 'middle');
        /* scale bar */
        var bx = side.x + side.w - 10 - k;
        G.svg('line', { x1: bx, x2: bx + k, y1: side.y + 22, y2: side.y + 22, stroke: 'var(--ink)', 'stroke-width': 2 }, svg);
        G.text(svg, bx + k / 2, side.y + 14, L.mm, 'lab-soft', 'middle');

        /* ---- chart: F against x for this h, with the table values as dots ---- */
        var m = { l: 44, r: 12, t: 22, b: 34 };
        var X = function (v) { return ch.x + m.l + v / 3 * (ch.w - m.l - m.r); };
        var Yc = function (v) { return ch.y + ch.h - m.b - v / 0.5 * (ch.h - m.t - m.b); };
        [0.25, 0.5].forEach(function (v) {
          G.svg('line', { x1: X(0), x2: X(3), y1: Yc(v), y2: Yc(v), stroke: 'var(--grid)' }, svg);
          G.text(svg, X(0) - 6, Yc(v) + 4, G.pct(v), 'lab-soft', 'end');
        });
        G.svg('line', { x1: X(0), x2: X(3), y1: Yc(0), y2: Yc(0), stroke: 'var(--line)' }, svg);
        for (var t = 0; t <= 3; t++) G.text(svg, X(t), Yc(0) + 16, G.fmt(t, 0), 'lab-soft', 'middle');
        G.text(svg, X(3), Yc(0) + 30, L.xlab, 'lab-soft', 'end');
        G.text(svg, X(0) - 6, ch.y + 12, L.ylab, 'lab-soft', 'start');
        var pts = [];
        for (var x = 0; x <= 3.0001; x += 0.02) pts.push([X(x), Yc(G.viewFactor(x, hmm))]);
        G.svg('path', { d: G.pathD(pts), fill: 'none', stroke: 'var(--real)', 'stroke-width': 2 }, svg);
        var col = TABLE[String(hmm)] || [];
        TX.forEach(function (tx, i) {
          G.svg('circle', { cx: X(tx), cy: Yc(col[i]), r: 3.5, fill: 'var(--fig)', stroke: 'var(--real)', 'stroke-width': 1.5 }, svg);
        });
        G.svg('line', { x1: X(xmm), x2: X(xmm), y1: Yc(0), y2: Yc(F), stroke: 'var(--accent)', 'stroke-dasharray': '3 3' }, svg);
        G.svg('circle', { cx: X(xmm), cy: Yc(F), r: 5, fill: 'var(--accent)' }, svg);
      }

      var stage = G.svgStage(fig.querySelector('.fig-art'), { height: function (w) { return w >= 600 ? 290 : 400; }, min: 260, max: 420 }, draw);
      G.radio('shadow-sky-h', function (v) { hmm = parseFloat(v); stage.redraw(); });
      G.bind('shadow-sky-x', function (v) { return G.fmt(v, 2) + ' mm'; }, function (v) { xmm = v; stage.redraw(); });
    });

    /* ================================================================ 3. one lamp size sets shadow and shine */
    G.figure('shadow-lamp', function (fig, L) {
      /* Elevations from the presets; half-angles from RENDER_REALISM §3.8 (derived): lamp 0.188 rad, candle 0.009 rad.
         Both lights are drawn side by side so soft against crisp needs no toggle. */
      var LIGHTS = [{ key: 'candle', elev: 28, half: 0.009 }, { key: 'lamp', elev: 42, half: 0.188 }];
      var hmm = 1, cache = {};
      var out = {
        candle: { pen: document.getElementById('shadow-lamp-pen-c'), off: document.getElementById('shadow-lamp-off-c') },
        lamp: { pen: document.getElementById('shadow-lamp-pen'), off: document.getElementById('shadow-lamp-off') }
      };
      var halfOut = document.getElementById('shadow-lamp-half');
      function fmtMm(v) { return v < 0.01 ? G.fmt(v, 3) : G.fmt(v, 2); }
      function ss(t) { t = G.clamp(t, 0, 1); return t * t * (3 - 2 * t); }
      function layout(w) {
        var wide = w >= 560, pw = wide ? (w - 16) / 2 : w, ph = Math.round(pw * 0.62);
        return { wide: wide, pw: pw, ph: ph, h: wide ? ph : 2 * ph + 16 };
      }

      /* The shadow of a w x h rectangle at (x0, y0), offset and softened: each edge ramps by smoothstep across the
         penumbra; the umbra is a light warm brown that lets the room's ambient light in. */
      function shadowImage(pw, ph, dpr, r, pen) {
        var key = [pw, ph, dpr, r.x0, r.y0, r.x1, r.y1, pen].map(function (v) { return Math.round(v * 100); }).join('|');
        if (cache[key]) return cache[key];
        var cw = Math.ceil(pw * dpr), chh = Math.ceil(ph * dpr), c = document.createElement('canvas');
        c.width = cw; c.height = chh;
        var x = c.getContext('2d'), img = x.createImageData(cw, chh), d = img.data, Aum = 0.42;
        for (var py = 0; py < chh; py++) {
          var Y = (py + 0.5) / dpr, sy = ss((Y - r.y0) / pen + 0.5) * (1 - ss((Y - r.y1) / pen + 0.5));
          if (sy <= 0) continue;
          for (var px = 0; px < cw; px++) {
            var X = (px + 0.5) / dpr, sx = ss((X - r.x0) / pen + 0.5) * (1 - ss((X - r.x1) / pen + 0.5));
            if (sx <= 0) continue;
            var o = (py * cw + px) * 4;
            d[o] = 46; d[o + 1] = 32; d[o + 2] = 22; d[o + 3] = Math.round(255 * Aum * sx * sy);
          }
        }
        x.putImageData(img, 0, 0);
        var keys = Object.keys(cache); if (keys.length > 8) cache = {};
        cache[key] = c;
        return c;
      }

      function panel(ctx, x0, y0, pw, ph, Lt, col, dpr) {
        var k = pw / 9, pen = 2 * hmm * Math.tan(Lt.half), offMm = hmm / Math.tan(G.rad(Lt.elev));
        out[Lt.key].pen.textContent = fmtMm(pen); out[Lt.key].off.textContent = fmtMm(offMm);
        if (Lt.key === 'lamp') halfOut.textContent = G.fmt(G.deg(Lt.half), 1);
        ctx.save();
        ctx.fillStyle = 'rgba(11, 10, 9, 0.2)'; ctx.fillRect(x0 + 2, y0 + 2.6, pw - 3, ph - 3);
        ctx.beginPath(); ctx.rect(x0, y0, pw - 3, ph - 3); ctx.clip();
        ctx.fillStyle = col.pWhite; ctx.fillRect(x0, y0, pw, ph);
        /* the piece, 2.4 mm square, centred with a margin; its shadow falls down and to the right */
        var s = 2.4 * k, pcx = x0 + pw * 0.36, pcy = y0 + ph * 0.42, p = { x0: pcx - s / 2, y0: pcy - s / 2, x1: pcx + s / 2, y1: pcy + s / 2 };
        var ox = offMm * k * G.LIGHT.dx, oy = offMm * k * G.LIGHT.dy, pwpx = Math.max(0.7, pen * k);
        var r = { x0: p.x0 - x0 + ox, y0: p.y0 - y0 + oy, x1: p.x1 - x0 + ox, y1: p.y1 - y0 + oy };
        ctx.drawImage(shadowImage(pw, ph, dpr, r, pwpx), x0, y0, pw, ph);
        ctx.fillStyle = col.pRed; ctx.fillRect(p.x0, p.y0, s, s);
        /* the cut wall on the lamp side catches the light; the far edges fall into shade */
        var wall = 2;
        ctx.fillStyle = G.mix(col.pRed, '#ffffff', 0.45); ctx.fillRect(p.x0, p.y0, s, wall); ctx.fillRect(p.x0, p.y0, wall, s);
        ctx.fillStyle = 'rgba(11, 10, 9, 0.35)'; ctx.fillRect(p.x0, p.y1 - 1, s, 1); ctx.fillRect(p.x1 - 1, p.y0, 1, s);
        G.ctxText(ctx, L.piece, pcx, pcy, col.pWhite, 'center', 12, 600);
        var sx1 = x0 + r.x1, sy1 = y0 + r.y1;
        /* the offset, from the piece's corner to its shadow's corner */
        if (offMm * k > 18) {
          G.ctxArrow(ctx, p.x1 + 2, p.y1 + 2, sx1 - 2, sy1 - 2, col.onPaper, 1.4);
        }
        /* callout on the shadow's lower edge, or its right edge when the shadow runs off the bottom */
        var lab = pwpx > 3 ? L.pen : L.sharp, mx = (Math.max(p.x1, x0 + r.x0) + sx1) / 2;
        if (sy1 + 34 < y0 + ph) {
          G.ctxArrow(ctx, mx, sy1 + 22, mx, sy1 + pwpx / 2 + 3, col.onPaper, 1.4);
          G.ctxText(ctx, lab, mx, sy1 + 30, col.onPaper, 'center', 12, 600);
        } else if (sx1 + 40 < x0 + pw) {
          var my = (Math.max(p.y1, y0 + r.y0) + Math.min(sy1, y0 + ph - 8)) / 2;
          G.ctxArrow(ctx, sx1 + 26, my, sx1 + pwpx / 2 + 3, my, col.onPaper, 1.4);
          G.ctxText(ctx, lab, sx1 + 30, my, col.onPaper, 'left', 12, 600);
        }
        /* a flat sequin: the shine is the lamp mirrored in it, as big as the lamp looks (size a drawing choice) */
        var rs = Math.min(0.75 * k, pw * 0.08), qx = x0 + pw * 0.83, qy = y0 + ph * 0.3;
        ctx.fillStyle = 'rgba(11, 10, 9, 0.3)'; ctx.beginPath(); ctx.arc(qx + 1, qy + 1.4, rs, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = G.mix(col.pGreen, '#ffffff', 0.12); ctx.beginPath(); ctx.arc(qx, qy, rs, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = G.mix(col.pGreen, '#000000', 0.35); ctx.lineWidth = 1; ctx.stroke();
        var hr = Math.max(0.9, rs * 0.55 * Lt.half / 0.188);
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(qx - rs * 0.22, qy - rs * 0.22, hr, 0, Math.PI * 2); ctx.fill();
        G.ctxText(ctx, L.sequin, qx, qy + rs + 14, col.onPaper, 'center', 12, 600);
        /* title, light direction and scale */
        G.ctxText(ctx, L[Lt.key], x0 + 10, y0 + 14, col.onPaper, 'left', 13, 650);
        var ax = x0 + pw * 0.62, ay = y0 + 8;
        G.ctxArrow(ctx, ax, ay, ax + 0.6 * 26, ay + 0.8 * 26, col.onPaper, 1.6);
        G.ctxText(ctx, L.light, ax + 12, ay + 4, col.onPaper, 'left', 12, 600);
        var bx = x0 + pw - 14 - k, by = y0 + ph - 14;
        ctx.fillStyle = col.onPaper; ctx.fillRect(bx, by, k, 2);
        G.ctxText(ctx, L.mm, bx - 6, by + 1, col.onPaper, 'right', 12, 600);
        ctx.restore();
      }

      function draw(ctx, w, h, col) {
        var lo = layout(w), tf = ctx.getTransform ? ctx.getTransform() : null, dpr = Math.min(2, tf ? (tf.a || 1) : 1);
        LIGHTS.forEach(function (Lt, i) {
          var x0 = lo.wide ? i * (lo.pw + 16) : 0, y0 = lo.wide ? 0 : i * (lo.ph + 16);
          panel(ctx, x0, y0, lo.pw, lo.ph, Lt, col, dpr);
        });
      }

      var stage = G.stage(fig.querySelector('.fig-art'), { height: function (w) { return layout(w).h; }, min: 200, max: 640 }, draw);
      /* log slider: 0..1000 -> 0.1..3 mm */
      G.bind('shadow-lamp-h', function (v) { return G.fmt(Math.pow(10, -1 + v / 1000 * Math.log10(30)), 2) + ' mm'; },
        function (v) { hmm = Math.pow(10, -1 + v / 1000 * Math.log10(30)); stage.redraw(); });
    });

    /* ================================================================ 4. light across a card */
    G.figure('shadow-falloff', function (fig, L) {
      /* Presets and their derived ranges, best to worst azimuth (RENDER_REALISM §3.8). The map is E ~ cos(i)/r^2, drawn for
         the picture only: the printed range is the doc's, never the live model value. */
      var PRESETS = {
        lamp: { e: 42, d: 2800, lo: 10.2, hi: 17.4, dg: 1 }, candle: { e: 28, d: 700, lo: 49, hi: 78, dg: 0 },
        fire: { e: 24, d: 2200, lo: 16, hi: 27, dg: 0 }, kitchen: { e: 68, d: 2200, lo: 6.7, hi: 11.1, dg: 1 },
        window: { e: 35, d: 3000, lo: 10.5, hi: 17.9, dg: 1 }, softbox: { e: 50, d: 2600, lo: 9.6, hi: 16.2, dg: 1 }
      };
      var preset = 'candle', az = 323, cap = false, NX = 72, NY = 52, CW = 178, CH = 127;
      var rangeOut = document.getElementById('shadow-falloff-range');
      var img = document.createElement('canvas'); img.width = NX; img.height = NY;
      var ictx = img.getContext('2d');

      function field() {
        var P = PRESETS[preset], e = G.rad(P.e), a = G.rad(az);
        var lx = P.d * Math.cos(e) * Math.sin(a), ly = -P.d * Math.cos(e) * Math.cos(a), lz = P.d * Math.sin(e);
        var E = new Float64Array(NX * NY), sum = 0, mn = Infinity, mx = -Infinity;
        for (var j = 0; j < NY; j++) for (var i = 0; i < NX; i++) {
          var x = ((i + 0.5) / NX - 0.5) * CW, y = ((j + 0.5) / NY - 0.5) * CH;
          var dx = lx - x, dy = ly - y, r2 = dx * dx + dy * dy + lz * lz, v = lz / (r2 * Math.sqrt(r2));
          E[j * NX + i] = v; sum += v; if (v < mn) mn = v; if (v > mx) mx = v;
        }
        var mean = sum / (NX * NY), range = (mx - mn) / mean, s = cap ? Math.min(1, 0.029 / range) : 1;
        for (var q = 0; q < E.length; q++) E[q] = 1 + (E[q] / mean - 1) * s;
        return { E: E, range: range * s, rawSpan: (mx - mn) / mean, maxRel: 1 + (mx / mean - 1) * s, minRel: 1 + (mn / mean - 1) * s };
      }
      /* marching squares on the sample grid; returns segments in grid units */
      function contours(E, level) {
        var segs = [];
        function v(i, j) { return E[j * NX + i]; }
        function lerpPt(ax, ay, va, bx, by, vb) { var t = (level - va) / (vb - va); return [ax + (bx - ax) * t, ay + (by - ay) * t]; }
        for (var j = 0; j < NY - 1; j++) for (var i = 0; i < NX - 1; i++) {
          var a = v(i, j), b = v(i + 1, j), c = v(i + 1, j + 1), d = v(i, j + 1), pts = [];
          if ((a < level) !== (b < level)) pts.push(lerpPt(i, j, a, i + 1, j, b));
          if ((b < level) !== (c < level)) pts.push(lerpPt(i + 1, j, b, i + 1, j + 1, c));
          if ((c < level) !== (d < level)) pts.push(lerpPt(i + 1, j + 1, c, i, j + 1, d));
          if ((d < level) !== (a < level)) pts.push(lerpPt(i, j + 1, d, i, j, a));
          if (pts.length >= 2) segs.push([pts[0], pts[1]]);
          if (pts.length === 4) segs.push([pts[2], pts[3]]);
        }
        return segs;
      }

      function draw(ctx, w, h, col) {
        var P = PRESETS[preset];
        rangeOut.textContent = G.fmt(P.lo, P.dg) + '-' + G.fmt(P.hi, P.dg);
        var f = field();
        /* desk, then the card lying on it */
        ctx.fillStyle = col.pKraft; ctx.fillRect(0, 0, w, h);
        var mg = 36, cw = Math.min(w - 2 * mg, (h - 2 * mg) * CW / CH), chh = cw * CH / CW;
        var x0 = (w - cw) / 2, y0 = (h - chh) / 2, k = cw / CW;
        var ol = G.outline([[x0, y0], [x0 + cw, y0], [x0 + cw, y0 + chh], [x0, y0 + chh]], { kind: 'straight', pxPerMm: k });
        G.drawPiece(ctx, ol, { fill: col.pWhite, pxPerMm: k, lift: 0.3 });
        /* irradiance as brightness (linear light, then sRGB) */
        var wl = linOf(col.pWhite), expo = Math.min(0.85, 0.98 / f.maxRel);
        var id = ictx.createImageData(NX, NY), dd = id.data;
        for (var q = 0; q < NX * NY; q++) {
          var kq = expo * f.E[q];
          dd[q * 4] = Math.round(toSrgb(wl[0] * kq) * 255); dd[q * 4 + 1] = Math.round(toSrgb(wl[1] * kq) * 255);
          dd[q * 4 + 2] = Math.round(toSrgb(wl[2] * kq) * 255); dd[q * 4 + 3] = 255;
        }
        ictx.putImageData(id, 0, 0);
        ctx.save(); ctx.imageSmoothingEnabled = true; ctx.drawImage(img, x0, y0, cw, chh); ctx.restore();
        /* contours of equal brightness, 5-7 of them */
        var span = f.maxRel - f.minRel, steps = [0.005, 0.01, 0.02, 0.05, 0.1, 0.2], st = steps[steps.length - 1];
        /* contour spacing follows the uncapped light, so the cap shows as fewer lines */
        for (var si = 0; si < steps.length; si++) if (f.rawSpan / steps[si] <= 8) { st = steps[si]; break; }
        ctx.save(); ctx.beginPath(); ctx.rect(x0, y0, cw, chh); ctx.clip();
        ctx.strokeStyle = G.alpha(col.onPaper, 0.38); ctx.lineWidth = 1;
        var best = null, bestD = Infinity;
        ctx.beginPath();
        for (var lv = Math.ceil(f.minRel / st) * st; lv < f.maxRel; lv += st) {
          contours(f.E, lv).forEach(function (sgm) {
            var p1 = [x0 + (sgm[0][0] + 0.5) * cw / NX, y0 + (sgm[0][1] + 0.5) * chh / NY];
            var p2 = [x0 + (sgm[1][0] + 0.5) * cw / NX, y0 + (sgm[1][1] + 0.5) * chh / NY];
            ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]);
            var dm = Math.hypot((p1[0] + p2[0]) / 2 - (x0 + cw * 0.5), (p1[1] + p2[1]) / 2 - (y0 + chh * 0.62));
            if (dm < bestD) { bestD = dm; best = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2]; }
          });
        }
        ctx.stroke(); ctx.restore();
        /* brightest and dimmest corners */
        var c4 = [[0, 0], [NX - 1, 0], [NX - 1, NY - 1], [0, NY - 1]], hiC = c4[0], loC = c4[0];
        c4.forEach(function (c) { if (f.E[c[1] * NX + c[0]] > f.E[hiC[1] * NX + hiC[0]]) hiC = c; if (f.E[c[1] * NX + c[0]] < f.E[loC[1] * NX + loC[0]]) loC = c; });
        function cornerLabel(c, txt) {
          var right = c[0] > 0, bottom = c[1] > 0;
          G.ctxText(ctx, txt, right ? x0 + cw - 10 : x0 + 10, bottom ? y0 + chh - 14 : y0 + 16, col.onPaper, right ? 'right' : 'left', 13, 650);
        }
        if (f.range > 0.004) { cornerLabel(hiC, L.bright); cornerLabel(loC, L.dim); }
        if (best && bestD < cw * 0.3) {
          ctx.fillStyle = G.alpha(col.pWhite, 0.85);
          G.ctxText(ctx, L.iso, best[0] + 6, best[1] - 9, col.onPaper, 'left', 12, 500);
        }
        /* the lamp, off the card in its direction (not to scale) */
        var a = G.rad(az), ux = Math.sin(a), uy = -Math.cos(a);
        var tq = Math.min(Math.abs(ux) > 1e-6 ? (cw / 2 + 22) / Math.abs(ux) : Infinity, Math.abs(uy) > 1e-6 ? (chh / 2 + 18) / Math.abs(uy) : Infinity);
        var lxp = G.clamp(w / 2 + ux * tq, 12, w - 12), lyp = G.clamp(h / 2 + uy * tq, 12, h - 12);
        ctx.save();
        ctx.fillStyle = col.lamp; ctx.strokeStyle = 'rgba(11, 10, 9, 0.6)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(lxp, lyp, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.restore();
        var sideways = Math.abs(ux) * chh > Math.abs(uy) * cw;
        if (sideways) G.ctxText(ctx, L.lamp, lxp, lyp + (lyp < h / 2 ? 20 : -20), col.onPaper, 'center', 12, 650);
        else G.ctxText(ctx, L.lamp, lxp + (lxp < w / 2 ? 14 : -14), lyp, col.onPaper, lxp < w / 2 ? 'left' : 'right', 12, 650);
        G.ctxText(ctx, L.card, x0 + 2, y0 + chh + 15, col.onPaper, 'left', 12, 500);
      }

      var stage = G.stage(fig.querySelector('.fig-art'), { height: function (w) { return Math.min(560, (w - 72) * CH / CW + 72); }, min: 220, max: 560 }, draw);
      G.bind('shadow-falloff-light', null, function (v) { preset = v; stage.redraw(); });
      G.bind('shadow-falloff-az', function (v) { return G.fmt(v, 0) + '°'; }, function (v) { az = v; stage.redraw(); });
      G.bind('shadow-falloff-cap', null, function (v) { cap = v; stage.redraw(); });
    });

    /* ================================================================ 5. pressing changes the drape */
    G.figure('shadow-drape', function (fig, L) {
      /* contactdesign §3.1 / contract §10: L = (51.71 h D / p)^(1/4); p = 1.5 (80/1.5)^r kPa.
         Printer paper D 0.22 mN.m, softened by a glue stick's water (dMC 4.75 %, factor exp(-0.05 dMC)); step h 0.1 mm.
         This reproduces the doc's 4.48 / 3.01 / 2.02 mm at Pressing 0.1 / 0.5 / 0.9. */
      var r = 0.5, H = 0.1, T = 0.1, AA = Math.sqrt(3) - 1;
      var D = 0.22 * Math.exp(-0.05 * 4.75);
      var pOut = document.getElementById('shadow-drape-p'), lOut = document.getElementById('shadow-drape-l'), fOut = document.getElementById('shadow-drape-f');
      function pressure(rr) { return 1.5 * Math.pow(80 / 1.5, rr); }
      function drapeL(p) { return Math.pow(51.71 * H * 1e-3 * D * 1e-3 / (p * 1e3), 0.25) * 1e3; }
      function profileZ(xi) {
        if (xi <= -AA) return 1;
        if (xi <= 0) return 1 + 2.1547 * -xi * Math.pow(xi + AA, 3);
        if (xi < 1) { var e = 1 - xi; return 3.1547 * e * e * e - 2.1547 * e * e * e * e; }
        return 0;
      }

      function draw(svg, w, h) {
        var p = pressure(r), Lm = drapeL(p);
        pOut.textContent = G.fmt(p, 1); lOut.textContent = G.fmt(Lm, 2); fOut.textContent = G.fmt(0.634 * Lm, 2);
        var xMin = -4.2, xMax = 6.0, mx = 12;
        var k = (w - 2 * mx) / (xMax - xMin);
        var V = Math.max(2, Math.round(38 / (H * k)));
        var X = function (v) { return mx + (v - xMin) * k; };
        var y0 = h - 62;
        var Z = function (zmm) { return y0 - zmm * V * k; };
        /* card */
        G.svg('rect', { x: 0, y: y0, width: w, height: 18, fill: 'var(--p-white)', stroke: 'var(--line)' }, svg);
        G.text(svg, w - 8, y0 + 13, L.card, 'lab-paper', 'end');
        /* lower piece */
        G.svg('rect', { x: -2, y: Z(H), width: X(0) + 2, height: Z(0) - Z(H), fill: 'var(--p-kraft)', stroke: 'var(--line)' }, svg);
        G.text(svg, X(xMin) + 6, Z(H / 2) + 4, L.lower, 'lab-paper', 'start');
        /* the void under the drape */
        var vp = [[X(0), Z(H)]];
        for (var x = 0; x <= Lm; x += 0.02) vp.push([X(x), Z(H * profileZ(x / Lm))]);
        vp.push([X(Lm), Z(0)], [X(0), Z(0)]);
        G.svg('path', { d: G.pathD(vp, true), fill: 'var(--crevice)', 'fill-opacity': 0.55 }, svg);
        /* the glued sheet */
        var top = [], bot = [];
        for (x = xMin - 0.2; x <= xMax + 0.2; x += 0.02) {
          var zb = H * profileZ(x / Lm);
          top.push([X(x), Z(zb + T)]); bot.push([X(x), Z(zb)]);
        }
        G.svg('path', { d: G.pathD(top.concat(bot.reverse()), true), fill: 'var(--p-white)', stroke: 'var(--ink-soft)', 'stroke-width': 1 }, svg);
        G.text(svg, w - 8, Z(T) - 10, L.sheet, 'lab-soft', 'end');
        /* hump at xi = -A/4 */
        var hx = -AA / 4 * Lm, hzTop = Z(H * profileZ(-AA / 4) + T);
        G.svg('line', { x1: X(hx), y1: hzTop - 3, x2: X(hx) - 16, y2: hzTop - 22, stroke: 'var(--ink-soft)' }, svg);
        G.text(svg, X(hx) - 18, hzTop - 25, L.hump, '', 'end');
        /* visible flank: where |slope| >= half its maximum (computed on the profile) */
        var maxS = 0, lo = 1, hi = -1, xi;
        for (xi = -AA; xi <= 1; xi += 0.002) maxS = Math.max(maxS, Math.abs(profileZ(xi + 0.001) - profileZ(xi - 0.001)) / 0.002);
        for (xi = -AA; xi <= 1; xi += 0.002) {
          if (Math.abs(profileZ(xi + 0.001) - profileZ(xi - 0.001)) / 0.002 >= maxS / 2) { lo = Math.min(lo, xi); hi = Math.max(hi, xi); }
        }
        var fy = Z(H + T) - 44;
        G.svg('path', { d: 'M' + X(lo * Lm) + ' ' + (fy + 5) + 'v-5H' + X(hi * Lm) + 'v5', fill: 'none', stroke: 'var(--accent)', 'stroke-width': 1.5 }, svg);
        G.text(svg, Math.max(X(lo * Lm), Math.min(X((lo + hi) / 2 * Lm), w - 70)), fy - 6, L.flank, '', 'middle', { style: 'fill: var(--accent)' });
        /* drape length L, under the card */
        var ly = y0 + 30;
        G.svg('path', { d: 'M' + X(0) + ' ' + (ly - 5) + 'v10M' + X(0) + ' ' + ly + 'H' + X(Lm) + 'M' + X(Lm) + ' ' + (ly - 5) + 'v10', fill: 'none', stroke: 'var(--ink)', 'stroke-width': 1.5 }, svg);
        G.text(svg, X(Lm / 2), ly + 18, L.lname + ' ' + G.fmt(Lm, 2) + ' ' + L.mm, 'lab-big', 'middle');
        /* light from the upper left, and the exaggeration */
        G.arrow(svg, 16, 14, 16 + 0.6 * 30, 14 + 0.8 * 30, { stroke: 'var(--ink-soft)' });
        G.text(svg, 40, 22, L.light, 'lab-soft', 'start');
        G.text(svg, w - 8, 22, L.vex + G.fmt(V, 0), 'lab-soft', 'end');
      }

      var stage = G.svgStage(fig.querySelector('.fig-art'), { height: function (w) { return w < 500 ? 250 : 270; }, min: 230, max: 300 }, draw);
      /* the slider is the skill ladder; the drape model takes the matching research index */
      G.bind('shadow-drape-press', function (v) { return skillLabel(v); }, function (v) { r = G.ladderToResearch(v); stage.redraw(); });
    });
  });
})();
