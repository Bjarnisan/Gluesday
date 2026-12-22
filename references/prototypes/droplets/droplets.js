// Droplet / glue light prototype. Everything drawn here is RENDERED (not a photo). See index.html for the URL parameters
// and docs/DROPLETS.md for the physics and the sources.
(() => {
  const Q = new URLSearchParams(location.search);
  const num = (k, d) => (Q.get(k) === null ? d : parseFloat(Q.get(k)));
  const PX = num('px', 20); // pixels per mm
  const TW = num('tw', 26), TH = num('th', 20); // tile size in mm
  const BG = Q.get('bg') || 'brown';
  const MODE = Q.get('mode') || 'new';
  const SUBJECT = Q.get('subject') || 'all';
  const GRID = num('grid', 0);
  const COARSE = num('coarse', 0);
  const AZ = (num('az', 125) * Math.PI) / 180, EL = (num('el', 50) * Math.PI) / 180;
  const SOFT = num('soft', 0.5);
  const LAMP_R = 0.06 + 0.24 * SOFT; // angular radius of the lamp (rad)
  const L = [Math.cos(AZ) * Math.cos(EL), -Math.sin(AZ) * Math.cos(EL), Math.sin(EL)];
  const AMB = num('amb', 0.3);

  // ---------------------------------------------------------------- noise
  const hash = (x, y, s) => {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const vnoise = (x, y, s) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  const fbm = (x, y, s, oct = 4) => {
    let v = 0, a = 0.5, n = 0;
    for (let i = 0; i < oct; i++) {
      v += a * vnoise(x, y, s + i * 17);
      n += a;
      x *= 2.03;
      y *= 2.03;
      a *= 0.5;
    }
    return v / n;
  };
  const ss = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const toLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

  // ---------------------------------------------------------------- paper (linear albedo; flat light = 1)
  const PAPERS = {
    brown: { rgb: [181, 137, 92], mottle: 0.1, fibre: -0.14, grid: 0.7 },
    white: { rgb: [239, 237, 230], mottle: 0.025, fibre: -0.03, grid: 0.72 },
    blue: { rgb: [27, 43, 92], mottle: 0.07, fibre: 0.25, grid: 1.7 },
  };
  function paperTexture(W, H, bg) {
    const P = PAPERS[bg];
    const base = P.rgb.map((v) => toLin(v / 255));
    const out = new Float32Array(W * H * 4);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const mx = x / PX, my = y / PX;
        let k = 1 + P.mottle * 2 * (fbm(mx * 0.7, my * 0.7, 3) - 0.5) + P.mottle * (fbm(mx * 5, my * 5, 9, 3) - 0.5);
        // fibres: thin streaks in two loose directions
        const f1 = vnoise(mx * 9 + my * 1.3, my * 1.1 - mx * 0.2, 21), f2 = vnoise(my * 8 - mx * 1.1, mx * 1.2 + my * 0.3, 33);
        k *= 1 + P.fibre * (ss(0.78, 0.95, f1) + ss(0.8, 0.96, f2));
        k *= 1 + 0.012 * (hash(x, y, 5) - 0.5); // grain
        if (GRID) {
          const gx = Math.abs(((mx + 1.25) % 2.5) - 1.25), gy = Math.abs(((my + 1.25) % 2.5) - 1.25);
          const line = 1 - ss(0.05, 0.11, Math.min(gx, gy));
          k *= 1 + (P.grid - 1) * line;
        }
        const i = (y * W + x) * 4;
        out[i] = base[0] * k;
        out[i + 1] = base[1] * k;
        out[i + 2] = base[2] * k;
        out[i + 3] = 1;
      }
    return out;
  }

  // ---------------------------------------------------------------- height fields
  // A sessile drop with contact angle th on a footprint of half-width a is a circular arc of height a*tan(th/2) while it
  // is small. Gravity caps the height at about 2*lc*sin(th/2) (lc = capillary length): above that the top goes flat and
  // only the edge keeps the arc (a puddle). arc() is that profile as a function of the distance D from the outline.
  function arc(D, a, th, hcap) {
    const tq = Math.tan(th / 2);
    let h0 = a * tq, ae = a;
    if (h0 > hcap) {
      h0 = hcap;
      ae = hcap / tq;
    }
    const d = Math.min(Math.max(D, 0), ae);
    const R = (ae * ae + h0 * h0) / (2 * h0);
    return Math.sqrt(Math.max(R * R - (ae - d) * (ae - d), 0)) - (R - h0);
  }
  const smax = (a, b, k) => {
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.max(a, b) + h * h * k * 0.25;
  };
  /** prims: blobs {x,y,r,th,hcap,wob,seed} and beads {pts:[{x,y,r}],th,hcap,wob,seed}. Returns H (mm) and D (mm, + inside). */
  function buildField(prims, opt = {}) {
    const W = Math.round(TW * PX), Hh = Math.round(TH * PX);
    const H = new Float32Array(W * Hh), D = new Float32Array(W * Hh).fill(-99);
    for (let y = 0; y < Hh; y++)
      for (let x = 0; x < W; x++) {
        const mx = (x + 0.5) / PX, my = (y + 0.5) / PX;
        let h = 0, dd = -99;
        for (const p of prims) {
          let d, a;
          if (p.pts) {
            d = -99;
            a = 1;
            for (let i = 0; i < p.pts.length - 1; i++) {
              const A = p.pts[i], B = p.pts[i + 1];
              const bx = B.x - A.x, by = B.y - A.y;
              const t = Math.min(1, Math.max(0, ((mx - A.x) * bx + (my - A.y) * by) / (bx * bx + by * by)));
              const r = A.r + (B.r - A.r) * t;
              const di = r - Math.hypot(mx - A.x - bx * t, my - A.y - by * t);
              if (di > d) {
                d = di;
                a = r;
              }
            }
          } else {
            const ang = Math.atan2(my - p.y, mx - p.x);
            const sd = p.seed || 1;
            const wv = Math.sin(2 * ang + sd) * 0.5 + Math.sin(3 * ang + sd * 2.3) * 0.33 + Math.sin(5 * ang + sd * 4.1) * 0.2 + Math.sin(7 * ang + sd * 1.7) * 0.12;
            const rr = p.r * (1 + (p.wob || 0) * wv) * (1 + (p.ecc || 0) * Math.cos(2 * (ang - (p.ea || 0))));
            // the same profile along every radius, so the top is smooth
            d = (rr - Math.hypot(mx - p.x, my - p.y)) * (p.r / rr);
            a = p.r;
          }
          // a contact line pinned on fibres is slightly ragged
          if (p.rag) d += p.rag * (fbm(mx * 3.1, my * 3.1, 77 + (p.seed || 0), 3) - 0.5) * Math.exp(-Math.max(d, 0) / 0.35);
          const z = d > 0 ? arc(d, a, p.th, p.hcap ?? 99) * (p.hk ?? 1) : 0;
          h = smax(h, z, opt.fillet ?? 0.25);
          dd = Math.max(dd, d);
        }
        if (h < 1e-4 || dd <= 0) h = 0;
        H[y * W + x] = h;
        D[y * W + x] = dd;
      }
    // surface tension leaves no creases: a small blur of the thickness (0.12 mm), then cut at the outline
    const r = Math.max(1, Math.round((opt.blur ?? 0.12) * PX)), T = new Float32Array(W * Hh);
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) { let s = 0, c = 0; for (let k = -r; k <= r; k++) { const X = x + k; if (X >= 0 && X < W) { s += H[y * W + X]; c++; } } T[y * W + x] = s / c; }
      for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) { let s = 0, c = 0; for (let k = -r; k <= r; k++) { const Y = y + k; if (Y >= 0 && Y < Hh) { s += T[Y * W + x]; c++; } } H[y * W + x] = s / c; }
    }
    for (let i = 0; i < H.length; i++) H[i] *= ss(0, 0.06, D[i]);
    return { W, Hh, H, D };
  }
  /** The app's glue map quality: 0.25 mm cells, 8 bit, bilinear. H range hmm, D range +-1 mm. */
  function coarsen(f, hmm) {
    const c = Math.max(1, Math.round(0.25 * PX));
    const cw = Math.ceil(f.W / c), ch = Math.ceil(f.Hh / c);
    const q = (arr, enc, dec) => {
      const lo = new Float32Array(cw * ch);
      for (let y = 0; y < ch; y++)
        for (let x = 0; x < cw; x++) {
          let s = 0, n = 0;
          for (let j = 0; j < c; j++)
            for (let i = 0; i < c; i++) {
              const X = x * c + i, Y = y * c + j;
              if (X < f.W && Y < f.Hh) {
                s += arr[Y * f.W + X];
                n++;
              }
            }
          lo[y * cw + x] = dec(Math.round(Math.min(1, Math.max(0, enc(s / n))) * 255) / 255);
        }
      const out = new Float32Array(f.W * f.Hh);
      for (let y = 0; y < f.Hh; y++)
        for (let x = 0; x < f.W; x++) {
          const fx = Math.min(cw - 1.001, Math.max(0, (x + 0.5) / c - 0.5)), fy = Math.min(ch - 1.001, Math.max(0, (y + 0.5) / c - 0.5));
          const x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
          out[y * f.W + x] = lo[y0 * cw + x0] * (1 - ax) * (1 - ay) + lo[y0 * cw + x0 + 1] * ax * (1 - ay) + lo[(y0 + 1) * cw + x0] * (1 - ax) * ay + lo[(y0 + 1) * cw + x0 + 1] * ax * ay;
        }
      return out;
    };
    return { ...f, H: q(f.H, (v) => v / hmm, (v) => v * hmm), D: q(f.D, (v) => v / 2 + 0.5, (v) => (v - 0.5) * 2) };
  }

  // ---------------------------------------------------------------- subjects
  const deg = Math.PI / 180;
  const cx = TW / 2, cy = TH / 2;
  function beadPts(seed, r0, swell, tail) {
    const pts = [];
    const n = 160;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = 4 + t * (TW - 8.5), y = cy + 3.4 * Math.sin(t * 5.2 + 0.4) * (0.5 + 0.5 * t);
      // trigger pulls: the bead is fat where the gun fed, thin between pulls; a dab at the start, a pulled tail at the end
      let r = r0 * (1 + swell * (Math.sin(t * 9.1 + seed) * 0.6 + Math.sin(t * 17.3 + seed * 2.1) * 0.3 + Math.sin(t * 31 + seed * 0.7) * 0.1));
      r *= 1 + 0.4 * Math.exp(-((t - 0.03) * (t - 0.03)) / 0.012);
      if (tail) r *= 1 - ss(0.9, 1.0, t) * 0.86;
      pts.push({ x, y, r });
    }
    return pts;
  }
  const SUBJECTS = {
    water: () => ({
      label: 'water drop, fresh (contact angle 75\u00b0, 6.4 mm)',
      prims: [
        { x: cx - 3.2, y: cy - 0.5, r: 3.2, th: 75 * deg, hcap: 2 * 2.7 * Math.sin((75 * deg) / 2), wob: 0.035, seed: 3, rag: 0.12 },
        { x: cx + 6.2, y: cy + 3.6, r: 1.35, th: 80 * deg, wob: 0.03, seed: 8, rag: 0.08 },
        { x: cx + 5.0, y: cy - 4.8, r: 0.75, th: 85 * deg, seed: 11 },
      ],
      mat: { ior: 1.333, sigA: [0, 0, 0], sigS: 0, scat: [1, 1, 1], rough: 0.02, contact: 0.4 },
      soak: { k: 0.5, width: 0.9, feather: 1.3, under: 1, tint: [1, 1, 1] },
      hmm: 2.4,
    }),
    oil: () => ({
      label: 'cooking oil drop, a few minutes old (contact angle 22\u00b0, soaking in)',
      prims: [
        { x: cx - 2, y: cy, r: 4.3, th: 22 * deg, wob: 0.06, seed: 5, rag: 0.25 },
        { x: cx + 7.4, y: cy - 3.8, r: 1.5, th: 24 * deg, wob: 0.05, seed: 6, rag: 0.15 },
      ],
      mat: { ior: 1.47, sigA: [0.004, 0.02, 0.11], sigS: 0, scat: [1, 1, 1], rough: 0.02, contact: 0.4 },
      soak: { k: 0.62, width: 3.2, feather: 2.6, under: 1, tint: [1, 0.97, 0.86] },
      hmm: 2.4,
    }),
    pvawet: () => ({
      label: 'white PVA glue, wet (blob with a pulled tail)',
      prims: [
        { x: cx - 4.5, y: cy + 0.5, r: 4.4, th: 62 * deg, hcap: 2.0, wob: 0.09, seed: 12, ecc: 0.12, ea: 0.4 },
        { x: cx - 5.2, y: cy - 0.2, r: 2.0, th: 50 * deg, hk: 1.9, seed: 4 },
        { pts: [{ x: cx - 1.5, y: cy + 1.2, r: 1.7 }, { x: cx + 2.2, y: cy + 2.3, r: 0.9 }, { x: cx + 5.6, y: cy + 2.8, r: 0.42 }, { x: cx + 8.6, y: cy + 3.6, r: 0.14 }], th: 65 * deg },
      ],
      mat: { ior: 1.4, sigA: [0, 0, 0], sigS: 45, scat: [0.9, 0.9, 0.885], rough: 0.035, contact: 1 },
      soak: { k: 0.3, width: 0.35, feather: 0.5, under: 0, tint: [1, 1, 1] },
      fillet: 0.6,
      hmm: 2.4,
    }),
    pvadry: () => ({
      label: 'the same PVA, dried clear (about 45 % of the wet volume)',
      prims: SUBJECTS.pvawet().prims,
      dry: true,
      mat: { ior: 1.47, sigA: [0.004, 0.008, 0.03], sigS: 0.08, scat: [0.93, 0.93, 0.9], rough: 0.09, contact: 1 },
      soak: { k: 0.12, width: 0.5, feather: 0.6, under: 1, tint: [1, 1, 1] },
      fillet: 0.6,
      hmm: 2.4,
    }),
    hot: () => ({
      label: 'clear hot glue bead (EVA), 3.4 mm wide',
      prims: [{ pts: beadPts(4, 1.7, 0.22, true), th: 78 * deg, hcap: 2.3, wob: 0 }],
      mat: { ior: 1.49, sigA: [0.01, 0.03, 0.1], sigS: 0.02, scat: [0.95, 0.93, 0.86], rough: 0.05, contact: 0.8 },
      soak: { k: 0, width: 0.1, feather: 0, under: 0, tint: [1, 1, 1] },
      fillet: 0.25,
      blur: 0.3,
      hmm: 2.4,
    }),
  };

  /** Dried PVA: the outline stays where the wet blob was (pinned). The film is thickest in a low rim just inside the
   *  outline (solids carried to the edge while it dried) and thin and slightly wavy in the middle. */
  function dryFilm(f) {
    let hm = 0;
    for (const v of f.H) hm = Math.max(hm, v);
    const H = new Float32Array(f.H.length);
    for (let y = 0; y < f.Hh; y++)
      for (let x = 0; x < f.W; x++) {
        const i = y * f.W + x, d = f.D[i];
        if (d <= 0) continue;
        const mx = x / PX, my = y / PX;
        const rim = 0.2 * Math.exp(-((d - 0.42) * (d - 0.42)) / 0.07) * ss(0, 0.2, d);
        const mid = (0.07 + 0.2 * Math.pow(f.H[i] / hm, 1.5)) * ss(0.0, 0.7, d);
        const wav = 0.035 * (fbm(mx * 1.3, my * 1.3, 41, 3) - 0.5) * ss(0.3, 1.2, d);
        H[i] = Math.max(0, Math.max(rim, mid) + wav) * ss(0, 0.16, d);
      }
    return { ...f, H };
  }

  /** How far the liquid has wicked into the paper round the outline (0..1), with a feathered edge along the fibres. */
  function soakMap(f, s) {
    const out = new Float32Array(f.W * f.Hh);
    if (!s.k) return out;
    for (let y = 0; y < f.Hh; y++)
      for (let x = 0; x < f.W; x++) {
        const i = y * f.W + x, mx = x / PX, my = y / PX;
        const fe = s.feather * ((fbm(mx * 0.9, my * 0.9, 61, 3) - 0.5) * 1.3 + (fbm(mx * 4 + my, my * 1.2, 63, 2) - 0.5) * 0.16 + (fbm(my * 4 - mx, mx * 1.2, 65, 2) - 0.5) * 0.14);
        const d = -f.D[i] + fe * 0.5;
        const edge = 0.1 + 0.12 * s.width;
        out[i] = f.D[i] > 0.05 ? s.under : 1 - ss(s.width - edge, s.width + edge, d);
        if (f.D[i] > 0.05 && !s.under) out[i] = 0;
      }
    return out;
  }

  /**
   * Reference for the key lamp: trace the light through the height field on the CPU and bin where it lands on the card.
   * Result: irradiance relative to the bare card. Used to check the one-pass formula (mode=ref / gainref).
   */
  function photonMap(f, ior) {
    const { W, Hh, H } = f;
    const E = new Float32Array(W * Hh);
    const SUB = 3;
    const hAt = (x, y) => {
      x = Math.min(W - 1.001, Math.max(0, x - 0.5));
      y = Math.min(Hh - 1.001, Math.max(0, y - 0.5));
      const x0 = x | 0, y0 = y | 0, ax = x - x0, ay = y - y0, i = y0 * W + x0;
      return H[i] * (1 - ax) * (1 - ay) + H[i + 1] * ax * (1 - ay) + H[i + W] * (1 - ax) * ay + H[i + W + 1] * ax * ay;
    };
    const eta = 1 / ior, f0 = ((ior - 1) / (ior + 1)) ** 2;
    // lamp disc: tangent frame of L
    const lx = [-L[1], L[0], 0], ll = Math.hypot(lx[0], lx[1]);
    lx[0] /= ll;
    lx[1] /= ll;
    const ly = [L[1] * lx[2] - L[2] * lx[1], L[2] * lx[0] - L[0] * lx[2], L[0] * lx[1] - L[1] * lx[0]];
    let seed = 1;
    const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
    const e = 1.0; // px
    for (let y = 0; y < Hh * SUB; y++)
      for (let x = 0; x < W * SUB; x++) {
        const qx = (x + rnd()) / SUB, qy = (y + rnd()) / SUB;
        // a direction inside the lamp disc
        const rr = Math.sqrt(rnd()) * Math.tan(LAMP_R), ra = rnd() * 6.2832;
        let Lx = L[0] + (lx[0] * Math.cos(ra) + ly[0] * Math.sin(ra)) * rr, Ly = L[1] + (lx[1] * Math.cos(ra) + ly[1] * Math.sin(ra)) * rr, Lz = L[2] + ly[2] * Math.sin(ra) * rr;
        const ln = Math.hypot(Lx, Ly, Lz);
        Lx /= ln;
        Ly /= ln;
        Lz /= ln;
        const h = hAt(qx, qy);
        const gx = ((hAt(qx + e, qy) - hAt(qx - e, qy)) / (2 * e)) * PX, gy = ((hAt(qx, qy + e) - hAt(qx, qy - e)) / (2 * e)) * PX;
        const nl = Math.hypot(gx, gy, 1);
        const Nx = -gx / nl, Ny = -gy / nl, Nz = 1 / nl;
        const ci = Lx * Nx + Ly * Ny + Lz * Nz;
        if (ci <= 0) continue;
        // is the way to the lamp blocked by other glue?
        let blocked = false;
        const lh = Math.hypot(Lx, Ly);
        if (lh > 1e-3) {
          const reach = (2.6 / (Lz / lh)) * PX;
          for (let s = 2; s < reach; s += 2) {
            if (hAt(qx + (Lx / lh) * s, qy + (Ly / lh) * s) > h + ((s / PX) * Lz) / lh + 0.01) {
              blocked = true;
              break;
            }
          }
        }
        if (blocked) continue;
        let px = qx, py = qy, wgt = ci / Nz / L[2];
        if (h > 0) {
          // refract(-L, N, eta)
          const k = 1 - eta * eta * (1 - ci * ci);
          const c2 = Math.sqrt(k);
          const tx = -eta * Lx + (eta * ci - c2) * Nx, ty = -eta * Ly + (eta * ci - c2) * Ny, tz = -eta * Lz + (eta * ci - c2) * Nz;
          px = qx + (tx / -tz) * h * PX;
          py = qy + (ty / -tz) * h * PX;
          const m = 1 - ci;
          wgt *= 1 - (f0 + (1 - f0) * m * m * m * m * m);
        }
        const bx = px - 0.5, by = py - 0.5;
        const x0 = Math.floor(bx), y0 = Math.floor(by);
        if (x0 < 0 || y0 < 0 || x0 >= W - 1 || y0 >= Hh - 1) continue;
        const ax = bx - x0, ay = by - y0, i = y0 * W + x0;
        E[i] += wgt * (1 - ax) * (1 - ay);
        E[i + 1] += wgt * ax * (1 - ay);
        E[i + W] += wgt * (1 - ax) * ay;
        E[i + W + 1] += wgt * ax * ay;
      }
    const n = SUB * SUB;
    // a small blur: light spreads sideways in the paper fibres (about 0.1 mm) and the bins are noisy
    const tmp = new Float32Array(W * Hh), r = Math.max(1, Math.round(0.08 * PX));
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 0; y < Hh; y++)
        for (let x = 0; x < W; x++) {
          let s = 0, c = 0;
          for (let k = -r; k <= r; k++) {
            const X = x + k;
            if (X >= 0 && X < W) {
              s += E[y * W + X];
              c++;
            }
          }
          tmp[y * W + x] = s / c;
        }
      for (let y = 0; y < Hh; y++)
        for (let x = 0; x < W; x++) {
          let s = 0, c = 0;
          for (let k = -r; k <= r; k++) {
            const Y = y + k;
            if (Y >= 0 && Y < Hh) {
              s += tmp[Y * W + x];
              c++;
            }
          }
          E[y * W + x] = s / c;
        }
    }
    for (let i = 0; i < E.length; i++) E[i] /= n;
    return E;
  }

  // ---------------------------------------------------------------- GL
  const names = SUBJECT === 'all' ? ['water', 'oil', 'pvawet', 'pvadry', 'hot'] : SUBJECT.split(',');
  const tileW = Math.round(TW * PX), tileH = Math.round(TH * PX), GAP = 6;
  const canvas = document.getElementById('c');
  canvas.width = names.length * tileW + (names.length - 1) * GAP;
  canvas.height = tileH;
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true });
  gl.getExtension('EXT_color_buffer_float');
  const linF = gl.getExtension('OES_texture_float_linear');

  const VS = `#version 300 es
  layout(location=0) in vec2 a; void main(){ gl_Position = vec4(a*2.0-1.0, 0.0, 1.0); }`;
  const FS = `#version 300 es
  precision highp float;
  uniform sampler2D u_map;    // R thickness mm, G distance to the outline mm (+ inside), B soak 0..1
  uniform sampler2D u_paper;  // linear albedo
  uniform sampler2D u_irr;    // photon-map irradiance (mode ref)
  uniform vec2 u_size, u_org; uniform float u_pxmm, u_tileH;
  uniform vec3 u_L; uniform float u_amb, u_lampR, u_soft;
  uniform int u_mode, u_coarse;
  uniform float u_ior, u_sigS, u_rough, u_contact, u_soakK, u_tanTh, u_hmax;
  uniform vec3 u_sigA, u_scat, u_soakTint;
  out vec4 o;
  float ss(float a, float b, float x){ return smoothstep(a,b,x); }
  vec4 M(vec2 p){ return texture(u_map, p * u_pxmm / u_size); }
  /** Thickness. With the app's coarse 8-bit map the edge is rebuilt from the distance and the contact angle: a ramp
      that leaves the card at the contact angle, capped by the stored thickness. */
  float dlH(vec2 p){
    vec4 m = M(p);
    if (u_coarse == 0) return m.r;
    float D = m.g; if (D <= 0.0) return 0.0;
    float Hs = max(m.r, 1e-3);
    return min(Hs, u_tanTh * D);
  }
  /** The card: albedo, darker and deeper where liquid has soaked in (less scattering between fibres and liquid than
      between fibres and air, so the light goes deeper and more of it is absorbed). */
  vec3 dlPaper(vec2 p){
    vec3 rho = texture(u_paper, p * u_pxmm / u_size).rgb;
    float w = M(p).b * u_soakK;
    vec3 wet = rho * (1.0 - w) / (1.0 - w * rho);
    return mix(rho, wet * u_soakTint, step(1e-4, w));
  }
  ${window.DROP_LIGHT}
  vec3 toSrgb(vec3 c){ c = max(c, 0.0); c = c / (1.0 + 0.12 * max(c - 0.8, 0.0)); return mix(c*12.92, 1.055*pow(c, vec3(1.0/2.4))-0.055, step(0.0031308, c)); }

  /** How much of the lamp other glue blocks, marching from a point at height h0 towards the lamp. */
  float castSh(vec2 p, float h0){
    float lxy = length(u_L.xy); vec2 d = u_L.xy / lxy; float tanE = u_L.z / lxy;
    float reach = clamp(u_hmax / tanE, 0.3, 5.0), occ = 0.0;
    for (int i = 1; i <= 6; i++) {
      float s = reach * (float(i) - 0.5) / 6.0;
      float hq = dlH(p + d * s);
      float pen = 0.04 + s * (0.25 + 1.2 * u_soft) * 0.35;
      occ = max(occ, clamp((hq - h0 - s * tanE) / pen + 0.5, 0.0, 1.0));
    }
    return occ;
  }

  // ---- TODAY: the lighting of app/src/glue/hotGlueShader.ts (team/glue 55c7155) on the same map, for comparison
  vec3 diffuseL(vec3 N){ float amb = 0.4; float ln = 1.0 / (amb + u_L.z); return (vec3(amb * (0.55 + 0.45 * N.z)) + vec3(max(dot(N, u_L), 0.0))) * ln; }
  vec3 specL(vec3 R, float rough, float lamp){ float a = mix(0.06, 0.22, u_soft); float k = 0.5*a*a + rough*rough; return vec3(exp(-(1.0 - dot(R, u_L)) / k) * lamp); }
  vec3 roomL(vec3 R){ return vec3(ss(-0.25, 1.0, R.z) * (0.22 + 0.5 * 0.4)); }
  vec3 satur(vec3 c, float s){ float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); return max(mix(vec3(l), c, s), 0.0); }
  vec3 todayHot(vec2 p, float tpmm){
    vec4 m = M(p); float D = m.g; float H = m.r;
    float e = 0.2;
    float hl = M(p - vec2(e,0.)).r, hr = M(p + vec2(e,0.)).r, hu = M(p - vec2(0.,e)).r, hd = M(p + vec2(0.,e)).r;
    vec2 g = vec2(hr - hl, hd - hu) / (2.0 * e); float gl = length(g); vec2 gdir = g / max(gl, 1e-4);
    vec3 N = normalize(vec3(-g * 2.2, 1.0)); vec3 V = vec3(0.,0.,1.); float nv = clamp(dot(N,V),0.,1.); vec3 R = reflect(-V,N);
    vec3 C = texture(u_paper, p * u_pxmm / u_size).rgb; vec2 ldir = normalize(u_L.xy);
    vec2 off = g * 0.8 * H;
    vec3 Cr = vec3(texture(u_paper, (p + off*0.92) * u_pxmm / u_size).r, texture(u_paper, (p + off) * u_pxmm / u_size).g, texture(u_paper, (p + off*1.08) * u_pxmm / u_size).b);
    vec3 absorb = exp(-vec3(0.006, 0.026, 0.095) * (2.0 * H * (1.0 + 0.5 * gl)));
    float por = 0.6;
    vec3 body = satur(Cr, 1.0 + 0.12 * por) * (1.0 - 0.05 * por) * absorb;
    float veil = 0.035 + 0.10 * (1.0 - exp(-H / 1.1));
    vec3 scat = pow(vec3(0.95, 0.92, 0.82), vec3(2.2)) * (0.65 * diffuseL(vec3(0.,0.,1.)) + 0.35 * diffuseL(N));
    body = mix(body, scat, veil);
    float away = ss(0.1, 0.7, dot(gdir, ldir)) * ss(0.08, 0.45, gl);
    body += Cr * absorb * away * 0.14;
    float F = 0.045 + 0.955 * pow(1.0 - nv, 5.0);
    vec3 spec = specL(R, 0.018, 12.0) * 2.1 + specL(R, 0.075, 4.5) * 1.5 + specL(R, 0.22, 1.2) * 0.9 + roomL(R) * 0.75 * 1.15;
    float flank = ss(0.05, 0.7, gl);
    float lit = 0.5 + 0.5 * dot(-gdir, ldir) * flank;
    body *= (1.0 - 0.46 * flank) * (0.74 + 0.52 * lit);
    body *= 1.0 - 0.07 * ss(0.5, 2.5, H);
    body += scat * 0.09 * (1.0 - ss(0.05, 0.9, H)) * ss(0.0, 0.5, D) * (1.0 - ss(0.5, 1.5, D));
    body += Cr * absorb * (1.0 - flank) * ss(0.2, 1.0, H) * 0.22;
    vec3 gcol = body * (1.0 - F) + F * spec;
    float pxm = 1.0 / tpmm;
    float rimBand = ss(-0.5 * pxm, 0.04 + 0.8 * pxm, D) * (1.0 - ss(0.05 + 1.0 * pxm, 0.22 + 2.0 * pxm, D));
    float rimW = rimBand * (0.55 + 0.45 * ss(0.05, 0.4, gl));
    vec3 Nh = normalize(vec3(-gdir * 0.85, 0.55));
    vec3 rimTone = pow(vec3(0.94), vec3(2.2)) * diffuseL(Nh) * 1.1;
    float onDark = 1.0 - ss(0.06, 0.22, dot(Cr, vec3(0.2126, 0.7152, 0.0722)));
    float rimLit = mix(1.0, 0.12 + 0.88 * ss(-0.2, 0.9, dot(-gdir, ldir)), onDark);
    gcol = mix(gcol, rimTone, 0.5 * rimW * rimLit);
    gcol = mix(gcol, pow(vec3(0.95), vec3(2.2)) * diffuseL(vec3(0.,0.,1.)), 0.22 * rimBand * rimLit);
    float sh = castSh(p, H);
    float ao = 0.1 * exp(-max(-D, 0.0) / 0.28);
    vec3 Cbg = C * (1.0 - 0.32 * sh - ao);
    gcol *= 1.0 - 0.12 * sh;
    float aa = 0.5 / tpmm; float cov = clamp(D / (2.0 * aa) + 0.5, 0.0, 1.0); cov = cov*cov*(3.0 - 2.0*cov);
    vec3 col = mix(Cbg, gcol, cov);
    float sg = 0.025 + 0.4 / tpmm;
    col *= 1.0 - 0.2 * exp(-(D * D) / (2.0 * sg * sg));
    return col;
  }

  void main(){
    vec2 pix = vec2(gl_FragCoord.x - u_org.x, u_tileH - (gl_FragCoord.y - u_org.y));
    vec2 p = pix / u_pxmm;
    if (u_mode == 1) { o = vec4(toSrgb(todayHot(p, u_pxmm)), 1.0); return; }
    vec4 m = M(p);
    DlMat mat = DlMat(u_ior, u_sigA, u_sigS, u_scat, u_rough, u_contact);
    DlLight lt = DlLight(u_L, 1.0 - u_amb, u_amb, u_lampR);
    float e = u_coarse == 1 ? 0.5 : max(0.1, 1.0 / u_pxmm);   // two cells of the app's 0.25 mm map
    float h = dlH(p);
    float sh = castSh(p, h);
    // the bare card: key lamp (shadowed by the glue) plus the room (a little less of it right at the foot of the glue)
    float ao = 0.18 * exp(-max(-m.g, 0.0) / 0.25) * ss(0.0, 0.6, u_hmax);
    vec3 card = dlPaper(p) * ((1.0 - u_amb) * (1.0 - 0.9 * sh) + u_amb * (1.0 - ao));
    DlOut d = dlShade(p, vec3(0.0, 0.0, 1.0), e, mat, lt, sh);
    if (u_mode == 2 || u_mode == 4) {
      // reference: the same shading with the key light from the photon map
      float gref = texture(u_irr, d.seen * u_pxmm / u_size).r;
      float gout = texture(u_irr, p * u_pxmm / u_size).r;
      card = dlPaper(p) * ((1.0 - u_amb) * gout + u_amb * (1.0 - ao));
      if (u_mode == 4) { float gg = m.g > 0.0 ? gref : gout; o = vec4(vec3(pow(gg * 0.25, 1.0/2.2)), 1.0); return; }
      // re-shade with the traced gain: swap the key term (scale the clear part of the body)
      float clear = exp(-mat.sigS * 2.0 * h);
      float E1 = lt.key * mix(1.0, gref, clear) + lt.amb * 0.91;
      vec3 rho = dlPaper(d.seen);
      float fi = 1.0 - 0.908 / (mat.ior * mat.ior);
      vec3 body = mix(rho * 0.96, rho * (1.0 - fi) / (1.0 - fi * rho), mat.contact) * E1 * exp(-mat.sigA * h * 2.2);
      float hh, lap; vec2 g; dlStencil(p, e, hh, g, lap);
      vec3 N = normalize(vec3(-g, 1.0));
      float wrap = max((dot(N, u_L) + 0.35) / 1.35, 0.0);
      vec3 scatL = mat.scatCol * (lt.key * wrap / u_L.z + lt.amb * (0.62 + 0.38 * N.z));
      body = body * clear + scatL * (1.0 - clear) * 0.96;
      d.col = body + dlFres(N.z, 0.04) * dlMirror(reflect(vec3(0.,0.,-1.), N), mat.rough, lt);
    }
    if (u_mode == 3) { float gg = m.g > 0.0 ? d.gain : 1.0 - 0.9 * sh; o = vec4(vec3(pow(gg * 0.25, 1.0/2.2)), 1.0); return; }
    float aa = 0.5 / u_pxmm;
    float cov = clamp(m.g / (2.0 * aa) + 0.5, 0.0, 1.0) * step(1e-5, h + step(m.g, aa));
    cov = cov * cov * (3.0 - 2.0 * cov);
    o = vec4(toSrgb(mix(card, d.col, cov)), 1.0);
  }`;

  function sh(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      console.error(log);
      document.getElementById('note').textContent = 'SHADER ERROR: ' + log;
      throw new Error(log);
    }
    return s;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const U = (n) => gl.getUniformLocation(prog, n);
  const vb = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vb);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  function tex(unit, W, H, ifmt, fmt, data) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, W, H, 0, fmt, gl.FLOAT, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  const modeId = { new: 0, today: 1, ref: 2, gain: 3, gainref: 4 }[MODE] ?? 0;
  const paper = paperTexture(tileW, tileH, BG);
  const cap = document.getElementById('cap');
  const stats = [];
  gl.clearColor(0.17, 0.17, 0.17, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  names.forEach((name, ti) => {
    const S = SUBJECTS[name]();
    let f = buildField(S.prims, { fillet: S.fillet, blur: S.blur });
    if (S.dry) f = dryFilm(f);
    const fine = f;
    if (COARSE) f = coarsen(f, S.hmm);
    const soak = soakMap(fine, S.soak);
    let hmax = 0;
    for (const v of fine.H) hmax = Math.max(hmax, v);
    const map = new Float32Array(f.W * f.Hh * 4);
    for (let i = 0; i < f.W * f.Hh; i++) {
      map[i * 4] = f.H[i];
      map[i * 4 + 1] = f.D[i];
      map[i * 4 + 2] = soak[i];
      map[i * 4 + 3] = 1;
    }
    tex(0, f.W, f.Hh, gl.RGBA16F, gl.RGBA, map);
    tex(1, tileW, tileH, gl.RGBA16F, gl.RGBA, paper);
    let irr = null;
    if (modeId === 2 || modeId === 4 || Q.get('stats')) {
      irr = photonMap(fine, S.mat.ior);
      tex(2, f.W, f.Hh, gl.R16F, gl.RED, irr);
    }
    const ox = ti * (tileW + GAP);
    gl.viewport(ox, 0, tileW, tileH);
    gl.uniform1i(U('u_map'), 0);
    gl.uniform1i(U('u_paper'), 1);
    gl.uniform1i(U('u_irr'), 2);
    gl.uniform2f(U('u_size'), tileW, tileH);
    gl.uniform2f(U('u_org'), ox, 0);
    gl.uniform1f(U('u_pxmm'), PX);
    gl.uniform1f(U('u_tileH'), tileH);
    gl.uniform3f(U('u_L'), L[0], L[1], L[2]);
    gl.uniform1f(U('u_amb'), AMB);
    gl.uniform1f(U('u_lampR'), LAMP_R);
    gl.uniform1f(U('u_soft'), SOFT);
    gl.uniform1i(U('u_mode'), modeId === 1 && name !== 'hot' ? 0 : modeId);
    gl.uniform1i(U('u_coarse'), COARSE ? 1 : 0);
    gl.uniform1f(U('u_ior'), S.mat.ior);
    gl.uniform3f(U('u_sigA'), ...S.mat.sigA);
    gl.uniform1f(U('u_sigS'), S.mat.sigS);
    gl.uniform3f(U('u_scat'), ...S.mat.scat);
    gl.uniform1f(U('u_rough'), S.mat.rough);
    gl.uniform1f(U('u_contact'), S.mat.contact);
    gl.uniform1f(U('u_soakK'), BG === 'white' ? S.soak.k * 0.8 : S.soak.k);
    gl.uniform3f(U('u_soakTint'), ...S.soak.tint);
    gl.uniform1f(U('u_tanTh'), Math.tan((S.prims[0].th ?? 1) * (S.dry ? 0.35 : 1)));
    gl.uniform1f(U('u_hmax'), hmax);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const d = document.createElement('div');
    d.style.width = tileW + GAP + 'px';
    d.textContent = S.label + ` \u2014 max ${hmax.toFixed(2)} mm`;
    cap.appendChild(d);
    stats.push({ name, hmax });

    if (Q.get('bench') && ti === names.length - 1) {
      // cost: full-tile draws, new model against today's hot-glue lighting, on the same map
      const time = (mode) => {
        gl.uniform1i(U('u_mode'), mode);
        const px = new Uint8Array(4);
        const N = 200;
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.readPixels(ox, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const t0 = performance.now();
        for (let i = 0; i < N; i++) gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.readPixels(ox, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return ((performance.now() - t0) / N / (tileW * tileH)) * 1e6;
      };
      const r = [];
      for (let k = 0; k < 3; k++) r.push([time(0), time(1)]);
      window.__bench = r;
      console.log('BENCH ms per megapixel [new, today] x3: ' + JSON.stringify(r.map((a) => a.map((v) => +v.toFixed(3)))) + ' renderer: ' + (gl.getExtension('WEBGL_debug_renderer_info') ? gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) : '?'));
      gl.uniform1i(U('u_mode'), modeId);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  });
  document.getElementById('note').textContent = `RENDERED prototype \u2014 ${MODE === 'today' ? "today's hot-glue lighting (other tiles: new model)" : MODE} \u2014 ${BG} card, lamp az ${Math.round((AZ * 180) / Math.PI)}\u00b0 el ${Math.round((EL * 180) / Math.PI)}\u00b0, ${PX} px/mm${COARSE ? ', app-quality map (0.25 mm, 8 bit)' : ''}${linF ? '' : ' (no float linear)'}`;
  window.__done = true;
})();
