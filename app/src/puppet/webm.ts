/** EXPERIMENT (puppet): the WebM writer of exp/film with a second track for Opus sound. Pure. */
export interface Chunk {
  data: Uint8Array;
  timeMs: number;
  key: boolean;
}

type Part = Uint8Array;

const join = (parts: Part[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) (out.set(p, at), (at += p.length));
  return out;
};
const idBytes = (id: number): Uint8Array => {
  const b: number[] = [];
  for (let v = id; v > 0; v = Math.floor(v / 256)) b.unshift(v % 256);
  return new Uint8Array(b);
};
/** An EBML size, always 8 bytes (simple, and valid for any length). */
const sizeBytes = (n: number): Uint8Array => {
  const b = new Uint8Array(8);
  for (let i = 7, v = n; i > 0; i--, v = Math.floor(v / 256)) b[i] = v % 256;
  b[0] = 0x01;
  return b;
};
const el = (id: number, ...body: Part[]): Uint8Array => {
  const data = join(body);
  return join([idBytes(id), sizeBytes(data.length), data]);
};
const uint = (id: number, v: number): Uint8Array => {
  const b = idBytes(v);
  return el(id, b.length ? b : new Uint8Array(1));
};
const str = (id: number, s: string): Uint8Array => el(id, new TextEncoder().encode(s));
const float = (id: number, v: number): Uint8Array => {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setFloat64(0, v);
  return el(id, b);
};

export interface WebmAudio {
  chunks: readonly Chunk[];
  /** The OpusHead from the encoder's decoderConfig.description. */
  head: Uint8Array;
  sampleRate: number;
}

/** `video` in order, the first one a key frame; a cluster starts at every video key frame. */
export function writeWebm(video: readonly Chunk[], o: { width: number; height: number; codec: 'V_VP8' | 'V_VP9'; durationMs: number; audio?: WebmAudio }): Uint8Array {
  const header = el(0x1a45dfa3, uint(0x4286, 1), uint(0x42f7, 1), uint(0x42f2, 4), uint(0x42f3, 8), str(0x4282, 'webm'), uint(0x4287, 4), uint(0x4285, 2));
  const info = el(0x1549a966, uint(0x2ad7b1, 1_000_000), float(0x4489, o.durationMs), str(0x4d80, 'gluesday'), str(0x5741, 'gluesday'));
  const entries = [el(0xae, uint(0xd7, 1), uint(0x73c5, 1), uint(0x83, 1), str(0x86, o.codec), el(0xe0, uint(0xb0, o.width), uint(0xba, o.height)))];
  if (o.audio) {
    const h = o.audio.head;
    const preSkip = h[10] | (h[11] << 8);
    entries.push(
      el(
        0xae,
        uint(0xd7, 2), uint(0x73c5, 2), uint(0x83, 2), str(0x86, 'A_OPUS'), el(0x63a2, h),
        uint(0x56aa, Math.round((preSkip / 48000) * 1e9)), uint(0x56bb, 80_000_000),
        el(0xe1, float(0xb5, o.audio.sampleRate), uint(0x9f, 1)),
      ),
    );
  }
  const tracks = el(0x1654ae6b, ...entries);
  const all = [...video.map((c) => ({ ...c, track: 1 })), ...(o.audio?.chunks ?? []).map((c) => ({ ...c, track: 2 }))].sort((a, b) => a.timeMs - b.timeMs || b.track - a.track);
  const clusters: Uint8Array[] = [];
  let blocks: Uint8Array[] = [], at = 0;
  const close = (): void => {
    if (blocks.length) clusters.push(el(0x1f43b675, uint(0xe7, at), ...blocks));
    blocks = [];
  };
  for (const c of all) {
    const t = Math.round(c.timeMs);
    if ((c.track === 1 && c.key) || t - at > 30000) (close(), (at = t));
    const head = new Uint8Array(4);
    head[0] = 0x80 | c.track;
    new DataView(head.buffer).setInt16(1, t - at);
    head[3] = c.track === 2 || c.key ? 0x80 : 0;
    blocks.push(el(0xa3, head, c.data));
  }
  close();
  return join([header, el(0x18538067, info, tracks, ...clusters)]);
}
