/**
 * EXPERIMENT (time machine): timemachine.html. A slider from "just made" to 50 years and a choice of life story.
 * Not part of the app. window.tm has the hooks the capture script uses (scripts/timemachine.mjs).
 */
import '../fonts/loadFonts';
import { engine } from '../engine/Engine';
import type { Renderer } from '../render/Renderer';
import type { RenderInput } from '../render/contracts';
import { setSeededRandom } from '../util/random';
import { age, makeFields, projectAt, type Fields } from './aging';
import { buildCard, type Card } from './card';
import { backdrop, drawCard, drawPanel, yearsLabel } from './compose';
import { STORIES, type StoryId } from './stories';
import { writeWebm, type Chunk } from './webm';

let card: Card;
const fieldsOf = new Map<StoryId, Fields>();

const internals = engine as unknown as { renderer: Renderer; renderInput(p: unknown): RenderInput };

/** The card alone at year t, lit and printed by the real renderer. */
async function renderCard(id: StoryId, t: number, scale: number): Promise<ImageBitmap> {
  const story = STORIES[id];
  let f = fieldsOf.get(id);
  if (!f) fieldsOf.set(id, (f = makeFields(card, story)));
  const input = internals.renderInput(projectAt(card, story, t));
  const aged = age(card, story, t, f, input, (l) => engine.builder.latest(l) ?? null);
  const bmp = await createImageBitmap(aged.background);
  const px = internals.renderer.renderToPixels(Object.assign({ ...aged.input, backgroundImage: bmp, project: { ...aged.input.project, background: { ...aged.input.project.background, color: '#ffffff' } } }, { plainCard: true }), scale);
  const img = new ImageData(new Uint8ClampedArray(px.data.buffer as ArrayBuffer), px.width, px.height);
  const out = await createImageBitmap(img);
  internals.renderer.gc(new Set());
  bmp.close();
  return out;
}

/** One film / slider frame: backdrop, card, tag with year and slider. */
async function frame(id: StoryId, t: number, c: OffscreenCanvas, magnetOff = 0) {
  const g = c.getContext('2d')!;
  const story = STORIES[id];
  const H = c.height, cardH = Math.round(H * 0.92);
  const bmp = await renderCard(id, t, cardH / card.project.canvas.heightPx);
  g.drawImage(backdrop(id, c.width, H), 0, 0);
  const pxmm = bmp.height / 177.8;
  const x = Math.round(c.width * 0.07), y = Math.round((H - bmp.height) / 2);
  drawCard(g, bmp, x, y, pxmm, story, t, card.project.canvas.dpi / 25.4, magnetOff);
  const px = x + bmp.width + Math.round(c.width * 0.05);
  drawPanel(g, px, c.width - px - Math.round(c.width * 0.035), H, story, t, magnetOff > 0.6 ? 'until someone takes it down' : undefined);
  bmp.close();
}

const b64 = async (blob: Blob) =>
  new Promise<string>((res) => {
    const r = new FileReader();
    r.onload = () => res((r.result as string).split(',')[1]);
    r.readAsDataURL(blob);
  });

async function film(id: StoryId, fps = 15) {
  const c = new OffscreenCanvas(1280, 960);
  const hold0 = Math.round(1.1 * fps), sweep = Math.round(9 * fps), hold1 = Math.round((id === 'fridge' ? 3.9 : 2.5) * fps);
  const chunks: Chunk[] = [];
  let failed: unknown;
  const enc = new VideoEncoder({
    output: (ch) => {
      const data = new Uint8Array(ch.byteLength);
      ch.copyTo(data);
      chunks.push({ data, timeMs: ch.timestamp / 1000, key: ch.type === 'key' });
    },
    error: (e) => (failed = e),
  });
  enc.configure({ codec: 'vp09.00.31.08', width: c.width, height: c.height, bitrate: 4_500_000, framerate: fps });
  const total = hold0 + sweep + hold1;
  for (let n = 0; n < total; n++) {
    const u = Math.min(1, Math.max(0, (n - hold0) / (sweep - 1)));
    // the fridge film ends with the magnet coming off: the only place the red is still new
    const off = id === 'fridge' ? (n - hold0 - sweep - 1.1 * fps) / (0.8 * fps) : 0;
    if (n <= hold0 || n < hold0 + sweep || (off > 0 && off < 1.15)) await frame(id, 50 * Math.pow(u, 1.25), c, Math.min(1, Math.max(0, off)));
    const vf = new VideoFrame(c, { timestamp: Math.round((n * 1e6) / fps) });
    enc.encode(vf, { keyFrame: n % (fps * 2) === 0 });
    vf.close();
    if (n % 30 === 0) console.log(`frame ${n}/${total}`);
    await new Promise((r) => setTimeout(r));
  }
  await enc.flush();
  if (failed) throw failed;
  const webm = writeWebm(chunks, { width: c.width, height: c.height, codec: 'V_VP9', durationMs: (total * 1000) / fps });
  return b64(new Blob([webm as Uint8Array<ArrayBuffer>], { type: 'video/webm' }));
}

