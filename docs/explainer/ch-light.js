/* ch-light.js: "Light in paper" chapter (id light).
   Figures: light-walk, light-stack, light-showthrough, light-wet, light-formation.
   Local helpers (not in site.js): sRGB <-> linear colour conversion, a three-pass box blur that approximates a
   Gaussian on a Float32Array (separate x and y widths), and a canvas label with a halo. */
(function () {
  'use strict';
  if (!window.G) return;

  /* ---------------------------------------------------------------- local helpers */

  var toLin = G.toLin, enc = G.encSrgb;   /* shared sRGB curve (site.js) */
  function lin(css) { return G.rgb(css).map(toLin); }
  /* rgb() string from a linear colour scaled by k (clipped per channel, like an exposed photo). */
  function rgbL(c, k) { k = k == null ? 1 : k; return 'rgb(' + enc(c[0] * k) + ', ' + enc(c[1] * k) + ', ' + enc(c[2] * k) + ')'; }
  function luma(c) { return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }

  /* Three box passes per axis approximate a Gaussian of sigma s (px). */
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
  /* Canvas label with an optional halo; keeps the text inside [4, cw - 4] when cw is given. */
  function label(ctx, str, x, y, color, o) {
    o = o || {};
    ctx.save();
    ctx.font = (o.weight || 400) + ' ' + (o.size || 12) + FONT;
    var al = o.align || 'left', tw = ctx.measureText(str).width;
    if (o.cw) {
      var x0 = al === 'left' ? x : al === 'right' ? x - tw : x - tw / 2;
      var sh = G.clamp(x0, 4, o.cw - 4 - tw) - x0;
      x += sh;
    }
    ctx.textAlign = al; ctx.textBaseline = 'middle';
    if (o.halo) { ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = o.halo; ctx.strokeText(str, x, y); }
    ctx.fillStyle = color; ctx.fillText(str, x, y);
    ctx.restore();
    return tw;
  }
  function textWidth(ctx, str, size, weight) {
    ctx.save(); ctx.font = (weight || 400) + ' ' + (size || 12) + FONT;
    var w = ctx.measureText(str).width; ctx.restore(); return w;
  }
  /* SVG label with a halo in the figure colour, so it stays legible over lines. */
  function slab(svg, x, y, str, cls, anchor, extra) {
    var a = { 'paint-order': 'stroke', stroke: 'var(--fig)', 'stroke-width': 3.5, 'stroke-linejoin': 'round' };
    if (extra) for (var k in extra) a[k] = extra[k];
    return G.text(svg, x, y, str, cls, anchor, a);
  }

  G.chapter('light', function (section, G) {

    /* ============================================================ light-walk: random walks in a sheet */
    G.figure('light-walk', function (fig, L) {
      var dir = 'across', batch = 1, walks = [], prog = 1, anim = null, stage = null;
      /* µm. 14.6 is the measured through-thickness transport length (Pini 2024). The in-plane steps are drawing
         choices inside the measured 22.4-34 µm, 1.2x longer along the grain (RENDER_REALISM §3.2). */
      var TH = 100, LZ = 14.6, LX = { across: 25, along: 30 }, BEAM = G.rad(38);
      var nOut = document.getElementById('light-walk-n');
      var art = fig.querySelector('.fig-art');
      var fibreCache = {};

      function walkBatch(seed) {
        var r = G.rng(G.hash('light-walk', dir + seed)), out = [], lx = LX[dir];
        for (var k = 0; k < 40; k++) {
          var x = 0, z = 0, pts = [[0, 0]], exit = 0;
          for (var s = 0; s < 3000 && !exit; s++) {
            var len = -Math.log(1 - r()), a = s === 0 ? Math.PI / 2 - BEAM : r() * 2 * Math.PI;
            var dx = Math.cos(a) * len * lx, dz = Math.sin(a) * len * LZ, nz = z + dz;
            if (nz < 0 || nz > TH) {
              var zb = nz < 0 ? 0 : TH, f = (zb - z) / dz;
              x += dx * f; z = zb; exit = nz < 0 ? -1 : 1;
            } else { x += dx; z = nz; }
            pts.push([x, z]);
          }
          out.push({ pts: pts, exit: exit });
        }
        return out;
      }

      function fibres(d) {
        if (fibreCache[d]) return fibreCache[d];
        var r = G.rng(G.hash('light-fibres', d)), out = [], i;
        if (d === 'across') {
          for (i = 0; i < 430; i++) out.push({ x: r.range(-640, 640), z: r.range(1, 99), rx: r.range(9, 15), ry: r.range(2.5, 4.5), a: r.range(-0.18, 0.18) });
        } else {
          for (i = 0; i < 44; i++) out.push({ x: r.range(-1000, 700), z: r.range(2, 98), len: r.range(220, 780), th: r.range(5, 8.5), wob: r.range(1, 5), ph: r.range(0, 6) });
        }
        return (fibreCache[d] = out);
      }

      function scale(w) { return G.clamp(w / 420, 0.85, 2.2); }

      function draw(ctx, w, h, col) {
        var k = scale(w), top = 64, bot = top + TH * k, cx = Math.round(w * 0.5);
        var X = function (x) { return cx + x * k; }, Y = function (z) { return top + z * k; };
        var halo = col.fig, paperEdge = G.mix(col.pWhite, col.onPaper, 0.32);

        /* the sheet in section: pores a little darker than the fibre walls */
        ctx.fillStyle = G.mix(col.pWhite, col.onPaper, 0.11);
        ctx.fillRect(0, top, w, bot - top);
        ctx.save();
        ctx.beginPath(); ctx.rect(0, top, w, bot - top); ctx.clip();
        ctx.fillStyle = col.pWhite; ctx.strokeStyle = paperEdge; ctx.lineWidth = 0.8;
        fibres(dir).forEach(function (f) {
          ctx.beginPath();
          if (dir === 'across') {
            ctx.ellipse(X(f.x), Y(f.z), f.rx * k, f.ry * k, f.a, 0, 2 * Math.PI);
          } else {
            var steps = 14, j, xx, zz, up = [], dn = [];
            for (j = 0; j <= steps; j++) {
              xx = f.x + f.len * j / steps;
              zz = f.z + f.wob * Math.sin(f.ph + xx / 90);
              var taper = Math.min(1, j / 1.5, (steps - j) / 1.5);
              up.push([X(xx), Y(zz - f.th / 2 * taper)]); dn.push([X(xx), Y(zz + f.th / 2 * taper)]);
            }
            ctx.moveTo(up[0][0], up[0][1]);
            for (j = 1; j < up.length; j++) ctx.lineTo(up[j][0], up[j][1]);
            for (j = dn.length - 1; j >= 0; j--) ctx.lineTo(dn[j][0], dn[j][1]);
            ctx.closePath();
          }
          ctx.fill(); ctx.stroke();
        });

        /* the walks */
        ctx.strokeStyle = G.alpha(col.onPaper, 0.34); ctx.lineWidth = 1; ctx.lineJoin = 'round';
        var firstNew = walks.length - 40;
        walks.forEach(function (wk, i) {
          var last = wk.pts.length - 1, m = i >= firstNew ? Math.max(1, Math.ceil(prog * last)) : last;
          ctx.beginPath(); ctx.moveTo(X(wk.pts[0][0]), Y(wk.pts[0][1]));
          for (var j = 1; j <= m; j++) ctx.lineTo(X(wk.pts[j][0]), Y(wk.pts[j][1]));
          ctx.stroke();
        });
        ctx.restore();

        /* sheet faces */
        ctx.strokeStyle = paperEdge; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(0, top + 0.5); ctx.lineTo(w, top + 0.5); ctx.moveTo(0, bot - 0.5); ctx.lineTo(w, bot - 0.5); ctx.stroke();

        /* where photons left */
        ctx.fillStyle = col.hi;
        walks.forEach(function (wk, i) {
          if (i >= firstNew && prog < 1) return;
          var e = wk.pts[wk.pts.length - 1], px = X(e[0]);
          if (!wk.exit || px < 2 || px > w - 2) return;
          ctx.beginPath(); ctx.arc(px, wk.exit < 0 ? top - 4.5 : bot + 4.5, 2.3, 0, 2 * Math.PI); ctx.fill();
        });

        /* the measured spread on printing papers, d = 41-83 µm, on both sides of the entry point
           (106 µm for glossy inkjet has an unconfirmed unit, so it is left out of the drawing) */
        ctx.fillStyle = G.alpha(col.real, 0.85);
        [[-83, -41], [41, 83]].forEach(function (s) { ctx.fillRect(X(s[0]), top - 13, (s[1] - s[0]) * k, 3); });
        ctx.strokeStyle = col.real; ctx.lineWidth = 1;
        ctx.beginPath();
        [-83, -41, 41, 83].forEach(function (v) { ctx.moveTo(X(v), top - 17); ctx.lineTo(X(v), top - 8); });
        ctx.stroke();

        /* lamp and beam, upper left */
        var ly = 16, lx = cx - (top - ly) * Math.tan(BEAM);
        ctx.fillStyle = G.alpha(col.lamp, 0.35);
        ctx.beginPath(); ctx.arc(lx, ly, 11, 0, 2 * Math.PI); ctx.fill();
        ctx.fillStyle = col.lamp; ctx.strokeStyle = G.mix(col.lamp, col.pBlack, 0.45); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(lx, ly, 6.5, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
        G.ctxArrow(ctx, lx + 7 * Math.sin(BEAM), ly + 7 * Math.cos(BEAM), cx, top - 1, col.hi, 2);

        /* labels in place */
        var inW = textWidth(ctx, L['in']);
        if (lx - 14 - inW > 4) label(ctx, L['in'], lx - 14, ly, col.ink, { align: 'right', halo: halo });
        else label(ctx, L['in'], lx + 14, ly, col.ink, { halo: halo });
        label(ctx, dir === 'along' ? L.along : L.across, w - 6, ly, col.inkSoft, { align: 'right', halo: halo, cw: w });
        if (X(-83) - 10 - textWidth(ctx, L.real, 12, 600) > 4) label(ctx, L.real, X(-83) - 10, top - 12, col.real, { align: 'right', halo: halo, weight: 600 });
        else label(ctx, L.real, 6, top - 27, col.real, { halo: halo, cw: w, weight: 600 });
        label(ctx, L.top, w - 6, top - 27, col.ink, { align: 'right', halo: halo, cw: w });
        label(ctx, L.bottom, w - 6, bot + 20, col.ink, { align: 'right', halo: halo, cw: w });
        var sb = 100 * k;
        ctx.strokeStyle = col.ink; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(6, bot + 16); ctx.lineTo(6, bot + 24); ctx.moveTo(6, bot + 20); ctx.lineTo(6 + sb, bot + 20);
        ctx.moveTo(6 + sb, bot + 16); ctx.lineTo(6 + sb, bot + 24); ctx.stroke();
        label(ctx, L.scale, 12 + sb, bot + 20, col.inkSoft);
        label(ctx, L.sheet, 6, bot + 40, col.inkSoft, { cw: w });
      }

      function send() {
        batch += 1;
        walks = walks.concat(walkBatch(batch));
        if (walks.length > 200) walks = walks.slice(walks.length - 200);
        nOut.textContent = String(walks.length);
        if (G.reducedMotion || !anim) { prog = 1; stage.redraw(); return; }
        prog = 0; anim.start();
      }

      walks = walkBatch(1);
      stage = G.stage(art, { height: function (w) { return 116 + TH * scale(w); }, min: 190, max: 400 }, draw);
      anim = G.animate(art, function (t, dt) {
        prog = Math.min(1, prog + dt / 1.1);
        stage.drawNow();
        return prog < 1;
      });
      G.onMotionChange(function (red) { if (red) { prog = 1; stage.redraw(); } });
      G.button('light-walk-send', send);
      G.radio('light-walk-dir', function (v) {
        if (v === dir && walks.length) return;
        dir = v; batch = 1; walks = walkBatch(1); prog = 1;
        if (anim) anim.stop();
        nOut.textContent = String(walks.length);
        stage.redraw();
      });
    });

    /* ============================================================ light-stack: sheets on a light box */
    G.figure('light-stack', function (fig, L) {
      var n = 4, T1 = 0.14, stage = null;
      var oTn = document.getElementById('light-stack-tn'), oNv = document.getElementById('light-stack-naive');
      var YV = [0.21, 0.10, 0.05];               /* yellow trace roll, linear Y (RENDER_REALISM §3.2) */
      var Y1 = [0.45, 0.32, 0.07];               /* per-channel hue of one yellow sheet: a drawing choice */

      function stackT(t, k) { return 1 / (1 + k * (1 / t - 1)); }   /* Kubelka: 1/T - 1 adds per sheet */
      /* three decimals at most: below 0.001 the value reads as "< 0.001" */
      function fmtT(v) { return v >= 0.0995 ? G.fmt(v, 2) : v >= 0.00095 ? G.fmt(v, 3) : '< 0.001'; }
      function yellow(k) {
        var c = Y1.map(function (v) { return Math.pow(v, k); }), s = YV[k - 1] / luma(c);
        return c.map(function (v) { return v * s; });
      }
      function layout(w) {
        var wide = w >= 640, hA = wide ? G.clamp(Math.round(w * 0.3), 210, 270) : G.clamp(Math.round(w * 0.62), 200, 250);
        var hB = wide ? hA : 206, hC = 108;
        return { wide: wide, hA: hA, hB: hB, hC: hC, h: wide ? hA + 20 + hC : hA + 18 + hB + 18 + hC };
      }
      /* black or white text by the swatch's luminance (equal contrast near 0.18 in linear light) */
      function txtOn(lum) { return lum > 0.18 ? { style: 'fill: #1d1a17' } : { style: 'fill: #fbfaf6' }; }

      function lightBox(svg, x, y, w, h) {
        w -= 3; h -= 3;                            /* room for the shadow inside the svg */
        G.svg('rect', { x: x + 2, y: y + 3, width: w, height: h, rx: 6, fill: 'rgba(11, 10, 9, 0.25)' }, svg);
        G.svg('rect', { x: x, y: y, width: w, height: h, rx: 5, fill: '#4a4540' }, svg);
        return { x: x + 5, y: y + 5, w: w - 10, h: h - 10 };
      }
      function regions(svg, box, y, hgt, k, colourOf, labelOf) {
        var b = Math.max(66, box.w * 0.14), rw = (box.w - b) / k, i;
        for (i = 1; i <= k; i++) {
          var x = box.x + b + (i - 1) * rw, c = colourOf(i);
          G.svg('rect', { x: x, y: y, width: box.x + box.w - x, height: hgt, fill: c.fill }, svg);
          /* each sheet's edge: a dark line where light skims through its thickness, and a soft step beside it */
          G.svg('rect', { x: x, y: y, width: 4, height: hgt, fill: 'rgba(11, 10, 9, 0.12)' }, svg);
          G.svg('line', { x1: x + 0.5, y1: y, x2: x + 0.5, y2: y + hgt, stroke: 'rgba(11, 10, 9, 0.38)', 'stroke-width': 1 }, svg);
        }
        for (i = 1; i <= k; i++) {
          var xc = box.x + b + (i - 0.5) * rw, lab = labelOf(i), cc = colourOf(i);
          lab.forEach(function (s, j) {
            G.text(svg, xc, y + hgt / 2 + 4 + (j - (lab.length - 1) / 2) * 15, s, null, 'middle', txtOn(cc.lum));
          });
        }
        return { b: b, rw: rw };
      }

      function draw(svg, w, h) {
        var lo = layout(w), boxLin = lin(G.mix(G.color(fig, '--lamp'), 'rgb(255, 255, 255)', 0.8));
        var E = Math.min(4, 0.85 / T1), i;      /* exposure of the drawing: one sheet never clips */
        var aw = lo.wide ? Math.round(w * 0.55) : w, box = lightBox(svg, 0, 0, aw, lo.hA);
        G.svg('rect', { x: box.x, y: box.y, width: box.w, height: box.h, fill: rgbL(boxLin) }, svg);
        var sh = (box.h - 72) / 2, y1 = box.y + 24, y2 = y1 + sh + 40;
        G.text(svg, box.x + 6, box.y + 15, L.rule, 'lab-paper');
        G.text(svg, box.x + 6, y1 + sh + 31, L.naive, 'lab-paper');
        var colStack = function (k) { var t = stackT(T1, k) * E; return { fill: rgbL(boxLin, t), lum: luma(boxLin) * t }; };
        var colNaive = function (k) { var t = Math.pow(T1, k) * E; return { fill: rgbL(boxLin, t), lum: luma(boxLin) * t }; };
        var g = regions(svg, box, y1, sh, n, colStack, function (k) { return [fmtT(stackT(T1, k))]; });
        regions(svg, box, y2, sh, n, colNaive, function (k) { return [fmtT(Math.pow(T1, k))]; });
        G.text(svg, box.x + g.b / 2, y1 + sh / 2 + 4, L.bare, 'lab-paper', 'middle');
        G.text(svg, box.x + g.b / 2, y2 + sh / 2 + 4, L.bare, 'lab-paper', 'middle');
        for (i = 1; i <= n; i++) {
          G.text(svg, box.x + g.b + (i - 0.5) * g.rw, y1 + sh + 14, i === 1 ? L.one : String(i), 'lab-paper', 'middle');
        }

        /* bar chart: stack rule against the naive product */
        var bx = lo.wide ? aw + 32 : 0, by = lo.wide ? 0 : lo.hA + 18, bw = w - bx, bh = lo.hB;
        var m = { l: 42, r: 8, t: 34, b: 54 }, pw = bw - m.l - m.r, ph = bh - m.t - m.b, base = by + m.t + ph;
        var yv = function (v) { return base - v / T1 * ph; };
        [0, 0.5, 1].forEach(function (f) {
          var yy = yv(T1 * f);
          G.svg('line', { x1: bx + m.l, y1: yy, x2: bx + bw - m.r, y2: yy, stroke: f ? 'var(--grid)' : 'var(--line)' }, svg);
          G.text(svg, bx + m.l - 6, yy + 4, f ? fmtT(T1 * f) : '0', 'lab-soft', 'end');
        });
        G.text(svg, bx + m.l - 36, by + 12, L.axis, 'lab-soft');
        var gw = pw / 4, bwid = Math.min(26, gw * 0.34);
        for (i = 1; i <= 4; i++) {
          var gx = bx + m.l + (i - 1) * gw, on = i <= n, vs = stackT(T1, i), vn = Math.pow(T1, i);
          var xs = gx + gw / 2 - bwid - 2, xn = gx + gw / 2 + 2, gg = G.svg('g', { opacity: on ? 1 : 0.32 }, svg);
          G.svg('rect', { x: xs, y: yv(vs), width: bwid, height: base - yv(vs), fill: 'var(--real)' }, gg);
          G.svg('rect', { x: xn + 0.75, y: Math.min(yv(vn), base - 1.5), width: bwid - 1.5, height: Math.max(1.5, base - yv(vn)), fill: 'none', stroke: 'var(--ink-soft)', 'stroke-width': 1.5 }, gg);
          /* each pair carries both values: the stack rule's above its bar, the multiplied one under its own bar */
          var tn = fmtT(vn), xt = Math.min(xn + bwid / 2, bx + bw - 2 - tn.length * 3.3);
          G.text(gg, i === 1 ? gx + gw / 2 : xs + bwid / 2, yv(vs) - 6, fmtT(vs), 'lab-big', 'middle');
          G.text(gg, xt, base + 14, tn, 'lab-soft', 'middle');
          G.text(svg, gx + gw / 2, base + 32, String(i), null, 'middle');
        }
        /* the two series named in place, with short leaders to the second pair of bars */
        var g2 = bx + m.l + gw, xs2 = g2 + gw / 2 - bwid - 2 + bwid / 2, xn2 = g2 + gw / 2 + 2 + bwid / 2;
        var ty1 = by + m.t + 4, ty2 = by + m.t + 20, tx = g2 + gw / 2 + bwid + 10;
        G.text(svg, tx, ty1, L.ruleBar, 'halo', 'start', { 'font-weight': 650 });
        G.text(svg, tx, ty2, L.naiveBar, 'lab-soft halo', 'start');
        G.svg('path', { d: 'M' + (tx - 3) + ' ' + (ty1 - 4) + 'H' + xs2 + 'V' + (yv(stackT(T1, 2)) - 20), fill: 'none', stroke: 'var(--ink)', 'stroke-width': 1 }, svg);
        G.svg('path', { d: 'M' + (tx - 3) + ' ' + (ty2 - 4) + 'H' + (xn2 + 3) + 'V' + Math.max(ty2 + 4, yv(Math.pow(T1, 2)) - 3), fill: 'none', stroke: 'var(--ink-soft)', 'stroke-width': 1 }, svg);
        G.text(svg, bx + m.l + pw / 2, base + 48, L.sheets, 'lab-soft', 'middle');

        /* yellow tracing paper: three sheets, colour drifting toward red */
        var cy = lo.wide ? lo.hA + 20 : lo.hA + 18 + lo.hB + 18;
        G.text(svg, 0, cy + 12, L.yellow, 'lab-soft');
        var yb = lightBox(svg, 0, cy + 22, w, lo.hC - 24);
        G.svg('rect', { x: yb.x, y: yb.y, width: yb.w, height: yb.h, fill: rgbL(boxLin) }, svg);
        var yg = regions(svg, yb, yb.y, yb.h, 3, function (k) {
          var c = yellow(k).map(function (v) { return v * 3.6; });
          return { fill: rgbL(c), lum: Math.min(1, luma(c)) };
        }, function (k) { return [k === 1 ? L.one : String(k), L.y + ' ' + G.fmt(YV[k - 1], 2)]; });
        G.text(svg, yb.x + yg.b / 2, yb.y + yb.h / 2 + 4, L.bare, 'lab-paper', 'middle');

        oTn.textContent = fmtT(stackT(T1, n));
        oNv.textContent = fmtT(Math.pow(T1, n));
      }

      stage = G.svgStage(fig.querySelector('.fig-art'), { height: function (w) { return layout(w).h; }, min: 300, max: 640 }, draw);
      G.radio('light-stack-n', function (v) { n = parseInt(v, 10) || 4; stage.redraw(); });
      G.bind('light-stack-t', function (v) { return G.fmt(v, 2); }, function (v) { T1 = v; stage.redraw(); });
    });

    /* ============================================================ light-showthrough: ghost print through a sheet */
    G.figure('light-showthrough', function (fig, L) {
      var gap = 0, today = false, grain = false, stage = null;
      var T = 0.1;                                   /* printer paper thickness, mm */
      var oReal = document.getElementById('light-showthrough-real'), oGl = document.getElementById('light-showthrough-gl');
      var cache = { key: '', mask: null, gkey: '', ghost: null };
      var art = fig.querySelector('.fig-art');

      function geo(w, h) {
        var wmm = w >= 600 ? 40 : 24, k = w / wmm;
        return { k: k, xe: Math.round(w * 0.6), base: Math.round(h * 0.33), r1: Math.round(h * 0.48), r2: Math.round(h * 0.48 + 3.4 * k), rh: 2.4 * k, x0: Math.round(w * 0.32), x1: Math.round(w * 0.86) };
      }
      /* The printed matter, drawn in one colour; used both crisp and as the blur mask. */
      function drawPrint(ctx, w, h, g, colour) {
        var fs = Math.min(g.k * 4.6, 100 * (w * 0.86) / textWidth(ctx, L.text, 100, 700));
        ctx.save();
        ctx.fillStyle = colour;
        ctx.font = '700 ' + fs + 'px Figtree, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
        ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
        ctx.fillText(L.text, Math.round(w * 0.07), g.base);
        [[g.r1, 0.2], [g.r2, 0.4]].forEach(function (row) {
          var p = row[1] * 2 * g.k;
          for (var x = g.x0; x + row[1] * g.k <= g.x1; x += p) ctx.fillRect(x, row[0], row[1] * g.k, g.rh);
        });
        ctx.restore();
      }
      function mask(w, h, g) {
        var key = w + 'x' + h;
        if (cache.key === key) return cache.mask;
        var c = document.createElement('canvas'); c.width = w; c.height = h;
        var x = c.getContext('2d');
        drawPrint(x, w, h, g, '#000');
        var d = x.getImageData(0, 0, w, h).data, m = new Float32Array(w * h);
        for (var i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] / 255;
        cache.key = key; cache.mask = m; cache.gkey = '';
        return m;
      }
      function ghost(w, h, g, ink) {
        /* blur radius, mm: about the sheet's thickness at contact (research); the 0.3 mm per mm of gap is Gluesday's
           own term, kept by the plan for lifted sheets */
        var r = today ? 0.34 + 0.3 * gap : T + 0.3 * gap;
        var s = r / 2 * g.k, sx = s, sy = s;                 /* a disc of radius r has sigma r/2 per axis */
        if (grain && !today) { sx = s * 1.1; sy = s * 0.91; } /* 1.21x longer along the grain, area kept */
        var key = w + 'x' + h + '|' + sx.toFixed(3) + '|' + sy.toFixed(3) + '|' + ink;
        if (cache.gkey === key) return cache.ghost;
        var b = blur(mask(w, h, g), w, h, sx, sy), c = document.createElement('canvas');
        c.width = w; c.height = h;
        var x = c.getContext('2d'), img = x.createImageData(w, h), d = img.data, rgb = G.rgb(ink);
        for (var i = 0; i < b.length; i++) {
          d[i * 4] = rgb[0]; d[i * 4 + 1] = rgb[1]; d[i * 4 + 2] = rgb[2]; d[i * 4 + 3] = Math.round(255 * 0.34 * b[i]);
        }
        x.putImageData(img, 0, 0);
        cache.gkey = key; cache.ghost = c;
        return c;
      }

      function draw(ctx, w, h, col) {
        var g = geo(w, h), cw2 = w - 6, ch2 = h - 7;
        /* the printed card lies straight on the band and casts its own shadow; everything else is on the card */
        ctx.fillStyle = 'rgba(11, 10, 9, 0.16)'; ctx.fillRect(2.4, 3.2, cw2, ch2);
        ctx.fillStyle = 'rgba(11, 10, 9, 0.3)'; ctx.fillRect(0.8, 1, cw2, ch2);
        ctx.save(); ctx.beginPath(); ctx.rect(0, 0, cw2, ch2); ctx.clip();
        ctx.fillStyle = col.pWhite; ctx.fillRect(0, 0, w, h);
        ctx.save(); ctx.globalAlpha = 0.25; ctx.fillStyle = G.mottlePattern(ctx, 11); ctx.fillRect(0, 0, w, h); ctx.restore();
        drawPrint(ctx, w, h, g, col.pInk);
        var ol = G.outline([[-40, -40], [g.xe, -40], [g.xe, h + 40], [-40, h + 40]], { sides: ['straight', 'scissors', 'straight', 'straight'], pxPerMm: g.k, seed: 4, research: 0.92, sizeMm: 60 });
        G.drawPiece(ctx, ol, { fill: col.pWhite, pxPerMm: g.k, lift: Math.max(0.1, gap), mottle: 0.45, mottleSeed: 5 });
        ctx.save(); G.ctxPath(ctx, ol.pts, true); ctx.clip();
        ctx.drawImage(ghost(w, h, g, col.pInk), 0, 0, w, h);
        ctx.restore();
        var bg = G.alpha(col.pWhite, 0.85);
        /* the grain note joins the sheet's own label, clear of the big print */
        label(ctx, (today ? L.today : L.real) + (grain && !today ? ', ' + L.grain : ''), 8, 14, col.onPaper, { halo: bg, weight: 600 });
        label(ctx, L.bare, cw2 - 8, 14, col.onPaper, { align: 'right', halo: bg, weight: 600 });
        label(ctx, L.fine, g.x0 - 8, g.r1 + g.rh / 2, col.onPaper, { align: 'right', halo: bg });
        label(ctx, L.coarse, g.x0 - 8, g.r2 + g.rh / 2, col.onPaper, { align: 'right', halo: bg });
        var y = ch2 - 12, xr = cw2 - 8;
        ctx.strokeStyle = col.onPaper; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(xr - g.k, y); ctx.lineTo(xr, y); ctx.moveTo(xr - g.k, y - 4); ctx.lineTo(xr - g.k, y + 4);
        ctx.moveTo(xr, y - 4); ctx.lineTo(xr, y + 4); ctx.stroke();
        label(ctx, L.scale, xr - 6 - g.k, y, col.onPaper, { align: 'right', halo: bg });
        ctx.restore();
      }

      function update() {
        oReal.textContent = G.fmt(T + 0.3 * gap, 2);
        oGl.textContent = G.fmt(0.34 + 0.3 * gap, 2);
        if (stage) stage.redraw();
      }
      stage = G.stage(art, { height: function (w) { return G.clamp(Math.round(w * 0.42), 200, 380); }, min: 200, max: 380 }, draw);
      G.bind('light-showthrough-gap', function (v) { return G.fmt(v, 1) + ' mm'; }, function (v) { gap = v; update(); });
      G.bind('light-showthrough-today', null, function (v) { today = v; update(); });
      G.bind('light-showthrough-grain', null, function (v) { grain = v; update(); });
    });

    /* ============================================================ light-wet: wet spots, front and back light */
    G.figure('light-wet', function (fig, L) {
      var rho = 0.5, mode = 'front', stage = null;
      var oRatio = document.getElementById('light-wet-ratio');
      var spanF = document.getElementById('light-wet-front'), spanB = document.getElementById('light-wet-back');
      var TABLE = [[0.9, 0.89], [0.8, 0.81], [0.7, 0.74], [0.5, 0.61], [0.35, 0.52], [0.2, 0.40]];

      /* Lekner & Dorf 1988: albedo seen through a water film, R1 = 0.02, trapping p = 0.475, a' = 1.07 (1 - rho). */
      function ratio(r) {
        var a = Math.min(1.07 * (1 - r), 0.95), p = 0.475;
        return 0.98 * (1 - a) * (1 - p) / (1 - p * (1 - a)) / r;
      }
      function blob(cx, cy, R, seed) {
        var pts = [];
        for (var i = 0; i < 36; i++) {
          var a = i / 36 * 2 * Math.PI, rr = R * (1 + 0.1 * G.noise1(i / 4 + seed, seed) + 0.05 * Math.sin(3 * a + seed));
          pts.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a) * 0.86]);
        }
        return G.pathD(pts, true);
      }
      function txt(lum, cls) {
        return lum > 0.24 ? { 'class': (cls ? cls + ' ' : '') + 'lab-paper' } : { 'class': cls || null, style: 'fill: var(--p-white)' };
      }

      function draw(svg, w, h) {
        var wide = w >= 600, hue = lin(G.color(fig, '--p-white')), Yw = luma(hue);
        hue = hue.map(function (v) { return v / Yw; });
        var lr = ratio(rho);
        var sx = 0, sy = 0, sw = wide ? Math.round(w * 0.46) : w, sh = wide ? h : Math.round(w * 0.6);

        /* table or light box under the swatch */
        if (mode === 'front') {
          G.svg('rect', { x: sx, y: sy, width: sw, height: sh, fill: 'var(--p-kraft)' }, svg);
        } else {
          G.svg('rect', { x: sx, y: sy, width: sw, height: sh, fill: 'var(--p-black)' }, svg);
          G.svg('rect', { x: sx + 6, y: sy + 6, width: sw - 12, height: sh - 12, fill: rgbL(lin(G.mix(G.color(fig, '--lamp'), 'rgb(255, 255, 255)', 0.8))) }, svg);
        }
        var px = sx + 26, py = sy + 30, pw = sw - 46, ph = sh - 46;
        var dry = mode === 'front' ? rho : 0.08 + 0.3 * rho;            /* back-lit level: a drawing choice */
        if (mode === 'front') {
          G.svg('rect', { x: px + 2.2, y: py + 3, width: pw, height: ph, fill: 'rgba(11, 10, 9, 0.3)' }, svg);
          G.svg('rect', { x: px + 0.7, y: py + 0.9, width: pw, height: ph, fill: 'none', stroke: 'var(--crevice)', 'stroke-width': 1.3 }, svg);
        }
        G.svg('rect', { x: px, y: py, width: pw, height: ph, fill: rgbL(hue, dry) }, svg);
        var R = Math.min(pw * 0.2, ph * 0.3), cyS = py + ph * 0.44;
        if (mode === 'front') {
          /* lamp, upper left */
          G.svg('circle', { cx: sx + 13, cy: sy + 13, r: 10, fill: 'var(--lamp)', opacity: 0.35 }, svg);
          G.svg('circle', { cx: sx + 13, cy: sy + 13, r: 6, fill: 'var(--lamp)', stroke: 'var(--p-black)', 'stroke-width': 0.8 }, svg);
          G.text(svg, sx + 26, sy + 17, L.lamp, 'lab-paper');
          var c1 = px + pw * 0.28, c2 = px + pw * 0.72;
          G.svg('path', { d: blob(c1, cyS, R, 3), fill: rgbL(hue, rho * lr) }, svg);
          G.svg('path', { d: blob(c2, cyS, R, 7), fill: rgbL(hue, rho * 0.8), stroke: 'var(--on-paper)', 'stroke-width': 1.2, 'stroke-dasharray': '6 4', 'stroke-opacity': 0.7 }, svg);
          G.text(svg, c1, cyS + 5, '×' + G.fmt(lr, 2), null, 'middle', txt(rho * lr, 'lab-big'));
          G.text(svg, c2, cyS + 5, '×0.80', null, 'middle', txt(rho * 0.8, 'lab-big'));
          G.text(svg, c1, cyS + R * 0.86 + 18, L.real, null, 'middle', txt(rho));
          G.text(svg, c2, cyS + R * 0.86 + 18, L.today, null, 'middle', txt(rho));
        } else {
          G.text(svg, sx + 12, sy + 20, L.box, 'lab-paper');
          var cc = px + pw / 2, wet = Math.min(1, 3 * dry);
          G.svg('path', { d: blob(cc, cyS, R * 1.15, 3), fill: rgbL(hue, wet) }, svg);
          G.text(svg, cc, cyS + R * 1.15 * 0.86 + 18, L.glow, null, 'middle', txt(dry));
        }

        /* ratio chart */
        var cx0 = wide ? sw + 28 : 0, cy0 = wide ? 0 : sh + 16, cw = w - cx0, chh = wide ? h : h - cy0;
        var m = { l: 40, r: 10, t: 26, b: 40 }, pw2 = cw - m.l - m.r, ph2 = chh - m.t - m.b;
        var X = function (v) { return cx0 + m.l + (v - 0.2) / 0.7 * pw2; };
        var Y = function (v) { return cy0 + m.t + (1 - (v - 0.3) / 0.7) * ph2; };
        [0.4, 0.6, 0.8, 1.0].forEach(function (v) {
          G.svg('line', { x1: X(0.2), y1: Y(v), x2: X(0.9), y2: Y(v), stroke: 'var(--grid)' }, svg);
          G.text(svg, X(0.2) - 6, Y(v) + 4, G.fmt(v, 1), 'lab-soft', 'end');
        });
        G.svg('line', { x1: X(0.2), y1: Y(0.3), x2: X(0.9), y2: Y(0.3), stroke: 'var(--line)' }, svg);
        [0.2, 0.5, 0.9].forEach(function (v) { G.text(svg, X(v), Y(0.3) + 16, G.fmt(v, 1), 'lab-soft', 'middle'); });
        G.text(svg, X(0.55), Y(0.3) + 33, L.x, 'lab-soft', 'middle');
        G.text(svg, cx0 + 4, cy0 + 12, L.y, 'lab-soft');
        G.text(svg, cx0 + cw - 4, cy0 + 12, L.front, 'lab-soft', 'end');
        G.svg('line', { x1: X(0.2), y1: Y(0.8), x2: X(0.9), y2: Y(0.8), stroke: 'var(--today)', 'stroke-width': 2, 'stroke-dasharray': '6 4' }, svg);
        slab(svg, X(0.2) + 4, Y(0.8) - 7, L.flat, 'lab-soft', 'start');
        var pts = [];
        for (var v = 0.2; v <= 0.9001; v += 0.01) pts.push([X(v), Y(ratio(v))]);
        G.svg('path', { d: G.pathD(pts), fill: 'none', stroke: 'var(--real)', 'stroke-width': 2 }, svg);
        TABLE.forEach(function (t) { G.svg('circle', { cx: X(t[0]), cy: Y(t[1]), r: 3.2, fill: 'var(--real)' }, svg); });
        slab(svg, X(0.5) + 10, Y(ratio(0.5)) + 24, L.curve, null, 'start', { style: 'fill: var(--real)' });
        G.svg('line', { x1: X(rho), y1: Y(0.3), x2: X(rho), y2: Y(lr), stroke: 'var(--accent)', 'stroke-width': 1, 'stroke-dasharray': '2 3' }, svg);
        G.svg('circle', { cx: X(rho), cy: Y(lr), r: 6, fill: 'var(--fig)', stroke: 'var(--accent)', 'stroke-width': 2.5 }, svg);
        slab(svg, X(rho) + (rho > 0.75 ? -10 : 10), Y(lr) - 10, '×' + G.fmt(lr, 2), 'lab-big', rho > 0.75 ? 'end' : 'start', { style: 'fill: var(--accent)' });

        oRatio.textContent = G.fmt(lr, 2);
        spanF.hidden = mode !== 'front'; spanB.hidden = mode === 'front';
      }

      stage = G.svgStage(fig.querySelector('.fig-art'), {
        height: function (w) { return w >= 600 ? G.clamp(Math.round(w * 0.36), 260, 330) : Math.round(w * 0.6) + 16 + 220; },
        min: 260, max: 640
      }, draw);
      G.bind('light-wet-rho', function (v) { return G.fmt(v, 2); }, function (v) { rho = v; stage.redraw(); });
      G.radio('light-wet-light', function (v) { mode = v; stage.redraw(); });
    });

    /* ============================================================ light-formation: cloudiness against weight */
    G.figure('light-formation', function (fig, L) {
      var lit = 'front', gsm = 80, stage = null, N = 96, MM = 40, fields = {}, tiles = {};
      var oC = document.getElementById('light-formation-c');
      var REF = [{ key: 'tissue', g: 17, paper: '--p-white' }, { key: 'news', g: 45, paper: '--p-news' },
        { key: 'printer', g: 80, paper: '--p-white' }, { key: 'card', g: 300, paper: '--p-white' }];

      function contrast(g) { return Math.sqrt(80 / g); }   /* formation contrast vs printer paper (Norman & Wahren) */
      /* Formation field: clumps from about 1 mm to 30 mm, normalised to mean 0, SD 1. */
      /* One sample is MM/N mm in every swatch, so all swatches share one scale. */
      function field(seed, cols, rows) {
        var key = seed + '|' + cols + '|' + rows;
        if (fields[key]) return fields[key];
        var f = new Float32Array(cols * rows), i, s = 0, ss = 0;
        for (var j = 0; j < rows; j++) for (i = 0; i < cols; i++) f[j * cols + i] = G.fbm2(i / N * MM / 16, j / N * MM / 16, seed, 5, 0.45);
        for (i = 0; i < f.length; i++) s += f[i];
        s /= f.length;
        for (i = 0; i < f.length; i++) { f[i] -= s; ss += f[i] * f[i]; }
        ss = Math.sqrt(ss / f.length) || 1;
        for (i = 0; i < f.length; i++) f[i] /= ss;
        return (fields[key] = f);
      }
      function tile(id, seed, cols, rows, base, amp) {
        var t = tiles[id] || (tiles[id] = document.createElement('canvas'));
        t.width = cols; t.height = rows;
        var x = t.getContext('2d'), img = x.createImageData(cols, rows), d = img.data, f = field(seed, cols, rows);
        for (var i = 0; i < cols * rows; i++) {
          var k = Math.max(0, 1 + amp * f[i]);
          d[i * 4] = enc(base[0] * k); d[i * 4 + 1] = enc(base[1] * k); d[i * 4 + 2] = enc(base[2] * k); d[i * 4 + 3] = 255;
        }
        x.putImageData(img, 0, 0);
        return t;
      }
      function layout(w) {
        var m = 14, gap = 14, lab = 42, items = [], i;
        if (w >= 600) {
          var s = Math.floor((w - 2 * m - 4 * gap) / 5);
          for (i = 0; i < 5; i++) items.push({ x: m + i * (s + gap), y: m, w: s, h: s });
          return { h: m + s + lab + 24, items: items, note: m + s + lab + 10, ref: s };
        }
        var s2 = Math.floor((w - 2 * m - gap) / 2), top = Math.round(s2 * 0.62);
        items.push({ x: m, y: m, w: w - 2 * m, h: top });
        for (i = 0; i < 4; i++) items.push({ x: m + (i % 2) * (s2 + gap), y: m + top + lab + Math.floor(i / 2) * (s2 + lab), w: s2, h: s2 });
        return { h: m + top + lab + 2 * (s2 + lab) + 24, items: items, note: m + top + lab + 2 * (s2 + lab) + 10, ref: s2 };
      }

      function draw(ctx, w, h, col) {
        var lo = layout(w), front = lit === 'front';
        var boxLin = lin(G.mix(col.lamp, 'rgb(255, 255, 255)', 0.8));
        ctx.fillStyle = front ? col.pGreen : rgbL(boxLin);
        ctx.fillRect(0, 0, w, h);
        var tcol = front ? col.pWhite : col.onPaper;
        var list = [{ key: 'yours', g: gsm, paper: '--p-white', seed: 71 }].concat(REF.map(function (r, i) { return { key: r.key, g: r.g, paper: r.paper, seed: 13 + i * 17 }; }));
        list.forEach(function (it, i) {
          var box = lo.items[i], c = contrast(it.g), base;
          if (front) base = lin(G.color(fig, it.paper));
          else base = boxLin.map(function (v) { return v * G.interp([15, 45, 80, 300], [0.82, 0.58, 0.44, 0.12], it.g); });
          var amp = (front ? 0.06 : 0.16) * c;                 /* exaggerated for the screen, scaled by (80/gsm)^1/2 */
          var cols = Math.max(8, Math.round(N * box.w / lo.ref)), rows = Math.max(8, Math.round(N * box.h / lo.ref));
          var t = tile(it.key, it.seed, cols, rows, base, amp);
          if (front) {
            ctx.save();
            ctx.shadowColor = 'rgba(11, 10, 9, 0.4)'; ctx.shadowBlur = 4; ctx.shadowOffsetX = 1.4; ctx.shadowOffsetY = 1.9;
            ctx.fillStyle = col.pWhite; ctx.fillRect(box.x, box.y, box.w, box.h);
            ctx.restore();
            ctx.strokeStyle = col.crevice; ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.moveTo(box.x + box.w + 0.6, box.y + 1); ctx.lineTo(box.x + box.w + 0.6, box.y + box.h + 0.6); ctx.lineTo(box.x + 1, box.y + box.h + 0.6); ctx.stroke();
          }
          ctx.save();
          ctx.imageSmoothingEnabled = true;
          if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(t, 0, 0, cols, rows, box.x, box.y, box.w, box.h);
          ctx.restore();
          if (it.key === 'yours') {
            ctx.strokeStyle = col.accent; ctx.lineWidth = 2.5;
            ctx.strokeRect(box.x - 4, box.y - 4, box.w + 8, box.h + 8);
          }
          var name = L[it.key] + ', ' + G.fmt(it.g, 0) + ' ' + L.gsm;
          label(ctx, name, box.x, box.y + box.h + 15, tcol, { weight: it.key === 'yours' ? 700 : 600 });
          label(ctx, L.x + G.fmt(c, c >= 1.995 ? 1 : 2), box.x, box.y + box.h + 31, tcol);
        });
        label(ctx, L.exag, 14, lo.note + 6, tcol, { cw: w });
      }

      stage = G.stage(fig.querySelector('.fig-art'), { height: function (w) { return layout(w).h; }, min: 220, max: 640 }, draw);
      G.radio('light-formation-lit', function (v) { lit = v; stage.redraw(); });
      G.bind('light-formation-gsm', function (v) { return G.fmt(v, 0) + ' g/m²'; }, function (v) {
        gsm = v;
        oC.textContent = G.fmt(contrast(v), 2);
        stage.redraw();
      });
    });
  });
})();
