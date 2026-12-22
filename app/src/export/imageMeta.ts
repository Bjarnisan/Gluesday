/**
 * The physical size of an exported picture: DPI written into PNG (pHYs) and JPEG (JFIF density) files, so that a print
 * program knows how large the card is. The browser's encoders do not do this. Pure: bytes in, bytes out.
 */

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** PNG stores pixels per metre. 300 dpi = 11811. */
export function pxPerMetre(dpi: number): number {
  return Math.round(dpi / 0.0254);
}

let crcTable: Uint32Array | null = null;
function crc32(b: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
const u32 = (b: Uint8Array, at: number) => new DataView(b.buffer, b.byteOffset + at, 4).getUint32(0);

export interface PngChunk {
  type: string;
  /** Offset of the chunk (its length field) in the file, and of the byte after its CRC. */
  start: number;
  end: number;
}

export function pngChunks(png: Uint8Array): PngChunk[] {
  if (png.length < 8 || PNG_SIG.some((v, i) => png[i] !== v)) throw new Error('not a PNG file');
  const out: PngChunk[] = [];
  for (let at = 8; at + 12 <= png.length; ) {
    const end = at + 12 + u32(png, at);
    out.push({ type: ascii(png, at + 4, 4), start: at, end });
    at = end;
  }
  return out;
}

function concat(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** The same PNG with one pHYs chunk (right after IHDR) saying `dpi`. */
export function setPngDpi(png: Uint8Array, dpi: number): Uint8Array<ArrayBuffer> {
  const chunks = pngChunks(png);
  if (chunks[0]?.type !== 'IHDR') throw new Error('PNG without IHDR');
  const phys = new Uint8Array(21);
  const dv = new DataView(phys.buffer);
  dv.setUint32(0, 9);
  phys.set([0x70, 0x48, 0x59, 0x73], 4); // 'pHYs'
  dv.setUint32(8, pxPerMetre(dpi));
  dv.setUint32(12, pxPerMetre(dpi));
  phys[16] = 1; // unit: metre
  dv.setUint32(17, crc32(phys.subarray(4, 17)));
  const rest = chunks.slice(1).filter((c) => c.type !== 'pHYs').map((c) => png.subarray(c.start, c.end));
  return concat([png.subarray(0, chunks[0].end), phys, ...rest]);
}

/** The DPI a PNG states, or null when it states none. */
export function pngDpi(png: Uint8Array): number | null {
  const c = pngChunks(png).find((x) => x.type === 'pHYs');
  if (!c || png[c.start + 16] !== 1) return null;
  return u32(png, c.start + 8) * 0.0254;
}

/** Where the JFIF APP0 segment starts, or -1. */
function jfifAt(jpg: Uint8Array): number {
  if (jpg[0] !== 0xff || jpg[1] !== 0xd8) throw new Error('not a JPEG file');
  for (let at = 2; at + 4 <= jpg.length && jpg[at] === 0xff; ) {
    const marker = jpg[at + 1];
    if (marker === 0xda) break;
    const len = (jpg[at + 2] << 8) | jpg[at + 3];
    if (marker === 0xe0 && ascii(jpg, at + 4, 5) === 'JFIF\0') return at;
    at += 2 + len;
  }
  return -1;
}

/** The same JPEG with its JFIF density set to `dpi` (the segment is added when the file has none). */
export function setJpegDpi(jpg: Uint8Array, dpi: number): Uint8Array<ArrayBuffer> {
  const d = Math.min(65535, Math.max(1, Math.round(dpi)));
  const density = [1, d >> 8, d & 255, d >> 8, d & 255]; // unit: dots per inch
  const at = jfifAt(jpg);
  if (at >= 0) {
    const out = new Uint8Array(jpg);
    out.set(density, at + 11);
    return out;
  }
  const app0 = new Uint8Array([0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, ...density, 0, 0]);
  return concat([jpg.subarray(0, 2), app0, jpg.subarray(2)]);
}

/** The DPI a JPEG states, or null when it states none (no JFIF segment, or an aspect ratio only). */
export function jpegDpi(jpg: Uint8Array): number | null {
  const at = jfifAt(jpg);
  if (at < 0) return null;
  const unit = jpg[at + 11];
  const x = (jpg[at + 12] << 8) | jpg[at + 13];
  return unit === 1 ? x : unit === 2 ? x * 2.54 : null;
}
