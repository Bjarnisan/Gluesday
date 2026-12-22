/** EXPERIMENT (paper cat): the 15 s film and the five-skill-levels picture. */
import { bodyOf, catParts, propParts, rand, TOES } from './shapes';
import { makeSprites, type Sprites } from './sprites';
import { catItems, drawItems, restPose, type Item, type Place, type Pose } from './rig';
import { card, mat } from './desk';
import { writeWebm, type Chunk } from './webm';
import { SKILL_LADDER } from '../model/skill';

const W = 1280, H = 720, FPS = 12, LEN = 15;
const clamp = (v: number): number => Math.max(0, Math.min(1, v));
const span = (t: number, a: number, b: number): number => clamp((t - a) / (b - a));
const ease = (v: number): number => v * v * (3 - 2 * v);
const mix = (a: number, b: number, v: number): number => a + (b - a) * v;

const item = (id: string, x: number, y: number, r = 0, z = 1, s = 1): Item => ({ id, x, y, r, sx: s, sy: s, z });

export const ballItems = (x: number, y: number, r: number, s = 1): Item[] => [item('ball', x, y, r, 4, s), ...[0, 1, 2, 3, 4].map((i) => item(`facet${i}`, x, y, r, 0.2, s))];
export const printItems = (x: number, y: number, r: number): Item[] => [
  item('pad', x + Math.sin(r) * -9, y + Math.cos(r) * 9, r, 0.4, 1.25),
  ...TOES.map(([tx, ty], i) => item(`toe${i}`, x + 1.3 * (tx * Math.cos(r) - ty * Math.sin(r)), y + 1.3 * (tx * Math.sin(r) + ty * Math.cos(r)), r, 0.4, 1.2)),
];

function pointer(g: OffscreenCanvasRenderingContext2D, x: number, y: number, down: boolean): void {
  g.save();
  g.translate(x, y);
  if (down) g.scale(0.85, 0.85);
  g.shadowColor = 'rgba(0,0,0,0.35)';
  g.shadowBlur = 3;
  g.shadowOffsetX = 3;
  g.shadowOffsetY = 4;
  g.beginPath();
  [[0, 0], [0, 34], [9, 26], [15, 40], [22, 37], [16, 24], [27, 23]].forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b)));
  g.closePath();
  g.fillStyle = '#fbf9f2';
  g.fill();
  g.shadowColor = 'transparent';
  g.lineWidth = 2.5;
  g.strokeStyle = '#26211d';
  g.stroke();
  g.restore();
}

/** Where the card lies on the mat. */
const CARD = { x: 520, y: 64, w: 600, h: 600, r: 0.018 };
const BALL0: [number, number] = [420, 602];

interface Shot {
  place: Place;
  pose: Pose;
}

