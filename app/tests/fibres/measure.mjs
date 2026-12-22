/**
 * Pure pixel measurements of the Edge fibres gates (docs/EDGE_FIBRES.md section 11.2): no browser, no GPU. Used by the gate
 * scripts on export crops and by selftest.mjs on synthetic images (which runs today, so the measuring is trusted before the
 * shader exists).
 *
 * A crop is { w, h, data: Uint8Array RGBA } (tests/zoom/img.mjs decodePng). The edge runs along the crop's rows direction: the
 * crop's columns go OUTWARD from the edge (column 0 is the edge, column x is x / ppm mm out) after outwardCrop() has flipped a
 * left-side crop, and the rows run ALONG the edge (one row = 1 / ppm mm of edge).
 */
const lin8 = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
export const lum8 = (r, g, b) => 0.2126 * lin8(r) + 0.7152 * lin8(g) + 0.0722 * lin8(b);

/** Linear luminance image (Float32Array, w x h) of an RGBA crop. */
export function luminanceImage(img) {
  const out = new Float32Array(img.w * img.h);
  for (let i = 0; i < out.length; i++) out[i] = lum8(img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]);
  return out;
}

/** Mirrors a crop left to right (a left-side edge crop becomes an outward-going one). */
export function mirrorX(img) {
  const data = new Uint8Array(img.data.length);
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) data.set(img.data.subarray((y * img.w + (img.w - 1 - x)) * 4, (y * img.w + (img.w - x)) * 4), (y * img.w + x) * 4);
  return { w: img.w, h: img.h, data };
}

/** The ground level: the median of the linear luminance in the columns [x0, x1). */
export function groundLevel(lum, w, h, x0, x1) {
  const v = [];
  for (let y = 0; y < h; y++) for (let x = x0; x < x1; x++) v.push(lum[y * w + x]);
  v.sort((a, b) => a - b);
  return v.length ? v[v.length >> 1] : 0;
}

/**
 * The hairs of an outward crop: connected components (8-neighbourhood) of the pixels whose luminance differs from the ground by
 * more than `thresh` (relative: |l - g| > thresh x max(g, 0.02)), rooted at the edge (a pixel in the first `rootMm` of the
 * crop). Per component: length = outward extent (mm), angle = the direction of its extent against the outward axis.
 * Returns { n, perMm, lengths (sorted), long (count of >= longMm), longPerMm, median, p95, medianLong, edgeMm }.
 */
export function measureHairs(img, ppm, o = {}) {
  const { w, h } = img;
  const lum = luminanceImage(img);
  const longMm = o.longMm ?? 0.3, rootMm = o.rootMm ?? 0.12, thresh = o.thresh ?? 0.12;
  const gx0 = Math.max(0, Math.round(w - 0.5 * ppm)); // the farthest half millimetre is the ground
  const g = o.ground ?? groundLevel(lum, w, h, gx0, w);
  const mask = new Uint8Array(w * h);
  const limit = Math.max(g, 0.02) * thresh;
  for (let i = 0; i < mask.length; i++) mask[i] = Math.abs(lum[i] - g) > limit ? 1 : 0;
  const seen = new Uint8Array(w * h);
  const rootPx = Math.max(1, Math.round(rootMm * ppm));
  const lengths = [];
  const stack = [];
  const maxX = Math.max(1, gx0); // a component that reaches the ground strip is clipped by the crop (counted at the crop's reach)
  for (let y0 = 0; y0 < h; y0++) {
    for (let x0 = 0; x0 < rootPx; x0++) {
      const s = y0 * w + x0;
      if (!mask[s] || seen[s]) continue;
      let ext = 0;
      stack.length = 0;
      stack.push(s);
      seen[s] = 1;
      while (stack.length) {
        const p = stack.pop();
        const px = p % w, py = (p / w) | 0;
        if (px > ext) ext = px;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = px + dx, ny = py + dy;
            if (nx < 0 || ny < 0 || nx >= maxX || ny >= h) continue;
            const q = ny * w + nx;
            if (mask[q] && !seen[q]) { seen[q] = 1; stack.push(q); }
          }
        }
      }
      lengths.push((ext + 1) / ppm); // a pixel column covers 1 / ppm mm
    }
  }
  lengths.sort((a, b) => a - b);
  const edgeMm = h / ppm;
  const q = (arr, p) => (arr.length ? arr[Math.min(arr.length - 1, Math.floor(p * arr.length))] : NaN);
  const longs = lengths.filter((l) => l >= longMm);
  return {
    n: lengths.length, perMm: lengths.length / edgeMm, lengths, long: longs.length, longPerMm: longs.length / edgeMm,
    median: q(lengths, 0.5), p95: q(lengths, 0.95), medianLong: q(longs, 0.5), edgeMm, ground: g,
  };
}

