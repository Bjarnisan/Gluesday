/** EXPERIMENT (puppet): measures the finished WebM as a browser plays it: sound by numbers, mouth against notes. */
import { FPS, NOTES, PITCH, T, type Animal } from './score';
import { cents, pitchOf } from './sound';

export async function check(b64: string, animal: Animal, mouth: [number, number, number, number]): Promise<unknown> {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const ctx = new AudioContext({ sampleRate: 48000 });
  const audio = await ctx.decodeAudioData(bytes.buffer.slice(0));
  const s = audio.getChannelData(0);
  const rate = audio.sampleRate;
  let peak = 0;
  for (const v of s) peak = Math.max(peak, Math.abs(v));
  const rms = (from: number, to: number): number => {
    let e = 0;
    for (let i = Math.round(from * rate); i < Math.round(to * rate); i++) e += s[i] * s[i];
    return Math.sqrt(e / Math.max(1, Math.round((to - from) * rate)));
  };

  // the film itself: play it in a video element, and count red mouth paper frame by frame
  const video = document.createElement('video');
  video.muted = true;
  video.src = URL.createObjectURL(new Blob([bytes], { type: 'video/webm' }));
  await new Promise((r, j) => ((video.onloadeddata = r), (video.onerror = j)));
  const [x, y, w, h] = mouth;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  const red: number[] = [];
  for (let f = 0; f < T.snap; f++) {
    video.currentTime = (f + 0.5) / FPS;
    await new Promise((r) => (video.onseeked = r));
    g.drawImage(video, x, y, w, h, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 90 && d[i + 1] < d[i] * 0.34 && d[i + 2] < d[i] * 0.42) n++;
    red.push(n);
  }
  // and once through at speed, to see that it ends
  video.currentTime = 0;
  video.playbackRate = 4;
  const ended = await Promise.race([
    new Promise<boolean>((r) => ((video.onended = () => r(true)), void video.play())),
    new Promise<boolean>((r) => setTimeout(() => r(false), 20000)),
  ]);

  const notes = NOTES.map((n, i) => {
    const at = n.start / FPS;
    // onset: the first 2 ms block whose level passes a quarter of the note's own
    const level = rms(at + 0.03, at + 0.12);
    let onset = at - 0.05;
    while (onset < at + 0.2 && rms(onset, onset + 0.002) < level * 0.25) onset += 0.001;
    const long = n.frames >= 18;
    const from = at + (long ? 0.3 : n.frames <= 3 ? 0.025 : 0.04);
    const len = long ? 0.3 : n.frames <= 3 ? 0.11 : n.frames <= 5 ? 0.165 : 0.2;
    const want = PITCH[animal][n.name];
    const got = pitchOf(s.slice(Math.round(from * rate), Math.round((from + len) * rate)), rate, want);
    const closed = red[n.start - 1];
    let opened = n.start - 1;
    while (opened < n.start + 3 && !(red[opened] > closed * 1.15 + 60)) opened++;
    return { i: i + 1, note: n.name, want, got: +got.toFixed(1), cents: +cents(got, want).toFixed(1), onsetMs: Math.round((onset - at) * 1000), mouthFrame: opened - n.start, redBefore: closed, redAt: red[n.start] };
  });

  let jump = 0;
  for (let i = 1; i < s.length; i++) jump = Math.max(jump, Math.abs(s[i] - s[i - 1]));
  return {
    decodedSeconds: +audio.duration.toFixed(3),
    videoSeconds: +video.duration.toFixed(3),
    size: [video.videoWidth, video.videoHeight],
    playedToEnd: ended,
    peakDb: +(20 * Math.log10(peak)).toFixed(2),
    largestSampleStep: +jump.toFixed(3),
    firstSample: +Math.abs(s[0]).toFixed(5),
    lastSample: +Math.abs(s[s.length - 1]).toFixed(5),
    silenceAfterFallRms: +rms(12.1, audio.duration - 0.02).toFixed(6),
    notes,
    red: red.join(' '),
  };
}
