/**
 * Pictures without the notes a camera or a photo program leaves in the file: where and when it was
 * taken, the camera, names, comments, an embedded preview, edit history.
 *
 * The picture itself is not encoded again: the parts of the file that hold the notes are cut out and
 * the rest is copied byte for byte. What stays: the pixels, the colour profile, and which way up the
 * picture is (a camera writes that as a note too, so a note with only that number is put back).
 *
 * JPEG, PNG, WebP and GIF are handled here. Any other picture (AVIF, BMP) is drawn again, which
 * leaves the notes behind as well (cleanImageBlob).
 *
 * Pure byte work in the first half: no DOM, so it runs in tests and workers.
 */

export type CleanFormat = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';

export interface Cleaned {
  format: CleanFormat;
  /** The file without the notes (the very same array when there was nothing to remove). */
  bytes: Uint8Array;
  /** How many bytes went. */
  removed: number;
}

const ascii = (b: Uint8Array, at: number, n: number): string => {
  let s = '';
  for (let i = at; i < at + n && i < b.length; i++) s += String.fromCharCode(b[i]);
  return s;
};
const startsWith = (b: Uint8Array, at: number, text: string): boolean => at + text.length <= b.length && ascii(b, at, text.length) === text;
const bytesOf = (text: string): Uint8Array => Uint8Array.from(text, (c) => c.charCodeAt(0));

function join(parts: Uint8Array[]): Uint8Array {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Which format the first bytes say this is (null: none of the four handled here). */
export function cleanFormatOf(b: Uint8Array): CleanFormat | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && b[0] === 0x89 && startsWith(b, 1, 'PNG\r\n\x1a\n')) return 'image/png';
  if (b.length >= 6 && (startsWith(b, 0, 'GIF87a') || startsWith(b, 0, 'GIF89a'))) return 'image/gif';
  if (b.length >= 12 && startsWith(b, 0, 'RIFF') && startsWith(b, 8, 'WEBP')) return 'image/webp';
  return null;
}

// ---------------------------------------------------------------------------
// Which way up (the one camera note that changes how the picture looks)
// ---------------------------------------------------------------------------

/**
 * The orientation number (1..8) of a TIFF block, as a camera writes it; 1 when there is none or the
 * block cannot be read. `at` is where the block starts ("II*\0" or "MM\0*").
 */
