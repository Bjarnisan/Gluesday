/* ch-gluesday.js: "In Gluesday" chapter (builder B6).
   Numbers: mechresearch measure-edges decomp.txt "total" rows (band RMS), PAPER_MECHANICS §1.4 and §12 (periods, gate),
   contactdesign §6 and contract §3 (ladder, snap, beyond-human scale), contract §10 (pressure, drape), print-adjust
   design §3b / contract §5b (the Materials channel). */
(function () {
  'use strict';
  if (!window.G) return;

  G.chapter('gluesday', function (section, G) {

    /* ---------- the skill ladder (app/src/model/skill.ts; shared helpers in site.js) ---------- */
    var ladderToResearch = G.ladderToResearch, nearestStop = G.nearestSkill, skillLabel = G.skillLabel, beyondHumanScale = G.beyondHumanScale;
    function q100(x) { return Math.round(x * 100); }
    function round2(x) { return Math.round(x * 100) / 100; }
    /* the master soft-snaps to a named stop when let go within 0.02 (contactdesign S4) */
    function snapToStop(v) { var s = nearestStop(v); return Math.abs(q100(v) - q100(s.v)) <= 2 ? s.v : round2(v); }
    function signed(v, d) { var r = Number(v.toFixed(d)); return (r > 0 ? '+' : r < 0 ? '−' : '') + G.fmt(Math.abs(r), d); }

    /* ================================================================ 1. where the wobble sits */
    G.figure('gluesday-bands', function (fig, L) {
      /* decomp.txt "total" rows: RMS in mm for wavelengths 0.17-1 / 1-10 / 10-100 mm, Gluesday skill 0 / 0.5 / 1. */
      var DATA = {
        torn: { '0': [0.046, 0.329, 1.517], '0.5': [0.031, 0.151, 0.825], '1': [0.028, 0.073, 0.328] },
        scissors: { '0': [0.042, 0.180, 1.587], '0.5': [0.012, 0.069, 0.440], '1': [0.001, 0.015, 0.032] },
        knife: { '0': [0.013, 0.059, 0.206], '0.5': [0.004, 0.021, 0.089], '1': [0.000, 0.001, 0.009] },
        burned: { '0': [0.064, 0.376, 1.629], '0.5': [0.037, 0.256, 0.713], '1': [0.021, 0.128, 0.251] }
      };
      var TOOLS = ['torn', 'scissors', 'knife', 'burned'], skill = '0';
      var BANDS = [{ i: 2, lab: 'gross', fill: 'var(--today)' }, { i: 1, lab: 'mid', fill: 'var(--hi)' }, { i: 0, lab: 'fine', fill: 'var(--next)' }];
      var LO = -3, HI = 0.5, TICKS = [0.001, 0.01, 0.1, 1], GH = 106;
      var shareOut = document.getElementById('gluesday-bands-share');
      function shares(rms) { var v = rms.map(function (r) { return r * r; }), t = v[0] + v[1] + v[2]; return v.map(function (x) { return t ? x / t : 0; }); }
      function pc(x) { x *= 100; return x < 0.05 ? '≈ 0 %' : x < 10 ? G.fmt(x, 1) + ' %' : G.fmt(x, 0) + ' %'; }
      function mm(v) { return v < 0.0005 ? '≈ 0 mm' : G.fmt(v, v < 0.01 ? 3 : v < 1 ? 3 : 2) + ' mm'; }
      function cols(w) { return w >= 640 ? 2 : 1; }

      /* Each tool gets three bars, one per wavelength band, on a log scale of RMS wobble, so the nearly empty fine
         band still shows as a bar; the text on each bar is its share of the variance. */
      function draw(svg, w, h) {
        var nc = cols(w), gap = 32, gw = (w - (nc - 1) * gap) / nc, labW = w >= 400 ? 84 : 76, rows = TOOLS.length / nc, lo = 100, hi = 0;
        TOOLS.forEach(function (tool, r) {
          var rms = DATA[tool][skill], s = shares(rms), gx = (r % nc) * (gw + gap), gy = Math.floor(r / nc) * GH;
          lo = Math.min(lo, Math.round(s[2] * 100)); hi = Math.max(hi, Math.round(s[2] * 100));
          var x0 = gx + labW, x1 = gx + gw - 4;
          var X = function (v) { return x0 + (Math.log10(Math.max(v, Math.pow(10, LO))) - LO) / (HI - LO) * (x1 - x0); };
          G.text(svg, gx, gy + 14, L[tool], 'lab-big', 'start');
          TICKS.forEach(function (t) { G.svg('line', { x1: X(t), x2: X(t), y1: gy + 22, y2: gy + 24 + 60, stroke: 'var(--grid)' }, svg); });
          BANDS.forEach(function (b, j) {
            var by = gy + 24 + j * 20, v = rms[b.i], xe = X(v), txt = mm(v) + ', ' + pc(s[b.i]);
            G.text(svg, x0 - 8, by + 12, L[b.lab], 'lab-soft', 'end');
            G.svg('rect', { x: x0, y: by + 2, width: Math.max(2, xe - x0), height: 14, fill: b.fill }, svg);
            var tw = txt.length * 6.4 + 10;
            if (xe + tw < x1 + 4) G.text(svg, xe + 6, by + 13, txt, 'lab-soft', 'start');
            else G.text(svg, xe - 6, by + 13, txt, '', 'end', { style: 'fill: var(--fig); font-weight: 600' });
          });
          G.svg('line', { x1: x0, x2: x0, y1: gy + 22, y2: gy + 24 + 60, stroke: 'var(--line)' }, svg);
          /* scale under the last group in each column */
          if (Math.floor(r / nc) === rows - 1) {
            TICKS.forEach(function (t) { G.text(svg, X(t), gy + 24 + 60 + 14, G.fmt(t, t < 0.01 ? 3 : t < 0.1 ? 2 : t < 1 ? 1 : 0), 'lab-soft', 'middle'); });
            G.text(svg, x1, gy + 24 + 60 + 30, L.axis, 'lab-soft', 'end');
          }
        });
        shareOut.textContent = lo + '-' + hi;
      }

      var stage = G.svgStage(fig.querySelector('.fig-art'), { height: function (w) { return (TOOLS.length / cols(w) - 1) * GH + 24 + 60 + 40; }, min: 220, max: 460 }, draw);
      G.radio('gluesday-bands-skill', function (v) { skill = v; stage.redraw(); });
    });

    /* ================================================================ 2. repeats you can spot */
    G.figure('gluesday-repeat', function (fig, L) {
      /* PAPER_MECHANICS §1.4: fibre placement repeats every 28.9 mm at export; the pinking table every 294 mm.
         Tooth size, tuft clumping and jitter are drawing choices. */
      var LEN = 600, FP = 28.9, PP = 294, mode = 'today', view = 300, cache = null;
      function build() {
        var prof = G.edgeProfile('torn', { len: LEN, dx: 0.1, seed: 7, paper: 'card' });
        var fibreMm = G.PAPERS.card.fibreMm;
        function fibres(len, seed) {
          var r = G.rng(seed), out = [], n = Math.round(len * 5);
          for (var i = 0; i < n; i++) {
            var s = r() * len, d = G.clamp(0.3 + 1.8 * G.fbm1(s / 5, seed + 3, 3, 0.5), 0, 1);
            var keep = r() < d * d * d, ln = fibreMm * r.range(0.5, 0.9), ang = r.range(-0.9, 0.9);
            if (keep) out.push({ s: s, len: ln, ang: ang, d: d });
          }
          return out;
        }
        var tile = fibres(FP, 11), today = [];
        for (var t = 0; t < LEN; t += FP) tile.forEach(function (f) { if (f.s + t < LEN) today.push({ s: f.s + t, len: f.len, ang: f.ang, d: f.d }); });
        /* pinking teeth: 59 teeth make 294 mm; three shallow teeth per table */
        function teeth(count, seed, period) {
          var r = G.rng(seed), out = [];
          for (var i = 0; i < count; i++) out.push({ d: (r() < 3 / 59 ? 0.55 : 1) * (1 + 0.08 * r.gauss()), o: 0.18 * r.gauss() });
          return out;
        }
        var NT = 59, pitch = PP / NT;
        return { prof: prof, today: today, planned: fibres(LEN, 11), pitch: pitch, tTable: teeth(NT, 31), tLong: teeth(Math.ceil(LEN / pitch) + 1, 37) };
      }
      function edgeAt(prof, s) { var i = Math.round(s / prof.dx); return { y: prof.y[G.clamp(i, 0, prof.n - 1)], lip: prof.lip[G.clamp(i, 0, prof.n - 1)] }; }

      function draw(ctx, w, h, col) {
        if (!cache) cache = build();
        var k = w / view, H1 = Math.round((h - 14) / 2), y1 = Math.round(H1 * 0.5), r2 = H1 + 14, y2 = r2 + Math.round(H1 * 0.38);
        ctx.fillStyle = col.pKraft; ctx.fillRect(0, 0, w, h);
        var step = Math.max(cache.prof.dx, 0.6 / k), s, e, i;
        /* --- row 1: torn top edge, paper below --- */
        ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, H1); ctx.clip();
        ctx.beginPath(); ctx.moveTo(0, H1);
        for (s = 0; s <= view + step; s += step) { e = edgeAt(cache.prof, s); ctx.lineTo(s * k, y1 - e.y * k); }
        ctx.lineTo(w, H1); ctx.closePath(); ctx.fillStyle = col.pRed; ctx.fill();
        /* the white lip of the tear */
        ctx.beginPath();
        for (s = 0; s <= view + step; s += step) { e = edgeAt(cache.prof, s); ctx.lineTo(s * k, y1 - e.y * k); }
        for (s = view + step; s >= 0; s -= step) { e = edgeAt(cache.prof, s); ctx.lineTo(s * k, y1 - e.y * k + Math.max(0.8, e.lip * k)); }
        ctx.closePath(); ctx.fillStyle = G.alpha(col.pWhite, 0.92); ctx.fill();
        /* fibres */
        ctx.strokeStyle = G.alpha(col.pWhite, 0.95); ctx.lineWidth = Math.max(1, 0.04 * k); ctx.lineCap = 'round';
        ctx.beginPath();
        (mode === 'today' ? cache.today : cache.planned).forEach(function (f) {
          if (f.s > view + 2) return;
          var ed = edgeAt(cache.prof, f.s), x = f.s * k, y = y1 - ed.y * k, ln = Math.max(2 + 6 * f.d, f.len * k);
          ctx.moveTo(x, y); ctx.lineTo(x + Math.sin(f.ang) * ln, y - Math.cos(f.ang) * ln);
        });
        ctx.stroke();
        ctx.restore();
        G.ctxText(ctx, L.torn, 10, H1 - 12, col.pWhite, 'left', 13, 650);
        /* --- row 2: pinked bottom edge, paper above --- */
        var tabs = mode === 'today' ? cache.tTable : cache.tLong, P = cache.pitch, D = 2.2;
        ctx.save(); ctx.beginPath(); ctx.rect(0, r2, w, H1); ctx.clip();
        ctx.beginPath(); ctx.moveTo(0, r2);
        for (i = 0; i * P <= view + P; i++) {
          var tt = tabs[i % tabs.length], xv = i * P * k, xp = (i + 0.5) * P + tt.o;
          ctx.lineTo(xv, y2); ctx.lineTo(xp * k, y2 + D * tt.d * k);
        }
        ctx.lineTo(w + 40, y2); ctx.lineTo(w + 40, r2); ctx.closePath(); ctx.fillStyle = col.pRed; ctx.fill();
        ctx.restore();
        G.ctxText(ctx, L.pinked, 10, h - 12, col.onPaper, 'left', 13, 650);
        /* --- repeat ticks and labels --- */
        ctx.fillStyle = col.onPaper;
        if (mode === 'today') {
          for (s = FP; s < view; s += FP) ctx.fillRect(Math.round(s * k) - 1, 4, 2, 12);
          G.ctxText(ctx, L.rep1, w - 10, 28, col.onPaper, 'right', 12, 650);
          var any = false;
          for (s = PP; s < view; s += PP) { ctx.fillRect(Math.round(s * k) - 1, h - 16, 2, 12); any = true; }
          if (any) G.ctxText(ctx, L.rep2, w - 10, h - 26, col.onPaper, 'right', 12, 650);
        } else {
          G.ctxText(ctx, L.norep, w - 10, 28, col.onPaper, 'right', 12, 650);
          G.ctxText(ctx, L.norep, w - 10, h - 12, col.onPaper, 'right', 12, 650);
        }
        /* scale bar */
        ctx.fillRect(10, 10, 10 * k, 2.5);
        G.ctxText(ctx, L.mm, 10 + Math.max(10 * k, 40) / 2, 26, col.onPaper, 'center', 12, 650);
      }

      var stage = G.stage(fig.querySelector('.fig-art'), { height: function () { return 250; }, min: 250, max: 250 }, draw);
      G.radio('gluesday-repeat-mode', function (v) { mode = v; stage.redraw(); });
      G.bind('gluesday-repeat-zoom', function (v) { return G.fmt(v, 0) + ' mm'; }, function (v) { view = v; stage.redraw(); });
    });

    /* ================================================================ 3. one master, seven trims */
    G.figure('gluesday-mixer', function (fig, L) {
      var CH = ['cut', 'glue', 'spread', 'press', 'place', 'tidy', 'mat'], NC = CH.length, trims = {}, master = 0.5, stage = null;
      /* Pressure and drape as in the shadow chapter: p = 1.5 (80/1.5)^r kPa, L = (51.71 h D / p)^(1/4), printer paper
         with a glue stick (D 0.22 mN.m x exp(-0.05 x 4.75)) over a 0.1 mm step. */
      var D = 0.22 * Math.exp(-0.05 * 4.75);
      /* Materials (print-adjust design, materialsPrint in its contract section 5b, office paper): mistakes scale with
         m = (1 - r) x beyondHumanScale, so none at God-like. Misregistration lerp(0.05, 0.3, m^2) mm: 0.05 is a well-set
         press of that class, 0.3 a toy press or bad feed (estimate). Paper thickness spread +-(3 + 12 m) % times
         beyondPhysicsScale is this page's estimate: no design gives a number yet. */
      function materials(s) {
        var bh = beyondHumanScale(s), m = (1 - ladderToResearch(s)) * bh;
        return { thick: (3 + 12 * m) * G.beyondPhysicsScale(s), misreg: (0.05 + 0.25 * m * m) * bh };
      }
      function eff(i) { return round2(G.clamp(master + (trims[CH[i]] || 0), 0, 1)); }
      function setText(id, s) { var el = document.getElementById(id); if (el) el.textContent = s; }
      function update() {
        for (var i = 0; i < NC; i++) setText('gluesday-mixer-n' + i, skillLabel(eff(i)));
        var sc = eff(0), band = G.scissorsBandMm(ladderToResearch(sc)) * beyondHumanScale(sc);
        setText('gluesday-mixer-band', G.fmt(band, band < 1 ? 2 : 1));
        var p = 1.5 * Math.pow(80 / 1.5, ladderToResearch(eff(3)));
        setText('gluesday-mixer-kpa', G.fmt(p, 1));
        setText('gluesday-mixer-drape', G.fmt(Math.pow(51.71 * 1e-4 * D * 1e-3 / (p * 1e3), 0.25) * 1e3, 2));
        var mt = materials(eff(6));
        setText('gluesday-mixer-thick', G.fmt(mt.thick, 1));
        setText('gluesday-mixer-misreg', mt.misreg < 0.005 ? '0' : G.fmt(mt.misreg, 2));
        if (stage) stage.redraw();
      }

      /* Column names sit centred under their columns, the last one kept inside the figure. A name that would touch
         the one before it in its row drops to the next row (estimated widths, 13 px semibold), so narrow screens
         stagger them over two or three rows. */
      var NAME_GAP = 8;
      function layout(w) {
        var nameW = Math.min(176, Math.round(w * 0.42)), colW = (w - nameW - 6) / NC, labs = [], ends = [];
        for (var i = 0; i < NC; i++) {
          var str = L['c' + i], tw = str.length * 7.2, cx = nameW + colW * (i + 0.5), x0 = cx - tw / 2, x1 = cx + tw / 2;
          if (x1 > w - 2) { x1 = w - 2; x0 = x1 - tw; }
          var row = 0;
          while (ends[row] != null && x0 < ends[row] + NAME_GAP) row++;
          ends[row] = x1;
          labs.push({ str: str, x: (x0 + x1) / 2, row: row });
        }
        return { nameW: nameW, colW: colW, labs: labs, rows: ends.length };
      }
      /* the plot keeps its height; each extra row of names adds 16 px below it */
      function figH(w) { return 340 + 16 * layout(w).rows; }

      function draw(svg, w, h) {
        var lay = layout(w), nameW = lay.nameW, colW = lay.colW, rows = lay.rows;
        var top = 14, bot = h - 12 - 16 * rows;
        var Y = function (v) { return bot - v * (bot - top); };
        var ms = nearestStop(master);
        G.SKILLS.forEach(function (s) {
          G.svg('line', { x1: nameW, x2: w - 2, y1: Y(s.v), y2: Y(s.v), stroke: 'var(--grid)' }, svg);
          var cur = s === ms && Math.abs(q100(master) - q100(s.v)) < 2;
          G.text(svg, nameW - 8, Y(s.v) + 4, s.name, cur ? '' : 'lab-soft', 'end', cur ? { style: 'font-weight: 700' } : null);
        });
        for (var i = 0; i < NC; i++) {
          var cx = nameW + colW * (i + 0.5), v = eff(i), lb = lay.labs[i];
          G.svg('line', { x1: cx, x2: cx, y1: Y(0), y2: Y(1), stroke: 'var(--track)', 'stroke-width': 5, 'stroke-linecap': 'round' }, svg);
          if (Math.abs(v - master) > 0.004) G.svg('line', { x1: cx, x2: cx, y1: Y(master), y2: Y(v), stroke: 'var(--ink-soft)', 'stroke-width': 2.5 }, svg);
          G.svg('circle', { cx: cx, cy: Y(v), r: 7, fill: 'var(--accent)', stroke: 'var(--fig)', 'stroke-width': 1.5 }, svg);
          G.text(svg, lb.x, bot + (rows > 1 ? 22 : 14) + 16 * lb.row, lb.str, 'lab-big', 'middle');
        }
        G.svg('line', { x1: nameW, x2: w - 2, y1: Y(master), y2: Y(master), stroke: 'var(--accent)', 'stroke-width': 1.5, 'stroke-dasharray': '6 4' }, svg);
        /* the master's label goes in a column gap whose neighbours do not cross it: above the line if both neighbours
           sit on or below it, else below the line if both sit on or above it */
        var spot = null;
        for (var pass = 0; pass < 2 && !spot; pass++) {
          for (var j = 1; j < NC && !spot; j++) {
            var a = eff(j - 1) - master, b = eff(j) - master;
            if (pass === 0 && a <= 0.005 && b <= 0.005 && master < 0.97) spot = [nameW + colW * j, Y(master) - 10];
            if (pass === 1 && a >= -0.005 && b >= -0.005 && master > 0.03) spot = [nameW + colW * j, Y(master) + 21];
          }
        }
        if (!spot) spot = [w - 30, Y(master) - 10];
        G.text(svg, spot[0], spot[1], L.master, '', 'middle', { style: 'fill: var(--accent)' });
      }

      stage = G.svgStage(fig.querySelector('.fig-art'), { height: figH, min: 340, max: 404 }, draw);
      G.bind('gluesday-mixer-master', function (v) { return G.fmt(v, 2) + ', ' + skillLabel(v); }, function (v) { master = v; update(); });
      CH.forEach(function (c) {
        G.bind('gluesday-mixer-' + c, function (v) { return signed(v, 2); }, function (v) { trims[c] = v; update(); });
      });
      /* soft snap when the master is let go after a pointer drag; never on key presses, so arrow keys step freely */
      var mEl = document.getElementById('gluesday-mixer-master'), byPointer = false;
      mEl.addEventListener('pointerdown', function () { byPointer = true; });
      mEl.addEventListener('keydown', function () { byPointer = false; });
      mEl.addEventListener('change', function () {
        if (!byPointer) return;
        byPointer = false;
        var v = parseFloat(mEl.value), s = snapToStop(v);
        if (Math.abs(s - v) > 1e-9) { mEl.value = s; mEl.dispatchEvent(new Event('input')); }
      });
      G.button('gluesday-mixer-reset', function () {
        CH.forEach(function (c) { var el = document.getElementById('gluesday-mixer-' + c); el.value = 0; el.dispatchEvent(new Event('input')); });
      });
      update();
    });
  });
})();
