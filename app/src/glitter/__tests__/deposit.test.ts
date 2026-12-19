/**
 * The GLS1 deposit codec, the content-hash id, the cache and the decode registry (lane G1): round trip, re-encode
 * identity, size budgets, hostile input, LRU floor.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { mulberry32 } from '../../util/random';
import {
  addLattice,
  cloneDeposit,
  decodeDeposit,
  DepositError,
  depositCounts,
  emptyDeposit,
  encodeDeposit,
  inkOfKey,
  latticeDims,
  latticeKey,
  MAX_LATTICES,
  tryDecodeDeposit,
  type Deposit,
} from '../deposit/format';
import { depositIdOf } from '../deposit/hash';
import { DepositCache, depositCache, glitterEpoch, isBadDeposit, resetGlitterRegistry, startDecode, whenGlitterReady } from '../deposit/cache';
import { blow, bareField, fieldOfGlue, pourAlong, pourCover, A6, letteringStrokes, sameBytes } from './simHelpers';

function randomDeposit(seed: number, lattices = 2): Deposit {
  const r = mulberry32(seed);
  const d = emptyDeposit(105, 148);
  const kinds: [string, string, number][] = [['gold', 'gold', 0.2], ['red:medium', 'red', 0.5], ['blue:chunky', 'blue', 1]];
  for (let k = 0; k < lattices; k++) {
    const [key, ink, pitch] = kinds[k % 3];
    const l = addLattice(d, k < 3 ? key : `${key}${k}`, ink, pitch);
    for (let i = 0; i < l.data.length; i++) {
      const v = r();
      l.data[i] = v < 0.8 ? 0 : v < 0.9 ? 1 : v < 0.95 ? 2 : (Math.floor(r() * 8) << 2) | (r() < 0.3 ? 1 : 0);
    }
  }
  d.offCard = Math.floor(r() * 1e6);
  return d;
}

describe('GLS1 codec', () => {
  it('lattice sizes follow the card and the pitch: A6 fine 525 x 740, medium 210 x 296, chunky 105 x 148', () => {
    expect(latticeDims(10500, 14800, 20)).toEqual({ w: 525, h: 740 });
    expect(latticeDims(10500, 14800, 50)).toEqual({ w: 210, h: 296 });
    expect(latticeDims(10500, 14800, 100)).toEqual({ w: 105, h: 148 });
    const d = emptyDeposit(105, 148);
    expect(addLattice(d, 'gold', 'gold', 0.2).data.length).toBe(388500);
  });

  it('round trips every slot, key, colour, pitch, card size and the off-card count', () => {
    for (let s = 1; s <= 4; s++) {
      const d = randomDeposit(s, 3);
      const back = decodeDeposit(encodeDeposit(d));
      expect(back.wMm).toBe(d.wMm);
      expect(back.hMm).toBe(d.hMm);
      expect(back.offCard).toBe(d.offCard);
      expect(back.lattices.map((l) => [l.key, l.ink, l.pitchMm, l.w, l.h])).toEqual(d.lattices.map((l) => [l.key, l.ink, l.pitchMm, l.w, l.h]));
      back.lattices.forEach((l, i) => expect(sameBytes(l.data, d.lattices[i].data)).toBe(true));
    }
  });

  it('re-encoding the decoded deposit gives the same bytes (and so the same id)', () => {
    const d = randomDeposit(9, 3);
    const a = encodeDeposit(d);
    const b = encodeDeposit(decodeDeposit(a));
    expect(sameBytes(a, b)).toBe(true);
    expect(depositIdOf(a)).toBe(depositIdOf(b));
  });

  it('the id is gd + 16 hex, stable, and changes with one bit', () => {
    const a = encodeDeposit(randomDeposit(2, 1));
    expect(depositIdOf(a)).toMatch(/^gd[0-9a-f]{16}$/);
    expect(depositIdOf(a)).toBe(depositIdOf(a.slice()));
    const b = a.slice();
    b[b.length - 1] ^= 1;
    expect(depositIdOf(b)).not.toBe(depositIdOf(a));
    expect(depositIdOf(new Uint8Array(0))).toMatch(/^gd[0-9a-f]{16}$/);
  });

  it('an empty deposit is a few dozen bytes; an empty lattice is a few bytes', () => {
    const d = emptyDeposit(105, 148);
    expect(encodeDeposit(d).length).toBeLessThan(24);
    addLattice(d, 'gold', 'gold', 0.2);
    expect(encodeDeposit(d).length).toBeLessThan(60);
  });

  it('a noisy lattice falls back to raw and stays within one byte per slot', () => {
    const d = randomDeposit(3, 1);
    const bytes = encodeDeposit(d);
    expect(bytes.length).toBeLessThanOrEqual(388500 + 80);
  });

  it('refuses a lattice that does not match the card, a bad id and too many lattices', () => {
    const d = emptyDeposit(105, 148);
    const l = addLattice(d, 'gold', 'gold', 0.2);
    l.data = new Uint8Array(10);
    expect(() => encodeDeposit(d)).toThrow(DepositError);
    const e = emptyDeposit(105, 148);
    for (let i = 0; i < MAX_LATTICES; i++) addLattice(e, `k${i}`, 'gold', 1);
    expect(() => addLattice(e, 'x', 'gold', 1)).toThrow(DepositError);
    const f = emptyDeposit(105, 148);
    addLattice(f, 'bad id', 'gold', 1);
    expect(() => encodeDeposit(f)).toThrow(DepositError);
  });

  it('keys and colours', () => {
    expect(latticeKey('gold', 'fine')).toBe('gold');
    expect(latticeKey('gold', 'medium')).toBe('gold:medium');
    expect(latticeKey('red', 'chunky')).toBe('red:chunky');
    expect(inkOfKey('red:chunky')).toBe('red');
    expect(inkOfKey('gold')).toBe('gold');
  });
});

describe('GLS1 decode is hostile-input safe', () => {
  const good = encodeDeposit(randomDeposit(5, 2));

  it('rejects bad magic, an unknown version, an empty and a one-byte file', () => {
    expect(() => decodeDeposit(new Uint8Array(0))).toThrow(DepositError);
    expect(() => decodeDeposit(new Uint8Array(1))).toThrow(DepositError);
    const m = good.slice();
    m[0] = 0x58;
    expect(() => decodeDeposit(m)).toThrow(/not glitter/);
    const v = good.slice();
    v[4] = 9;
    expect(() => decodeDeposit(v)).toThrow(/version 9/);
    const v2 = good.slice();
    v2[4] = 0;
    expect(tryDecodeDeposit(v2)).toBeNull();
  });

  it('rejects every truncation of a good file with a DepositError (never another error)', () => {
    for (let n = 0; n < good.length; n += Math.max(1, Math.floor(good.length / 400))) {
      let err: unknown = null;
      try {
        decodeDeposit(good.slice(0, n));
      } catch (e) {
        err = e;
      }
      expect(err, `length ${n}`).toBeInstanceOf(DepositError);
    }
  });

  it('rejects extra bytes, a size that does not fit, reserved bits and a run that overflows', () => {
    const extra = new Uint8Array(good.length + 1);
    extra.set(good);
    expect(() => decodeDeposit(extra)).toThrow(DepositError);
    // a card size of 0.5 m x 0.5 m with a huge claimed lattice count of pitch 0.1 mm
    const big = emptyDeposit(1000, 1000);
    const hdr = encodeDeposit(big);
    expect(hdr.length).toBeLessThan(40);
    const evil = new Uint8Array([0x47, 0x4c, 0x53, 0x31, 1, 0xa0, 0x86, 0x01, 0x00, 0xa0, 0x86, 0x01, 0x00, 0, 0, 0, 0, 8, ...Array.from({ length: 8 }, () => [1, 0x61, 1, 0x61, 10, 0, 0, 5, 0, 0, 0, 0x00, 0xff, 0xff, 0xff, 0xff, 0x0f]).flat()]);
    expect(tryDecodeDeposit(evil)).toBeNull();
    const d = emptyDeposit(105, 148);
    const l = addLattice(d, 'gold', 'gold', 1);
    l.data[0] = 0x20; // a reserved bit
    const bytes = encodeDeposit(d);
    expect(() => decodeDeposit(bytes)).toThrow(/slot value/);
  });

  it('survives random byte damage: a DepositError or a valid deposit, nothing else, quickly', () => {
    const r = mulberry32(77);
    const t0 = performance.now();
    for (let k = 0; k < 400; k++) {
      const b = good.slice();
      const hits = 1 + Math.floor(r() * 6);
      for (let h = 0; h < hits; h++) b[Math.floor(r() * Math.min(b.length, r() < 0.5 ? 80 : b.length))] = Math.floor(r() * 256);
      const d = tryDecodeDeposit(b);
      if (d) expect(depositCounts(d).held).toBeGreaterThanOrEqual(0);
    }
    expect(performance.now() - t0).toBeLessThan(8000);
  });

  it('random garbage never decodes and never throws anything else', () => {
    const r = mulberry32(5);
    for (let k = 0; k < 300; k++) {
      const n = Math.floor(r() * 64);
      const b = new Uint8Array(n);
      for (let i = 0; i < n; i++) b[i] = Math.floor(r() * 256);
      if (n > 4 && r() < 0.5) b.set([0x47, 0x4c, 0x53, 0x31], 0);
      expect(() => tryDecodeDeposit(b)).not.toThrow();
    }
  });
});

describe('deposit sizes (docs/GLITTER.md 1.4: at most 150 KB typical, 400 KB worst)', () => {
  it('lettering, fine, one ink, after the pour and after the blow', () => {
    const field = fieldOfGlue();
    const p = pourCover(field, 1);
    const afterPour = encodeDeposit(p.deposit).length;
    const b = blow(p.deposit, field, 2, 0.5);
    const afterBlow = encodeDeposit(b.deposit).length;
    expect(afterBlow).toBeLessThan(150 * 1024);
    expect(afterPour).toBeLessThan(400 * 1024);
  });

  it('whole A6 covered with glue, Amount 6, fine: poured, then blown at Daycare', () => {
    const strokes = [10, 30, 50, 70, 90, 110, 130].map((y) => ({ points: [[0, y], [105, y]] as [number, number][], widthMm: 24 }));
    const field = fieldOfGlue(strokes);
    const p = pourCover(field, 3, { amount: 6, skill: 0 });
    expect(encodeDeposit(p.deposit).length).toBeLessThan(400 * 1024);
    const b = blow(p.deposit, field, 4, 0);
    expect(encodeDeposit(b.deposit).length).toBeLessThan(400 * 1024);
  }, 60000);
});

describe('DepositCache', () => {
  afterEach(() => resetGlitterRegistry());

  it('is an LRU of 8 at least, and never smaller than the number of visible glitter layers', () => {
    const c = new DepositCache();
    const mk = () => emptyDeposit(10, 10);
    for (let i = 0; i < 12; i++) c.put(`gd${i}`, mk());
    expect(c.size()).toBe(8);
    expect(c.has('gd0')).toBe(false);
    expect(c.has('gd11')).toBe(true);
    c.get('gd4'); // recently used
    c.put('gd99', mk());
    expect(c.has('gd4')).toBe(true);
    expect(c.has('gd5')).toBe(false);
    c.setFloor(20);
    for (let i = 0; i < 30; i++) c.put(`x${i}`, mk());
    expect(c.size()).toBe(20);
    expect(c.capacity()).toBeGreaterThanOrEqual(20);
    c.setFloor(1);
    expect(c.capacity()).toBeGreaterThanOrEqual(8);
  });

  it('a 12 layer card does not thrash: every layer\'s deposit stays', () => {
    const c = new DepositCache();
    c.setFloor(12);
    for (let i = 0; i < 12; i++) c.put(`gd${i}`, emptyDeposit(10, 10));
    for (let round = 0; round < 3; round++) for (let i = 0; i < 12; i++) expect(c.get(`gd${i}`)).toBeDefined();
  });

  it('decodes a blob in the background, bumps the epoch, and whenGlitterReady waits for it', async () => {
    const d = randomDeposit(11, 1);
    const blob = new Blob([encodeDeposit(d).slice().buffer as ArrayBuffer]);
    const e0 = glitterEpoch();
    const p = startDecode('gdaaaaaaaaaaaaaaaa', blob);
    expect(startDecode('gdaaaaaaaaaaaaaaaa', blob)).toBe(p); // one decode per id
    await whenGlitterReady();
    expect(glitterEpoch()).toBe(e0 + 1);
    expect(depositCache.get('gdaaaaaaaaaaaaaaaa')?.offCard).toBe(d.offCard);
    await whenGlitterReady(); // nothing in flight: resolves at once
  });

  it('a bad blob is remembered as bad, resolves null, and is not retried', async () => {
    const r = await startDecode('gdbbbbbbbbbbbbbbbb', new Blob([new Uint8Array([1, 2, 3])]));
    expect(r).toBeNull();
    expect(isBadDeposit('gdbbbbbbbbbbbbbbbb')).toBe(true);
    const e = glitterEpoch();
    await startDecode('gdbbbbbbbbbbbbbbbb', new Blob([new Uint8Array([1, 2, 3])]));
    expect(glitterEpoch()).toBe(e);
  });
});

describe('clone', () => {
  it('cloneDeposit is deep', () => {
    const d = randomDeposit(1, 2);
    const c = cloneDeposit(d);
    c.lattices[0].data[0] ^= 4;
    expect(c.lattices[0].data[0]).not.toBe(d.lattices[0].data[0]);
    expect(c.offCard).toBe(d.offCard);
  });
});

// keep helper imports referenced (used by other test files)
void [bareField, pourAlong, A6, letteringStrokes];
