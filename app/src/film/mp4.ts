/**
 * The smallest MP4 writer for one H.264 video track from WebCodecs chunks ('avc' format: length-prefixed NAL units, the
 * decoder description is the avcC box). The index comes before the data, so phones can start playing at once. Pure.
 */
export interface Sample {
  data: Uint8Array;
  /** Presentation time in frames. */
  frame: number;
  key: boolean;
}

type Part = Uint8Array | number[];

const join = (parts: Part[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) (out.set(p, at), (at += p.length));
  return out;
};
const u16 = (v: number): number[] => [(v >>> 8) & 255, v & 255];
const u32 = (v: number): number[] => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
const ascii = (s: string): number[] => Array.from(s, (c) => c.charCodeAt(0));
const zeros = (n: number): number[] => new Array<number>(n).fill(0);
const box = (type: string, ...body: Part[]): Uint8Array => {
  const data = join(body);
  return join([u32(data.length + 8), ascii(type), data]);
};
/** A full box: version and flags, then the body. */
const full = (type: string, version: number, flags: number, ...body: Part[]): Uint8Array => box(type, [version, (flags >>> 16) & 255, (flags >>> 8) & 255, flags & 255], ...body);
const MATRIX = [...u32(0x10000), ...u32(0), ...u32(0), ...u32(0), ...u32(0x10000), ...u32(0), ...u32(0), ...u32(0), ...u32(0x40000000)];
/** Ticks of one frame. */
const DELTA = 1000;

/** `samples` in decode order, the first one a key frame. */
export function writeMp4(samples: readonly Sample[], o: { width: number; height: number; fps: number; avcC: Uint8Array }): Uint8Array {
  const n = samples.length;
  const scale = o.fps * DELTA;
  const duration = n * DELTA;
  const ftyp = box('ftyp', ascii('isom'), u32(0x200), ascii('isom'), ascii('iso2'), ascii('avc1'), ascii('mp41'));
  const offsets = samples.map((s, i) => (s.frame - i) * DELTA);
  const keys = samples.flatMap((s, i) => (s.key ? [i + 1] : []));
  const avc1 = box('avc1', zeros(6), u16(1), zeros(16), u16(o.width), u16(o.height), u32(0x480000), u32(0x480000), u32(0), u16(1), zeros(32), u16(24), u16(0xffff), box('avcC', o.avcC));
  const moov = (dataAt: number): Uint8Array =>
    box(
      'moov',
      full('mvhd', 0, 0, u32(0), u32(0), u32(scale), u32(duration), u32(0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(2)),
      box(
        'trak',
        full('tkhd', 0, 3, u32(0), u32(0), u32(1), u32(0), u32(duration), zeros(8), u16(0), u16(0), u16(0), u16(0), MATRIX, u32(o.width * 65536), u32(o.height * 65536)),
        box(
          'mdia',
          full('mdhd', 0, 0, u32(0), u32(0), u32(scale), u32(duration), u16(0x55c4), u16(0)),
          full('hdlr', 0, 0, u32(0), ascii('vide'), zeros(12), ascii('video'), [0]),
          box(
            'minf',
            full('vmhd', 0, 1, zeros(8)),
            box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
            box(
              'stbl',
              full('stsd', 0, 0, u32(1), avc1),
              full('stts', 0, 0, u32(1), u32(n), u32(DELTA)),
              ...(offsets.some((v) => v !== 0) ? [full('ctts', 1, 0, u32(n), offsets.flatMap((v) => [...u32(1), ...u32(v >>> 0)]))] : []),
              full('stss', 0, 0, u32(keys.length), keys.flatMap(u32)),
              full('stsc', 0, 0, u32(1), u32(1), u32(n), u32(1)),
              full('stsz', 0, 0, u32(0), u32(n), samples.flatMap((s) => u32(s.data.length))),
              full('stco', 0, 0, u32(1), u32(dataAt)),
            ),
          ),
        ),
      ),
    );
  const at = ftyp.length + moov(0).length + 8;
  return join([ftyp, moov(at), box('mdat', ...samples.map((s) => s.data))]);
}
