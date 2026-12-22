/**
 * EXPERIMENT (sound of paper): playing in the browser. Off until switched on, silent while muted. The audio context is only made
 * by `enable`, which must be called from a click or a key (browsers allow sound no earlier).
 */
import { SR } from './dsp';
import { mix, panGains, type SoundEvent } from './mix';
import { synth } from './synth';

export class SoundPlayer {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private playing = new Set<AudioBufferSourceNode>();
  enabled = false;
  muted = false;

  async enable(on: boolean): Promise<void> {
    this.enabled = on;
    if (!on) return this.stop();
    if (!this.ctx) {
      this.ctx = new AudioContext({ sampleRate: SR });
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
    }
    await this.ctx.resume();
    this.mute(this.muted);
  }

  mute(on: boolean): void {
    this.muted = on;
    if (this.master) this.master.gain.value = on ? 0 : 1;
  }

  stop(): void {
    for (const s of this.playing) s.stop();
    this.playing.clear();
  }

  private start(channels: Float32Array[]): void {
    if (!this.enabled || this.muted || !this.ctx || !this.master) return;
    const buf = this.ctx.createBuffer(channels.length, channels[0].length, SR);
    channels.forEach((c, i) => buf.copyToChannel(c as Float32Array<ArrayBuffer>, i));
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.master);
    src.onended = () => void this.playing.delete(src);
    this.playing.add(src);
    src.start();
  }

  /** One sound, placed. */
  play(e: Omit<SoundEvent, 't'>): void {
    const x = synth(e.kind, e.p), [l, r] = panGains(e.pan);
    this.start([x.map((v) => v * l * (e.gain ?? 1)), x.map((v) => v * r * (e.gain ?? 1))]);
  }

  /** Many sounds in time. */
  playAll(events: readonly SoundEvent[], seconds: number): void {
    this.stop();
    this.start(mix(events, seconds));
  }
}
