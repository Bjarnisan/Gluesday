/**
 * Canvas frames (and, at the end, one stereo track) -> a video file in the browser: MP4 (H.264 + AAC) where the browser can
 * make it, else WebM (VP9 / VP8 + Opus). Where it cannot encode the sound that belongs in the file, the file is silent.
 */
import { gpuJobSpoilt } from '../gpu/loss';
import { writeMp4, type AudioTrack, type Sample } from './mp4';
import { AUDIO_RATE, audioCodecOf, audioConfig, canEncodeAudio, pickVideo, AUDIO_BITRATE } from './support';
import { writeWebm, type Chunk, type WebmAudio } from './webm';

export interface Video {
  bytes: Uint8Array;
  mime: 'video/mp4' | 'video/webm';
  ext: 'mp4' | 'webm';
  /** There is a sound track in it. */
  sound: boolean;
}
export interface VideoSink {
  ext: Video['ext'];
  add(canvas: HTMLCanvasElement): Promise<void>;
  /** `audio`: left and right at 48 kHz, as long as the film or shorter. */
  finish(audio?: readonly [Float32Array, Float32Array]): Promise<Video>;
  close(): void;
}

const BITRATE = 6_000_000;
/** Message apps refuse large files (about 16 MB): a long film gets fewer bits per second. */
const BYTES = 13_000_000;

const copy = (d: AllowSharedBufferSource): Uint8Array => new Uint8Array(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : (d as ArrayBuffer).slice(0));

interface Encoded {
  chunks: { data: Uint8Array; timeMs: number }[];
  description: Uint8Array;
}

async function encodeAudio(ext: 'mp4' | 'webm', left: Float32Array, right: Float32Array): Promise<Encoded> {
  const chunks: Encoded['chunks'] = [];
  let description: Uint8Array | null = null;
  let failed: Error | null = null;
  const encoder = new AudioEncoder({
    output: (c, meta) => {
      const d = meta?.decoderConfig?.description;
      if (d && !description) description = copy(d);
      const data = new Uint8Array(c.byteLength);
      c.copyTo(data);
      chunks.push({ data, timeMs: c.timestamp / 1000 });
    },
    error: (e) => (failed = e),
  });
  try {
    encoder.configure(audioConfig(ext));
    const n = left.length, planes = new Float32Array(2 * n);
    planes.set(left, 0);
    planes.set(right, n);
    const data = new AudioData({ format: 'f32-planar', sampleRate: AUDIO_RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: 0, data: planes });
    encoder.encode(data);
    data.close();
    await encoder.flush();
  } finally {
    if (encoder.state !== 'closed') encoder.close();
  }
  if (failed) throw failed;
  if (!description) throw new Error('the sound encoder gave no header');
  return { chunks, description };
}

/**
 * How many samples late this browser's encoder puts a sound (some AAC encoders lead with about 2000 samples, 44 ms). A click
 * is encoded and decoded again; what is found is written into the file so that players skip it.
 */
export async function encoderDelay(ext: 'mp4' | 'webm'): Promise<number> {
  if (typeof AudioDecoder === 'undefined') return 0;
  const at = 4800, x = new Float32Array(14400);
  for (let i = 0; i < 240; i++) x[at + i] = 0.7 * Math.sin((2 * Math.PI * 2000 * i) / AUDIO_RATE);
  const { chunks, description } = await encodeAudio(ext, x, x);
  const got: Float32Array[] = [];
  const decoder = new AudioDecoder({
    output: (a) => {
      const p = new Float32Array(a.numberOfFrames);
      a.copyTo(p, { planeIndex: 0, format: 'f32-planar' });
      got.push(p);
      a.close();
    },
    error: () => undefined,
  });
  try {
    decoder.configure({ codec: audioCodecOf(ext), sampleRate: AUDIO_RATE, numberOfChannels: 2, description });
    for (const c of chunks) decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp: c.timeMs * 1000, data: c.data.slice() }));
    await decoder.flush();
  } catch {
    return 0;
  } finally {
    if (decoder.state !== 'closed') decoder.close();
  }
  let i = 0;
  for (const p of got) for (const v of p) {
    if (Math.abs(v) > 0.2) return Math.max(0, i - at - 2);
    i++;
  }
  return 0;
}

export async function videoSink(width: number, height: number, fps: number, want: 'auto' | 'webm' = 'auto', seconds = 0, withSound = false): Promise<VideoSink> {
  if (typeof VideoEncoder === 'undefined') throw new Error('This browser cannot make videos. Try an up to date Edge or Chrome.');
  const spare = withSound ? AUDIO_BITRATE : 0;
  const bitrate = seconds > 0 ? Math.min(BITRATE, Math.round((BYTES * 8) / seconds) - spare) : BITRATE;
  const pick = await pickVideo(width, height, fps, bitrate, want);
  if (!pick) throw new Error('This browser cannot encode MP4 or WebM video.');
  const { ext, codec, config } = pick;
  const sound = withSound && (await canEncodeAudio(ext));

  const got: (Chunk & { frame: number })[] = [];
  let description: Uint8Array | null = null;
  let failed: Error | null = null;
  let frames = 0;
  const encoder = new VideoEncoder({
    output: (c, meta) => {
      const d = meta?.decoderConfig?.description;
      if (d) description = copy(d);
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
      // (the film is begun again: no use drawing the rest of this one)
      if (gpuJobSpoilt()) throw new Error('the graphics card was restarted');
      if (failed) throw failed;
      const f = new VideoFrame(canvas, { timestamp: Math.round((frames * 1e6) / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(f, { keyFrame: frames % (fps * 3) === 0 });
      f.close();
      frames++;
      while (encoder.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 5));
    },
    async finish(audio) {
      await encoder.flush();
      close();
      if (failed) throw failed;
      let track: Encoded | null = null;
      /** Exactly as long as the picture. */
      const samples = Math.round((frames * AUDIO_RATE) / fps);
      if (sound && audio) {
        const [l, r] = audio.map((a) => {
          const out = new Float32Array(samples);
          out.set(a.subarray(0, samples));
          return out;
        });
        track = await encodeAudio(ext, l, r);
      }
      if (ext === 'mp4') {
        if (!description) throw new Error('the video encoder gave no H.264 header');
        const video: Sample[] = got.map((c) => ({ data: c.data, frame: c.frame, key: c.key }));
        const aac: AudioTrack | undefined = track ? { frames: track.chunks.map((c) => c.data), config: track.description, sampleRate: AUDIO_RATE, channels: 2, samples, delay: await encoderDelay(ext), bitrate: AUDIO_BITRATE } : undefined;
        return { bytes: writeMp4(video, { width, height, fps, avcC: description, audio: aac }), mime: 'video/mp4', ext, sound: !!aac };
      }
      const opus: WebmAudio | undefined = track ? { chunks: track.chunks, opusHead: track.description, sampleRate: AUDIO_RATE, channels: 2 } : undefined;
      return { bytes: writeWebm(got, { width, height, codec: codec === 'vp8' ? 'V_VP8' : 'V_VP9', durationMs: (frames * 1000) / fps, audio: opus }), mime: 'video/webm', ext, sound: !!opus };
    },
    close,
  };
}
