/**
 * EXPERIMENT (paper cat) in the running app, only behind a switch: ?cat (remember), ?cat=now (come at once), ?cat=off.
 * The cat lives on its own canvas over the window and never touches the card, except for the paw prints: only with its
 * switch on, as one ordinary layer and one undo step.
 */
import { engine } from '../engine/Engine';
import { useStore } from '../state/store';
import { createImageLayer } from '../model/factory';
import { maskToPngBlob, putAsset } from '../assets/assetStore';
import { styleDefaultOf } from '../model/pieceDefaults';
import { bodyOf, catParts, propParts, TOES, COL } from './shapes';
import { makeSprites, type Sprites } from './sprites';
import { catItems, drawItems, restPose, type Item } from './rig';

const KEY = 'gluesdayCat';
const PRINTS_KEY = 'gluesdayCatPrints';
/** How often: rare enough to be a surprise, never while a hand is busy. */
const FIRST_MS = 3 * 60_000;
const AGAIN_MS: [number, number] = [10 * 60_000, 20 * 60_000];
const IDLE_MS = 6_000;
const STAY_S = 45;
const SIZE = 0.66;
const FPS = 12;

type State = 'away' | 'come' | 'sit' | 'sleep' | 'go';

export function startCat(): void {
  const q = new URLSearchParams(location.search).get('cat');
  if (q === 'off') return localStorage.removeItem(KEY);
  if (q !== null) localStorage.setItem(KEY, 'on');
  if (localStorage.getItem(KEY) !== 'on') return;

  const cv = document.createElement('canvas');
  cv.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:9000';
  cv.dataset.testid = 'paper-cat';
  document.body.appendChild(cv);
  const g = cv.getContext('2d', { willReadFrequently: true })!;

  let state: State = 'away';
  let since = 0;
  let x = 0, y = 0, face: 1 | -1 = 1, tx = 0, ty = 0, phase = 0, purr = 0, t = 0;
  let ball: { x: number; y: number; v: number; r: number } | null = null;
  let timer = 0;
  let pointer: [number, number] = [0, 0];
  let work: [number, number] | null = null;
  let down = false;
  let lastInput = performance.now();
  let sprites: Sprites | null = null;
  let skill = 0.5;
  let steps: [number, number, number][] = [];
  let walked = 0;

  const cardSkill = (): number => {
    const p = useStore.getState().project;
    return p.pieceDefaults?.skill ?? styleDefaultOf(p.styleId, 'skill');
  };
  const made = new Map<number, Promise<Sprites>>();
  const load = (): Promise<Sprites> => {
    skill = Math.round(cardSkill() * 4) / 4;
    let s = made.get(skill);
    if (!s) made.set(skill, (s = Promise.all([makeSprites(propParts(), 0.55), makeSprites(catParts(skill), skill)]).then(([a, b]) => new Map([...a, ...b]))));
    return s;
  };

  const schedule = (ms: number) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void arrive(), ms);
  };
  const viewport = (): DOMRect | null => document.querySelector('[data-testid="viewport"]')?.getBoundingClientRect() ?? null;

  async function arrive(): Promise<void> {
    if (state !== 'away' || localStorage.getItem(KEY) !== 'on') return;
    const busy = down || document.hidden || !!useStore.getState().ui.dialog || (q !== 'now' && performance.now() - lastInput < IDLE_MS);
    if (busy) return schedule(4000);
    sprites = await load();
    const r = viewport();
    if (!r) return schedule(10_000);
    // it sits exactly on what you were last working on
    [tx, ty] = work ?? [r.left + r.width * 0.5, r.top + r.height * 0.6];
    ty += 70 * SIZE;
    face = tx > r.left + r.width / 2 ? 1 : -1;
    x = face === 1 ? -160 : innerWidth + 160;
    y = Math.min(innerHeight - 20, r.top + r.height * 0.92);
    ball = { x: x + face * (Math.abs(tx - x) * 0.55), y: y - 14, v: 0, r: 0 };
    state = 'come';
    since = t = 0;
    steps = [];
    walked = 0;
    frame();
  }

  function leave(): void {
    if (state === 'away' || state === 'go') return;
    state = 'go';
    since = t;
    face = x > innerWidth / 2 ? 1 : -1;
    tx = face === 1 ? innerWidth + 200 : -200;
    ty = y;
    tag.style.display = 'none';
  }

  function gone(): void {
    state = 'away';
    g.clearRect(0, 0, cv.width, cv.height);
    tag.style.display = 'none';
    if (localStorage.getItem(PRINTS_KEY) === 'on') void printOnCard(steps);
    steps = [];
    if (localStorage.getItem(KEY) === 'on') schedule(AGAIN_MS[0] + Math.random() * (AGAIN_MS[1] - AGAIN_MS[0]));
  }

  function step(speed: number): boolean {
    const dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy);
    if (d <= speed) {
      x = tx;
      y = ty;
      return true;
    }
    x += (dx / d) * speed;
    y += (dy / d) * speed;
    if (Math.abs(dx) > 4) face = dx > 0 ? 1 : -1;
    phase += speed / (24 * SIZE);
    walked += speed;
    if (state === 'go' && walked > 46 * SIZE) {
      walked = 0;
      const side = steps.length % 2 ? 9 : -9;
      steps.push([x + (-dy / d) * side, y - 6 + (dx / d) * side, Math.atan2(dy, dx) + Math.PI / 2]);
    }
    return false;
  }

  function frame(): void {
    if (state === 'away' || !sprites) return;
    const dt = 1 / FPS;
    t += dt;
    if (cv.width !== innerWidth || cv.height !== innerHeight) (cv.width = innerWidth), (cv.height = innerHeight);
    g.clearRect(0, 0, cv.width, cv.height);
    const body = bodyOf(skill);
    const clumsy = body.style.clumsy;
    const near = Math.hypot(pointer[0] - x, pointer[1] - (y - 90 * SIZE));
    const pose = restPose({ t, look: [Math.max(-1, Math.min(1, (pointer[0] - x) / 220)), Math.max(-1, Math.min(1, (pointer[1] - y + 120) / 220))] });

    if (state === 'come') {
      pose.name = 'walk';
      pose.moving = true;
      // a swipe at its own paper ball on the way
      if (ball && !ball.v && Math.abs(ball.x - x) < 130 * SIZE) ball.v = face * 34;
      if (ball?.v && Math.abs(ball.x - x) < 190 * SIZE && t > 0.5) pose.swat = Math.abs(ball.x - x) < 160 * SIZE ? 1 : -0.6;
      if (step(150 * SIZE * dt)) (state = 'sit'), (since = t);
    } else if (state === 'go') {
      pose.name = 'walk';
      pose.moving = true;
      if (step(230 * SIZE * dt)) return gone();
    } else if (state === 'sit') {
      pose.name = 'sit';
      pose.tilt = near < 160 ? 0.16 * Math.sign(pointer[0] - x) : 0;
      pose.eyesShut = t % 4.3 < 0.17;
      if (t - since > 14 && purr <= 0) (state = 'sleep'), (since = t);
    } else {
      pose.name = 'sleep';
      pose.eyesShut = true;
    }
    if (purr > 0) {
      purr -= dt;
      pose.purr = Math.min(1, purr * 2);
      pose.eyesShut = true;
    }
    if ((state === 'sit' || state === 'sleep') && t > STAY_S) leave();

    const items: Item[] = [];
    if (localStorage.getItem(PRINTS_KEY) === 'on')
      for (const [px, py, a] of steps) {
        const put = (id: string, ox: number, oy: number) =>
          items.push({ id, x: px + SIZE * 1.2 * (ox * Math.cos(a) - oy * Math.sin(a)), y: py + SIZE * 1.2 * (ox * Math.sin(a) + oy * Math.cos(a)), r: a, sx: SIZE * 1.2, sy: SIZE * 1.2, z: 0.3 });
        put('pad', 0, 8);
        TOES.forEach(([ox, oy], i) => put(`toe${i}`, ox, oy));
      }
    if (ball) {
      ball.x += ball.v;
      ball.r += ball.v / 30;
      ball.v *= 0.965;
      for (const id of ['ball', 'facet0', 'facet1', 'facet2', 'facet3', 'facet4']) items.push({ id, x: ball.x, y: ball.y, r: ball.r, sx: SIZE, sy: SIZE, z: id === 'ball' ? 4 : 0.2 });
      if (ball.x < -80 || ball.x > innerWidth + 80 || state === 'go') ball = null;
    }
    // stop motion: laid down again by hand every frame, less surely by less sure hands
    const j = () => (Math.random() - 0.5) * (1 + 3 * clumsy);
    const cat = catItems(body, pose, { x, y, face, size: SIZE, up: 0 }).map((it) => ({ ...it, x: it.x + j(), y: it.y + j(), r: it.r + j() * 0.008 }));
    drawItems(g, sprites, [...items, ...cat]);
    if (purr > 0) drawItems(g, sprites, [{ id: 'heart', x: x + 60 * SIZE, y: y - (250 + (2.5 - purr) * 30) * SIZE, r: Math.sin(t * 6) * 0.2, sx: SIZE, sy: SIZE, z: 5 }]);
    if (state === 'sleep')
      drawItems(g, sprites, [0, 1].map((i) => ({ id: 'zed', x: x + (110 + i * 34) * SIZE * face, y: y - (140 + i * 40 + ((t * 12) % 20)) * SIZE, r: 0.1, sx: SIZE * (0.7 + i * 0.3), sy: SIZE * (0.7 + i * 0.3), z: 5 })));
    window.setTimeout(frame, 1000 / FPS);
  }

  /** The pawed-on pixel of the cat (not its shadow). */
  const onCat = (px: number, py: number): boolean => state !== 'away' && g.getImageData(px, py, 1, 1).data[3] > 200;

  // a small paper tag by the cat
  const tag = document.createElement('div');
  tag.dataset.testid = 'paper-cat-tag';
  tag.style.cssText =
    'position:fixed;display:none;z-index:9001;background:#f4eedd;color:#2b2320;padding:8px 10px;font:13px Georgia,serif;box-shadow:2px 4px 8px rgba(0,0,0,.35);transform:rotate(-1.4deg);border-radius:2px';
  tag.innerHTML = `<button data-a="shoo">Shoo</button> <button data-a="never">Never come back</button><label style="display:block;margin-top:6px"><input type="checkbox" data-a="prints"> Glitter paw prints on my card</label>`;
  document.body.appendChild(tag);
  const box = tag.querySelector('input')!;
  box.checked = localStorage.getItem(PRINTS_KEY) === 'on';
  box.onchange = () => localStorage.setItem(PRINTS_KEY, box.checked ? 'on' : 'off');
  tag.querySelector<HTMLButtonElement>('[data-a="shoo"]')!.onclick = leave;
  tag.querySelector<HTMLButtonElement>('[data-a="never"]')!.onclick = () => {
    localStorage.setItem(KEY, 'never');
    localStorage.removeItem(PRINTS_KEY);
    steps = [];
    window.clearTimeout(timer);
    leave();
  };
  let tagUntil = 0;

  const move = (e: PointerEvent) => {
    pointer = [e.clientX, e.clientY];
    lastInput = performance.now();
    if (state === 'sit' || state === 'sleep') {
      if (onCat(e.clientX, e.clientY)) {
        tagUntil = performance.now() + 2500;
        if (tag.style.display === 'none') {
          tag.style.display = 'block';
          tag.style.left = `${Math.min(innerWidth - 230, x + 90 * SIZE)}px`;
          tag.style.top = `${Math.max(8, y - 120 * SIZE)}px`;
        }
      } else if (performance.now() > tagUntil && !tag.matches(':hover')) tag.style.display = 'none';
    }
  };
  window.addEventListener('pointermove', move, true);
  window.addEventListener(
    'pointerdown',
    (e) => {
      down = true;
      lastInput = performance.now();
      if (tag.contains(e.target as Node)) return;
      // a click on the cat pets it and goes no further: the card under it is not touched
      if (onCat(e.clientX, e.clientY)) {
        e.preventDefault();
        e.stopPropagation();
        purr = 2.5;
        if (state === 'sleep' || state === 'come') (state = 'sit'), (since = t);
        return;
      }
      const r = viewport();
      if (r && e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom) {
        work = [e.clientX, e.clientY];
        // your hand is back on the work beside it: it gets out of the way
        if ((state === 'sit' || state === 'sleep') && Math.hypot(e.clientX - x, e.clientY - y) < 260) leave();
      }
    },
    true,
  );
  window.addEventListener('pointerup', () => (down = false), true);
  window.addEventListener('keydown', () => ((lastInput = performance.now()), (state === 'sit' || state === 'sleep') && leave()), true);

  schedule(q === 'now' ? 1500 : FIRST_MS);
}

