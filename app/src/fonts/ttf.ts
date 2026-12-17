/**
 * Minimal TrueType / WOFF(1) parser: glyph outlines (glyf, incl. composites), advances, cmap
 * (formats 4 + 12), cap height and pair kerning (legacy 'kern' format 0 and GPOS PairPos
 * formats 1 + 2, incl. extension lookups).
 *
 * Why our own parser: the lettering needs exact vector outlines (cut tools work on exact rings),
 * the same metrics in the browser and in node unit tests, and no dependency on CSS font loading.
 * All bundled @fontsource fonts are TrueType-flavoured WOFF files (zlib-compressed tables).
 *
 * Coordinates returned by glyph() are FONT UNITS, y UP (TrueType convention).
 */
import { unzlibSync } from 'fflate';

export interface GlyphContourPoint {
  x: number;
  y: number;
  on: boolean;
}

export interface TTGlyph {
  id: number;
  advance: number;
  /** Raw TrueType contours (quadratic B-spline control polygons). */
  contours: GlyphContourPoint[][];
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
}

export interface TTFont {
  unitsPerEm: number;
  ascender: number;
  descender: number;
  capHeight: number;
  xHeight: number;
  numGlyphs: number;
  glyphIndex(codepoint: number): number;
  hasGlyph(codepoint: number): boolean;
  glyph(id: number): TTGlyph;
  /** Kerning adjustment (font units, add to the advance of `left`). */
  kerning(left: number, right: number): number;
}

class Reader {
  constructor(
    public v: DataView,
    public base = 0,
  ) {}
  u8(o: number) {
    return this.v.getUint8(this.base + o);
  }
  i8(o: number) {
    return this.v.getInt8(this.base + o);
  }
  u16(o: number) {
    return this.v.getUint16(this.base + o);
  }
  i16(o: number) {
    return this.v.getInt16(this.base + o);
  }
  u32(o: number) {
    return this.v.getUint32(this.base + o);
  }
  at(o: number) {
    return new Reader(this.v, this.base + o);
  }
}

function tagAt(v: DataView, o: number): string {
  return String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
}

/** Returns the uncompressed tables of a WOFF or plain TTF/OTF file. */
function readTables(buf: ArrayBuffer): Map<string, DataView> {
  const v = new DataView(buf);
  const sig = tagAt(v, 0);
  const tables = new Map<string, DataView>();
  if (sig === 'wOFF') {
    const n = v.getUint16(12);
    for (let i = 0; i < n; i++) {
      const e = 44 + i * 20;
      const tag = tagAt(v, e);
      const off = v.getUint32(e + 4);
      const comp = v.getUint32(e + 8);
      const orig = v.getUint32(e + 12);
      const raw = new Uint8Array(buf, off, comp);
      const data = comp < orig ? unzlibSync(raw) : raw.slice();
      tables.set(tag, new DataView(data.buffer, data.byteOffset, data.byteLength));
    }
  } else if (sig === 'wOF2') {
    throw new Error('WOFF2 is not supported (use the .woff file)');
  } else {
    const n = v.getUint16(4);
    for (let i = 0; i < n; i++) {
      const e = 12 + i * 16;
      const tag = tagAt(v, e);
      const off = v.getUint32(e + 8);
      const len = v.getUint32(e + 12);
      tables.set(tag, new DataView(buf, off, len));
    }
  }
  return tables;
}