async function still(id: StoryId, t: number) {
  const c = new OffscreenCanvas(1280, 960);
  await frame(id, t, c);
  return b64(await c.convertToBlob({ type: 'image/png' }));
}

/** The same card side by side: new, then each story at 50 years. */
async function lives(ids: StoryId[], t: number) {
  const cw = 750, ch = 1050, gap = 70, top = 70, foot = 130;
  const c = new OffscreenCanvas((ids.length + 1) * (cw + gap) + 0, ch + top + foot);
  const g = c.getContext('2d')!;
  const all: [StoryId, number][] = [['coffee', 0], ...ids.map((i) => [i, t] as [StoryId, number])];
  for (let k = 0; k < all.length; k++) {
    const [id, year] = all[k];
    const x0 = k * (cw + gap);
    g.drawImage(backdrop(year ? id : 'new', cw + gap, c.height), x0, 0);
    const bmp = await renderCard(id, year, 1);
    drawCard(g, bmp, x0 + gap / 2, top, bmp.height / 177.8, year ? STORIES[id] : { ...STORIES.coffee, wear: 0 }, year, card.project.canvas.dpi / 25.4, 1);
    g.fillStyle = '#f3ecdb';
    g.fillRect(x0 + 50, ch + top + 30, cw + gap - 100, 74);
    g.fillStyle = '#2c2723';
    g.textAlign = 'center';
    g.font = '700 46px "Caveat"';
    g.fillText(year ? `${STORIES[id].title}, ${yearsLabel(year)}` : 'just made', x0 + (cw + gap) / 2, ch + top + 82, cw - 60);
    bmp.close();
  }
  return b64(await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 }));
}

async function main() {
  const gl = document.createElement('canvas');
  gl.width = gl.height = 16;
  gl.style.cssText = 'position:absolute;left:-10000px';
  document.body.appendChild(gl);
  engine.attach(gl);
  await Promise.all(['34px "Caveat"', '700 100px "Caveat"'].map((f) => document.fonts.load(f)));
  await document.fonts.ready;
  await engine.whenWarm();
  setSeededRandom(4242);
  card = await buildCard();
  engine.setProject(card.project);
  await engine.whenIdle();

  const view = document.getElementById('view') as HTMLCanvasElement;
  const slider = document.getElementById('years') as HTMLInputElement;
  const pick = document.getElementById('story') as HTMLSelectElement;
  for (const s of Object.values(STORIES)) pick.add(new Option(s.title, s.id));
  const off = new OffscreenCanvas(view.width, view.height);
  let busy = false, again = false;
  const show = async () => {
    if (busy) return void (again = true);
    busy = true;
    do {
      again = false;
      await frame(pick.value as StoryId, +slider.value, off);
      view.getContext('2d')!.drawImage(off, 0, 0);
    } while (again);
    busy = false;
  };
  slider.oninput = pick.onchange = () => void show();
  if (!new URLSearchParams(location.search).has('script')) await show();
  Object.assign(window, { tm: { film, still, lives } });
}

main().catch((e) => {
  console.error(e);
  Object.assign(window, { tmError: String(e?.stack ?? e) });
});
