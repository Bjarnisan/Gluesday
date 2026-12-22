/**
 * EXPERIMENT (pop-up): popup.html. One press turns a flat card into a pop-up card: box layers and V-folds worked out from the
 * pieces on it, shown in the 3D paper renderer. ?film=1 records the film, ?t=seconds one picture of it, ?print=1 the sheet to
 * build it from. No file of the app is changed: the renderer's scene builder is swapped on this one instance.
 */
import { Engine } from '../../engine/Engine';
import { composeCard } from '../../quick/composeCard';
import { useStore } from '../../state/store';
import { loadDemoProject } from '../../ui/panels/demo';
import type { RenderInput } from '../../render/contracts';
import type { AreaLight3D, Scene3D, Solid3D } from '../../three/scene3d';
import { PASSES } from '../../three/render/ThreeRenderer';
import { buildCard, type Card } from './build';
import { finger } from './mesh';
import { bday, bdayScene, edge, flatScene, xmas, xmasScene } from './stage';
import { printSheet } from './print';
import type { V3 } from './solver';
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
const WIDTH = Number(q.get('w') ?? 1280), HEIGHT = Math.round((WIDTH * 9) / 16), FPS = 15, SECONDS = 15;
const RAD = Math.PI / 180;

const ease = (a: number, b: number, t: number) => {
  const k = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const mix3 = (a: V3, b: V3, k: number): V3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];

interface Shot {
  scene: Scene3D;
  input: RenderInput;
  view: { yaw: number; tilt: number; zoom: number };
  target: V3;
  night: number;
}

async function demo(skill: number) {
  await loadDemoProject(undefined, { fixedIds: true });
  const p = useStore.getState().project;
  return { ...p, pieceDefaults: { ...p.pieceDefaults, skill } };
}

/** The lamps dim; one warm lamp stands behind the arch, high up, and lights the sky. */
function nightfall(s: Scene3D, k: number): Scene3D {
  if (k <= 0) return s;
  const lamp: AreaLight3D = { position: [82, -19, 245], direction: [0, 0, 1], color: [22 * k, 12 * k, 4 * k], radius: 5, falloff: { d2a2: 1600, a2: 30, tau: 1 } };
  const dim = 1 - 0.84 * k;
  return {
    ...s,
    lights: [...s.lights.map((l) => ({ ...l, color: [l.color[0] * dim, l.color[1] * dim * (1 - 0.05 * k), l.color[2] * dim * (1 + 0.25 * k)] as V3 })), lamp],
    ambientSh: s.ambientSh.map((v) => v * (1 - 0.78 * k)),
  };
}

function hand(kind: 'x' | 'b', theta: number, card: Card, away: number, key: string): Solid3D[] {
  if (away >= 1) return [];
  const e = edge(kind, theta, card);
  const side: V3 = kind === 'x' ? [0.62, -0.1, 0] : [-0.55, -0.25, 0.1];
  const dir: V3 = [0, 1, 2].map((i) => side[i] + 0.62 * e.out[i] + 0.3 * e.along[i]) as V3;
  const len = Math.hypot(...dir);
  const tip: V3 = [0, 1, 2].map((i) => e.at[i] - 4 * e.along[i] + 6.8 * e.out[i] + (dir[i] / len) * 70 * away) as V3;
  const base: V3 = [0, 1, 2].map((i) => tip[i] + (dir[i] / len) * 190) as V3;
  const made = (id: string, mesh: Solid3D['mesh'], color: V3, roughness: number): Solid3D => ({ id, layerId: null, kind: 'foam', mesh, meshVersion: `${key}|${id}`, color, roughness, opacity: 1, ior: 1.4, above: 999 });
  const nail = finger([0, 1, 2].map((i) => tip[i] + (dir[i] / len) * 2.5 + 4.8 * e.out[i]) as V3, [0, 1, 2].map((i) => tip[i] + (dir[i] / len) * 14 + 5.6 * e.out[i]) as V3, 4.2, 3.4);
  return [made('finger', finger(tip, base, 6.8, 11), [0.55, 0.29, 0.19], 0.55), made('nail', nail, [0.62, 0.3, 0.26], 0.25)];
}

