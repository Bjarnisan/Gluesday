/**
 * Speed work may never change what a saved card looks like: the cut, the tear, the burn's piece fields and the glue maps,
 * over many seeds, hands (skill) and glues, hashed bit for bit. The values were taken before the speed work of 27 Dec 2026.
 */
import { describe, expect, it } from 'vitest';
import { cutPiece } from '../../cut';
import { circleRing, lookFor, maskFromRings, source, starRing, TOOLS, treeRing, MM } from '../../cut/__tests__/fixtures';
import { meetAt, type Meet, type MeetOn } from '../../glue/hotSim/meet';
import { otherThan, roundingSums, type Fn } from '../../diag/rounding';
import { groundOf } from '../../glue/hotSim/over';
import { pressPiece } from '../../glue/hotSim/press';
import type { GlueTypeId } from '../../model/types';
import { mulberry32 } from '../../util/random';
import { rasterizePiece } from '../rasterize';

const SKILLS = [0, 0.25, 0.5, 0.75, 1];
const GLUES: GlueTypeId[] = ['none', 'glue-stick', 'pva', 'hot-glue', 'foam-pads', 'tape-corners', 'glitter-glue'];
const S = 150;
const MASKS = [
  maskFromRings([treeRing(S, 20, 20)], S + 40, S + 40),
  maskFromRings([circleRing(95, 95, 70)], 190, 190),
  maskFromRings([starRing(95, 95, 80, 34), circleRing(95, 95, 14).reverse()], 190, 190),
];
const pxPerMm = MM / 2.5;

/**
 * The functions of the engine these values were taken with: V8's own, as in Node 22 and 24, but for `pow`, which is that computer's C library
 * and is not noted. (Worked out on 31 Dec 2026 from which tools come out the same elsewhere: with the `pow` of Node 24 on Linux all but
 * deckle.) Not to be written anew to get green.
 */
const TAKEN_WITH: Partial<Record<Fn, string>> = {
  sin: 'f406df39c7d367d2', cos: 'bceaab136e915e17', tan: '5facc7dc1ee30e3e', asin: '3a56ee1a181ba8e8',
  acos: 'e364d440966ee82e', atan: 'a155fdf3be738306', atan2: '3eaedb489d5fc6cc', exp: 'a4b9d437e3331420',
  log: '6815234db4c04013', log2: '422dcea327f9da6a', tanh: '8bf500a566c508b9', cbrt: '90cd86cc4e8c5935',
  hypot: '418f44d1e436ee78',
};

/** `pow` of engines that are known not to be that one: Node 22 (V8's own), Node 24 on Linux. */
const OTHER_POW = ['7a6153778eab658c', 'e2163cddc2c93b43'];

/** What is to be said when a value differs: whether this engine is another one, and in what. The code is to blame only when it is not. */
function engineNote(): string {
  const sums = roundingSums(), odd: Fn[] = [...otherThan(TAKEN_WITH, sums), ...(OTHER_POW.includes(sums.pow) ? (['pow'] as const) : [])];
  const { version, platform, arch } = (globalThis as unknown as { process: { version: string; platform: string; arch: string } }).process, here = `Node ${version}, ${platform} ${arch}`;
  return odd.length
    ? `ANOTHER ENGINE (${here}): ${odd.join(', ')} round${odd.length > 1 ? '' : 's'} otherwise than where these values were taken, so this says nothing about the code. Run it there.`
    : `The functions round here (${here}) as where these values were taken, as far as is known: the code has changed the cut, unless this was never green on this computer. Then it is its pow (${sums.pow}).`;
}

/** Runs `check`; when it fails, that comes first. */
function withEngineNote(check: () => void): void {
  try {
    check();
  } catch (e) {
    if (e instanceof Error) e.message = `${engineNote()}\n${e.message}`;
    throw e;
  }
}

