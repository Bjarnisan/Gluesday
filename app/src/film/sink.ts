/** Canvas frames -> a video file in the browser: MP4 (H.264) where the browser can make it, else WebM (VP9 / VP8). */
import { writeMp4, type Sample } from './mp4';
import { writeWebm, type Chunk } from './webm';

export interface Video {
  bytes: Uint8Array;
  mime: 'video/mp4' | 'video/webm';
  ext: 'mp4' | 'webm';
}
export interface VideoSink {
  ext: Video['ext'];
  add(canvas: HTMLCanvasElement): Promise<void>;
  finish(): Promise<Video>;
  close(): void;
}

const BITRATE = 6_000_000;
/** Message apps refuse large files (about 16 MB): a long film gets fewer bits per second. */
const BYTES = 13_000_000;
const CHOICES = [
  { ext: 'mp4', codec: 'avc1.4d0028' },
  { ext: 'mp4', codec: 'avc1.42e028' },
  { ext: 'webm', codec: 'vp09.00.31.08' },
  { ext: 'webm', codec: 'vp8' },
] as const;

export async function videoSink(width: number, height: number, fps: number, want: 'auto' | 'webm' = 'auto', seconds = 0): Promise<VideoSink> {
  if (typeof VideoEncoder === 'undefined') throw new Error('This browser cannot make videos. Try an up to date Edge or Chrome.');
  const bitrate = seconds > 0 ? Math.min(BITRATE, Math.round((BYTES * 8) / seconds)) : BITRATE;
  let pick: (typeof CHOICES)[number] | null = null;
  let config: VideoEncoderConfig | null = null;
  for (const c of CHOICES) {
    if (want === 'webm' && c.ext !== 'webm') continue;
    const cfg: VideoEncoderConfig = { codec: c.codec, width, height, bitrate, framerate: fps, ...(c.ext === 'mp4' ? { avc: { format: 'avc' as const } } : {}) };
    if ((await VideoEncoder.isConfigSupported(cfg).catch(() => null))?.supported) {
      pick = c;
      config = cfg;
      break;
    }
  }
  if (!pick || !config) throw new Error('This browser cannot encode MP4 or WebM video.');
  const { ext, codec } = pick;

  const got: (Chunk & { frame: number })[] = [];
  let description: Uint8Array | null = null;
  let failed: Error | null = null;
  let frames = 0;
  const encoder = new VideoEncoder({
    output: (c, meta) => {
      const d = meta?.decoderConfig?.description;
      if (d) description = new Uint8Array(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : (d as ArrayBuffer).slice(0));
      const data = new Uint8Array(c.byteLength);
      c.copyTo(data);
      got.push({ data, timeMs: c.timestamp / 1000, frame: Math.round((c.timestamp * fps) / 1e6), key: c.type === 'key' });
    },
    error: (e) => (failed = e),
  });
  encoder.configure(config);
  const close = (): void => void (encoder.state !== 'closed' && encoder.close());
  return {
    ext,
    async add(canvas) {
      if (failed) throw failed;
      const f = new VideoFrame(canvas, { timestamp: Math.round((frames * 1e6) / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(f, { keyFrame: frames % (fps * 3) === 0 });
      f.close();
      frames++;
      while (encoder.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 5));
    },
    async finish() {
      await encoder.flush();
      close();
      if (failed) throw failed;
      if (ext === 'mp4') {
        if (!description) throw new Error('the video encoder gave no H.264 header');
        const samples: Sample[] = got.map((c) => ({ data: c.data, frame: c.frame, key: c.key }));
        return { bytes: writeMp4(samples, { width, height, fps, avcC: description }), mime: 'video/mp4', ext };
      }
      return { bytes: writeWebm(got, { width, height, codec: codec === 'vp8' ? 'V_VP8' : 'V_VP9', durationMs: (frames * 1000) / fps }), mime: 'video/webm', ext };
    },
    close,
  };
}