function parseCmap(t: DataView): (cp: number) => number {
  const r = new Reader(t);
  const n = r.u16(2);
  let best: { off: number; score: number } | null = null;
  for (let i = 0; i < n; i++) {
    const pid = r.u16(4 + i * 8);
    const eid = r.u16(6 + i * 8);
    const off = r.u32(8 + i * 8);
    const fmt = r.u16(off);
    let score = 0;
    if (pid === 3 && eid === 10 && fmt === 12) score = 5;
    else if (pid === 0 && fmt === 12) score = 4;
    else if (pid === 3 && eid === 1 && fmt === 4) score = 3;
    else if (pid === 0 && fmt === 4) score = 2;
    if (score && (!best || score > best.score)) best = { off, score };
  }
  if (!best) return () => 0;
  const s = r.at(best.off);
  const fmt = s.u16(0);
  const cache = new Map<number, number>();
  if (fmt === 4) {
    const segX2 = s.u16(6);
    const segs = segX2 / 2;
    const endO = 14;
    const startO = endO + segX2 + 2;
    const deltaO = startO + segX2;
    const rangeO = deltaO + segX2;
    return (cp) => {
      if (cp > 0xffff) return 0;
      const c = cache.get(cp);
      if (c !== undefined) return c;
      let g = 0;
      for (let i = 0; i < segs; i++) {
        const end = s.u16(endO + i * 2);
        if (cp > end) continue;
        const start = s.u16(startO + i * 2);
        if (cp < start) break;
        const delta = s.i16(deltaO + i * 2);
        const ro = s.u16(rangeO + i * 2);
        if (ro === 0) g = (cp + delta) & 0xffff;
        else {
          const gi = s.u16(rangeO + i * 2 + ro + (cp - start) * 2);
          g = gi ? (gi + delta) & 0xffff : 0;
        }
        break;
      }
      cache.set(cp, g);
      return g;
    };
  }
  // format 12
  const nGroups = s.u32(12);
  return (cp) => {
    for (let i = 0; i < nGroups; i++) {
      const o = 16 + i * 12;
      const start = s.u32(o);
      const end = s.u32(o + 4);
      if (cp >= start && cp <= end) return s.u32(o + 8) + (cp - start);
    }
    return 0;
  };
}

// ---------------------------------------------------------------------------------------------
// GPOS pair kerning
// ---------------------------------------------------------------------------------------------

function popcount(n: number): number {
  let c = 0;
  while (n) {
    c += n & 1;
    n >>= 1;
  }
  return c;
}

function coverageIndex(r: Reader, glyph: number): number {
  const fmt = r.u16(0);
  if (fmt === 1) {
    const n = r.u16(2);
    let lo = 0;
    let hi = n - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const g = r.u16(4 + mid * 2);
      if (g === glyph) return mid;
      if (g < glyph) lo = mid + 1;
      else hi = mid - 1;
    }
    return -1;
  }
  if (fmt === 2) {
    const n = r.u16(2);
    for (let i = 0; i < n; i++) {
      const o = 4 + i * 6;
      const s = r.u16(o);
      const e = r.u16(o + 2);
      if (glyph >= s && glyph <= e) return r.u16(o + 4) + glyph - s;
    }
  }
  return -1;
}

function classOf(r: Reader, glyph: number): number {
  const fmt = r.u16(0);
  if (fmt === 1) {
    const start = r.u16(2);
    const n = r.u16(4);
    if (glyph >= start && glyph < start + n) return r.u16(6 + (glyph - start) * 2);
    return 0;
  }
  if (fmt === 2) {
    const n = r.u16(2);
    for (let i = 0; i < n; i++) {
      const o = 4 + i * 6;
      if (glyph >= r.u16(o) && glyph <= r.u16(o + 2)) return r.u16(o + 4);
    }
  }
  return 0;
}