/** The prints that fell inside the card become one glitter-paper layer: one undo step takes them away. */
async function printOnCard(steps: [number, number, number][]): Promise<void> {
  const el = document.querySelector('[data-testid="viewport"]');
  if (!el) return;
  const r = el.getBoundingClientRect();
  const { zoom, panX, panY } = engine.getView();
  const project = useStore.getState().project;
  const W = project.canvas.widthPx, H = project.canvas.heightPx;
  const on = steps
    .map(([x, y, a]): [number, number, number] => [(x - r.left - panX) / zoom, (y - r.top - panY) / zoom, a])
    .filter(([x, y]) => x > 0 && x < W && y > 0 && y < H);
  if (!on.length) return;
  // one print is about 9 mm across on the card, whatever the zoom
  const k = ((9 / 25.4) * project.canvas.dpi) / 45;
  const x0 = Math.floor(Math.min(...on.map((p) => p[0])) - 30 * k), y0 = Math.floor(Math.min(...on.map((p) => p[1])) - 30 * k);
  const w = Math.ceil(Math.max(...on.map((p) => p[0])) + 30 * k) - x0, h = Math.ceil(Math.max(...on.map((p) => p[1])) + 30 * k) - y0;
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff';
  for (const [x, y, a] of on) {
    g.setTransform(k * Math.cos(a), k * Math.sin(a), -k * Math.sin(a), k * Math.cos(a), x - x0, y - y0);
    g.beginPath();
    g.ellipse(0, 8, 13, 10, 0, 0, Math.PI * 2);
    g.fill();
    for (const [ox, oy] of TOES) {
      g.beginPath();
      g.ellipse(ox, oy, 5.5, 7, ox * 0.02, 0, Math.PI * 2);
      g.fill();
    }
  }
  const data = g.getImageData(0, 0, w, h).data;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4];
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillRect(0, 0, w, h);
  const image = await putAsset(await c.convertToBlob({ type: 'image/png' }), 'source', 'paw-prints.png');
  const m = await putAsset(await maskToPngBlob({ width: w, height: h, data: mask }), 'mask', 'paw-prints-mask.png', { parentId: image.id });
  const now = useStore.getState().project;
  const l = createImageLayer(now, { sourceAssetId: image.id, maskAssetId: m.id, crop: { x: 0, y: 0, w, h }, name: 'Paw prints' });
  l.sourceScale = 1;
  l.transform = { x: x0 + w / 2, y: y0 + h / 2, rotation: 0, scale: 1, flipX: false };
  l.elevationMm = 0;
  l.look = {
    cut: { tool: 'laser', skill: 1, marginMm: 0, roughness: 0 },
    paper: { type: 'glitter', tint: COL.gold, printMode: 'silhouette', wrinkle: 0, aging: 0 },
    glue: { type: 'glue-stick', amount: 0.3, mess: 0, lift: 0 },
  };
  useStore.getState().updateProject(
    (d) => {
      d.assets[image.id] = image;
      d.assets[m.id] = m;
      d.layers.push(l);
    },
    { label: 'Paw prints' },
  );
}
