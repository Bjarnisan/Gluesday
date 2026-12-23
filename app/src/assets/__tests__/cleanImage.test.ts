/**
 * Pictures are kept without camera and program notes. The test files here are put together by hand,
 * part by part, with made-up notes ("TEST-PLACE" and so on): no real photo is used.
 */
import { describe, expect, it } from 'vitest';
import { cleanFormatOf, cleanImageBytes, cleanedOrSame, crc32, orientationOfTiff, orientationTiff, pngChunk } from '../cleanImage';

const text = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0));
const cat = (...parts: (Uint8Array | number[])[]): Uint8Array => {
  const all = parts.map((p) => (p instanceof Uint8Array ? p : Uint8Array.from(p)));
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};
const hasBytes = (hay: Uint8Array, n: Uint8Array): boolean => {
  outer: for (let i = 0; i + n.length <= hay.length; i++) {
    for (let j = 0; j < n.length; j++) if (hay[i + j] !== n[j]) continue outer;
    return true;
  }
  return false;
};
const has = (hay: Uint8Array, needle: string): boolean => hasBytes(hay, text(needle));

/** A camera's note block (little-endian) with an orientation, a camera name and a pointer to a position block. */
function cameraTiff(orientation: number): Uint8Array {
  const b = new Uint8Array(8 + 2 + 3 * 12 + 4 + 40);
  const v = new DataView(b.buffer);
  b.set([0x49, 0x49, 42, 0, 8, 0, 0, 0]);
  v.setUint16(8, 3, true);
  const entry = (i: number, tag: number, type: number, count: number, value: number) => {
    const at = 10 + i * 12;
    v.setUint16(at, tag, true);
    v.setUint16(at + 2, type, true);
    v.setUint32(at + 4, count, true);
    v.setUint32(at + 8, value, true);
  };
  entry(0, 0x010f, 2, 12, 50); // maker, text at offset 50
  entry(1, 0x0112, 3, 1, orientation);
  entry(2, 0x8825, 4, 1, 62); // position block
  b.set(text('TEST-CAMERA\0'), 50);
  b.set(text('TEST-PLACE'), 62);
  return b;
}

const seg = (marker: number, data: Uint8Array): Uint8Array => cat([0xff, marker, (data.length + 2) >> 8, (data.length + 2) & 255], data);

/** A JPEG-shaped file: every kind of note a camera or a photo program writes, around made-up picture data. */
function jpegWithNotes(orientation: number): { file: Uint8Array; picture: Uint8Array[] } {
  const dqt = seg(0xdb, Uint8Array.from({ length: 65 }, (_, i) => i));
  const sof = seg(0xc0, Uint8Array.from([8, 0, 2, 0, 3, 1, 1, 0x11, 0]));
  const dht = seg(0xc4, Uint8Array.from({ length: 20 }, (_, i) => i));
  // picture data with a stuffed FF 00, a restart marker and a fill byte inside
  const scan = cat(seg(0xda, Uint8Array.from([1, 1, 0, 0, 63, 0])), [0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56, 0xff, 0x00, 0x78]);
  const icc = seg(0xe2, cat(text('ICC_PROFILE\0'), [1, 1], text('made-up colour profile')));
  const adobe = seg(0xee, cat(text('Adobe'), [0, 100, 0, 0, 0, 0, 1]));
  const file = cat(
    [0xff, 0xd8],
    seg(0xe0, cat(text('JFIF\0'), [1, 1, 0, 0, 1, 0, 1, 0, 0])),
    seg(0xe0, cat(text('JFXX\0'), text('TEST-SMALL-PREVIEW'))),
    seg(0xe1, cat(text('Exif\0\0'), cameraTiff(orientation))),
    seg(0xe1, text('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>TEST-OWNER-NAME</x:xmpmeta>')),
    icc,
    seg(0xe2, cat(text('MPF\0'), text('TEST-SECOND-PICTURE-INDEX'))),
    seg(0xed, cat(text('Photoshop 3.0\0'), text('TEST-CAPTION'))),
    adobe,
    seg(0xfe, text('TEST-COMMENT')),
    dqt,
    sof,
    dht,
    scan,
    [0xff, 0xd9],
    text('TEST-FILM-CLIP-AFTER-THE-PICTURE'),
  );
  return { file, picture: [dqt, sof, dht, scan, icc, adobe] };
}