export function orientationOfTiff(b: Uint8Array, at: number, end = b.length): number {
  if (at + 8 > end) return 1;
  const little = b[at] === 0x49 && b[at + 1] === 0x49;
  const big = b[at] === 0x4d && b[at + 1] === 0x4d;
  if (!little && !big) return 1;
  const u16 = (o: number) => (little ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
  const u32 = (o: number) => (little ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0 : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0);
  if (u16(at + 2) !== 42) return 1;
  const ifd = at + u32(at + 4);
  if (ifd + 2 > end) return 1;
  const n = u16(ifd);
  for (let i = 0; i < n; i++) {
    const e = ifd + 2 + i * 12;
    if (e + 12 > end) return 1;
    if (u16(e) !== 0x0112) continue;
    const v = u16(e + 8);
    return v >= 1 && v <= 8 ? v : 1;
  }
  return 1;
}

/** A TIFF block that says only which way up the picture is. */
export function orientationTiff(orientation: number): Uint8Array {
  // big-endian header, one directory at offset 8 with one entry: tag 0x0112, type SHORT, count 1, the value
  return Uint8Array.from([0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation & 15, 0, 0, 0, 0, 0, 0]);
}

// ---------------------------------------------------------------------------
// JPEG
// ---------------------------------------------------------------------------

const EXIF_HEAD = 'Exif\0\0';

function cleanJpeg(b: Uint8Array): Uint8Array | null {
  const kept: Uint8Array[] = [];
  let orientation = 1;
  let i = 2;
  while (i + 1 < b.length) {
    if (b[i] !== 0xff) return null;
    while (i + 1 < b.length && b[i + 1] === 0xff) i++; // fill bytes before a marker
    if (i + 1 >= b.length) return null;
    const m = b[i + 1];
    if (m === 0xd9) {
      // the end of the picture: anything after it (a second picture, a film clip) is left out
      const head = b.subarray(0, 2);
      const turn = orientation !== 1 ? [jpegSegment(0xe1, join([bytesOf(EXIF_HEAD), orientationTiff(orientation)]))] : [];
      // a JFIF header stays first
      const first = kept.length && kept[0][1] === 0xe0 ? [kept[0]] : [];
      return join([head, ...first, ...turn, ...kept.slice(first.length), b.subarray(i, i + 2)]);
    }
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
      kept.push(b.subarray(i, i + 2));
      i += 2;
      continue;
    }
    if (i + 4 > b.length) return null;
    const len = (b[i + 2] << 8) | b[i + 3];
    const end = i + 2 + len;
    if (len < 2 || end > b.length) return null;
    if (m === 0xda) {
      // a scan: its header, then the picture data up to the next marker
      let j = end;
      for (; j + 1 < b.length; j++) {
        if (b[j] !== 0xff) continue;
        const x = b[j + 1];
        if (x !== 0 && x !== 0xff && !(x >= 0xd0 && x <= 0xd7)) break;
      }
      if (j + 1 >= b.length) return null; // cut short: no end marker
      kept.push(b.subarray(i, j));
      i = j;
      continue;
    }
    const data = i + 4;
    let keep = true;
    if (m === 0xe0) keep = startsWith(b, data, 'JFIF\0'); // not JFXX, which is a small preview
    else if (m === 0xe1) {
      keep = false;
      if (startsWith(b, data, EXIF_HEAD)) {
        const o = orientationOfTiff(b, data + 6, end);
        if (o !== 1) orientation = o;
      }
    } else if (m === 0xe2) keep = startsWith(b, data, 'ICC_PROFILE\0');
    else if (m === 0xee) keep = startsWith(b, data, 'Adobe'); // says how the colours are stored
    else if ((m >= 0xe3 && m <= 0xef) || m === 0xfe) keep = false; // other program notes, comments
    if (keep) kept.push(b.subarray(i, end));
    i = end;
  }
  return null;
}

function jpegSegment(marker: number, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(4 + data.length);
  out[0] = 0xff;
  out[1] = marker;
  out[2] = (data.length + 2) >> 8;
  out[3] = (data.length + 2) & 255;
  out.set(data, 4);
  return out;
}

// ---------------------------------------------------------------------------
// PNG
// ---------------------------------------------------------------------------

/** What a PNG needs to look the same: the picture, its palette and transparency, colour, animation. */
const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'sBIT', 'bKGD', 'pHYs', 'cICP', 'mDCV', 'cLLI', 'acTL', 'fcTL', 'fdAT']);

let crcTable: Uint32Array | null = null;
export function crc32(b: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, data.length);
  out.set(bytesOf(type), 4);
  out.set(data, 8);
  v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function cleanPng(b: Uint8Array): Uint8Array | null {
  const kept: Uint8Array[] = [b.subarray(0, 8)];
  let orientation = 1;
  let firstData = -1;
  let i = 8;
  while (i + 12 <= b.length) {
    const len = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
    const type = ascii(b, i + 4, 4);
    const end = i + 12 + len;
    if (end > b.length) return null;
    if (type === 'IEND') {
      kept.push(b.subarray(i, end));
      if (orientation !== 1 && firstData > 0) kept.splice(firstData, 0, pngChunk('eXIf', orientationTiff(orientation)));
      return join(kept);
    }
    if (PNG_KEEP.has(type)) {
      if (type === 'IDAT' && firstData < 0) firstData = kept.length;
      kept.push(b.subarray(i, end));
    } else if (type === 'eXIf') {
      const o = orientationOfTiff(b, i + 8, i + 8 + len);
      if (o !== 1) orientation = o;
    } else if (type.charCodeAt(0) < 97) return null; // a part the picture cannot do without, and that is not known here
    i = end;
  }
  return null;
}

