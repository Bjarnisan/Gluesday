/** A scene too large for one binding of its triangles (fit.ts): in halves only where it must be, read back as it was, the program otherwise as ever. */
import { describe, expect, it } from 'vitest';
import { allBlack, ATTR_BYTES, fitOf, halvesOf, splitAt, TRI_BYTES } from '../fit';
import { packSheets } from '../pack';
import { NEEDS, type Need } from '../photo/needs';
import type { Quality } from '../quality';
import type { RtMesh } from '../scene';
import { splitTris, traceWgsl } from '../shaders';

const MB256 = 268435456, GB = 1 << 30;

describe('what fits the graphics card', () => {
  it('a card of the crowded card\'s size: in halves where a binding is 256 MB and 10 buffers may be bound, else said beforehand', () => {
    // (7,086,165 triangles: 340 MB of them and 454 MB of their attributes)
    const crowded = { nodes: 40e6, tris: 7086165 * TRI_BYTES, attrs: 7086165 * ATTR_BYTES };
    expect(fitOf(crowded, { binding: GB, buffers: 8 })).toBe('whole');
    expect(fitOf(crowded, { binding: MB256, buffers: 16 })).toBe('split');
    expect(fitOf(crowded, { binding: MB256, buffers: 8 })).toBe('too big');
    expect(fitOf({ ...crowded, nodes: MB256 + 1 }, { binding: MB256, buffers: 16 })).toBe('too big');
    const over = Math.ceil((2 * MB256) / ATTR_BYTES) + 16;
    expect(fitOf({ nodes: 1e6, tris: over * TRI_BYTES, attrs: over * ATTR_BYTES }, { binding: MB256, buffers: 16 })).toBe('too big');
    expect(fitOf({ nodes: 1e6, tris: 1e6, attrs: 2e6 }, { binding: MB256, buffers: 8 })).toBe('whole');
  });

  it('the halves begin on a whole number of 256 bytes and the first fits one binding', () => {
    for (const b of [MB256, 134217728, 1e8, GB]) {
      const at = splitAt(b);
      expect((at * TRI_BYTES) % 256).toBe(0);
      expect((at * ATTR_BYTES) % 256).toBe(0);
      expect(at * ATTR_BYTES).toBeLessThanOrEqual(b);
      expect((at + 16) * ATTR_BYTES).toBeGreaterThan(b);
    }
  });

  it('one scene packed, then in halves, put together again: the same bytes', () => {
    // (a strip of a few hundred triangles over one another, as sheets are)
    const meshes: RtMesh[] = Array.from({ length: 3 }, (_, m) => {
      const n = 40, positions = new Float32Array(n * 2 * 3), normals = new Float32Array(n * 2 * 3), indices: number[] = [];
      for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) {
        positions.set([i * 0.7 + m, j * 3 + Math.sin(i) * 0.2, m * 0.1 + 0.01 * i], (i * 2 + j) * 3);
        normals.set([0, 0, 1], (i * 2 + j) * 3);
      }
      for (let i = 0; i + 1 < n; i++) indices.push(2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3);
      return { positions, normals, uvs: new Float32Array(n * 2 * 2), indices: new Uint32Array(indices), material: m };
    });
    const p = packSheets(meshes, [0, 0, 0]);
    expect(p.count).toBeGreaterThan(200);
    const bytes = (a: Float32Array) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    const joined = (x: Float32Array, y: Float32Array) => { const out = new Uint8Array(x.byteLength + y.byteLength); out.set(bytes(x)); out.set(bytes(y), x.byteLength); return out; };
    for (const at of [16, 64, 96, p.count - (p.count % 16), p.count + 32]) {
      const h = halvesOf(p, at);
      expect(joined(...h.tris)).toEqual(bytes(p.tris));
      expect(joined(...h.attrs)).toEqual(bytes(p.attrs));
      expect(h.tris[0].length / (TRI_BYTES / 4)).toBe(Math.min(at, p.count));
      expect(h.attrs[0].length / (ATTR_BYTES / 4)).toBe(Math.min(at, p.count));
    }
  });
});

/** Back from triAt(x) / attrAt(x) to tris[x] / attrs[x], and the declarations as they were. */
function joinedBack(code: string): string {
  let c = code
    .replace(/@group\(0\) @binding\(2\) var<storage, read> tris0: array<Tri>;\n@group\(0\) @binding\(17\)[^\n]*\nfn triAt[^\n]*/, '@group(0) @binding(2) var<storage, read> tris: array<Tri>;')
    .replace(/@group\(0\) @binding\(3\) var<storage, read> attrs0: array<Attr>;\n@group\(0\) @binding\(18\)[^\n]*\nfn attrAt[^\n]*/, '@group(0) @binding(3) var<storage, read> attrs: array<Attr>;');
  for (const [fn, name] of [['triAt', 'tris'], ['attrAt', 'attrs']]) {
    let out = '', from = 0;
    for (;;) {
      const k = c.indexOf(`${fn}(`, from);
      if (k < 0) break;
      let depth = 0, close = k + fn.length;
      for (; close < c.length; close++) if (c[close] === '(') depth++; else if (c[close] === ')' && --depth === 0) break;
      out += c.slice(from, k) + `${name}[${c.slice(k + fn.length + 1, close)}]`;
      from = close + 1;
    }
    c = out + c.slice(from);
  }
  return c;
}

describe('the program in halves', () => {
  const kinds: [Quality, ReadonlySet<Need> | undefined][] = [['live', undefined], ['photo', new Set(NEEDS)], ['photo', new Set()]];

  it('is the program as ever, every tris[i] and attrs[i] read through triAt and attrAt, and nothing else changed', () => {
    for (const [q, needs] of kinds) {
      const plain = traceWgsl(q, needs), split = traceWgsl(q, needs, undefined, 4194304);
      expect(split).toBe(splitTris(plain, 4194304));
      expect(split).not.toMatch(/\btris\[|\battrs\[/);
      expect(split).toContain('fn triAt(i: u32) -> Tri { if (i < 4194304u) { return tris0[i]; } return tris1[i - 4194304u]; }');
      expect(split).toContain('@group(0) @binding(18) var<storage, read> attrs1: array<Attr>;');
      expect(split.split('triAt(').length - 1, q).toBe(plain.split(/\btris\[/).length - 1 + 1);
      expect(joinedBack(split)).toBe(plain);
    }
  });

  it('only when asked for: the program of every other card has none of it', () => {
    for (const [q, needs] of kinds) {
      const plain = traceWgsl(q, needs);
      expect(plain).toBe(traceWgsl(q, needs, undefined, undefined));
      expect(plain).not.toMatch(/triAt|attrAt|tris0|attrs1|binding\(17\)|binding\(18\)/);
    }
  });
});

describe('a picture black all over', () => {
  it('is told from a dark one', () => {
    expect(allBlack(new Uint8Array(4 * 50))).toBe(true);
    const dark = new Uint8Array(4 * 50);
    dark[4 * 31 + 2] = 1;
    expect(allBlack(dark)).toBe(false);
    // (the alpha does not count)
    expect(allBlack(new Uint8Array(4 * 50).map((_, i) => (i % 4 === 3 ? 255 : 0)))).toBe(true);
  });
});