/** SHA-256 over all the pieces given to it, one after another. */
function hasher(): { update(d: string | Uint8Array): void; digest(): Promise<string> } {
  const parts: Uint8Array[] = [];
  return {
    update: (d) => { parts.push(typeof d === 'string' ? new TextEncoder().encode(d) : d.slice()); },
    digest: async () => {
      const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
      parts.reduce((at, p) => { all.set(p, at); return at + p.length; }, 0);
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', all)), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 20);
    },
  };
}

function hashOf(tool: (typeof TOOLS)[number]): Promise<string> {
  const h = hasher();
  SKILLS.forEach((skill, a) => {
    GLUES.forEach((glue, b) => {
      const look = lookFor(tool, skill, { seed: 7 + a * 31 + b });
      look.glue = { ...look.glue, type: glue };
      const seed = 1234 + a * 977 + b * 131;
      const src = source(MASKS[(a + b) % MASKS.length], look, { seed });
      const cut = cutPiece(src, pxPerMm);
      h.update(JSON.stringify(cut));
      if (!cut.rings.length) return;
      const p = rasterizePiece(src, cut, pxPerMm);
      for (const d of [p.albedo.data, p.fields, p.glue]) if (d) h.update(new Uint8Array(d.buffer, d.byteOffset, d.byteLength));
      h.update(JSON.stringify([p.x, p.y, p.width, p.height, p.pad, p.rings, p.version, p.creases ?? null]));
    });
  });
  return h.digest();
}

/** The walk round every ring, as meetAt did it for every piece before the box check. */
function walked(on: MeetOn, x: number, y: number): Meet {
  for (let i = on.pieces.length - 1; i >= 0; i--) {
    let odd = false;
    for (const r of on.pieces[i].rings)
      for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
        const [ax, ay] = r[a], [bx, by] = r[b];
        if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
      }
    if (odd) return on.pieces[i].meet;
  }
  return on.base;
}

describe('the paper under the glue', () => {
  it('is the same with the box check, also on corners and box edges, and after a piece is added', () => {
    const rnd = mulberry32(5);
    const on: MeetOn = { base: { wander: 0, tan: 1, soak: 0 }, pieces: [] };
    const piece = (n: number): void => {
      const cx = rnd() * 80 - 10, cy = rnd() * 60 - 10, R = 2 + rnd() * 20;
      const ring = (k: number, rr: number): [number, number][] => Array.from({ length: k }, (_, i) => [cx + rr * (0.4 + 0.6 * rnd()) * Math.cos((i / k) * 2 * Math.PI), cy + rr * (0.4 + 0.6 * rnd()) * Math.sin((i / k) * 2 * Math.PI)]);
      // (some with a hole, some with square sides, so that points can lie exactly along an edge)
      const rings: [number, number][][] = n % 3 === 0 ? [[[cx, cy], [cx + R, cy], [cx + R, cy + R], [cx, cy + R]]] : [ring(3 + Math.floor(rnd() * 40), R), ...(n % 3 === 1 ? [ring(8, R * 0.3)] : [])];
      on.pieces.push({ rings, meet: { wander: n + 1, tan: 1, soak: 0 } });
    };
    let asked = 0, hit = 0;
    for (let round = 0; round < 3; round++) {
      for (let n = 0; n < 25; n++) piece(n);
      const points: [number, number][] = Array.from({ length: 4000 }, () => [rnd() * 110 - 25, rnd() * 90 - 25]);
      for (const p of on.pieces)
        for (const r of p.rings) {
          const xs = r.map((q) => q[0]), ys = r.map((q) => q[1]);
          for (const x of [Math.min(...xs), Math.max(...xs), r[0][0], r[1][0]])
            for (const y of [Math.min(...ys), Math.max(...ys), r[0][1], r[1][1]]) points.push([x, y], [x - 1e-7, y], [x + 1e-7, y]);
        }
      for (const [x, y] of points) {
        const want = walked(on, x, y);
        asked++;
        if (want !== on.base) hit++;
        if (meetAt(on, x, y) !== want) throw new Error(`differs at ${x}, ${y}`);
      }
    }
    expect(asked).toBeGreaterThan(20_000);
    expect(hit).toBeGreaterThan(3000);
  }, 60_000);
});