function parseGposKerning(t: DataView): ((a: number, b: number) => number) | null {
  const r = new Reader(t);
  const featureList = r.at(r.u16(6));
  const lookupList = r.at(r.u16(8));
  const lookupIdx = new Set<number>();
  const fc = featureList.u16(0);
  for (let i = 0; i < fc; i++) {
    const tag = tagAt(t, featureList.base + 2 + i * 6);
    if (tag !== 'kern') continue;
    const f = featureList.at(featureList.u16(2 + i * 6 + 4));
    const n = f.u16(2);
    for (let k = 0; k < n; k++) lookupIdx.add(f.u16(4 + k * 2));
  }
  const subtables: Reader[] = [];
  for (const li of [...lookupIdx].sort((a, b) => a - b)) {
    const lk = lookupList.at(lookupList.u16(2 + li * 2));
    const type = lk.u16(0);
    const n = lk.u16(4);
    for (let s = 0; s < n; s++) {
      let st = lk.at(lk.u16(6 + s * 2));
      if (type === 9) {
        const extType = st.u16(2);
        if (extType !== 2) continue;
        st = st.at(st.u32(4));
      } else if (type !== 2) continue;
      subtables.push(st);
    }
  }
  if (!subtables.length) return null;
  return (a, b) => {
    for (const st of subtables) {
      const fmt = st.u16(0);
      const cov = coverageIndex(st.at(st.u16(2)), a);
      if (cov < 0) continue;
      const vf1 = st.u16(4);
      const vf2 = st.u16(6);
      const s1 = popcount(vf1) * 2;
      const s2 = popcount(vf2) * 2;
      const xAdvOff = vf1 & 4 ? popcount(vf1 & 3) * 2 : -1;
      if (fmt === 1) {
        const ps = st.at(st.u16(10 + cov * 2));
        const n = ps.u16(0);
        const rec = 2 + s1 + s2;
        let lo = 0;
        let hi = n - 1;
        while (lo <= hi) {
          const mid = (lo + hi) >> 1;
          const g = ps.u16(2 + mid * rec);
          if (g === b) return xAdvOff >= 0 ? ps.i16(2 + mid * rec + 2 + xAdvOff) : 0;
          if (g < b) lo = mid + 1;
          else hi = mid - 1;
        }
      } else if (fmt === 2) {
        const c1 = classOf(st.at(st.u16(8)), a);
        const c2 = classOf(st.at(st.u16(10)), b);
        const n1 = st.u16(12);
        const n2 = st.u16(14);
        if (c1 >= n1 || c2 >= n2) continue;
        const rec = s1 + s2;
        const o = 16 + (c1 * n2 + c2) * rec;
        const v = xAdvOff >= 0 ? st.i16(o + xAdvOff) : 0;
        if (v) return v;
        // a class pair of 0 may still be covered by a later subtable
      }
    }
    return 0;
  };
}

function parseKernTable(t: DataView): ((a: number, b: number) => number) | null {
  const r = new Reader(t);
  if (r.u16(0) !== 0) return null;
  const n = r.u16(2);
  let o = 4;
  const pairs = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const len = r.u16(o + 2);
    const cov = r.u16(o + 4);
    const fmt = cov >> 8;
    if (fmt === 0 && cov & 1) {
      const np = r.u16(o + 6);
      for (let k = 0; k < np; k++) {
        const p = o + 14 + k * 6;
        pairs.set(r.u16(p) * 65536 + r.u16(p + 2), r.i16(p + 4));
      }
    }
    o += len;
  }
  if (!pairs.size) return null;
  return (a, b) => pairs.get(a * 65536 + b) ?? 0;
}

// ---------------------------------------------------------------------------------------------