/** The cat at time t (seconds). */
function catAt(t: number): Shot {
  const pose = restPose({ t });
  const place: Place = { x: 0, y: 612, face: 1, size: 1.12, up: 0 };
  const walk = (x0: number, y0: number, x1: number, y1: number, a: number, b: number) => {
    const v = span(t, a, b);
    place.x = mix(x0, x1, v);
    place.y = mix(y0, y1, v);
    pose.name = 'walk';
    pose.moving = v > 0 && v < 1;
    pose.phase = (Math.hypot(x1 - x0, y1 - y0) * v) / 24;
    place.face = x1 >= x0 ? 1 : -1;
  };
  if (t < 3.4) {
    walk(-200, 612, 258, 612, 0.7, 3.4);
    pose.look = [1, t > 2.4 ? 0.8 : 0];
  } else if (t < 4.2) {
    walk(258, 612, 258, 612, 3.4, 4.2);
    pose.sniff = ease(span(t, 3.4, 3.75)) * (1 - ease(span(t, 4.0, 4.2)));
    pose.look = [1, 1];
  } else if (t < 5.6) {
    walk(258, 612, 258, 612, 4.2, 5.6);
    // the paw goes up (negative), then comes down on the ball (positive)
    pose.swat = t < 4.5 ? -Math.max(0.05, ease(span(t, 4.2, 4.42))) : t < 4.95 ? 1 : 0;
    pose.look = [1, mix(1, 0.2, span(t, 4.7, 5.2))];
    pose.tilt = -0.14 * span(t, 4.9, 5.2);
  } else if (t < 7.0) {
    walk(258, 612, 640, 560, 5.6, 6.55);
    if (t >= 6.55) {
      const v = span(t, 6.55, 7.0);
      place.x = mix(640, 800, v);
      place.y = mix(560, 540, v);
      place.up = Math.sin(v * Math.PI) * 120;
      pose.moving = true;
      pose.phase = 1.4;
    }
    pose.look = [1, -0.3];
  } else if (t < 10.7) {
    place.x = 800;
    place.y = 540;
    pose.name = 'sit';
    const pet = span(t, 8.45, 8.8) * (1 - span(t, 10.0, 10.3));
    pose.purr = pet;
    pose.eyesShut = pet > 0.3 || (t > 7.6 && t < 7.75);
    pose.tilt = pet * 0.2 * Math.sin(t * 3.2);
    pose.look = t < 8.45 ? [t > 7.6 ? 0.9 : 0, t > 7.6 ? 0.5 : 0] : [t > 10.35 ? -0.9 : 0, t > 10.35 ? 1 : 0];
  } else if (t < 11.6) {
    walk(800, 540, 610, 652, 10.7, 11.6);
    pose.look = [-1, 0.8];
  } else {
    walk(610, 652, 1470, 560, 11.75, 14.6);
    if (t < 11.75) place.face = 1;
    pose.look = [t > 12.8 && t < 13.5 ? 0 : 1, 0];
  }
  return { place, pose };
}

function ballAt(t: number): [number, number, number] {
  if (t < 4.6) return [BALL0[0], BALL0[1], 0];
  const v = span(t, 4.6, 6.4);
  const e = 1 - (1 - v) ** 2;
  const x = mix(BALL0[0], 1190, e);
  const hop = Math.abs(Math.sin(v * Math.PI * 3)) * 130 * (1 - v) ** 1.5;
  return [x, mix(BALL0[1], 682, e) - hop, e * 13];
}

/** Paw prints from the glitter pot onward: [time the paw lands, x, y, angle]. */
const PRINTS: [number, number, number, number][] = (() => {
  const out: [number, number, number, number][] = [];
  const x0 = 610, y0 = 652, x1 = 1470, y1 = 560, len = Math.hypot(x1 - x0, y1 - y0);
  const ang = Math.atan2(y1 - y0, x1 - x0) + Math.PI / 2;
  for (let d = 80, i = 0; d < len; d += 68, i++) {
    const v = d / len, side = i % 2 ? 13 : -13;
    out.push([11.75 + v * (14.6 - 11.75) + 0.1, mix(x0, x1, v) - 12 + Math.cos(ang) * side, mix(y0, y1, v) + 3 + Math.sin(ang) * side, ang + rand(300 + i)() * 0.2]);
  }
  return out;
})();

function cursorAt(t: number): [number, number, boolean] {
  // at work on the star until the cat arrives, then over to the cat
  const home: [number, number] = [868, 488];
  if (t < 7.8) {
    // at work on the lettering; once the cat is on it, tugging at what is underneath
    const w = t < 6.9 ? Math.sin(t * 2.4) : Math.sin(t * 21) * 1.2;
    return [home[0] + w * 16, home[1] + Math.cos(t * 2.4) * (t < 6.5 ? 8 : 0), t > 1.2];
  }
  const v = ease(span(t, 7.8, 8.4));
  const away = ease(span(t, 10.1, 10.7));
  const x = mix(mix(home[0], 826, v), 1010, away), y = mix(mix(home[1], 268, v), 250, away);
  const stroke = t > 8.55 && t < 10 ? Math.sin((t - 8.55) * 6) * 22 : 0;
  return [x + stroke, y, t > 8.4 && t < 10];
}

interface Kit {
  cat: Sprites;
  props: Sprites;
  mat: OffscreenCanvas;
  card: ImageBitmap;
}

