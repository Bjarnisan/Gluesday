/**
 * EXPERIMENT (paper mechanisms): http://localhost:<port>/mech.html
 *   (nothing)            grab the tab, the string, the wheel's edge or the door; ?skill=0..1, or the key S to switch
 *   ?still=tab,string,wheel,door&skill=   one picture of that pose (window.__done)
 *   ?film=1              the film, Master then Daycare (window.__film = base64 WebM)
 * Not part of the app and not in its build: only this page imports src/mech.
 */
import '../fonts/loadFonts';
import { Mechanism, STRING_TRAVEL, TAB_TRAVEL, type Hand } from './physics';
import { H, W } from './scene';
import { Stage } from './stage';
import { writeWebm, type Chunk } from './webm';

declare global {
  interface Window {
    __done?: boolean;
    __film?: string;
    __stills?: string[];
    __info?: string;
  }
}

const q = new URLSearchParams(location.search);
const canvasOf = (parent: HTMLElement, w: number, h: number): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  parent.appendChild(c);
  return c;
};
const rest = (): Hand => ({ tab: 0, string: 0, wheel: 0, door: 0 });

async function still(): Promise<void> {
  const [tab, string, wheel, door] = (q.get('still') || '0,0,0,0').split(',').map(Number);
  const gl = document.createElement('canvas');
  const out = canvasOf(document.body, W, H);
  const stage = await Stage.make(Number(q.get('skill') ?? 1), Stage.renderer(gl));
  const mech = new Mechanism(stage.skill);
  const hand = { tab, string, wheel, door };
  for (let i = 0; i < 240; i++) mech.step(hand, 1 / 60);
  stage.photograph(mech, out.getContext('2d')!, null, '');
  window.__done = true;
}

async function film(): Promise<void> {
  const fps = 20;
  const gl = document.createElement('canvas');
  const out = canvasOf(document.body, W, H);
  const g = out.getContext('2d', { willReadFrequently: true })!;
  const renderer = Stage.renderer(gl);
  const chunks: Chunk[] = [];
  const stills: string[] = [];
  let failed: unknown = null;
  const encoder = new VideoEncoder({
    output: (c) => {
      const data = new Uint8Array(c.byteLength);
      c.copyTo(data);
      chunks.push({ data, timeMs: c.timestamp / 1000, key: c.type === 'key' });
    },
    error: (e) => (failed = e),
  });
  encoder.configure({ codec: 'vp09.00.31.08', width: W, height: H, bitrate: 4_000_000, framerate: fps });
  let frames = 0;
  const t0 = performance.now();

  /** 0 before `a`, 1 after `b`, eased like a hand between. */
  const ease = (t: number, a: number, b: number): number => {
    const u = Math.max(0, Math.min(1, (t - a) / (b - a)));
    return u * u * (3 - 2 * u);
  };
  for (const [skill, label] of [[0.95, 'Master'], [0.06, 'Daycare']] as const) {
    const stage = await Stage.make(skill, renderer);
    const mech = new Mechanism(skill);
    const seconds = 7;
    for (let f = 0; f < seconds * fps; f++) {
      const t = f / fps;
      const hand: Hand = {
        tab: ease(t, 0.5, 2.0),
        string: ease(t, 2.3, 2.85) - ease(t, 3.15, 3.35) + ease(t, 3.65, 4.15) - ease(t, 4.55, 4.75),
        wheel: ease(t, 4.9, 5.9) * ((Math.PI * 2) / 3),
        door: ease(t, 5.8, 6.3),
      };
      mech.step(hand, 1 / fps);
      let finger: [number, number] | null = null;
      if (t > 0.3 && t < 2.15) finger = [455, 850 + mech.pulled.tab * TAB_TRAVEL];
      else if (t > 2.15 && t < 4.75) {
        const b = stage.bead(mech);
        finger = [b[0], 804 + hand.string * STRING_TRAVEL];
      } else if (t > 4.75 && t < 5.95) {
        const a = Math.PI * 0.82 + hand.wheel;
        finger = [178 + 118 * Math.cos(Math.min(a, Math.PI * 1.25)), 590 + 118 * Math.sin(Math.min(a, Math.PI * 1.25))];
      } else if (t > 5.95 && t < 6.35) finger = [482 - hand.door * 120, 690];
      stage.photograph(mech, g, finger, label);
      const frame = new VideoFrame(out, { timestamp: (frames * 1e6) / fps, duration: 1e6 / fps });
      encoder.encode(frame, { keyFrame: frames % 40 === 0 });
      frame.close();
      if ([30, 40, 57, 78, seconds * fps - 1].includes(f)) stills.push(out.toDataURL('image/png'));
      frames++;
      // let the encoder and the page breathe
      await new Promise((r) => setTimeout(r, 0));
      while (encoder.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 5));
    }
  }
  await encoder.flush();
  encoder.close();
  if (failed) throw failed;
  const webm = writeWebm(chunks, { width: W, height: H, codec: 'V_VP9', durationMs: (frames * 1000) / fps });
  let s = '';
  for (let i = 0; i < webm.length; i += 0x8000) s += String.fromCharCode(...webm.subarray(i, i + 0x8000));
  window.__film = btoa(s);
  window.__stills = stills;
  window.__info = `${frames} frames, ${Math.round((performance.now() - t0) / frames)} ms per frame, ${webm.length} bytes`;
  window.__done = true;
}