export function parseFont(buf: ArrayBuffer): TTFont {
  const tables = readTables(buf);
  const need = (tag: string) => {
    const t = tables.get(tag);
    if (!t) throw new Error(`font table ${tag} missing`);
    return new Reader(t);
  };
  const head = need('head');
  const unitsPerEm = head.u16(18);
  const locLong = head.i16(50) === 1;
  const hhea = need('hhea');
  const ascender = hhea.i16(4);
  const descender = hhea.i16(6);
  const numHMetrics = hhea.u16(34);
  const numGlyphs = need('maxp').u16(4);
  const hmtx = need('hmtx');
  const loca = need('loca');
  const glyf = need('glyf');
  const cmap = parseCmap(tables.get('cmap')!);

  const advanceOf = (id: number) => hmtx.u16(Math.min(id, numHMetrics - 1) * 4);
  const locOf = (id: number) => (locLong ? loca.u32(id * 4) : loca.u16(id * 2) * 2);

  const glyphCache = new Map<number, TTGlyph>();

  function readGlyph(id: number, depth = 0): TTGlyph {
    const cached = glyphCache.get(id);
    if (cached) return cached;
    const advance = advanceOf(id);
    const start = locOf(id);
    const end = locOf(id + 1);
    const empty: TTGlyph = { id, advance, contours: [], xMin: 0, yMin: 0, xMax: 0, yMax: 0 };
    if (id >= numGlyphs || end <= start || depth > 8) {
      glyphCache.set(id, empty);
      return empty;
    }
    const g = glyf.at(start);
    const nc = g.i16(0);
    const out: TTGlyph = { id, advance, contours: [], xMin: g.i16(2), yMin: g.i16(4), xMax: g.i16(6), yMax: g.i16(8) };
    if (nc >= 0) {
      const endPts: number[] = [];
      for (let i = 0; i < nc; i++) endPts.push(g.u16(10 + i * 2));
      const nPts = nc ? endPts[nc - 1] + 1 : 0;
      const insLen = g.u16(10 + nc * 2);
      let p = 12 + nc * 2 + insLen;
      const flags: number[] = [];
      while (flags.length < nPts) {
        const f = g.u8(p++);
        flags.push(f);
        if (f & 8) {
          let rep = g.u8(p++);
          while (rep-- > 0) flags.push(f);
        }
      }
      const xs: number[] = [];
      let x = 0;
      for (let i = 0; i < nPts; i++) {
        const f = flags[i];
        if (f & 2) {
          const d = g.u8(p++);
          x += f & 16 ? d : -d;
        } else if (!(f & 16)) {
          x += g.i16(p);
          p += 2;
        }
        xs.push(x);
      }
      const ys: number[] = [];
      let y = 0;
      for (let i = 0; i < nPts; i++) {
        const f = flags[i];
        if (f & 4) {
          const d = g.u8(p++);
          y += f & 32 ? d : -d;
        } else if (!(f & 32)) {
          y += g.i16(p);
          p += 2;
        }
        ys.push(y);
      }
      let s = 0;
      for (const e of endPts) {
        const c: GlyphContourPoint[] = [];
        for (let i = s; i <= e; i++) c.push({ x: xs[i], y: ys[i], on: (flags[i] & 1) === 1 });
        if (c.length) out.contours.push(c);
        s = e + 1;
      }
    } else {
      // composite
      let p = 10;
      for (;;) {
        const flags = g.u16(p);
        const gi = g.u16(p + 2);
        p += 4;
        let dx = 0;
        let dy = 0;
        if (flags & 1) {
          if (flags & 2) {
            dx = g.i16(p);
            dy = g.i16(p + 2);
          }
          p += 4;
        } else {
          if (flags & 2) {
            dx = g.i8(p);
            dy = g.i8(p + 1);
          }
          p += 2;
        }
        let a = 1,
          b = 0,
          c = 0,
          d = 1;
        if (flags & 8) {
          a = d = g.i16(p) / 16384;
          p += 2;
        } else if (flags & 0x40) {
          a = g.i16(p) / 16384;
          d = g.i16(p + 2) / 16384;
          p += 4;
        } else if (flags & 0x80) {
          a = g.i16(p) / 16384;
          b = g.i16(p + 2) / 16384;
          c = g.i16(p + 4) / 16384;
          d = g.i16(p + 6) / 16384;
          p += 8;
        }
        const comp = readGlyph(gi, depth + 1);
        for (const ct of comp.contours) {
          out.contours.push(ct.map((q) => ({ x: a * q.x + c * q.y + dx, y: b * q.x + d * q.y + dy, on: q.on })));
        }
        if (!(flags & 0x20)) break;
      }
    }
    glyphCache.set(id, out);
    return out;
  }

  let capHeight = 0;
  let xHeight = 0;
  const os2 = tables.get('OS/2');
  if (os2) {
    const r = new Reader(os2);
    if (r.u16(0) >= 2 && os2.byteLength >= 90) {
      xHeight = r.i16(86);
      capHeight = r.i16(88);
    }
  }
  // OS/2 metrics are sometimes wrong (e.g. Rye, Special Elite): trust the real 'H' / 'x' glyphs
  // when they disagree noticeably.
  const hg = cmap(0x48) ? readGlyph(cmap(0x48)) : null;
  if (hg && hg.yMax > 0 && (!capHeight || Math.abs(hg.yMax - capHeight) > capHeight * 0.12)) capHeight = hg.yMax;
  if (!capHeight) capHeight = Math.round(unitsPerEm * 0.7);
  const xg = cmap(0x78) ? readGlyph(cmap(0x78)) : null;
  if (xg && xg.yMax > 0 && (!xHeight || Math.abs(xg.yMax - xHeight) > xHeight * 0.12)) xHeight = xg.yMax;
  if (!xHeight) xHeight = Math.round(capHeight * 0.7);

  const kernFns: ((a: number, b: number) => number)[] = [];
  const gpos = tables.get('GPOS');
  if (gpos) {
    try {
      const f = parseGposKerning(gpos);
      if (f) kernFns.push(f);
    } catch {
      /* malformed GPOS: ignore kerning */
    }
  }
  const kern = tables.get('kern');
  if (kern && !kernFns.length) {
    try {
      const f = parseKernTable(kern);
      if (f) kernFns.push(f);
    } catch {
      /* ignore */
    }
  }
  const kernCache = new Map<number, number>();

  return {
    unitsPerEm,
    ascender,
    descender,
    capHeight,
    xHeight,
    numGlyphs,
    glyphIndex: cmap,
    hasGlyph: (cp) => cmap(cp) !== 0,
    glyph: (id) => readGlyph(id),
    kerning(a, b) {
      if (!kernFns.length) return 0;
      const k = a * 65536 + b;
      let v = kernCache.get(k);
      if (v === undefined) {
        v = 0;
        for (const f of kernFns) {
          v = f(a, b);
          if (v) break;
        }
        kernCache.set(k, v);
      }
      return v;
    },
  };
}

