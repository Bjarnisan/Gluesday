/**
 * Prototype: a paper tear as TWO coupled cracks, one in the front (printed) skin and one in the back skin.
 * Not imported by the app. See references/research/EDGE_SIMULATION.md, section C1.
 *
 * Frame: s = arc length along the planned tear, d = sideways offset (mm, + = away from the kept piece).
 *  1. `mid`: the hand's pulls plus a crack that dodges heavy flocs and turns towards the grain.
 *  2. `front`, `back`: two tips that follow mid -/+ half a wanted gap, each through its own fine fibre noise.
 *  3. The gap (split zone between the skins) relaxes towards a value set by the tilt of the pull.
 * The kept piece = back polygon in core colour, then front polygon in printed colour on top. Nothing else is needed.
 * All constants are estimates [E] unless noted. Deterministic for a seed.
 */
export function rng32(a) {
  a >>>= 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const hash = (x, y, s) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
};
/** Smooth value noise, -1..1. */
export function noise2(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let u = x - xi, v = y - yi;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), e = hash(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + e) * u * v;
}

export const PAPERS = {
  // r = tearRatio of app/src/model/grain.ts; core = tearCoreMm, fibre = tearFiberMm of app/src/model/papers.ts
  cardstock: { r: 1.5, core: 1.4, fibre: 0.6 },
  printer: { r: 1.3, core: 1.2, fibre: 0.9 },
  newspaper: { r: 2.6, core: 0.8, fibre: 1.1 },
  construction: { r: 1.3, core: 1.0, fibre: 1.4 },
};

const STEP = 0.08; // mm along the crack
const MAX_SLOPE = 1.35; // rad from the planned line: keeps d a function of s (no overhangs)

/**
 * March one tip. target(s) = where it is pulled to, look = distance over which it is pulled there (mm),
 * scales = [[wavelength mm, strength, seed], ...] of the toughness map, sampled ahead of the tip.
 * jump = mean size (mm) of the sideways skips, one per ~0.25 mm, when a clump of fibres comes out at once (fat tails).
 */
function march(path, target, look, scales, grain, r, turn, ds, jump = 0, R = null) {
  const n = Math.round(path.L / ds) + 1, out = new Float64Array(n);
  // headings are unit vectors (cp, sp) relative to the plan; candidates are fixed rotations, so no trigonometry in the loop
  const C = 5, RC = [], RS = [], cMin = Math.cos(MAX_SLOPE), gx = Math.cos(grain), gy = Math.sin(grain), rn = 0.5 + 0.5 * r;
  for (let c = 0; c < C; c++) { const q = turn * ((2 * c) / (C - 1) - 1); RC.push(Math.cos(q)); RS.push(Math.sin(q)); }
  const m = scales.length, iw = scales.map((q) => 1 / q[0]), am = scales.map((q) => q[1]), se = scales.map((q) => q[2]);
  let s = 0, d = target(0), cp = 1, sp = 0, k = 1;
  out[0] = d;
  while (k < n) {
    const p = path.at(s);
    const e = target(Math.min(path.L, s + look)) - d, il = 1 / Math.hypot(look, e), ac = look * il, as = e * il;
    const x0 = p.x + p.nx * d, y0 = p.y + p.ny * d;
    let best = -1e9, bc = 1, bs = 0;
    for (let c = 0; c < C; c++) {
      const cq = cp * RC[c] - sp * RS[c], sq = sp * RC[c] + cp * RS[c];
      if (cq < cMin) continue;
      const hx = p.tx * cq + p.nx * sq, hy = p.ty * cq + p.ny * sq;
      const g = (hx * gx + hy * gy) ** 2;
      let tough = 0;
      for (let q = 0; q < m; q++) tough += am[q] * noise2(x0 * iw[q] + hx * 0.6, y0 * iw[q] + hy * 0.6, se[q]);
      // progress along the pull for each unit of energy spent: Wulff rule, local maximum only
      const score = ((cq * ac + sq * as) * rn) / (g + r * (1 - g)) - tough;
      if (score > best) { best = score; bc = cq; bs = sq; }
    }
    cp = bc; sp = bs;
    const s1 = s + STEP * cp, d1 = d + STEP * sp + (jump && R() < STEP / 0.25 ? jump * Math.log(1 - R()) * (R() < 0.5 ? 1 : -1) : 0);
    while (k < n && k * ds <= s1) { out[k] = d + ((d1 - d) * (k * ds - s)) / (s1 - s); k++; }
    if (s1 >= path.L) while (k < n) out[k++] = d1;
    s = s1; d = d1;
  }
  return out;
}
/** Straight path helper. */
export const straight = (L) => ({ L, closed: false, at: (s) => ({ x: s, y: 0, tx: 1, ty: 0, nx: 0, ny: -1 }) });