// ---------------------------------------------------------------------------
// WebP
// ---------------------------------------------------------------------------

const WEBP_KEEP = new Set(['VP8 ', 'VP8L', 'ALPH', 'ANIM', 'ANMF', 'ICCP']);

function riffChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + data.length + (data.length & 1));
  out.set(bytesOf(type), 0);
  new DataView(out.buffer).setUint32(4, data.length, true);
  out.set(data, 8);
  return out;
}

function cleanWebp(b: Uint8Array): Uint8Array | null {
  const kept: Uint8Array[] = [];
  let header: Uint8Array | null = null;
  let orientation = 1;
  let i = 12;
  let sawPicture = false;
  while (i + 8 <= b.length) {
    const type = ascii(b, i, 4);
    const len = (b[i + 4] | (b[i + 5] << 8) | (b[i + 6] << 16) | (b[i + 7] << 24)) >>> 0;
    const end = i + 8 + len;
    if (end > b.length) return null;
    const padded = Math.min(b.length, end + (len & 1));
    if (type === 'VP8X') {
      if (len < 10 || header) return null;
      header = b.slice(i, padded);
    } else if (WEBP_KEEP.has(type)) {
      if (type !== 'ICCP' && type !== 'ANIM') sawPicture = true;
      kept.push(b.subarray(i, padded));
    } else if (type === 'EXIF') {
      // some writers put "Exif\0\0" in front of the block
      const at = startsWith(b, i + 8, EXIF_HEAD) ? i + 14 : i + 8;
      const o = orientationOfTiff(b, at, end);
      if (o !== 1) orientation = o;
    }
    i = padded;
    // the plain form of the file is one picture part and nothing else
    if (!header && sawPicture) break;
  }
  if (!sawPicture) return null;
  const parts: Uint8Array[] = [];
  if (header) {
    // the header lists what the file holds: bit 3 = camera notes, bit 2 = XMP notes
    header[8] = (header[8] & ~0x0c) | (orientation !== 1 ? 0x08 : 0);
    parts.push(header, ...kept);
    if (orientation !== 1) parts.push(riffChunk('EXIF', orientationTiff(orientation)));
  } else parts.push(...kept);
  const body = join(parts);
  const out = new Uint8Array(12 + body.length);
  out.set(bytesOf('RIFF'), 0);
  new DataView(out.buffer).setUint32(4, 4 + body.length, true);
  out.set(bytesOf('WEBP'), 8);
  out.set(body, 12);
  return out;
}

// ---------------------------------------------------------------------------
// GIF
// ---------------------------------------------------------------------------

/** Program blocks a GIF needs: how often an animation repeats, and a colour profile. */
const GIF_APPS = new Set(['NETSCAPE2.0', 'ANIMEXTS1.0', 'ICCRGBG1012']);

function cleanGif(b: Uint8Array): Uint8Array | null {
  if (b.length < 13) return null;
  let i = 13;
  if (b[10] & 0x80) i += 3 * (1 << ((b[10] & 7) + 1));
  if (i > b.length) return null;
  const kept: Uint8Array[] = [b.subarray(0, i)];
  /** The end of a run of sub-blocks starting at `at` (after its closing zero), or -1. */
  const subBlocks = (at: number): number => {
    while (at < b.length) {
      const n = b[at];
      at += 1 + n;
      if (n === 0) return at <= b.length ? at : -1;
    }
    return -1;
  };
  while (i < b.length) {
    const kind = b[i];
    if (kind === 0x3b) {
      kept.push(b.subarray(i, i + 1));
      return join(kept);
    }
    if (kind === 0x2c) {
      if (i + 10 > b.length) return null;
      let at = i + 10;
      if (b[i + 9] & 0x80) at += 3 * (1 << ((b[i + 9] & 7) + 1));
      const end = subBlocks(at + 1); // one byte (code size), then the picture data
      if (end < 0) return null;
      kept.push(b.subarray(i, end));
      i = end;
    } else if (kind === 0x21) {
      if (i + 2 > b.length) return null;
      const label = b[i + 1];
      const end = subBlocks(i + 2);
      if (end < 0) return null;
      let keep = label === 0xf9 || label === 0x01; // timing and transparency; drawn text
      if (label === 0xff) keep = b[i + 2] === 11 && GIF_APPS.has(ascii(b, i + 3, 11));
      if (keep) kept.push(b.subarray(i, end));
      i = end;
    } else return null;
  }
  return null;
}

