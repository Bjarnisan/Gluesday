/** What this browser's own encoders can put in a film. Small and import-free: the Export dialog asks before anything loads. */
export const AUDIO_RATE = 48000;
export const AUDIO_BITRATE = 160_000;

export const VIDEO_CHOICES = [
  { ext: 'mp4', codec: 'avc1.4d0028' },
  { ext: 'mp4', codec: 'avc1.42e028' },
  { ext: 'webm', codec: 'vp09.00.31.08' },
  { ext: 'webm', codec: 'vp8' },
] as const;

/** An MP4 takes AAC and a WebM takes Opus: phones play no other pairing reliably. */
export const audioCodecOf = (ext: 'mp4' | 'webm'): string => (ext === 'mp4' ? 'mp4a.40.2' : 'opus');

export const audioConfig = (ext: 'mp4' | 'webm'): AudioEncoderConfig => ({ codec: audioCodecOf(ext), sampleRate: AUDIO_RATE, numberOfChannels: 2, bitrate: AUDIO_BITRATE });

export async function canEncodeAudio(ext: 'mp4' | 'webm'): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return false;
  return !!(await AudioEncoder.isConfigSupported(audioConfig(ext)).catch(() => null))?.supported;
}

export async function pickVideo(width: number, height: number, fps: number, bitrate: number, want: 'auto' | 'webm' = 'auto') {
  if (typeof VideoEncoder === 'undefined') return null;
  for (const c of VIDEO_CHOICES) {
    if (want === 'webm' && c.ext !== 'webm') continue;
    const config: VideoEncoderConfig = { codec: c.codec, width, height, bitrate, framerate: fps, ...(c.ext === 'mp4' ? { avc: { format: 'avc' as const } } : {}) };
    if ((await VideoEncoder.isConfigSupported(config).catch(() => null))?.supported) return { ...c, config };
  }
  return null;
}

/**
 * 'phones': an MP4 with sound. 'webm': sound, but only in a WebM, which many iPhones will not play. 'silent': no sound that
 * phones can play (the film is then made without).
 */
export type SoundSupport = 'phones' | 'webm' | 'silent';
export async function soundSupport(): Promise<SoundSupport> {
  const v = await pickVideo(1280, 896, 30, 4_000_000);
  if (!v || !(await canEncodeAudio(v.ext))) return 'silent';
  return v.ext === 'mp4' ? 'phones' : 'webm';
}
