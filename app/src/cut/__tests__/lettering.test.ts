/**
 * Cut-out lettering (normal suite). From Weekend crafter down to ladder .4 every letter stays readable: a clumsy hand
 * shows in HOW a notch is cut, never in whether it is there. Below that a small child's letters get hard to read on
 * purpose, unevenly: at Daycare some are a struggle and others still come out, at Kindergarten only the odd one.
 *
 * A letter's "bays" are the connected parts of its convex hull that are not ink (notches and counters), eroded so that a
 * wobbly edge does not count. A bay is lost when the cut leaves almost none of it open. That cannot see a mouth that is shut
 * (nearly all of the bay is still there, behind paper), nor one the font never opened: the number of holes can.
 */
import { describe, expect, it } from 'vitest';
import type { PieceSource } from '../../build/types';
import type { Vec2 } from '../../model/types';
import type { Ring } from '../../geometry/polygon';
import { letteringPieces, MM, runCut } from './gateFixtures';

const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const SIZES = [10, 14, 18, 24, 30];
const LEVELS = [0.4, 0.5, 0.75, 1];
const SEEDS = [1234, 77];
const FONT = 'snip-block';

/** Pixels per mm of the test raster. */
const RES = 3;

interface Grid {
  w: number;
  h: number;
  x0: number;
  y0: number;
}

/** Non-zero fill of a set of rings (mask px) onto the test grid. */
function fill(rings: readonly Ring[], g: Grid, mm: number, res = RES): Uint8Array {
  const out = new Uint8Array(g.w * g.h);
  const k = res / mm;
  for (let y = 0; y < g.h; y++) {
    const cy = y + 0.5;
    const xs: [number, number][] = [];
    for (const r of rings)
      for (let i = 0; i < r.length; i++) {
        const a = r[i], b = r[(i + 1) % r.length];
        const ay = (a[1] - g.y0) * k, by = (b[1] - g.y0) * k;
        if (ay <= cy === by <= cy) continue;
        const ax = (a[0] - g.x0) * k, bx = (b[0] - g.x0) * k;
        xs.push([ax + ((cy - ay) / (by - ay)) * (bx - ax), by > ay ? 1 : -1]);
      }
    xs.sort((p, q) => p[0] - q[0]);
    let wind = 0;
    for (let i = 0; i + 1 < xs.length; i++) {
      wind += xs[i][1];
      if (!wind) continue;
      for (let x = Math.max(0, Math.ceil(xs[i][0] - 0.5)); x < Math.min(g.w, xs[i + 1][0] - 0.5); x++) out[y * g.w + x] = 1;
    }
  }
  return out;
}

function hull(pts: readonly Vec2[]): Vec2[] {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Vec2[]) => {
    const h: Vec2[] = [];
    for (const q of list) {
      while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop();
      h.push(q);
    }
    h.pop();
    return h;
  };
  return [...half(p), ...half(p.slice().reverse())];
}

function erode(m: Uint8Array, g: Grid, n: number): Uint8Array {
  let cur = m;
  for (let it = 0; it < n; it++) {
    const next = new Uint8Array(cur.length);
    for (let y = 1; y < g.h - 1; y++)
      for (let x = 1; x < g.w - 1; x++) {
        const i = y * g.w + x;
        next[i] = cur[i] && cur[i - 1] && cur[i + 1] && cur[i - g.w] && cur[i + g.w] ? 1 : 0;
      }
    cur = next;
  }
  return cur;
}

function components(m: Uint8Array, g: Grid): number[][] {
  const seen = new Uint8Array(m.length);
  const out: number[][] = [];
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || seen[s]) continue;
    const c = [s];
    seen[s] = 1;
    for (let j = 0; j < c.length; j++) {
      const i = c[j];
      for (const t of [i - 1, i + 1, i - g.w, i + g.w])
        if (t >= 0 && t < m.length && m[t] && !seen[t]) {
          seen[t] = 1;
          c.push(t);
        }
    }
    out.push(c);
  }
  return out;
}