/**
 * Hairs of a RAW edge crop (columns run OUTWARD, the first `inPx` columns are paper inside the edge, the ground is in the farthest
 * half millimetre): the lit paper body P = the pixels above `bodyFrac` (0.8) of the paper level that are connected to the paper
 * columns; the anti-aliased ramp and the feather of the cut are the pixels within `rampMm` of P (not hairs); a hair is a connected
 * component (8-neighbourhood) of the pixels beyond the ramp that are BRIGHTER than the ground by more than `thresh` and that
 * starts next to the ramp (paper hairs are lit; the shadow of the sheet and the dark grain of the ground are not hairs). Length = how far it reaches out of the paper body (mm), measured from the body's boundary at its root row.
 * Needs paper at least 3x brighter than the ground. Returns the numbers of measureHairs plus `lengths`.
 */
export function measureOutside(raw, inPx, ppm, o = {}) {
  const { w, h } = raw;
  const lum = luminanceImage(raw);
  const longMm = o.longMm ?? 0.3, thresh = o.thresh ?? 0.12, bodyFrac = o.bodyFrac ?? 0.12;
  const ramp = Math.max(2, Math.round((o.rampMm ?? 0.02) * ppm));
  const gx0 = Math.max(inPx + 1, Math.round(w - 0.5 * ppm));
  const g = o.ground ?? groundLevel(lum, w, h, gx0, w);
  const pl = groundLevel(lum, w, h, 0, Math.max(1, inPx - 1));
  if (!(pl > 3 * g)) return { n: 0, perMm: 0, lengths: [], long: 0, longPerMm: 0, median: NaN, p95: NaN, medianLong: NaN, edgeMm: h / ppm, ground: g, paper: pl, noPaper: true };
  // the body: the pixels above `bodyFrac` of the paper level that survive an OPENING (hairs are thinner than 2 x openPx + 1 pixels and
  // vanish, the paper, its teeth and its feather stay)
  const lev = [];
  for (let y = 0; y < h; y += 2) for (let x = 0; x < Math.max(1, inPx - 1); x++) lev.push(lum[y * w + x]);
  lev.sort((a, b) => a - b);
  const pTop = lev.length ? lev[Math.min(lev.length - 1, Math.floor(0.9 * lev.length))] : pl;
  const openPx = Math.max(2, Math.round((o.openMm ?? 0.03) * ppm));
  const bright = new Uint8Array(w * h);
  for (let i = 0; i < bright.length; i++) bright[i] = lum[i] > bodyFrac * pTop ? 1 : 0;
  const morph = (src, r, fn) => {
    const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = fn === 'min' ? 1 : 0; for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) { const s = src[y * w + i]; if (fn === 'min' ? !s : s) { v = fn === 'min' ? 0 : 1; break; } } tmp[y * w + x] = v; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = fn === 'min' ? 1 : 0; for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++) { const s = tmp[j * w + x]; if (fn === 'min' ? !s : s) { v = fn === 'min' ? 0 : 1; break; } } out[y * w + x] = v; }
    return out;
  };
  const body = morph(morph(bright, openPx, 'min'), openPx, 'max');
  const stack = [];  // distance (in x only, a hair is nearly along x) to the body, per row: the body boundary column
  const bnd = new Int32Array(h);
  for (let y = 0; y < h; y++) { let b = 0; for (let x = 0; x < w; x++) if (body[y * w + x]) b = x; bnd[y] = b; }
  // ramp zone = within `ramp` px (Chebyshev) of the body
  const near = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!body[y * w + x]) continue;
    for (let dy = -ramp; dy <= ramp; dy++) for (let dx = -ramp; dx <= ramp; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h) near[ny * w + nx] = 1;
    }
  }
  const limit = Math.max(g, 0.02) * thresh;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = !near[i] && lum[i] - g > limit ? 1 : 0;
  const seen = new Uint8Array(w * h);
  const maxX = Math.max(1, gx0);
  const lengths = [];
  let maxHairLum = 0;
  for (let y0 = 0; y0 < h; y0++) {
    for (let x0 = 0; x0 < maxX; x0++) {
      const s = y0 * w + x0;
      if (!mask[s] || seen[s]) continue;
      // a root pixel touches the ramp zone (a neighbour in `near` but not mask)
      let ext = 0, rooted = false, rootB = Infinity, cmax = 0;
      const comp = [s];
      seen[s] = 1;
      stack.length = 0;
      stack.push(s);
      while (stack.length) {
        const p = stack.pop();
        const px = p % w, py = (p / w) | 0;
        if (px > ext) ext = px;
        if (lum[p] > cmax) cmax = lum[p];
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = px + dx, ny = py + dy;
          if (nx < 0 || ny < 0 || nx >= maxX || ny >= h) { continue; }
          const q = ny * w + nx;
          if (near[q] && !mask[q]) { rooted = true; if (bnd[ny] < rootB) rootB = bnd[ny]; }
          if (mask[q] && !seen[q]) { seen[q] = 1; stack.push(q); comp.push(q); }
        }
      }
      if (rooted && (ext - rootB) / ppm >= (o.minMm ?? 0)) { lengths.push((ext - rootB) / ppm); if (cmax > maxHairLum) maxHairLum = cmax; }
    }
  }
  lengths.sort((a, b) => a - b);
  const edgeMm = h / ppm;
  const q = (arr, p) => (arr.length ? arr[Math.min(arr.length - 1, Math.floor(p * arr.length))] : NaN);
  const longs = lengths.filter((l) => l >= longMm);
  // COUNTS the way a person counts hairs: how many separate hairs cross a line drawn parallel to the paper body at minMm out (every
  // hair that reaches at least that far crosses it once, however crowded its root is). A connected-component count merges the hairs of a
  // dense row that touch near the root (Daycare scissors: 13 per mm drawn, 4 counted), which broke the skill ladder. The line sits at
  // max(minMm, the ramp + 1 px) from the body (the anti-aliased ramp of the cut is not a hair); a run of hair pixels along it is one hair.
  const crossAt = (outPx) => {
    let runs = 0, prev = 0;
    for (let y = 0; y < h; y++) {
      const x = bnd[y] + outPx;
      const on = x < maxX && mask[y * w + x] ? 1 : 0;
      if (on && !prev) runs++;
      prev = on;
    }
    return runs;
  };
  const nCross = crossAt(Math.max(Math.round((o.minMm ?? 0) * ppm), ramp + 1));
  const longCross = crossAt(Math.max(Math.round(longMm * ppm), ramp + 1));
  return { n: nCross, perMm: nCross / edgeMm, lengths, long: longCross, longPerMm: longCross / edgeMm, median: q(lengths, 0.5), p95: q(lengths, 0.95), medianLong: q(longs, 0.5), edgeMm, ground: g, paper: pl, maxHairLum, paperTop: pTop };
}