/**
 * Converts TrueType contours to flattened polygons (y DOWN, scaled by `scale`, so 1 font unit
 * becomes `scale` output units). `tol` = max flattening error in output units.
 */
export function flattenGlyph(g: TTGlyph, scale: number, tol = 0.2): [number, number][][] {
  const rings: [number, number][][] = [];
  for (const c of g.contours) {
    const n = c.length;
    if (n < 2) continue;
    // find a start on-curve point (or synthesise one)
    let startIdx = c.findIndex((p) => p.on);
    const pts: { x: number; y: number; on: boolean }[] = [];
    if (startIdx < 0) {
      // all off-curve: start at midpoint of first two
      const m = { x: (c[0].x + c[1].x) / 2, y: (c[0].y + c[1].y) / 2, on: true };
      pts.push(m);
      for (let i = 1; i <= n; i++) pts.push(c[i % n]);
      startIdx = 0;
    } else {
      for (let i = 0; i <= n; i++) pts.push(c[(startIdx + i) % n]);
    }
    const ring: [number, number][] = [];
    const emit = (x: number, y: number) => ring.push([x * scale, -y * scale]);
    let cur = pts[0];
    emit(cur.x, cur.y);
    let i = 1;
    while (i < pts.length) {
      const p = pts[i];
      if (p.on) {
        emit(p.x, p.y);
        cur = p;
        i++;
        continue;
      }
      // off-curve control
      const next = pts[i + 1] ?? pts[0];
      let end: { x: number; y: number };
      if (next.on) {
        end = next;
        i += 2;
      } else {
        end = { x: (p.x + next.x) / 2, y: (p.y + next.y) / 2 };
        i += 1;
      }
      // flatten quadratic cur -> p -> end
      const dx = (cur.x - 2 * p.x + end.x) * scale;
      const dy = (cur.y - 2 * p.y + end.y) * scale;
      const dd = Math.sqrt(dx * dx + dy * dy);
      // chord error of n uniform segments = |P0 - 2P1 + P2| / (4 n^2)
      const segs = Math.max(1, Math.min(64, Math.ceil(Math.sqrt(dd / (4 * tol)))));
      for (let k = 1; k <= segs; k++) {
        const t = k / segs;
        const mt = 1 - t;
        emit(mt * mt * cur.x + 2 * mt * t * p.x + t * t * end.x, mt * mt * cur.y + 2 * mt * t * p.y + t * t * end.y);
      }
      cur = { x: end.x, y: end.y, on: true };
    }
    // remove closing duplicate
    if (ring.length > 1) {
      const a = ring[0];
      const b = ring[ring.length - 1];
      if (Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9) ring.pop();
    }
    if (ring.length >= 3) rings.push(ring);
  }
  return rings;
}