/** Share of the worst bay that the cut left open (1 = a letter with no bays). */
function worstBay(src: PieceSource, capMm: number): number {
  const run = runCut(src);
  const subject = run.subject!;
  const all = subject.flat();
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const pad = 2 * MM;
  const g: Grid = {
    x0: Math.min(...xs) - pad,
    y0: Math.min(...ys) - pad,
    w: Math.ceil(((Math.max(...xs) - Math.min(...xs) + 2 * pad) / MM) * RES),
    h: Math.ceil(((Math.max(...ys) - Math.min(...ys) + 2 * pad) / MM) * RES),
  };
  const ink = fill(subject, g, MM);
  const bays = fill([hull(all)], g, MM).map((v, i) => (v && !ink[i] ? 1 : 0));
  const core = erode(bays, g, Math.max(1, Math.round(0.035 * capMm * RES)));
  const paper = fill(run.cut.rings, g, MM);
  let worst = 1;
  for (const c of components(core, g)) {
    // (under 2.5 % of the cap square a dent is a detail no reader needs)
    if (c.length < 0.025 * capMm * capMm * RES * RES) continue;
    let open = 0;
    for (const i of c) if (!paper[i]) open++;
    worst = Math.min(worst, open / c.length);
  }
  return worst;
}

/** Letters of CHARS with a lost bay, as a share. */
async function lostShare(size: number, level: number, font = FONT): Promise<{ share: number; lost: string[] }> {
  const lost: string[] = [];
  let n = 0;
  for (const seed of SEEDS) {
    const pieces = await letteringPieces(CHARS, size, font, 'scissors', level, seed);
    expect(pieces.length).toBe(CHARS.length);
    n += pieces.length;
    pieces.forEach((p, i) => {
      const w = worstBay(p, size);
      if (w < (level < 0.4 ? 0.2 : 0.35)) lost.push(`${CHARS[i]}@${level}/${seed}:${w.toFixed(2)}`);
    });
  }
  return { share: lost.length / n, lost };
}

describe('cut-out lettering keeps its notches and counters from ladder .4 up', () => {
  for (const size of SIZES)
    it(`${size} mm capitals and digits`, { timeout: 120_000 }, async () => {
      const bad: string[] = [];
      for (const level of LEVELS) bad.push(...(await lostShare(size, level)).lost);
      expect(bad).toEqual([]);
    });

  // (headline is cut with a .5 mm margin, which by itself shuts the narrowest apertures)
  it('other cut fonts at Weekend crafter', { timeout: 120_000 }, async () => {
    const bad: string[] = [];
    for (const font of ['kinder-wobble', 'pinked-block']) bad.push(...(await lostShare(18, 0.5, font)).lost.map((x) => `${font} ${x}`));
    expect(bad).toEqual([]);
  });
});

/** Holes a letter has; every other one has none. A G, C or S with a hole is one whose mouth is shut: it reads as an O. (The 4 is the open one.) */
const HOLES: Record<string, number> = { A: 1, B: 2, D: 1, O: 1, P: 1, Q: 1, R: 1, a: 1, d: 1, o: 1, å: 2, '0': 1, '6': 1, '8': 2, '9': 1, Æ: 1, Å: 2, Ø: 2, ø: 2 };
/** A way in narrower than this counts as shut, mm. */
const SHUT_MM = 0.3;

