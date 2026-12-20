import { describe, expect, it } from 'vitest';
import { sniffMime } from '../photos';

const b = (...v: number[]) => new Uint8Array(v);

describe('sniffMime: the bytes win over the file name', () => {
  it('knows the common formats', () => {
    expect(sniffMime(b(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
    expect(sniffMime(b(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe('image/png');
    expect(sniffMime(b(0x47, 0x49, 0x46, 0x38, 0x39, 0x61))).toBe('image/gif');
    expect(sniffMime(b(0x42, 0x4d, 0, 0))).toBe('image/bmp');
    expect(sniffMime(b(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50))).toBe('image/webp');
  });
  it('flags HEIC pretending to be a .jpg, and AVIF as itself', () => {
    const ftyp = (brand: string) => b(0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, ...[...brand].map((c) => c.charCodeAt(0)));
    expect(sniffMime(ftyp('heic'))).toBe('heic');
    expect(sniffMime(ftyp('mif1'))).toBe('heic');
    expect(sniffMime(ftyp('avif'))).toBe('image/avif');
  });
  it('returns null for unknown bytes', () => {
    expect(sniffMime(b(1, 2, 3, 4))).toBeNull();
    expect(sniffMime(b())).toBeNull();
  });
});