/** The coverage profile outside the edge: mean over the rows of |l - g| / g at outward column x (a length-w array). */
export function coverageProfile(img, ppm, o = {}) {
  const { w, h } = img;
  const lum = luminanceImage(img);
  const g = o.ground ?? groundLevel(lum, w, h, Math.max(0, Math.round(w - 0.5 * ppm)), w);
  const prof = new Float64Array(w);
  for (let x = 0; x < w; x++) { let s = 0; for (let y = 0; y < h; y++) s += Math.abs(lum[y * w + x] - g) / Math.max(g, 0.02); prof[x] = s / h; }
  return prof;
}

/** The integral of the coverage profile over the distance (mm): the area-preserving number of the zoom and dpi gates. */
export const coverageIntegral = (prof, ppm, fromMm = 0.02, toMm = Infinity) => {
  let s = 0;
  for (let x = Math.round(fromMm * ppm); x < Math.min(prof.length, toMm * ppm); x++) s += prof[x] / ppm;
  return s;
};

/** The longest reach: the farthest outward column with a pixel beyond the threshold (mm). */
export function farthestMm(img, ppm, o = {}) {
  const { w, h } = img;
  const lum = luminanceImage(img);
  const g = o.ground ?? groundLevel(lum, w, h, Math.max(0, Math.round(w - 0.5 * ppm)), w);
  const lim = Math.max(g, 0.02) * (o.thresh ?? 0.12);
  let far = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w - Math.round(0.5 * ppm); x++) if (Math.abs(lum[y * w + x] - g) > lim && x > far) far = x;
  return far / ppm;
}