async function play(): Promise<void> {
  const box = document.createElement('div');
  box.style.cssText = `position:relative;width:${W}px;height:${H}px;transform-origin:0 0`;
  document.body.appendChild(box);
  const fit = () => (box.style.transform = `scale(${Math.min(1, innerWidth / W, innerHeight / H)})`);
  fit();
  addEventListener('resize', fit);
  const gl = canvasOf(box, W, H);
  const top = canvasOf(box, W, H);
  top.style.cssText = 'position:absolute;left:0;top:0;touch-action:none;cursor:grab';
  const renderer = Stage.renderer(gl);
  let stage = await Stage.make(Number(q.get('skill') ?? 0.95), renderer);
  let mech = new Mechanism(stage.skill);
  const hand = rest();
  let grab: { what: 'tab' | 'string' | 'wheel' | 'door'; x: number; y: number; from: number } | null = null;
  let finger: [number, number] | null = null;
  let still = 0;

  const where = (e: PointerEvent): [number, number] => {
    const r = top.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
  };
  const pick = (x: number, y: number): 'tab' | 'string' | 'wheel' | 'door' | null => {
    const b = stage.bead(mech);
    if (Math.hypot(x - b[0], y - b[1] - 12) < 36) return 'string';
    if (Math.abs(x - 455) < 55 && y > 822 && y < 910 + mech.pulled.tab * TAB_TRAVEL) return 'tab';
    if (x > 400 && x < 495 && y > 615 && y < 740) return 'door';
    if (Math.hypot(x - 178, y - 590) < 132 && (x < 84 || Math.hypot(x - 244, y - 590) < 50)) return 'wheel';
    return null;
  };
  top.addEventListener('pointerdown', (e) => {
    const [x, y] = where(e);
    const what = pick(x, y);
    if (!what) return;
    top.setPointerCapture(e.pointerId);
    top.style.cursor = 'grabbing';
    const from = what === 'wheel' ? hand.wheel - Math.atan2(y - 590, x - 178) : hand[what];
    grab = { what, x, y, from };
    still = 0;
  });
  top.addEventListener('pointermove', (e) => {
    const [x, y] = where(e);
    if (!grab) {
      top.style.cursor = pick(x, y) ? 'grab' : 'default';
      return;
    }
    still = 0;
    const clamp = (v: number) => Math.max(0, Math.min(1, v));
    if (grab.what === 'tab') hand.tab = clamp(grab.from + (y - grab.y) / TAB_TRAVEL);
    else if (grab.what === 'string') hand.string = clamp(grab.from + (y - grab.y) / STRING_TRAVEL);
    else if (grab.what === 'door') hand.door = clamp(grab.from + (grab.x - x) / 120);
    else {
      let a = grab.from + Math.atan2(y - 590, x - 178);
      while (a - hand.wheel > Math.PI) a -= Math.PI * 2;
      while (a - hand.wheel < -Math.PI) a += Math.PI * 2;
      hand.wheel = a;
    }
  });
  const let_go = () => {
    // the string is pulled back by the weight of the limbs; the other parts stay where they were left
    if (grab?.what === 'string') hand.string = 0;
    if (grab?.what === 'door') hand.door = hand.door > 0.45 ? 1 : 0;
    grab = null;
    still = 0;
    top.style.cursor = 'default';
  };
  top.addEventListener('pointerup', let_go);
  top.addEventListener('pointercancel', let_go);
  window.addEventListener('keydown', async (e: KeyboardEvent) => {
    if (e.key !== 's') return;
    stage = await Stage.make(stage.skill > 0.5 ? 0.06 : 0.95, renderer);
    mech = new Mechanism(stage.skill);
    Object.assign(hand, rest());
    still = 0;
  });

  let last = performance.now();
  const tick = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    still += dt;
    // nothing is drawn once everything has come to rest
    if (still < 3) {
      mech.step(hand, dt);
      const ctx = top.getContext('2d')!;
      finger = null;
      stage.show(mech, ctx, finger);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  window.__done = true;
}

(q.has('film') ? film() : q.has('still') ? still() : play()).catch((e) => {
  window.__info = `ERROR ${e instanceof Error ? e.stack : String(e)}`;
  console.error(window.__info);
  window.__done = true;
});