/** Path from a closed ring of points in mm. round = radius (mm) of a Gaussian that removes corners a tear cannot make. */
export function ringPath(ring, round = 0) {
  let pts = ring;
  if (round > 0) {
    const seg = ring.map((a, i) => { const b = ring[(i + 1) % ring.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]); });
    const total = seg.reduce((a, b) => a + b, 0), n = Math.round(total / 0.5), fine = [];
    for (let i = 0, k = 0, at = 0; k < n; k++) { const s = (k * total) / n; while (s > at + seg[i] && i < seg.length - 1) at += seg[i++]; const u = (s - at) / (seg[i] || 1), a = ring[i], b = ring[(i + 1) % ring.length]; fine.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]); }
    const w = Math.ceil((3 * round) / 0.5);
    pts = fine.map((_, i) => { let X = 0, Y = 0, W = 0; for (let j = -w; j <= w; j++) { const q = Math.exp(-0.5 * ((j * 0.5) / round) ** 2), f = fine[(i + j + n * 4) % n]; X += q * f[0]; Y += q * f[1]; W += q; } return [X / W, Y / W]; });
  }
  const S = [0];
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; S.push(S[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  let area = 0;
  pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; });
  const sg = area > 0 ? 1 : -1;
  let hint = 0;
  const N = pts.map((_, i) => { const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
  return { L: S[pts.length], closed: true, at: (s) => {
    if (s < S[hint]) hint = 0;
    while (hint < pts.length - 1 && S[hint + 1] <= s) hint++;
    const j = (hint + 1) % pts.length, u = Math.min(1, (s - S[hint]) / (S[hint + 1] - S[hint]));
    let tx = N[hint][0] * (1 - u) + N[j][0] * u, ty = N[hint][1] * (1 - u) + N[j][1] * u;
    const l = Math.hypot(tx, ty); tx /= l; ty /= l;
    return { x: pts[hint][0] * (1 - u) + pts[j][0] * u, y: pts[hint][1] * (1 - u) + pts[j][1] * u, tx, ty, nx: ty * sg, ny: -tx * sg };
  } };
}

/**
 * opts: seed, paper (PAPERS entry), grain (rad), errMm (hand error at pull ends), pullMm [lo, hi],
 * showBand 0..1 = share of pulls tilted so that the KEPT piece shows its core, ds output step (mm).
 */
export function tear(path, opts) {
  const { seed = 1, paper = PAPERS.cardstock, grain = 0, errMm = 1.1, pullMm = [7, 30], showBand = 0.8, ds = 0.05, grainOn = true, look = 6, fineK = [1.0, 1.2, 1.4], fineLook = 1.5, turn = 1.4, jump = 0.09 } = opts;
  const R = rng32(seed * 7919 + 17), L = path.L, r = grainOn ? paper.r : 1;
  // pulls: ends, errors, bow, tilt
  const P = [{ s: 0, e: 0 }];
  for (let s = 0, e = 0; ;) {
    s += pullMm[0] + R() * (pullMm[1] - pullMm[0]);
    if (s > L - pullMm[0]) break;
    e = 0.45 * e + gauss(R) * errMm;
    P.push({ s, e });
  }
  P.push({ s: L, e: 0 });
  for (const p of P) { p.bow = gauss(R) * 0.35 * errMm; p.tilt = (R() < showBand ? 1 : -1) * (0.55 + 0.9 * R()); }
  const at = (s) => { let i = 0; while (i < P.length - 2 && P[i + 1].s <= s) i++; return [i, (s - P[i].s) / (P[i + 1].s - P[i].s)]; };
  const plan = (s) => { const [i, u] = at(s); return P[i].e + (P[i + 1].e - P[i].e) * u + P[i].bow * 4 * u * (1 - u); };
  const mid = march(path, plan, look, [[7, 0.22, seed + 1], [2.2, 0.13, seed + 2], [0.7, 0.07, seed + 3]], grain, r, 0.5, ds);
  // wanted gap: relaxes to the pull's tilt over ~1.5 band widths; ply bond varies with the flocs
  const n = mid.length, gap = new Float64Array(n), ell = 1.5 * paper.core;
  let g = P[0].tilt * paper.core;
  for (let k = 0; k < n; k++) {
    const s = k * ds, [i] = at(s), p = path.at(s);
    const bond = 0.75 * noise2(p.x / (2.6 * paper.core), p.y / (2.6 * paper.core), seed + 4) + 0.45 * noise2(p.x / paper.core, p.y / paper.core, seed + 5);
    const want = P[i].tilt * paper.core * Math.exp(0.95 * bond - 0.08);
    g += ((want - g) * ds) / ell * 2;
    gap[k] = g;
  }
  const sampler = (sgn) => (s) => { const k = Math.min(n - 1, Math.max(0, Math.round(s / ds))); return mid[k] + (sgn * gap[k]) / 2; };
  const fine = (sd) => [[0.9, fineK[0], seed + sd], [0.36, fineK[1], seed + sd + 1], [0.15, fineK[2], seed + sd + 2]];
  const front = march(path, sampler(-1), fineLook, fine(20), grain, r, turn, ds, jump, rng32(seed * 31 + 5));
  const back = march(path, sampler(1), fineLook, fine(40), grain, r, turn, ds, jump, rng32(seed * 37 + 6));
  if (path.closed) for (const a of [front, back]) { // the last pull meets the first
    const off = a[n - 1] - a[0], m = Math.min(n, Math.round(10 / ds));
    for (let i = 0; i < m; i++) { const u = (i + 1) / m; a[n - m + i] -= off * u * u * (3 - 2 * u); }
  }
  return { ds, n, front, back, pulls: P, hairs: hairs(path, front, back, ds, paper, grain, R) };
}

/** Fibres that stick out: embedded length uniform 0..L/2 [cited]; above the critical length the fibre broke. */
export function hairs(path, front, back, ds, paper, grain, R) {
  const H = [], F = paper.fibre * 4, lc = 0.3 * F; // F: whole fibre length, about 2.4 mm for card
  for (const [line, sign, rate] of [[back, 1, 48], [front, -1, 32]]) {
    for (let k = 1; k < line.length - 1; k++) {
      if (R() > rate * ds || back[k] < front[k]) continue; // no core on this side here
      const p = path.at(k * ds), a = grain + gauss(R) * (paper.r > 2 ? 0.45 : 0.8);
      const sl = Math.atan((line[k + 1] - line[k - 1]) / (2 * ds)), c = Math.cos(sl), t = Math.sin(sl);
      // edge normal in world space
      const ex = (p.nx * c - p.tx * t) * sign, ey = (p.ny * c - p.ty * t) * sign;
      let hx = Math.cos(a), hy = Math.sin(a), cross = hx * ex + hy * ey;
      if (cross < 0) { hx = -hx; hy = -hy; cross = -cross; }
      if (R() > cross) continue; // crossings go with the sine of the angle between fibre and crack
      let l = R() * F * 0.5 * (0.35 + 0.65 * R()); // shorter on average: only part of the pulled length lies flat [E]
      if (l > lc) l = lc * R(); // broke near the edge: a short stub
      if (R() < 0.03) l = Math.min(F, l * 2.6); // a few long pull-outs
      H.push({ x: p.x + p.nx * line[k], y: p.y + p.ny * line[k], hx, hy, l, curl: gauss(R) * 0.9, w: 0.02 + 0.06 * R() ** 2, side: sign });
    }
  }
  return H;
}

/** Closed polygon in mm of one line of a ring tear. */
export const ringOf = (path, line, ds) => Array.from(line, (d, k) => { const p = path.at(Math.min(path.L, k * ds)); return [p.x + p.nx * d, p.y + p.ny * d]; });