/**
 * The person's own barks as they are kept in the project: one 16-bit mono WAV asset that holds only the barks found (never
 * the whole recording, which may have people talking in it), one after the other. Pure, but for decoding.
 */
import { SR } from '../sound/dsp';

export function wavBytes(x: Float32Array): Uint8Array {
  const b = new DataView(new ArrayBuffer(44 + x.length * 2));
  const text = (at: number, s: string): void => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'), b.setUint32(4, 36 + x.length * 2, true), text(8, 'WAVEfmt ');
  b.setUint32(16, 16, true), b.setUint16(20, 1, true), b.setUint16(22, 1, true);
  b.setUint32(24, SR, true), b.setUint32(28, SR * 2, true), b.setUint16(32, 2, true), b.setUint16(34, 16, true);
  text(36, 'data'), b.setUint32(40, x.length * 2, true);
  for (let i = 0; i < x.length; i++) b.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, x[i])) * 32767), true);
  return new Uint8Array(b.buffer);
}

/** Reads back what wavBytes wrote; anything else is empty. */
export function wavSamples(bytes: ArrayBuffer): Float32Array {
  const b = new DataView(bytes);
  if (bytes.byteLength < 46 || b.getUint32(0, false) !== 0x52494646 || b.getUint16(22, true) !== 1 || b.getUint16(34, true) !== 16) return new Float32Array(0);
  return Float32Array.from({ length: (bytes.byteLength - 44) >> 1 }, (_, i) => b.getInt16(44 + i * 2, true) / 32767);
}

/** Any sound or video file this browser can play -> mono at 48 kHz. Nothing leaves the computer. */
export async function decodeSound(data: ArrayBuffer): Promise<Float32Array> {
  const ctx = new OfflineAudioContext(1, 1, SR);
  const audio = await ctx.decodeAudioData(data);
  if (audio.duration > 180) throw new Error('That recording is longer than three minutes. Cut out the part with the barks first.');
  const mono = new Float32Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const ch = audio.getChannelData(c);
    for (let i = 0; i < mono.length; i++) mono[i] += ch[i] / audio.numberOfChannels;
  }
  return mono;
}