const NOTES = ['TEST-PLACE', 'TEST-CAMERA', 'TEST-SMALL-PREVIEW', 'TEST-OWNER-NAME', 'TEST-SECOND-PICTURE-INDEX', 'TEST-CAPTION', 'TEST-COMMENT', 'TEST-FILM-CLIP'];

describe('camera notes: JPEG', () => {
  it('removes position, camera, names, comments, previews and what follows the picture', () => {
    const { file } = jpegWithNotes(1);
    for (const n of NOTES) expect(has(file, n), n).toBe(true);
    const out = cleanImageBytes(file)!;
    expect(out.format).toBe('image/jpeg');
    for (const n of NOTES) expect(has(out.bytes, n), n).toBe(false);
    expect(has(out.bytes, 'Exif')).toBe(false);
    expect(out.removed).toBe(file.length - out.bytes.length);
    expect(out.removed).toBeGreaterThan(200);
  });

  it('keeps the picture data, the colour profile and the colour note byte for byte', () => {
    const { file, picture } = jpegWithNotes(1);
    const out = cleanImageBytes(file)!.bytes;
    for (const part of picture) expect(hasBytes(out, part)).toBe(true);
    expect([...out.subarray(0, 4)]).toEqual([0xff, 0xd8, 0xff, 0xe0]); // still starts with its JFIF header
    expect([...out.subarray(-2)]).toEqual([0xff, 0xd9]);
  });

  it('keeps which way up the picture is, and nothing else from the camera', () => {
    for (const o of [3, 6, 8]) {
      const out = cleanImageBytes(jpegWithNotes(o).file)!.bytes;
      let at = -1;
      for (let i = 0; i < out.length && at < 0; i++) if (has(out.subarray(i, i + 6), 'Exif\0\0')) at = i;
      expect(at).toBeGreaterThan(0);
      expect(orientationOfTiff(out, at + 6)).toBe(o);
      for (const n of NOTES) expect(has(out, n), n).toBe(false);
      // the note that stays is the 26 bytes that hold the one number
      expect((out[at - 2] << 8) | out[at - 1]).toBe(2 + 6 + 26);
    }
  });

  it('cleaning a clean file changes nothing', () => {
    for (const o of [1, 6]) {
      const once = cleanImageBytes(jpegWithNotes(o).file)!.bytes;
      const twice = cleanImageBytes(once)!;
      expect(twice.removed).toBe(0);
      expect(twice.bytes).toBe(once);
    }
  });

  it('a file that is cut short, or has a stray byte between two parts, loses its notes all the same', () => {
    const { file, picture } = jpegWithNotes(6);
    const cut = cleanImageBytes(file.subarray(0, file.length - 40))!; // ends inside the picture data
    for (const n of NOTES) expect(has(cut.bytes, n), n).toBe(false);
    expect(hasBytes(cut.bytes, picture[0])).toBe(true);
    expect(orientationOfTiff(cut.bytes, cut.bytes.indexOf(0x4d, 20))).toBe(6);
    // one byte that belongs to nothing, right after the first header
    const stray = cat(file.subarray(0, 20), [0x00], file.subarray(20));
    const done = cleanImageBytes(stray)!;
    for (const n of NOTES) expect(has(done.bytes, n), n).toBe(false);
    for (const part of picture) expect(hasBytes(done.bytes, part)).toBe(true);
    // nothing of a picture in it at all
    expect(cleanImageBytes(Uint8Array.from([0xff, 0xd8, 0xff]))).toBeNull();
    expect(cleanImageBytes(cat([0xff, 0xd8], seg(0xe1, cat(text('Exif\0\0'), text('TEST-PLACE')))))).toBeNull();
  });

  it('the first header goes along without the small preview it may hold', () => {
    const scan = cat(seg(0xda, Uint8Array.from([1, 1, 0, 0, 63, 0])), [0x12, 0x34]);
    const header = cat(text('JFIF\0'), [1, 2, 1, 0, 72, 0, 72, 2, 1], text('TEST-SMALL-PREVIEW'));
    const out = cleanImageBytes(cat([0xff, 0xd8], seg(0xe0, header), scan, [0xff, 0xd9]))!.bytes;
    expect(has(out, 'TEST-SMALL-PREVIEW')).toBe(false);
    // version 1.2, 72 dots per inch, a preview of 0 by 0
    expect([...out.subarray(0, 20)]).toEqual([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 2, 1, 0, 72, 0, 72, 0, 0]);
    expect(hasBytes(out, scan)).toBe(true);
  });

  it('a file of very many tiny parts takes no longer than its size', () => {
    const n = 1_000_000;
    const flood = new Uint8Array(4 + n * 2 + 8);
    flood.set([0xff, 0xd8]);
    flood.set([0xff, 0xda, 0, 2], 2);
    for (let i = 0; i < n; i++) flood.set([0xff, 0xd0 + (i & 7)], 6 + i * 2);
    flood.set([0xff, 0xd9], 6 + n * 2);
    const t = performance.now();
    const done = cleanImageBytes(flood.subarray(0, 8 + n * 2))!;
    expect(done.removed).toBe(0);
    expect(performance.now() - t).toBeLessThan(1500);
    // the same for a GIF of a million empty text blocks
    const gif = new Uint8Array(13 + n * 3 + 1);
    gif.set(text('GIF89a'));
    for (let i = 0; i < n; i++) gif.set([0x21, 0x01, 0], 13 + i * 3);
    gif[13 + n * 3] = 0x3b;
    const t2 = performance.now();
    expect(cleanImageBytes(gif)!.removed).toBe(0);
    expect(performance.now() - t2).toBeLessThan(1500);
  });
});