/** Holes of a letter: as designed, as cut, and as cut when every way in under SHUT_MM is shut. */
function holesOf(src: PieceSource, capMm: number): { drawn: number; cut: number; shut: number; parts: number } {
  const run = runCut(src), res = Math.max(10, 90 / capMm), all = [...run.subject!.flat(), ...run.cut.rings.flat()];
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]), pad = MM;
  const g: Grid = { x0: Math.min(...xs) - pad, y0: Math.min(...ys) - pad, w: Math.ceil(((Math.max(...xs) - Math.min(...xs) + 2 * pad) / MM) * res), h: Math.ceil(((Math.max(...ys) - Math.min(...ys) + 2 * pad) / MM) * res) };
  const free = (rings: readonly Ring[]) => fill(rings, g, MM, res).map((v) => (v ? 0 : 1));
  // (all but the outside; a speck of a few pixels is where two outlines cross)
  const count = (m: Uint8Array) => components(m, g).filter((c) => c.length > 6).length - 1;
  const cut = free(run.cut.rings);
  const close = nearPaper(cut, g, (SHUT_MM / 2) * res), grown = cut.map((v, i) => (v && !close[i] ? 1 : 0));
  // (what is left of the rim of the raster is one piece with the outside)
  const parts = components(cut.map((v) => 1 - v), g).filter((c) => c.length > 6).length;
  return { drawn: count(free(run.subject!)), cut: count(cut), shut: count(grown), parts };
}

/** Every pixel within r of paper: a disc round each pixel of paper with a free one beside it (the nearest paper to a free pixel is always such a one). */
function nearPaper(free: Uint8Array, g: Grid, r: number): Uint8Array {
  const out = new Uint8Array(free.length), n = Math.ceil(r), disc: [number, number][] = [];
  for (let b = -n; b <= n; b++) for (let a = -n; a <= n; a++) if (a * a + b * b <= r * r) disc.push([a, b]);
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) {
    const i = y * g.w + x;
    if (free[i] || !((x && free[i - 1]) || (x + 1 < g.w && free[i + 1]) || (y && free[i - g.w]) || (y + 1 < g.h && free[i + g.w]))) continue;
    for (const [a, b] of disc) if (x + a >= 0 && x + a < g.w && y + b >= 0 && y + b < g.h) out[(y + b) * g.w + x + a] = 1;
  }
  return out;
}

describe('a letter keeps its holes and its open mouths, from 5 mm up', () => {
  const chars = CHARS + 'aegÅØø';
  const wrong = async (font: string, size: number, level: number, seeds = SEEDS, text = chars) => {
    const drawn: string[] = [], cut: string[] = [];
    for (const seed of seeds) {
      const pieces = await letteringPieces(text, size, font, 'scissors', level, seed);
      expect(pieces.length).toBe([...text].length);
      pieces.forEach((p, i) => {
        const h = holesOf(p, size), want = HOLES[text[i]] ?? 0, at = `${font} ${text[i]} ${size} mm @${level}/${seed}`;
        if (h.drawn !== want) drawn.push(`${at}: ${h.drawn}`);
        if (h.cut !== want || h.shut > want) cut.push(`${at}: ${h.cut}, ${h.shut}`);
      });
    }
    return { drawn, cut };
  };
  for (const size of [5, 8, 12, 20])
    it(`${size} mm: none lost from Weekend crafter up, only the odd one at Kindergarten`, { timeout: 120_000 }, async () => {
      for (const level of [0.5, 0.75, 1]) expect(await wrong(FONT, size, level)).toEqual({ drawn: [], cut: [] });
      const kinder = await wrong(FONT, size, 0.25);
      expect(kinder.drawn).toEqual([]);
      expect(kinder.cut.length / (SEEDS.length * chars.length), kinder.cut.join(' ')).toBeLessThan(0.125);
    });

  it('G, C and S of the other cut fonts are open', { timeout: 120_000 }, async () => {
    for (const font of ['kinder-wobble', 'pinked-block', 'origami-facet', 'stencil-cut'])
      for (const size of [5, 12]) expect(await wrong(font, size, 0.5, [1234], 'GCSg35')).toEqual({ drawn: [], cut: [] });
  });
});