export function drawFrame(g: OffscreenCanvasRenderingContext2D, kit: Kit, frame: number): void {
  const t = frame / FPS;
  const all = new Map([...kit.props, ...kit.cat]);
  g.drawImage(kit.mat, 0, 0);
  g.save();
  g.translate(CARD.x + CARD.w / 2, CARD.y + CARD.h / 2);
  g.rotate(CARD.r);
  g.shadowColor = 'rgba(10,20,10,0.45)';
  g.shadowBlur = 9;
  g.shadowOffsetX = 5;
  g.shadowOffsetY = 7;
  g.drawImage(kit.card, -CARD.w / 2, -CARD.h / 2, CARD.w, CARD.h);
  g.restore();

  // things on the desk
  drawItems(g, all, [
    item('scrap0', 90, 150, 0.4), item('scrap3', 170, 110, -0.8), item('scrap1', 70, 250, 1.9), item('scrap4', 190, 210, 0.2),
    item('scrap2', 1215, 120, 0.9), item('scrap0', 1190, 200, 2.6, 1, 0.8), item('spill', 608, 668, 0.2, 0.3, 0.9),
  ]);
  for (const [at, x, y, a] of PRINTS) if (t >= at) drawItems(g, all, printItems(x, y, a), false);
  // glints: the glitter catches the light, a few flakes at a time
  const glint = rand(900 + frame);
  const sparkle = (x: number, y: number, rx: number, ry: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const px = x + glint() * rx, py = y + glint() * ry, s = 1.5 + Math.abs(glint()) * 4;
      g.fillStyle = 'rgba(255,252,232,0.95)';
      g.beginPath();
      [[0, -s], [s * 0.22, -s * 0.22], [s, 0], [s * 0.22, s * 0.22], [0, s], [-s * 0.22, s * 0.22], [-s, 0], [-s * 0.22, -s * 0.22]].forEach(([a, b]) => g.lineTo(px + a, py + b));
      g.fill();
    }
  };
  sparkle(608, 668, 50, 22, 2);
  for (const [at, x, y] of PRINTS) if (t >= at && glint() > 0.35) sparkle(x, y, 16, 14, 1);

  const [bx, by, br] = ballAt(t);
  const ball = ballItems(bx, by, br);
  const { place, pose } = catAt(t);
  const body = bodyOf(KIT_SKILL);
  // stop motion: every frame the pieces are laid down again by hand
  const j = rand(5000 + frame);
  const items = catItems(body, pose, place).map((it) => ({ ...it, x: it.x + j() * 0.7, y: it.y + j() * 0.7, r: it.r + j() * 0.008 }));
  if (t < 5.0) drawItems(g, all, ball);
  drawItems(g, all, items);
  if (t >= 5.0) drawItems(g, all, ball);

  // purring: little hearts
  for (let i = 0; i < 3; i++) {
    const v = span(t, 8.7 + i * 0.4, 9.9 + i * 0.4);
    if (v > 0 && v < 1) drawItems(g, all, [item('heart', 885 + i * 26 + Math.sin(v * 6 + i) * 10, 330 - v * 110 - i * 8, Math.sin(v * 5) * 0.25, 5, 0.75 + v * 0.45)]);
  }
  const [cx, cy, down] = cursorAt(t);
  pointer(g, cx, cy, down);
}

/** The film's cat is an ordinary weekend crafter's, a bit better than average. */
const KIT_SKILL = 0.55;

let filmKit: Kit | null = null;
export async function loadKit(): Promise<Kit> {
  if (filmKit) return filmKit;
  const [props, cat, m, c] = [await makeSprites(propParts(), 0.55), await makeSprites(catParts(KIT_SKILL), KIT_SKILL), await mat(W, H), await card(CARD.w, CARD.h)];
  return (filmKit = { cat, props, mat: m, card: c });
}

export async function stills(seconds: number[]): Promise<OffscreenCanvas> {
  const kit = await loadKit();
  const one = new OffscreenCanvas(W, H);
  const sheet = new OffscreenCanvas(1280, Math.ceil(seconds.length / 2) * 360);
  seconds.forEach((s, i) => {
    drawFrame(one.getContext('2d')!, kit, Math.round(s * FPS));
    sheet.getContext('2d')!.drawImage(one, (i % 2) * 640, Math.floor(i / 2) * 360, 640, 360);
  });
  return sheet;
}