describe('camera notes: PNG', () => {
  const SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const ihdr = pngChunk('IHDR', Uint8Array.from([0, 0, 0, 2, 0, 0, 0, 3, 8, 2, 0, 0, 0]));
  const idat = pngChunk('IDAT', Uint8Array.from([1, 2, 3, 4, 5, 6, 7]));
  const iccp = pngChunk('iCCP', cat(text('profile\0'), [0, 9, 9, 9]));
  const end = pngChunk('IEND', new Uint8Array(0));
  const png = (orientation: number) =>
    cat(
      SIG,
      ihdr,
      iccp,
      pngChunk('tEXt', text('Author\0TEST-OWNER-NAME')),
      pngChunk('iTXt', text('XML:com.adobe.xmp\0\0\0\0\0<x>TEST-PLACE</x>')),
      pngChunk('zTXt', text('Comment\0\0TEST-COMMENT')),
      pngChunk('tIME', Uint8Array.from([7, 234, 12, 22, 9, 30, 0])),
      pngChunk('eXIf', cameraTiff(orientation)),
      pngChunk('prVW', text('TEST-PROGRAM-NOTE')),
      idat,
      end,
      text('TEST-AFTER-THE-END'),
    );

  it('removes text, time and camera notes, keeps picture and colour profile', () => {
    const out = cleanImageBytes(png(1))!;
    expect(out.format).toBe('image/png');
    for (const n of ['TEST-OWNER-NAME', 'TEST-PLACE', 'TEST-COMMENT', 'TEST-CAMERA', 'TEST-PROGRAM-NOTE', 'TEST-AFTER-THE-END', 'tIME', 'eXIf']) expect(has(out.bytes, n), n).toBe(false);
    expect(out.bytes).toEqual(cat(SIG, ihdr, iccp, idat, end));
  });

  it('keeps which way up it is, with a correct checksum, before the picture data', () => {
    const out = cleanImageBytes(png(6))!.bytes;
    const note = pngChunk('eXIf', orientationTiff(6));
    expect(out).toEqual(cat(SIG, ihdr, iccp, note, idat, end));
    expect(new DataView(note.buffer).getUint32(note.length - 4)).toBe(crc32(note.subarray(4, note.length - 4)));
    expect(cleanImageBytes(out)!.removed).toBe(0);
  });

  it('gives up when a part it does not know is one the picture needs', () => {
    expect(cleanImageBytes(cat(SIG, ihdr, pngChunk('XYZa', text('x')), idat, end))).toBeNull();
  });

  it('a file that is cut short loses its notes all the same', () => {
    const whole = png(1);
    const cut = whole.subarray(0, whole.length - end.length - 18 - 5); // ends inside the picture data
    const out = cleanImageBytes(cut)!;
    for (const n of ['TEST-OWNER-NAME', 'TEST-PLACE', 'TEST-COMMENT', 'TEST-CAMERA', 'TEST-PROGRAM-NOTE']) expect(has(out.bytes, n), n).toBe(false);
    expect(out.bytes).toEqual(cat(SIG, ihdr, iccp, idat.subarray(0, idat.length - 5)));
    // cut before any picture data: nothing to keep
    expect(cleanImageBytes(cat(SIG, ihdr, pngChunk('tEXt', text('Author\0TEST-OWNER-NAME'))))).toBeNull();
  });

  it('the checksum is the standard one', () => {
    expect(crc32(text('IEND'))).toBe(0xae426082);
  });
});

