/**
 * The smallest MP4 writer for one H.264 video track from WebCodecs chunks ('avc' format: length-prefixed NAL units, the
 * decoder description is the avcC box) and optionally one AAC-LC track, interleaved a second at a time. The index comes
 * before the data, so phones can start playing at once. Pure.
 */
export interface Sample {
  data: Uint8Array;
  /** Presentation time in frames. */
  frame: number;
  key: boolean;
}

export interface AudioTrack {
  /** AAC frames of 1024 samples each. */
  frames: readonly Uint8Array[];
  /** The AudioSpecificConfig (the encoder's decoder description). */
  config: Uint8Array;
  sampleRate: number;
  channels: number;
  /** Samples of sound that play. */
  samples: number;
  /** Samples the encoder put in front: an edit list makes players skip them. */
  delay: number;
  bitrate: number;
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

/** An MPEG-4 descriptor: tag, length, body. */
const descriptor = (tag: number, ...body: Part[]): Uint8Array => {
  const data = join(body);
  return join([[tag, data.length], data]);
};

/** `samples` in decode order, the first one a key frame. */
export function writeMp4(samples: readonly Sample[], o: { width: number; height: number; fps: number; avcC: Uint8Array; audio?: AudioTrack }): Uint8Array {
  const n = samples.length;
  const scale = o.fps * DELTA;
  const duration = n * DELTA;
  const a = o.audio;
  const ftyp = box('ftyp', ascii('isom'), u32(0x200), ascii('isom'), ascii('iso2'), ascii('avc1'), ascii('mp41'));
  const offsets = samples.map((s, i) => (s.frame - i) * DELTA);
  const keys = samples.flatMap((s, i) => (s.key ? [i + 1] : []));
  const avc1 = box('avc1', zeros(6), u16(1), zeros(16), u16(o.width), u16(o.height), u32(0x480000), u32(0x480000), u32(0), u16(1), zeros(32), u16(24), u16(0xffff), box('avcC', o.avcC));

  // ---- the data: a second of picture, a second of sound, and so on ---------------------------------------------------------
  interface Run {
    count: number;
    at: number;
  }
  const video: Run[] = [], audio: Run[] = [];
  const parts: Uint8Array[] = [];
  let at = 0, vi = 0, ai = 0;
  const take = (runs: Run[], data: readonly Uint8Array[]): void => {
    if (!data.length) return;
    runs.push({ count: data.length, at });
    for (const d of data) (parts.push(d), (at += d.length));
  };
  for (let second = 1; vi < n || (a && ai < a.frames.length); second++) {
    const v = samples.slice(vi, second * o.fps);
    take(video, v.map((s) => s.data));
    vi += v.length;
    if (!a) continue;
    const upTo = vi >= n ? a.frames.length : Math.ceil((second * a.sampleRate) / 1024);
    const f = a.frames.slice(ai, upTo);
    take(audio, f);
    ai += f.length;
  }

  const chunkTables = (runs: Run[], dataAt: number): Uint8Array[] => [
    full('stsc', 0, 0, u32(runs.length), runs.flatMap((r, i) => [...u32(i + 1), ...u32(r.count), ...u32(1)])),
    full('stco', 0, 0, u32(runs.length), runs.flatMap((r) => u32(dataAt + r.at))),
  ];
  const tkhd = (id: number, volume: number, width: number, height: number): Uint8Array =>
    full('tkhd', 0, 3, u32(0), u32(0), u32(id), u32(0), u32(duration), zeros(8), u16(0), u16(0), u16(volume), u16(0), MATRIX, u32(width * 65536), u32(height * 65536));
  const mdia = (timescale: number, length: number, handler: string, name: string, header: Uint8Array, stbl: Uint8Array[]): Uint8Array =>
    box(
      'mdia',
      full('mdhd', 0, 0, u32(0), u32(0), u32(timescale), u32(length), u16(0x55c4), u16(0)),
      full('hdlr', 0, 0, u32(0), ascii(handler), zeros(12), ascii(name), [0]),
      box('minf', header, box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), box('stbl', ...stbl)),
    );

  const sound = (dataAt: number): Uint8Array[] => {
    if (!a) return [];
    const config = descriptor(4, [0x40, 0x15, 0, 0, 0], u32(a.bitrate), u32(a.bitrate), descriptor(5, a.config));
    const esds = full('esds', 0, 0, descriptor(3, u16(2), [0], config, descriptor(6, [2])));
    const mp4a = box('mp4a', zeros(6), u16(1), zeros(8), u16(a.channels), u16(16), u32(0), u32(a.sampleRate * 65536), esds);
    const count = a.frames.length;
    const edit = full('elst', 0, 0, u32(1), u32(Math.round((a.samples * scale) / a.sampleRate)), u32(a.delay), u16(1), u16(0));
    return [
      box(
        'trak',
        tkhd(2, 0x100, 0, 0),
        ...(a.delay > 0 ? [box('edts', edit)] : []),
        mdia(a.sampleRate, count * 1024, 'soun', 'sound', full('smhd', 0, 0, zeros(4)), [
          full('stsd', 0, 0, u32(1), mp4a),
          full('stts', 0, 0, u32(1), u32(count), u32(1024)),
          full('stsz', 0, 0, u32(0), u32(count), a.frames.flatMap((f) => u32(f.length))),
          ...chunkTables(audio, dataAt),
        ]),
      ),
    ];
  };

  const moov = (dataAt: number): Uint8Array =>
    box(
      'moov',
      full('mvhd', 0, 0, u32(0), u32(0), u32(scale), u32(duration), u32(0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(a ? 3 : 2)),
      box(
        'trak',
        tkhd(1, 0, o.width, o.height),
        mdia(scale, duration, 'vide', 'video', full('vmhd', 0, 1, zeros(8)), [
          full('stsd', 0, 0, u32(1), avc1),
          full('stts', 0, 0, u32(1), u32(n), u32(DELTA)),
          ...(offsets.some((v) => v !== 0) ? [full('ctts', 1, 0, u32(n), offsets.flatMap((v) => [...u32(1), ...u32(v >>> 0)]))] : []),
          full('stss', 0, 0, u32(keys.length), keys.flatMap(u32)),
          full('stsz', 0, 0, u32(0), u32(n), samples.flatMap((s) => u32(s.data.length))),
          ...chunkTables(video, dataAt),
        ]),
      ),
      ...sound(dataAt),
    );
  const start = ftyp.length + moov(0).length + 8;
  return join([ftyp, moov(start), box('mdat', ...parts)]);
}