export async function frameAt(s: number): Promise<OffscreenCanvas> {
  const one = new OffscreenCanvas(W, H);
  drawFrame(one.getContext('2d')!, await loadKit(), Math.round(s * FPS));
  return one;
}

export async function film(): Promise<Uint8Array> {
  const kit = await loadKit();
  const out = new OffscreenCanvas(W, H);
  const g = out.getContext('2d')!;
  const chunks: Chunk[] = [];
  let failed: unknown = null;
  const encoder = new VideoEncoder({
    output: (c) => {
      const data = new Uint8Array(c.byteLength);
      c.copyTo(data);
      chunks.push({ data, timeMs: c.timestamp / 1000, key: c.type === 'key' });
    },
    error: (e) => (failed = e),
  });
  encoder.configure({ codec: 'vp09.00.31.08', width: W, height: H, bitrate: 3_500_000, framerate: FPS });
  const frames = LEN * FPS;
  for (let i = 0; i < frames; i++) {
    drawFrame(g, kit, i);
    const f = new VideoFrame(out, { timestamp: (i * 1e6) / FPS, duration: 1e6 / FPS });
    encoder.encode(f, { keyFrame: i % 36 === 0 });
    f.close();
  }
  await encoder.flush();
  encoder.close();
  if (failed) throw failed;
  return writeWebm(chunks, { width: W, height: H, codec: 'V_VP9', durationMs: LEN * 1000 });
}

/** The same cat from five pairs of hands: sitting and walking. */
export async function levels(): Promise<OffscreenCanvas> {
  const kit = await loadKit();
  const cw = 360, w = cw * 5, h = 760;
  const out = new OffscreenCanvas(w, h);
  const g = out.getContext('2d')!;
  g.drawImage(await mat(w, h), 0, 0);
  let i = 0;
  for (const stop of SKILL_LADDER) {
    const sprites = new Map([...kit.props, ...(await makeSprites(catParts(stop.value), stop.value))]);
    const body = bodyOf(stop.value);
    const x = cw * i + cw / 2;
    drawItems(g, sprites, catItems(body, restPose({ look: [0.2, 0.1] }), { x: x - 5, y: 352, face: 1, size: 1.05, up: 0 }));
    drawItems(g, sprites, catItems(body, restPose({ name: 'walk', moving: true, phase: 0.9 }), { x: x - 4, y: 650, face: 1, size: 0.98, up: 0 }));
    // a paper label
    g.save();
    g.translate(x, 710);
    g.rotate(rand(i + 4)() * 0.03);
    g.shadowColor = 'rgba(10,20,10,0.4)';
    g.shadowBlur = 4;
    g.shadowOffsetY = 4;
    g.fillStyle = '#f2ecdd';
    g.fillRect(-145, -24, 290, 48);
    g.shadowColor = 'transparent';
    g.fillStyle = '#2b2320';
    g.font = '600 25px Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(stop.name, 0, 1);
    g.restore();
    i++;
  }
  return out;
}

/** Asleep in the scrap pile. */
export async function nap(): Promise<OffscreenCanvas> {
  const kit = await loadKit();
  const all = new Map([...kit.props, ...kit.cat]);
  const out = new OffscreenCanvas(720, 440);
  const g = out.getContext('2d')!;
  g.drawImage(kit.mat, -200, -100);
  const r = rand(77);
  const scraps = (y: number, spread: number, n: number) =>
    Array.from({ length: n }, (_, i) => item(`scrap${i % 5}`, 360 + r() * 240, y + r() * spread, r() * 3, 1.5, 1.1));
  drawItems(g, all, scraps(300, 60, 22));
  drawItems(g, all, catItems(bodyOf(KIT_SKILL), restPose({ name: 'sleep', eyesShut: true, t: 0.7 }), { x: 345, y: 320, face: 1, size: 1.15, up: 0 }));
  drawItems(g, all, scraps(385, 25, 7));
  drawItems(g, all, [item('zed', 500, 150, -0.15, 5, 0.8), item('zed', 540, 108, 0.1, 6, 1.05), item('zed', 588, 60, -0.1, 7, 1.3)]);
  return out;
}