describe('camera notes: WebP', () => {
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(8 + data.length + (data.length & 1));
    out.set(text(type));
    new DataView(out.buffer).setUint32(4, data.length, true);
    out.set(data, 8);
    return out;
  };
  const riff = (...chunks: Uint8Array[]) => {
    const body = cat(...chunks);
    const head = new Uint8Array(12);
    head.set(text('RIFF'));
    new DataView(head.buffer).setUint32(4, 4 + body.length, true);
    head.set(text('WEBP'), 8);
    return cat(head, body);
  };
  const vp8 = chunk('VP8 ', Uint8Array.from([9, 8, 7, 6, 5]));
  const iccp = chunk('ICCP', text('made-up profile'));
  const vp8x = (flags: number) => chunk('VP8X', Uint8Array.from([flags, 0, 0, 0, 1, 0, 0, 2, 0, 0]));

  it('removes camera and XMP notes and says so in the header', () => {
    const file = riff(vp8x(0x20 | 0x08 | 0x04), iccp, vp8, chunk('EXIF', cameraTiff(1)), chunk('XMP ', text('<x>TEST-OWNER-NAME</x>')));
    const out = cleanImageBytes(file)!;
    expect(out.format).toBe('image/webp');
    expect(out.bytes).toEqual(riff(vp8x(0x20), iccp, vp8));
    expect(cleanImageBytes(out.bytes)!.removed).toBe(0);
  });

  it('keeps which way up it is', () => {
    const file = riff(vp8x(0x08), vp8, chunk('EXIF', cat(text('Exif\0\0'), cameraTiff(8))));
    const out = cleanImageBytes(file)!.bytes;
    expect(out).toEqual(riff(vp8x(0x08), vp8, chunk('EXIF', orientationTiff(8))));
    expect(has(out, 'TEST-PLACE')).toBe(false);
  });

  it('a plain file is its one picture part, without anything after it', () => {
    const out = cleanImageBytes(riff(vp8, chunk('EXIF', cameraTiff(6))))!;
    expect(out.bytes).toEqual(riff(vp8));
    expect(cleanImageBytes(riff(vp8))!.removed).toBe(0);
  });
});

describe('camera notes: GIF', () => {
  const head = cat(text('GIF89a'), [2, 0, 2, 0, 0x80, 0, 0], [0, 0, 0, 255, 255, 255]);
  const loop = cat([0x21, 0xff, 11], text('NETSCAPE2.0'), [3, 1, 0, 0, 0]);
  const timing = [0x21, 0xf9, 4, 0, 10, 0, 0, 0];
  const frame = cat([0x2c, 0, 0, 0, 0, 2, 0, 2, 0, 0], [2, 3, 0x84, 0x51, 0x05, 0]);
  it('removes comments and program notes, keeps frames, timing and looping', () => {
    const file = cat(head, loop, [0x21, 0xfe, 12], text('TEST-COMMENT'), [0], [0x21, 0xff, 11], text('XMP DataXMP'), [10], text('TEST-PLACE'), [0], timing, frame, timing, frame, [0x3b], text('TEST-AFTER'));
    const out = cleanImageBytes(file)!;
    expect(out.format).toBe('image/gif');
    expect(out.bytes).toEqual(cat(head, loop, timing, frame, timing, frame, [0x3b]));
    expect(cleanImageBytes(out.bytes)!.removed).toBe(0);
  });
});

describe('camera notes: other bytes', () => {
  it('knows the four formats by their first bytes, whatever the name says', () => {
    expect(cleanFormatOf(text('GIF89a......'))).toBe('image/gif');
    expect(cleanFormatOf(text('hello, not a picture'))).toBeNull();
    expect(cleanImageBytes(text('hello, not a picture'))).toBeNull();
  });
  it('bytes that are not a known picture pass unchanged', () => {
    const sound = text('RIFF....WAVEfmt ');
    expect(cleanedOrSame(sound, 'audio/wav')).toBe(sound);
    const odd = text('????');
    expect(cleanedOrSame(odd, 'image/png')).toBe(odd);
    const { file } = jpegWithNotes(1);
    expect(has(cleanedOrSame(file, 'image/jpeg'), 'TEST-PLACE')).toBe(false);
  });
  it('the bytes say what a file is, not the type a card gives it', () => {
    const { file } = jpegWithNotes(1);
    for (const type of ['application/octet-stream', 'image/avif', '']) expect(has(cleanedOrSame(file, type), 'TEST-PLACE'), type).toBe(false);
  });
});