describe('what stands over a bubble letter, and the round 4', () => {
  // [parts, holes]: an A with a ring on it, dots, an accent
  const WANT: Record<string, [number, number]> = { Å: [2, 2], Ä: [3, 1], Ö: [3, 1], Ø: [1, 2], É: [2, 0] }, text = Object.keys(WANT).join('');
  const got = async (size: number, level: number, font = 'puffy-layered', chars = text) => {
    const out: string[] = [];
    for (const seed of SEEDS) (await letteringPieces(chars, size, font, 'scissors', level, seed)).forEach((p, i) => { const h = holesOf(p, size); out.push(`${chars[i]} ${h.parts} ${h.cut}`); });
    return out;
  };
  const want = SEEDS.flatMap(() => [...text].map((c) => `${c} ${WANT[c].join(' ')}`));
  it('the ring, the dots and the accent stay apart from the letter and none is lost, from 5 mm up', { timeout: 120_000 }, async () => {
    for (const size of [5, 6, 8, 12]) for (const level of [0.5, 0.75, 1]) expect(await got(size, level), `${size} mm @${level}`).toEqual(want);
  });
  it('and the ring keeps its hole at Kindergarten from 6 mm', { timeout: 120_000 }, async () => {
    for (const size of [6, 8, 12]) for (const s of (await got(size, 0.25)).filter((x) => x.startsWith('Å'))) expect(s, `${size} mm`).toBe('Å 2 2');
  });
  it('a small child still makes one blob of an A and its ring', async () => {
    for (const s of (await got(8, 0)).filter((x) => x.startsWith('Å'))) expect(s.startsWith('Å 1')).toBe(true);
  });
  // (a stencil's own A is cut open by its bridge: the ring is what Å has more than A)
  it('and so in the other cut fonts: a ring with a hole, free of the letter', { timeout: 120_000 }, async () => {
    const of = async (font: string, size: number, level: number, ch: string) => (await got(size, level, font, ch)).map((s) => s.split(' ').slice(1).map(Number));
    for (const font of ['kinder-wobble', 'stencil-cut', 'snip-block', 'origami-facet']) for (const size of [12, 20]) for (const level of [0.25, 0.5, 1]) {
      const plain = await of(font, size, level, 'A');
      expect(await of(font, size, level, 'Å'), `${font} ${size} mm @${level}`).toEqual(plain.map(([parts, holes]) => [parts + 1, holes + 1]));
    }
  });
  it('the round 4 is open', { timeout: 120_000 }, async () => {
    for (const size of [5, 8, 12]) for (const level of [0.25, 0.5, 1]) for (const seed of SEEDS) for (const p of await letteringPieces('4', size, 'kinder-wobble', 'scissors', level, seed)) expect(holesOf(p, size), `${size} mm @${level}`).toMatchObject({ drawn: 0, cut: 0, shut: 0, parts: 1 });
  });
});

describe('a small child draws its letters shut', () => {
  // (Daycare letters are to stay really hard to read. The share of letters with a wrong hole or a shut mouth was 31 to 39 % on 23 Dec)
  for (const size of [5, 8, 12, 20])
    it(`${size} mm: about a third of the letters at Daycare, far fewer at Kindergarten`, { timeout: 120_000 }, async () => {
      const text = 'ABCDEGOQRS35689aegåøÅ', share = async (level: number) => {
        let bad = 0;
        for (const seed of SEEDS) (await letteringPieces(text, size, FONT, 'scissors', level, seed)).forEach((p, i) => { const h = holesOf(p, size), want = HOLES[text[i]] ?? 0; if (h.cut !== want || h.shut > want) bad++; });
        return bad / (SEEDS.length * text.length);
      };
      const daycare = await share(0), kinder = await share(0.25);
      expect(daycare).toBeGreaterThan(0.3);
      expect(kinder).toBeLessThan(0.5 * daycare);
    });
});

describe("a small child's lettering is hard to read, unevenly", () => {
  for (const size of SIZES)
    it(`${size} mm: many letters lost at Daycare, few at Kindergarten`, { timeout: 120_000 }, async () => {
      const daycare = (await lostShare(size, 0)).share, kinder = (await lostShare(size, 0.25)).share;
      expect(daycare).toBeGreaterThan(0.15);
      expect(daycare).toBeLessThan(0.8);
      expect(kinder).toBeLessThan(0.125);
      expect(kinder).toBeLessThan(daycare);
    });
});