describe('the ground the pieces make under glue', () => {
  it('is bit for bit what it was, pieces in, across and outside the field', async () => {
    const rnd = mulberry32(11);
    const h = hasher();
    for (let round = 0; round < 40; round++) {
      const pieces = Array.from({ length: 12 }, () => {
        const cx = rnd() * 140 - 40, cy = rnd() * 120 - 40, R = 1 + rnd() * 25, k = 3 + Math.floor(rnd() * 30);
        const rings: [number, number][][] = [Array.from({ length: k }, (_, i) => [cx + R * (0.5 + rnd() / 2) * Math.cos((i / k) * 2 * Math.PI), cy + R * (0.5 + rnd() / 2) * Math.sin((i / k) * 2 * Math.PI)])];
        return { rings, pressing: 0, mm: 0.1 + rnd(), raise: rnd() < 0.3 ? rnd() * 3 : 0 };
      });
      const g = groundOf(pieces, rnd() * 10, rnd() * 10, 40 + Math.floor(rnd() * 120), 30 + Math.floor(rnd() * 90), 0.5);
      h.update(new Uint8Array(g.top.buffer));
      h.update(g.air);
    }
    expect(await h.digest()).toMatchInlineSnapshot(`"a2381b826ba5915f7240"`);
  });
});

describe('a piece pressed onto hot glue', () => {
  it('leaves the glue bit for bit as it did', async () => {
    const rnd = mulberry32(3);
    const h = hasher();
    for (let round = 0; round < 6; round++) {
      const w = 40 + Math.floor(rnd() * 50), ht = 30 + Math.floor(rnd() * 40), n = w * ht;
      const thick = new Float32Array(n), under = new Uint8Array(n);
      for (let j = Math.floor(ht * 0.15); j < ht * 0.85; j++) for (let i = Math.floor(w * 0.15); i < w * 0.85; i++) under[j * w + i] = 1;
      for (let b = 0; b < 6; b++) {
        const cx = rnd() * w, cy = rnd() * ht, R = 3 + rnd() * 10, tall = 0.3 + rnd() * 2;
        for (let j = 0; j < ht; j++) for (let i = 0; i < w; i++) { const r = Math.hypot(i - cx, j - cy) / R; if (r < 1) thick[j * w + i] += tall * (1 - r * r); }
      }
      const out = pressPiece(w, ht, 0.5, thick, under, { pressing: rnd(), skill: rnd(), seed: round, paperMm: 0.3 });
      h.update(new Uint8Array(out.thick.buffer));
      h.update(new Uint8Array(out.over.buffer));
      h.update(JSON.stringify([out.plate, out.gapLow, out.gapHigh, out.volumeOut, out.squeezed, out.onTop, out.force, out.steps]));
    }
    expect(await h.digest()).toMatchInlineSnapshot(`"fc762121f6a0dbc80874"`);
  }, 300_000);
});

describe('cut and glue stay bit for bit', () => {
  it('over every tool, five hands and seven glues', async () => {
    const cuts = Object.fromEntries(await Promise.all(TOOLS.map(async (t) => [t, await hashOf(t)] as const)));
    withEngineNote(() => expect(cuts).toMatchInlineSnapshot(`
      {
        "burned": "8dafe1d627417bcdeb5d",
        "deckle": "46eaf82dc9e68f1bfe50",
        "folded": "707f20e396a96b797f5b",
        "knife": "bc56174e7bb2e8ac1c2f",
        "laser": "2778d4df4c376cb6e2d2",
        "pinking": "1561a7f0dff36af57298",
        "scissors": "6f90aa027e1f50e0bb4d",
        "torn": "3765112e201574494dc4",
      }
    `));
  }, 120_000);
});