// ---------------------------------------------------------------------------

/**
 * The picture file without camera and program notes, or null when it is not one of the four formats
 * handled here or its structure cannot be followed (the caller then draws the picture again).
 */
export function cleanImageBytes(b: Uint8Array): Cleaned | null {
  const format = cleanFormatOf(b);
  if (!format) return null;
  let out: Uint8Array | null = null;
  try {
    out = format === 'image/jpeg' ? cleanJpeg(b) : format === 'image/png' ? cleanPng(b) : format === 'image/webp' ? cleanWebp(b) : cleanGif(b);
  } catch {
    out = null;
  }
  if (!out) return null;
  if (out.length === b.length) {
    let same = true;
    for (let i = 0; i < out.length && same; i++) same = out[i] === b[i];
    if (same) return { format, bytes: b, removed: 0 };
  }
  return { format, bytes: out, removed: b.length - out.length };
}

/** For bytes on their way into or out of a card file: cleaned when they are a picture this module knows, else as they are. */
export function cleanedOrSame(bytes: Uint8Array, mime: string): Uint8Array {
  if (!mime.startsWith('image/')) return bytes;
  return cleanImageBytes(bytes)?.bytes ?? bytes;
}

// ---------------------------------------------------------------------------
// Blobs (browser)
// ---------------------------------------------------------------------------

async function drawnAgain(blob: Blob): Promise<Blob | null> {
  if (typeof createImageBitmap !== 'function' || typeof OffscreenCanvas === 'undefined') return null;
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(blob);
  } catch {
    return null;
  }
  try {
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(bmp, 0, 0);
    // see-through pictures stay PNG; photos become JPEG
    let alpha = false;
    if (blob.type !== 'image/jpeg') {
      const w = Math.min(256, bmp.width);
      const h = Math.max(1, Math.round((bmp.height * w) / bmp.width));
      const s = new OffscreenCanvas(w, h);
      const sc = s.getContext('2d', { willReadFrequently: true })!;
      sc.drawImage(bmp, 0, 0, w, h);
      const d = sc.getImageData(0, 0, w, h).data;
      for (let i = 3; i < d.length && !alpha; i += 4) alpha = d[i] < 250;
    }
    return await c.convertToBlob(alpha ? { type: 'image/png' } : { type: 'image/jpeg', quality: 0.92 });
  } finally {
    bmp.close();
  }
}

/** A stored picture without the notes, never drawn again (so its format stays what the card says it is). */
export async function cleanStoredBlob(blob: Blob): Promise<Blob> {
  if (!blob.type.startsWith('image/')) return blob;
  const done = cleanImageBytes(new Uint8Array(await blob.arrayBuffer()));
  return !done || done.removed === 0 ? blob : new Blob([done.bytes as Uint8Array<ArrayBuffer>], { type: blob.type });
}

/**
 * A picture blob without camera and program notes. JPEG, PNG, WebP and GIF keep their pixels exactly;
 * other picture formats are drawn again. The same blob comes back when there was nothing to remove,
 * and when it is not a picture.
 */
export async function cleanImageBlob(blob: Blob): Promise<Blob> {
  if (!blob.type.startsWith('image/')) return blob;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const done = cleanImageBytes(bytes);
  if (done) return done.removed === 0 ? blob : new Blob([done.bytes as Uint8Array<ArrayBuffer>], { type: blob.type || done.format });
  // a bitmap file (BMP) has no place for notes
  if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) return blob;
  return (await drawnAgain(blob)) ?? blob;
}