/** Normalised cross-correlation of two equally sized luminance images (1 = identical up to gain and offset). */
export function correlation(a, b) {
  const n = Math.min(a.length, b.length);
  let ma = 0, mb = 0;
  for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
  ma /= n; mb /= n;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; saa += x * x; sbb += y * y; }
  return saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : 0;
}

/** Box blur of a luminance image by an odd window (the footprint blur of the zoom gates: every render to the coarsest footprint). */
export function boxBlur(lum, w, h, k) {
  const r = (k - 1) >> 1;
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) { s += lum[y * w + i]; n++; } tmp[y * w + x] = s / n; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++) { s += tmp[j * w + x]; n++; } out[y * w + x] = s / n; }
  return out;
}

/** Downsamples a luminance image by an integer factor (box average). */
export function downsample(lum, w, h, f) {
  const W = Math.floor(w / f), H = Math.floor(h / f);
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) s += lum[(y * f + j) * w + x * f + i]; out[y * W + x] = s / (f * f); }
  return { lum: out, w: W, h: H };
}

/** A synthetic outward crop for the self test: `hairs` = [{ y (px row), len (px), tilt (px of drift per px outward) }], ground g, hair level v. */
export function syntheticCrop(w, h, hairs, g = 40, v = 200) {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) { data[i * 4] = g; data[i * 4 + 1] = g; data[i * 4 + 2] = g; data[i * 4 + 3] = 255; }
  for (const hr of hairs) {
    for (let x = 0; x < hr.len; x++) {
      const y = Math.round(hr.y + (hr.tilt ?? 0) * x);
      if (y < 0 || y >= h || x >= w) continue;
      const j = (y * w + x) * 4;
      data[j] = v; data[j + 1] = v; data[j + 2] = v;
    }
  }
  return { w, h, data };
}

/**
 * The share of the hair pixels of A (rooted outside the first `skipMm` of the edge, differing from the ground by more than `thresh`)
 * that are also hair pixels of B within a 1 px neighbourhood: 1 = A is a subset of B (the nested sets of the setting: the hairs at
 * 0.5 are a subset of the hairs at 1). Both crops must be the same size.
 */
export function subsetFraction(imgA, imgB, ppm, o = {}) {
  const { w, h } = imgA;
  const la = luminanceImage(imgA), lb = luminanceImage(imgB);
  const thresh = o.thresh ?? 0.12, skip = Math.round((o.skipMm ?? 0.05) * ppm);
  const x1 = Math.max(0, w - Math.round(0.5 * ppm));
  const ga = groundLevel(la, w, h, x1, w), gb = groundLevel(lb, w, h, x1, w);
  let inA = 0, both = 0;
  for (let y = 0; y < h; y++) {
    for (let x = skip; x < x1; x++) {
      if (Math.abs(la[y * w + x] - ga) <= Math.max(ga, 0.02) * thresh) continue;
      inA++;
      let hit = false;
      for (let dy = -1; dy <= 1 && !hit; dy++) for (let dx = -1; dx <= 1 && !hit; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && Math.abs(lb[ny * w + nx] - gb) > Math.max(gb, 0.02) * thresh) hit = true;
      }
      if (hit) both++;
    }
  }
  return inA ? both / inA : 1;
}