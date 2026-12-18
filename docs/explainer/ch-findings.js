/* ch-findings.js: a small drawing on each of the ten finding slips, each showing its finding at a glance.
   Same light as every other drawing (lamp up and to the left). Numbers come from the chapters they link to. */
(function () {
  'use strict';
  if (!window.G) return;

  G.chapter('findings', function (section, G) {
    function thumb(id, draw) {
      var el = document.getElementById(id);
      if (!el) return;
      try {
        G.stage(el, { height: function () { return el.clientHeight || 70; }, min: 40, max: 90 }, function (ctx, w, h, col) {
          draw(ctx, w, h, col, G.color(el, '--slip-ink'));
        });
      } catch (e) { console.error(e); }
    }
    function rect(x, y, w, h) { return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]; }
    function flat(ctx, pts, fill, alpha, blur, off) {
      var t = ctx.getTransform ? ctx.getTransform() : null, sc = t ? Math.hypot(t.a, t.b) || 1 : 1;
      ctx.save();
      ctx.shadowColor = 'rgba(11, 10, 9, ' + alpha + ')'; ctx.shadowBlur = blur * sc;
      ctx.shadowOffsetX = off * G.LIGHT.dx * sc; ctx.shadowOffsetY = off * G.LIGHT.dy * sc;
      ctx.fillStyle = fill; G.ctxPath(ctx, pts, true); ctx.fill();
      ctx.restore();
    }
    function lin(c) { return G.rgb(c).map(G.toLin); }
    function enc(l) { return 'rgb(' + l.map(G.encSrgb).join(', ') + ')'; }

    /* 1 crevice: a white piece on white card, its shadow-side edge falling almost to black (2-12 %) */
    thumb('thumb-crevice', function (ctx, w, h, col) {
      flat(ctx, rect(2, 2, w - 6, h - 6), col.pWhite, 0.35, 3, 1.5);
      var px = w * 0.18, py = h * 0.2, pw = w * 0.5, ph = h * 0.5;
      /* recovery on the card: 50 % by about the step height, drawn as a short gradient */
      var g1 = ctx.createLinearGradient(px + pw, 0, px + pw + 12, 0);
      g1.addColorStop(0, 'rgba(11, 10, 9, 0.9)'); g1.addColorStop(0.25, 'rgba(11, 10, 9, 0.45)'); g1.addColorStop(1, 'rgba(11, 10, 9, 0)');
      ctx.fillStyle = g1; ctx.fillRect(px + pw, py + 2, 12, ph);
      var g2 = ctx.createLinearGradient(0, py + ph, 0, py + ph + 12);
      g2.addColorStop(0, 'rgba(11, 10, 9, 0.9)'); g2.addColorStop(0.25, 'rgba(11, 10, 9, 0.45)'); g2.addColorStop(1, 'rgba(11, 10, 9, 0)');
      ctx.fillStyle = g2; ctx.fillRect(px + 2, py + ph, pw, 12);
      ctx.fillStyle = col.pWhite; ctx.fillRect(px, py, pw, ph);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(px + 0.5, py + ph); ctx.lineTo(px + 0.5, py + 0.5); ctx.lineTo(px + pw, py + 0.5); ctx.stroke();
    });

    /* 2 grain: newspaper torn at 45° to the grain runs in teeth 32° off course */
    thumb('thumb-grain', function (ctx, w, h, col) {
      var dev = G.rad(32), aim = G.rad(14), tooth = 22, x = 0, y = h * 0.62, top = [[0, y]];
      while (x < w + tooth) {
        var fx = x + tooth * Math.cos(aim - dev) * 1.15, fy = y - tooth * Math.sin(aim - dev) * 1.15;
        top.push([fx, fy]);
        var back = (fx - x) * Math.tan(aim) - (y - fy);
        x = fx; y = fy - back; top.push([x, y]);
      }
      var lower = top.concat([[w + 30, h + 2], [-2, h + 2]]), upper = top.map(function (p) { return [p[0] + 3, p[1] - 4]; }).concat([[w + 30, -2], [-2, -2]]);
      flat(ctx, lower, col.pNews, 0.45, 1.5, 1);
      flat(ctx, upper, col.pNews, 0.4, 3, 2.5);
      ctx.save(); G.ctxPath(ctx, upper, true); ctx.clip();
      ctx.strokeStyle = G.mix(col.pNews, col.pCore, 0.8); ctx.lineWidth = 2;
      G.ctxPath(ctx, top.map(function (p) { return [p[0] + 3, p[1] - 4]; })); ctx.stroke(); ctx.restore();
      ctx.save(); G.ctxPath(ctx, lower, true); ctx.clip(); G.drawGrain(ctx, 0, 0, w, h, 0, G.alpha(col.onPaper, 0.12), 6, 3); ctx.restore();
    });

    /* 3 torn: three bands fixed in mm, seen up close */
    thumb('thumb-torn', function (ctx, w, h, col) {
      var pxmm = 9, ol = G.outline(rect(-10, h * 0.42, w + 20, h), { pxPerMm: pxmm, seed: 31, sides: ['torn', 'straight', 'straight', 'straight'], paper: 'printer', fibreDensity: 2.5, tornRms: 0.35, pzRms: 0.16 });
      G.drawPiece(ctx, ol, { fill: col.pWhite, pxPerMm: pxmm, lift: 0.1, penumbraPx: 2, shadowAlpha: 0.45 });
    });

    /* 4 source size: a point light's razor shadow against a lamp's soft one */
    thumb('thumb-source', function (ctx, w, h, col) {
      flat(ctx, rect(2, 2, w - 6, h - 6), col.pWhite, 0.35, 3, 1.5);
      var s = Math.min(h * 0.46, w * 0.2), y0 = h * 0.24;
      [[w * 0.2, 0], [w * 0.62, 7]].forEach(function (c, i) {
        flat(ctx, rect(c[0], y0, s, s), col.pRed, i ? 0.5 : 0.6, c[1], 7);
        ctx.fillStyle = col.pRed; ctx.fillRect(c[0], y0, s, s);
      });
    });

    /* 5 falloff: a candle 0.7 m away lights a card 49-78 % unevenly */
    thumb('thumb-falloff', function (ctx, w, h, col) {
      var x0 = w * 0.16, cw = w * 0.78, ch = h - 8;
      flat(ctx, rect(x0, 2, cw, ch), col.pWhite, 0.35, 3, 1.5);
      var g = ctx.createRadialGradient(x0 - 10, -6, 4, x0 - 10, -6, Math.hypot(cw, ch) * 1.05);
      g.addColorStop(0, 'rgba(11, 10, 9, 0)'); g.addColorStop(1, 'rgba(11, 10, 9, 0.42)');
      ctx.fillStyle = g; ctx.fillRect(x0, 2, cw, ch);
      ctx.fillStyle = col.lamp; ctx.beginPath(); ctx.ellipse(x0 * 0.45, h * 0.28, 3, 6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = col.pWhite; ctx.fillRect(x0 * 0.45 - 2.5, h * 0.28 + 6, 5, h * 0.45);
    });

    /* 6 wet paper: white keeps 0.89, mid grey 0.61, dark 0.40 of its dry brightness */
    thumb('thumb-wet', function (ctx, w, h, col) {
      var rows = [[0.9, 0.89], [0.5, 0.61], [0.2, 0.40]], sw = (w - 16) / 3;
      rows.forEach(function (r, i) {
        var x = 2 + i * (sw + 5), dry = 'rgb(' + G.encSrgb(r[0]) + ', ' + G.encSrgb(r[0] * 0.98) + ', ' + G.encSrgb(r[0] * 0.94) + ')';
        var wet = 'rgb(' + G.encSrgb(r[0] * r[1]) + ', ' + G.encSrgb(r[0] * 0.98 * r[1]) + ', ' + G.encSrgb(r[0] * 0.94 * r[1]) + ')';
        flat(ctx, rect(x, 3, sw, h - 9), dry, 0.4, 3, 1.5);
        ctx.fillStyle = wet; ctx.beginPath(); ctx.ellipse(x + sw * 0.5, h * 0.47, sw * 0.3, (h - 9) * 0.28, -0.3, 0, Math.PI * 2); ctx.fill();
      });
    });

    /* 7 print: coated black reflects 2.4 % of the paper, newsprint black 14-15 % on a warm grey paper (#dad4cb) */
    thumb('thumb-print', function (ctx, w, h, col) {
      var sw = (w - 12) / 2, pc = lin('rgb(251, 250, 246)'), pn = lin('#dad4cb');
      [[pc, [0.024, 0.024, 0.024], 'rgb(251, 250, 246)'], [pn, [0.150, 0.140, 0.132], '#dad4cb']].forEach(function (s, i) {
        var x = 2 + i * (sw + 6);
        flat(ctx, rect(x, 3, sw, h - 9), s[2], 0.4, 3, 1.5);
        ctx.fillStyle = enc(s[0].map(function (v, k) { return v * s[1][k]; }));
        ctx.fillRect(x + sw * 0.22, h * 0.2, sw * 0.56, h * 0.5);
      });
    });

    /* 8 glints: the lamp mirrors off the desk plane well beside the card (291 mm from its centre) */
    thumb('thumb-glint', function (ctx, w, h, col, ink) {
      var desk = h - 12, cx = w * 0.62, cam = [cx, 6], mirror = [w * 0.24, desk];
      ctx.strokeStyle = G.alpha(ink, 0.6); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, desk + 0.5); ctx.lineTo(w, desk + 0.5); ctx.stroke();
      ctx.fillStyle = col.pWhite; ctx.fillRect(cx - w * 0.16, desk - 3, w * 0.32, 3);
      ctx.fillStyle = ink; ctx.fillRect(cam[0] - 6, cam[1] - 3, 12, 7);
      var lamp = [mirror[0] - (cam[0] - mirror[0]) * 0.55, 6 + (desk - 6) * 0.05];
      ctx.fillStyle = col.lamp; ctx.beginPath(); ctx.arc(Math.max(6, lamp[0]), lamp[1] + 2, 5, 0, Math.PI * 2); ctx.fill();
      G.ctxArrow(ctx, Math.max(6, lamp[0]) + 3, lamp[1] + 6, mirror[0], mirror[1] - 1, ink, 1.3);
      G.ctxArrow(ctx, mirror[0], mirror[1] - 1, cam[0] - 7, cam[1] + 5, G.alpha(ink, 0.7), 1.3);
      ctx.fillStyle = col.hi; ctx.beginPath(); ctx.arc(mirror[0], mirror[1] - 1, 2.6, 0, Math.PI * 2); ctx.fill();
    });

    /* 9 peeling: a strip lifted from one end narrows into a tongue and leaves a V notch */
    thumb('thumb-peel', function (ctx, w, h, col) {
      flat(ctx, rect(2, 2, w - 6, h - 6), col.pWhite, 0.35, 3, 1.5);
      var y0 = h * 0.52, sh = h * 0.3, L = w * 0.42, x0 = w * 0.08;
      var strip = [[x0 + L, y0 + sh / 2], [x0 + 2, y0 + sh], [w - 8, y0 + sh], [w - 8, y0], [x0 + 2, y0]];
      flat(ctx, strip, col.pRed, 0.5, 1.5, 1);
      ctx.fillStyle = G.alpha(col.pGlue, 0.9);
      ctx.beginPath(); ctx.moveTo(x0 + 2, y0); ctx.lineTo(x0 + L, y0 + sh / 2); ctx.lineTo(x0 + 2, y0 + sh); ctx.closePath(); ctx.fill();
      var tongue = [[x0 - 2, y0 - h * 0.42], [x0 + L, y0 - h * 0.42 + sh / 2], [x0 - 2, y0 - h * 0.42 + sh]];
      flat(ctx, tongue, col.pRed, 0.4, 4, 5);
    });

    /* 10 crumples: crossing straight creases cut the sheet into facets of very different sizes, many of them triangles */
    thumb('thumb-crumple', function (ctx, w, h, col) {
      var x0 = 4, y0 = 3, cw = w - 10, ch = h - 8, r = G.rng(17), lines = [];
      flat(ctx, rect(x0, y0, cw, ch), col.pWhite, 0.4, 3, 1.5);
      for (var i = 0; i < 8; i++) { var a = r.range(0, Math.PI), px = x0 + r() * cw, py = y0 + r() * ch; lines.push([px, py, Math.cos(a), Math.sin(a)]); }
      var t = ctx.getTransform ? ctx.getTransform() : null, sc = t ? t.a : 1;
      var W = Math.max(1, Math.round(cw * sc)), H = Math.max(1, Math.round(ch * sc)), img = ctx.createImageData(W, H), d = img.data, base = G.rgb(col.pWhite);
      for (var yy = 0; yy < H; yy++) for (var xx = 0; xx < W; xx++) {
        var X = x0 + xx / sc, Y = y0 + yy / sc, code = 0;
        for (var j = 0; j < lines.length; j++) { var L = lines[j]; if ((X - L[0]) * L[3] - (Y - L[1]) * L[2] > 0) code |= 1 << j; }
        var shade = 0.8 + 0.2 * ((G.hash(code, 'f') % 1000) / 1000), k2 = (yy * W + xx) * 4;
        d[k2] = base[0] * shade; d[k2 + 1] = base[1] * shade; d[k2 + 2] = base[2] * shade; d[k2 + 3] = 255;
      }
      var tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H; tmp.getContext('2d').putImageData(img, 0, 0);
      ctx.drawImage(tmp, x0, y0, cw, ch);
    });
  });
})();