async function main(): Promise<void> {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = `width:${WIDTH}px;height:${HEIGHT}px;display:block`;
  document.body.append(canvas);

  const engine = new Engine();
  engine.attach(canvas);
  const first = await demo(1);
  engine.setProject(first);
  const mode = await engine.setRenderMode('three');
  if (!mode.ok) throw new Error(mode.reason);
  (PASSES as { view: number }).view = q.has('film') ? 20 : 32;

  const god = await buildCard(engine, first);
  const dayCard = await buildCard(engine, await demo(0));
  const party = composeCard({ theme: 'birthday', skill: 'god', id: 'popup-bday', now: 0 });
  const partyCard = await buildCard(engine, party as never);
  const x = xmas(god, 1), day = xmas(dayCard, 0), b = bday(partyCard);
  const skill = q.has('skill') ? xmas(await buildCard(engine, await demo(Number(q.get('skill')))), Number(q.get('skill'))) : null;

  await engine.whenIdle();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const inner = engine as any;
  inner.requestRender = () => {};
  cancelAnimationFrame(inner.raf);
  const renderer = inner.renderer;
  Object.defineProperty(renderer.sheets, 'glowing', { get: () => null });

  const said = [
    `xmas layers ${x.plan.layers.map((l) => `${l.piece.id}@${l.a.toFixed(0)} struts ${l.struts.map((s) => `${s.b.toFixed(0)}->${s.back ?? 'wall'}`).join(',')}`).join('; ')}; flat ${x.plan.flat.map((f) => `${f.id}: ${f.why}`).join(', ')}`,
    `daycare flat ${day.plan.flat.map((f) => `${f.id}: ${f.why}`).join(', ')}`,
    `bday V ${b.v.map((p) => p.id).join(',')}; flat ${b.flat.join(',')}; pieces ${party.layers.map((l) => l.name).join(', ')}`,
  ].join('\n');
  window.__info = said;

  if (q.has('print')) {
    canvas.style.display = 'none';
    window.__stills = printSheet(x);
    window.__done = true;
    return;
  }

  let posed: Scene3D | null = null;
  renderer.builder = { build: () => posed };

  const centre: V3 = [god.W / 2, -62, 58];
  let count = 0;

  /** The film at second `s`. */
  const shot = (s: number): Shot => {
    const key = `f${++count}`;
    const { W, H } = god;
    if (skill && q.has('t')) {
      const scene = xmasScene(skill, { theta: 92 * RAD, drop: 3 }, key);
      return { scene, input: skill.card.input, view: { yaw: -12, tilt: 66, zoom: 1.1 }, target: centre, night: 0 };
    }
    if (s < 8) {
      // the flat card; the empty page folds over it; a finger takes that page up again, and the stage stands
      const closing = ease(1.1, 2.3, s), opening = ease(2.6, 5.0, s);
      const theta = s < 2.45 ? mix(180, 4, closing) * RAD : mix(mix(4, 92, opening), 14, ease(7.6, 8, s)) * RAD;
      const scene = s < 2.45 ? flatScene(x, theta, key) : xmasScene(x, { theta }, key);
      const night = ease(6.2, 6.9, s) * (1 - ease(7.55, 7.95, s));
      const round = mix(-20, 26, ease(4.9, 6.2, s)) * (1 - ease(6.2, 6.8, s));
      scene.solids = s > 2.4 && s < 5.5 ? hand('x', theta, god, Math.max(1 - ease(2.45, 2.8, s), ease(5.0, 5.5, s)), key) : [];
      const k = ease(1.2, 2.4, s), up = ease(2.7, 5.0, s);
      return {
        scene: nightfall(scene, night), input: god.input,
        view: { yaw: s < 4.9 ? mix(0, -20, up) : round, tilt: mix(mix(mix(6, 40, k), 66, up), 74, night), zoom: mix(mix(mix(1.3, 1.05, k), 0.98, up), 1.04, night) },
        target: mix3(mix3([W / 2, -H / 2, 0], [W / 2, -H * 0.5, 20], k), centre, up),
        night,
      };
    }
    if (s < 11) {
      const theta = mix(14, 180, ease(8.25, 10.3, s)) * RAD; // (shut, the three pieces and their glue hold it a little open)
      const scene = bdayScene(b, theta, key);
      scene.solids = hand('b', theta, partyCard, Math.max(1 - ease(8, 8.3, s), ease(10.1, 10.6, s)), key);
      const up = ease(8.3, 10.3, s);
      return {
        scene, input: partyCard.input, night: 0,
        view: { yaw: mix(-16, 18, ease(9.4, 11, s)), tilt: mix(34, 62, up), zoom: mix(1.3, 1.55, up) },
        target: mix3([W * 1.45, -H * 0.55, 10], [W, -H * 0.6, 36], up),
      };
    }
    const opening = ease(11.2, 12.7, s);
    const theta = mix(4, 92, opening) * RAD;
    const scene = xmasScene(day, { theta, drop: s - 13.15 }, key);
    scene.solids = hand('x', theta, dayCard, Math.max(1 - ease(11, 11.3, s), ease(12.7, 13.1, s)), key);
    return {
      scene, input: dayCard.input, night: 0,
      view: { yaw: mix(-24, 14, ease(11.4, 14.8, s)), tilt: mix(44, 67, opening), zoom: mix(1.05, 0.99, opening) },
      target: mix3([W / 2, -H * 0.55, 10], centre, opening),
    };
  };

  /** Draws one picture with all its light samples. */
  const draw = (sh: Shot): void => {
    const { scene } = sh;
    scene.camera = { ...scene.camera, target: sh.target };
    posed = scene;
    renderer.scene = null;
    const view = { zoom: 1, panX: 0, panY: 0, viewportW: WIDTH, viewportH: HEIGHT, dpr: 1, orbit: { yawDeg: sh.view.yaw, tiltDeg: sh.view.tilt, zoom: sh.view.zoom } };
    for (let guard = 0; guard < 40; guard++) {
      renderer.renderOrbit(sh.input, view, { interacting: false });
      if (!renderer.pending) break;
    }
  };

  if (q.has('t')) {
    const stills: string[] = [];
    for (const s of q.get('t')!.split(',').map(Number)) {
      draw(shot(s));
      stills.push(canvas.toDataURL('image/png'));
      await new Promise((r) => setTimeout(r, 0));
    }
    window.__stills = stills;
    window.__done = true;
    return;
  }

  if (q.has('film')) {
    const chunks: Chunk[] = [];
    const encoder = new VideoEncoder({
      output: (c) => {
        const data = new Uint8Array(c.byteLength);
        c.copyTo(data);
        chunks.push({ data, timeMs: c.timestamp / 1000, key: c.type === 'key' });
      },
      error: (e) => console.error(e.message),
    });
    encoder.configure({ codec: 'vp09.00.31.08', width: WIDTH, height: HEIGHT, bitrate: 3_500_000, framerate: FPS });
    const frames = SECONDS * FPS;
    for (let i = 0; i < frames; i++) {
      draw(shot(i / FPS));
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
      encoder.encode(frame, { keyFrame: i % 30 === 0 });
      frame.close();
      if (i % 15 === 0) console.warn(`frame ${i} of ${frames}`);
      await new Promise((r) => setTimeout(r, 0));
    }
    await encoder.flush();
    const bytes = writeWebm(chunks, { width: WIDTH, height: HEIGHT, codec: 'V_VP9', durationMs: (frames * 1000) / FPS });
    let text = '';
    for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
    window.__film = btoa(text);
    window.__done = true;
    return;
  }

  // by hand: drag sideways to open and close
  let open = 0.5;
  const play = () => draw(shot(mix(2.6, 5, open)));
  canvas.addEventListener('pointermove', (e) => {
    if (e.buttons) {
      open = Math.min(1, Math.max(0, e.offsetX / WIDTH));
      play();
    }
  });
  play();
  window.__done = true;
}

main().catch((e) => {
  console.error(e);
  window.__info = `failed: ${e instanceof Error ? e.stack : String(e)}`;
  window.__done = true;
});
