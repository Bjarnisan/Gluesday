/**
 * EXPERIMENT (puppet): the photo on the card becomes a paper puppet and sings. Every part is a real layer of a Gluesday
 * card (cut, shaded and shadowed by the app); each film frame is one export of that card with the parts moved a little.
 * Only the brass fastener, the scissors and the slit they leave are painted on top. Reachable from puppet.html only.
 */
import { maskToPngBlob, putAsset } from '../assets/assetStore';
import { engine as liveEngine, type Engine } from '../engine/Engine';
import { createImageLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer } from '../model/factory';
import { presetLighting } from '../model/scene';
import { captureLayout, tableFrame } from '../model/captureLayout';
import { resolveCapture } from '../model/capture';
import type { Layer, Project } from '../model/types';
import { RIGS, type Pt, type Rig } from './animals';
import { FPS, NOTES, T, jawOpen, type Animal } from './score';
import { RATE, soundtrack, wav } from './sound';
import { writeWebm, type Chunk } from './webm';

const CARD = { w: 1900, h: 1200 };
/** The table round the card, canvas px: wide at the bottom, where the jaw lands. */
const AROUND = { l: 130, t: 50, r: 130, b: 310 };

function rnd(seed: number): number {
  let t = (Math.imul(seed | 0, 0x9e3779b1) + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const lerp = (a: number, b: number, u: number): number => a + (b - a) * u;
const clamp = (v: number): number => Math.max(0, Math.min(1, v));
const turn = (p: Pt, about: Pt, a: number): Pt => {
  const c = Math.cos(a), s = Math.sin(a), x = p[0] - about[0], y = p[1] - about[1];
  return [about[0] + c * x - s * y, about[1] + s * x + c * y];
};

/** A layer at rest plus how it moves: everything is a rigid motion in canvas px. */
interface Part {
  layer: Layer;
  group: 'still' | 'whole' | 'body' | 'head' | 'mouth' | 'eye' | 'pupil' | 'brow' | 'jaw' | 'letter' | 'tapeJaw' | 'tapeHead';
  i: number;
  rest: Pt;
}

interface Built {
  project: Project;
  parts: Part[];
  rig: Rig;
  c: (p: Pt) => Pt;
  daycare: boolean;
}

async function build(animal: Animal, daycare: boolean): Promise<Built> {
  const rig = RIGS[animal];
  const skill = daycare ? 0 : 0.6;
  const c = (p: Pt): Pt => [rig.origin[0] + rig.scale * p[0], rig.origin[1] + rig.scale * p[1]];
  const blob = await (await fetch(rig.photo)).blob();
  const photo = await putAsset(blob, 'source', 'puppet-photo.jpg');

  const p = createProject({ styleId: 'cutglue', sizeMm: { w: (CARD.w / 300) * 25.4, h: (CARD.h / 300) * 25.4 } });
  p.id = `puppet_${animal}_${daycare ? 'daycare' : 'neat'}`;
  p.canvas.widthPx = CARD.w;
  p.canvas.heightPx = CARD.h;
  p.background = { ...p.background, color: '#2f5a47', surface: 'wood', paper: { ...p.background.paper, type: 'construction', tint: '#2f5a47', printMode: 'none' } };
  p.lighting = presetLighting('christmas-evening');
  if (p.lighting.rig) p.lighting.rig = { ...p.lighting.rig, exposureEv: -0.45, grade: 0.65 };
  p.finish = { ...p.finish, showSurface: true, capture: { ...resolveCapture(p.finish), seed: 7 } };
  p.assets[photo.id] = photo;

  const parts: Part[] = [];
  let n = 0;
  const add = (layer: Layer, group: Part['group'], i = 0): Layer => {
    layer.id = `pp${n++}`;
    layer.seed = 400 + n * 7;
    layer.transform.rotation = layer.kind === 'tape' || layer.kind === 'text' ? layer.transform.rotation : 0;
    p.layers.push(layer);
    parts.push({ layer, group, i, rest: [layer.transform.x, layer.transform.y] });
    return layer;
  };
  const loose = { type: 'none' as const, amount: 0, mess: 0, lift: 0.12 };

  /** A piece of the photograph, cut along `poly` with scissors. */
  const piece = async (poly: Pt[], group: Part['group'], marginMm: number, elevationMm: number): Promise<void> => {
    const cv = new OffscreenCanvas(photo.width, photo.height);
    const g = cv.getContext('2d', { willReadFrequently: true })!;
    g.fillStyle = '#000';
    g.fillRect(0, 0, photo.width, photo.height);
    g.fillStyle = '#fff';
    g.beginPath();
    poly.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.fill();
    const px = g.getImageData(0, 0, photo.width, photo.height).data;
    const data = new Uint8Array(photo.width * photo.height);
    for (let i = 0; i < data.length; i++) data[i] = px[i * 4];
    const mask = await putAsset(await maskToPngBlob({ width: photo.width, height: photo.height, data }), 'mask', 'puppet-mask.png', { parentId: photo.id });
    p.assets[mask.id] = mask;
    const xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]);
    const crop = { x: Math.floor(Math.min(...xs)) - 12, y: Math.floor(Math.min(...ys)) - 12, w: 0, h: 0 };
    crop.w = Math.ceil(Math.max(...xs)) + 12 - crop.x;
    crop.h = Math.ceil(Math.max(...ys)) + 12 - crop.y;
    const l = createImageLayer(p, { sourceAssetId: photo.id, maskAssetId: mask.id, crop });
    l.sourceScale = rig.scale;
    [l.transform.x, l.transform.y] = c([crop.x + crop.w / 2, crop.y + crop.h / 2]);
    l.elevationMm = elevationMm;
    l.look = {
      cut: { tool: 'scissors', skill, marginMm: daycare ? marginMm * 1.5 : marginMm, roughness: daycare ? 0.6 : 0.25 },
      paper: { type: 'cardstock', wrinkle: daycare ? 0.45 : 0.08, aging: 0 },
      glue: loose,
    };
    add(l, group);
  };

  /** A shape cut from coloured paper, its outline given in photo px (or a circle). */
  const scrap = (colour: string, poly: Pt[] | { at: Pt; r: number }, group: Part['group'], elevationMm: number, i = 0): void => {
    const l = createShapeLayer(p, Array.isArray(poly) ? 'polygon' : 'circle', colour);
    if (Array.isArray(poly)) {
      const q = poly.map(c);
      const xs = q.map((v) => v[0]), ys = q.map((v) => v[1]);
      const mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
      l.points = q.map(([x, y]): Pt => [x - mx, y - my]);
      l.width = Math.max(...xs) - Math.min(...xs);
      l.height = Math.max(...ys) - Math.min(...ys);
      [l.transform.x, l.transform.y] = [mx, my];
    } else {
      l.width = l.height = poly.r * 2 * rig.scale;
      [l.transform.x, l.transform.y] = c(poly.at);
    }
    l.elevationMm = elevationMm;
    l.look = {
      cut: { tool: 'scissors', skill: daycare ? 0 : 0.55, marginMm: 0, roughness: daycare ? 0.8 : 0.3 },
      paper: { type: 'construction', printMode: 'none', wrinkle: daycare ? 0.4 : 0.1, aging: 0 },
      glue: loose,
    };
    add(l, group, i);
  };

  const d = rig.daycare;
  await piece(rig.body, 'body', 1.4, 0.3);
  scrap('#c2262e', rig.red, 'mouth', 0.1);
  scrap('#ee8592', rig.tongue, 'mouth', 0.1);
  scrap('#a9404f', rig.groove, 'mouth', 0);
  await piece(daycare ? d.head : rig.head, 'head', 0.9, 0.8);
  await piece(rig.whole, 'whole', 0.9, 0.8);
  await piece(daycare ? d.jaw : rig.jaw, 'jaw', 0.8, 2.2);
  rig.eyes.forEach((e, i) => {
    scrap('#f5f0e4', { at: e.at, r: daycare ? e.white * (i ? 1.45 : 1.0) : e.white }, 'eye', 0.3, i);
    scrap('#151313', { at: e.at, r: e.pupil }, 'pupil', 0.2, i);
  });
  rig.brows.forEach((b, i) => {
    const a = b.tilt + (daycare ? (i ? 0.45 : -0.3) : 0);
    const bar = ([[-0.5, -0.3], [-0.15, -0.55], [0.3, -0.5], [0.5, -0.1], [0.46, 0.45], [0.05, 0.25], [-0.48, 0.5]] as Pt[])
      .map(([x, y]): Pt => turn([b.at[0] + x * b.w, b.at[1] + y * b.h * 1.5], b.at, a));
    scrap('#1b1817', bar, 'brow', 0.6, i);
  });

  // the greeting, one letter per note
  const words = ['JINGLE', 'BELLS'];
  let letter = 0;
  words.forEach((word, row) => {
    [...word].forEach((ch, col) => {
      const l = createTextLayer(p, ch);
      l.fontId = 'snip-block';
      l.sizeMm = 14;
      l.colorMode = 'single';
      l.palette = [letter % 2 ? '#e9b33f' : '#f4ecd8'];
      l.letterColors = [];
      l.backing = 'none';
      l.jitter = 0.2;
      l.transform = { ...l.transform, x: (row ? 1500 : 1455) + (col - (word.length - 1) / 2) * 142, y: (row ? 690 : 430) + (rnd(letter + 3) - 0.5) * 26, rotation: (rnd(letter + 40) - 0.5) * (daycare ? 0.5 : 0.16) };
      l.elevationMm = 0.2;
      l.look = { cut: { skill: daycare ? 0.3 : 0.6 }, glue: { type: 'glue-stick', amount: 0.3, mess: daycare ? 0.8 : 0, lift: 0.2 } };
      add(l, 'letter', letter++);
    });
  });

  if (daycare) {
    // far too much tape, all of it "holding the jaw on"
    const tapes: [Pt, number, number, Part['group']][] = [
      [[14, 0], 0.5, 18, 'tapeHead'], [[28, -16], -0.7, 14, 'tapeHead'], [[6, 30], 1.45, 16, 'tapeHead'],
      [[-214, 14], 0.9, 20, 'tapeJaw'], [[-196, 52], -0.4, 18, 'tapeJaw'], [[-92, 116], 0.12, 30, 'tapeJaw'], [[-14, 72], -1.0, 20, 'tapeJaw'],
    ];
    tapes.forEach(([off, rot, mm, group], i) => {
      const at = c([d.pin[0] + off[0] * (animal === 'cat' ? 1.3 : 1), d.pin[1] + off[1] * (animal === 'cat' ? 1.3 : 1)]);
      const t = createTapeLayer(p, at[0], at[1], rot);
      t.tape = i % 3 === 2 ? 'washi' : 'masking';
      t.color = i % 3 === 2 ? '#c8434b' : '#e6d49a';
      t.pattern = 1;
      t.lengthMm = mm;
      t.widthMm = 11;
      t.elevationMm = 0.1;
      add(t, group, i);
    });
  }
  return { project: p, parts, rig, c, daycare };
}

// ---------------------------------------------------------------------------------------------------------------------------
// the performance
// ---------------------------------------------------------------------------------------------------------------------------

interface Rigid {
  /** Where the rest point p is now, and by how much it turned. */
  at(p: Pt): Pt;
  rot: number;
}

interface Pose {
  head: Rigid;
  jaw: Rigid;
  jawLift: number;
  /** The fastener, canvas px; null before it is put in. */
  pin: { at: Pt; rot: number; size: number; lift: number } | null;
  cut: boolean;
  /** 0..1 of the cut path done, while the scissors work. */
  snipped: number | null;
}

function pose(b: Built, f: number): Pose {
  const { rig, c, daycare } = b;
  const pin = c(daycare ? rig.daycare.pin : rig.pin);
  const neck = c(rig.neck);
  const s = rig.scale;
  const wob = (k: number, a: number): number => (rnd(f * 31 + k) - 0.5) * a;
  const moving = f >= T.cutDone && f < T.snap;

  // the head: a nod per note, then slowly right back on the last one
  let tilt = 0, dy = 0;
  const note = NOTES.find((q) => f >= q.start && f < q.start + q.frames);
  if (note) {
    const i = f - note.start;
    const k = NOTES.indexOf(note);
    tilt = (k % 2 ? 1 : -1) * 0.022 + (note.name === 'G' ? -0.05 : 0);
    dy = (i === 0 ? -9 : i === 1 ? -5 : 0) + (note.name === 'G' && i < 3 ? -10 : 0);
  }
  const back = clamp((f - T.tip) / (T.snap - T.tip - 2));
  const recover = clamp((f - T.lookDown) / 3);
  if (f >= T.tip) {
    tilt = lerp(lerp(0, -0.24, back * back * (3 - 2 * back)), 0.05, recover);
    dy = lerp(lerp(0, -34, back), 12, recover);
  }
  if (moving) (tilt += wob(1, 0.007)), (dy += wob(2, 3));
  const head: Rigid = {
    rot: tilt,
    at: (p) => {
      const q = turn(p, neck, tilt);
      return [q[0], q[1] + dy];
    },
  };

  // the jaw on its pin: closed it sits a little high, open it swings down on the far side
  const open = f < T.cutDone ? null : f === T.cutDone ? 0.45 : f === T.cutDone + 1 ? 0.6 : f === T.cutDone + 2 ? 0.25 : jawOpen(f);
  const swing = open === null ? 0 : (daycare ? lerp(0.03, -0.28, open) : lerp(0.04, -0.34, open)) + (moving && open > 0 ? wob(3, 0.02) : 0);
  const shift = open === null ? 0 : lerp(daycare ? -6 : -14, 26, open) * s;
  const onPin = (p: Pt, a: number, d: number): Pt => {
    const q = turn(p, pin, a);
    return head.at([q[0], q[1] + d]);
  };
  let jaw: Rigid = { rot: head.rot + swing, at: (p) => onPin(p, swing, shift) };
  let jawLift = 0;
  if (f >= T.snap - 2) {
    // the pin gives: the jaw hangs by it, then drops, turns and lands on the table below the card
    const centre = c(centroid(daycare ? rig.daycare.jaw : rig.jaw));
    const hang = f < T.snap ? (f === T.snap - 2 ? -0.42 : -0.62) : 0;
    if (f < T.snap) jaw = { rot: head.rot + hang, at: (p) => onPin(p, hang, 6 * s) };
    else {
      const from = (() => {
        const prev = pose(b, T.snap - 1);
        return { at: prev.jaw.at(centre), rot: prev.jaw.rot };
      })();
      const i = f - T.snap;
      const fall = [0.04, 0.17, 0.4, 0.68, 1, 0.945, 1][Math.min(i, 6)];
      const u = Math.min(1, i / 5);
      const land: Pt = [centre[0] - 190, CARD.h + 135];
      const at: Pt = [lerp(from.at[0], land[0], u), lerp(from.at[1], land[1], fall)];
      const rot = lerp(from.rot, -0.42 - Math.PI * 0.08, Math.min(1, u * 1.05)) + (i === 5 ? 0.09 : 0);
      jaw = {
        rot,
        at: (p) => {
          const q = turn([p[0] - centre[0] + at[0], p[1] - centre[1] + at[1]], at, rot);
          return q;
        },
      };
      jawLift = i < 4 ? 5 + i : i === 5 ? 1.5 : 0;
    }
  }

  // the brass fastener
  let fast: Pose['pin'] = null;
  if (f >= T.pinIn - 2) {
    const press = f === T.pinIn - 2 ? 1 : f === T.pinIn - 1 ? 0.55 : 0;
    fast = { at: head.at(pin), rot: (open === null ? 0 : swing) * 2.2 + head.rot + 0.5, size: 1 + press * 0.35, lift: press };
    if (f >= T.snap) {
      const i = f - T.snap;
      const start = pose(b, T.snap - 1).pin!.at;
      const rest: Pt = [start[0] + 150, CARD.h + 60];
      const u = Math.min(1, i / (T.pinLands - T.snap));
      const hop = i < 2 ? -70 * (i + 1) * 0.7 : i === T.pinLands - T.snap + 2 ? -34 : 0;
      fast = { at: [lerp(start[0], rest[0], u) + (i > T.pinLands - T.snap + 2 ? 22 : 0), lerp(start[1], rest[1], u * u) + hop], rot: 0.5 + Math.min(i, 9) * 1.9, size: 1, lift: i < 6 ? 1 - i / 7 : 0 };
    }
  }

  const snips = T.snips.filter((q) => f >= q).length;
  const snipped = f >= T.snips[0] - 2 && f < T.cutDone ? clamp((snips - 1 + Math.min(1, (f - (T.snips[snips - 1] ?? f)) / 2 + 0.55)) / T.snips.length) : null;
  return { head, jaw, jawLift, pin: fast, cut: f >= T.cutDone, snipped };
}

function centroid(poly: Pt[]): Pt {
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

/** The card as it lies at film frame f. */
function cardAt(b: Built, f: number, ps: Pose): Project {
  const { rig, daycare } = b;
  const s = rig.scale;
  const noteNow = NOTES.findIndex((q) => f >= q.start && f < q.start + q.frames);

  // where the eyes look, photo px
  let look: Pt = [0, 0];
  if (f >= T.glance && f < T.sing - 1) look = f < T.glance + 5 ? [10, 1] : [-4, 0];
  if (f >= T.snap && f < T.lookDown) look = [0, -2];
  if (f >= T.lookDown) look = f === T.lookDown ? [-3, 5] : [-7, 11];
  const reach = (i: number): number => Math.max(0, rig.eyes[i].white - rig.eyes[i].pupil);

  // the eyebrows, photo px up
  let brow = 0, frown = 0;
  const n = NOTES[noteNow];
  if (n) {
    const i = f - n.start;
    if (n.name === 'G') brow = i < 3 ? 30 : 10;
    else if (n.frames >= 18) brow = i < 2 ? 34 : 24;
    else if (n.frames >= 10) brow = i < 2 ? 14 : 4;
    else brow = i < 1 ? 7 : 0;
  }
  if (f >= T.glance && f < T.glance + 5) brow = 9;
  if (f >= T.snap && f < T.lookDown + 1) brow = 34;
  if (f >= T.lookDown + 1) (brow = f < T.lookDown + 9 ? 6 : -3), (frown = 0.38);

  const layers: Layer[] = [];
  for (const part of b.parts) {
    const { layer, group, i, rest } = part;
    if ((group === 'whole' && ps.cut) || (!ps.cut && (group === 'jaw' || group === 'head' || group === 'mouth' || group === 'tapeJaw' || group === 'tapeHead'))) continue;
    let at: Pt = rest;
    let rot = layer.transform.rotation;
    let elevationMm = layer.elevationMm;
    const jit = (k: number, a: number): number => (rnd(f * 131 + i * 17 + k) - 0.5) * a;
    if (group === 'head' || group === 'whole' || group === 'mouth' || group === 'tapeHead') {
      at = ps.head.at(rest);
      rot += ps.head.rot;
    } else if (group === 'eye') {
      at = ps.head.at([rest[0] + jit(1, 2), rest[1] + jit(2, 2)]);
      rot += ps.head.rot;
    } else if (group === 'pupil') {
      const r = reach(i);
      const len = Math.hypot(look[0], look[1]);
      const k = len > r ? r / len : 1;
      // the two are never put down quite alike
      at = ps.head.at([rest[0] + look[0] * k * s + jit(1, 3) + (daycare ? (i ? -1 : 1) * r * s * 0.8 : 0), rest[1] + look[1] * k * s + jit(2, 3)]);
      rot += ps.head.rot;
    } else if (group === 'brow') {
      at = ps.head.at([rest[0] + jit(1, 3), rest[1] - brow * s * 0.8 + jit(2, 3)]);
      rot += ps.head.rot + (i ? frown : -frown) + jit(3, 0.07);
    } else if (group === 'jaw' || group === 'tapeJaw') {
      at = ps.jaw.at(rest);
      rot += ps.jaw.rot;
      elevationMm += ps.jawLift;
    } else if (group === 'letter') {
      const nt = NOTES[i];
      const k = f - nt.start;
      if (k >= 0 && k < 3) {
        at = [rest[0], rest[1] - [46, 20, -3][k]];
        rot += [0.13, -0.07, 0][k] * (i % 2 ? 1 : -1);
        elevationMm += [4, 1.5, 0][k];
      } else if (f >= T.jawLands && f < T.jawLands + 2) {
        at = [rest[0], rest[1] - (f === T.jawLands ? 9 : -2)];
      }
      if (f >= nt.start + nt.frames) rot += (rnd(i * 77 + 5) - 0.5) * 0.09;
    }
    layers.push({ ...layer, elevationMm, transform: { ...layer.transform, x: at[0], y: at[1], rotation: rot } } as Layer);
  }
  return { ...b.project, layers };
}

// ---------------------------------------------------------------------------------------------------------------------------
// the things painted on top
// ---------------------------------------------------------------------------------------------------------------------------

/** A brass paper fastener seen from above: a domed round head with the ridge of its two legs. */
function fastener(g: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number, lift: number): void {
  g.save();
  g.translate(x, y);
  g.fillStyle = 'rgba(25,10,0,0.38)';
  g.filter = `blur(${1.5 + lift * 5}px)`;
  g.beginPath();
  g.arc(r * (0.28 + lift), r * (0.42 + lift * 1.5), r * 1.02, 0, Math.PI * 2);
  g.fill();
  g.filter = 'none';
  const dome = g.createRadialGradient(-r * 0.4, -r * 0.45, r * 0.05, 0, 0, r * 1.05);
  dome.addColorStop(0, '#fff2bd');
  dome.addColorStop(0.22, '#e8bd5c');
  dome.addColorStop(0.68, '#a9772a');
  dome.addColorStop(1, '#5f3e12');
  g.fillStyle = dome;
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.fill();
  // the rolled rim, bright towards the lamp
  g.lineWidth = r * 0.11;
  g.strokeStyle = 'rgba(255,226,150,0.55)';
  g.beginPath();
  g.arc(0, 0, r * 0.84, Math.PI * 0.85, Math.PI * 1.65);
  g.stroke();
  g.rotate(rot);
  g.lineCap = 'round';
  for (const [dy, colour] of [[0.07, 'rgba(70,42,8,0.75)'], [-0.07, 'rgba(255,233,170,0.7)']] as const) {
    g.strokeStyle = colour;
    g.lineWidth = r * 0.12;
    g.beginPath();
    g.moveTo(-r * 0.62, r * dy);
    g.lineTo(r * 0.62, r * dy);
    g.stroke();
  }
  g.restore();
}

/** Household scissors, the pivot at (0,0), pointing along +x; `open` = half angle between the blades. */
function scissors(g: CanvasRenderingContext2D, x: number, y: number, a: number, open: number, k: number): void {
  const half = (side: 1 | -1): void => {
    g.save();
    g.rotate(side * open);
    g.scale(1, side);
    const steel = g.createLinearGradient(0, -2, 0, 24);
    steel.addColorStop(0, '#f4f5f6');
    steel.addColorStop(0.45, '#aab0b7');
    steel.addColorStop(1, '#646a73');
    g.fillStyle = steel;
    g.beginPath();
    g.moveTo(152, 0);
    g.bezierCurveTo(100, 7, 45, 17, -6, 20);
    g.lineTo(-14, 2);
    g.lineTo(0, -3);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(40,44,52,0.7)';
    g.lineWidth = 1.2;
    g.stroke();
    // shank and bow, one moulding
    const red = g.createLinearGradient(0, -52, 0, -6);
    red.addColorStop(0, '#d2503f');
    red.addColorStop(1, '#8a1f18');
    g.strokeStyle = red;
    g.lineCap = 'round';
    g.lineWidth = 17;
    g.beginPath();
    g.moveTo(-8, 4);
    g.quadraticCurveTo(-45, -6, -62, -16);
    g.stroke();
    g.lineWidth = 15;
    g.beginPath();
    g.ellipse(-98, -32, 38, 27, 0.35, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  };
  g.save();
  g.translate(x, y);
  g.rotate(a);
  g.scale(k, k);
  g.shadowColor = 'rgba(25,10,0,0.42)';
  g.shadowBlur = 16;
  g.shadowOffsetX = 14;
  g.shadowOffsetY = 24;
  half(1);
  half(-1);
  g.shadowColor = 'transparent';
  const screw = g.createRadialGradient(-2, -2, 1, 0, 0, 8);
  screw.addColorStop(0, '#f2f3f5');
  screw.addColorStop(1, '#5a5f68');
  g.fillStyle = screw;
  g.beginPath();
  g.arc(0, 0, 7.5, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#333840';
  g.lineWidth = 1.6;
  g.beginPath();
  g.moveTo(-5, -2);
  g.lineTo(5, 2);
  g.stroke();
  g.restore();
}

// ---------------------------------------------------------------------------------------------------------------------------

export interface PuppetResult {
  webm: Uint8Array;
  wav: Uint8Array;
  stills: Record<number, string>;
  report: { frames: number; seconds: number; width: number; height: number; msPerFrame: number };
}

export async function makePuppet(o: { animal: Animal; daycare?: boolean; width?: number; stills?: number[]; only?: number[]; log?: (s: string) => void }): Promise<PuppetResult> {
  const b = await build(o.animal, !!o.daycare);
  const sceneW = CARD.w + AROUND.l + AROUND.r, sceneH = CARD.h + AROUND.t + AROUND.b;
  tableFrame.rect = [-AROUND.l, -AROUND.t, CARD.w + AROUND.r, CARD.h + AROUND.b];
  const W = o.width ?? 1280;
  const k = W / sceneW;
  const H = Math.round(sceneH * k) & ~1;
  const EngineCtor = liveEngine.constructor as new (opts: { viewport?: boolean }) => Engine;
  const eng = new EngineCtor({ viewport: false });
  eng.attach(document.createElement('canvas'));
  await document.fonts.ready;
  await eng.whenWarm();
  const inner = eng as unknown as {
    renderInput(p: Project): unknown;
    renderer: { renderToPixels(input: unknown, k: number): { width: number; height: number; data: Uint8Array } };
  };
  if (captureLayout(b.project.canvas, b.project.finish, resolveCapture(b.project.finish)).surround !== 'table') throw new Error('no table');

  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const g = out.getContext('2d')!;
  const raw = document.createElement('canvas');
  const rg = raw.getContext('2d')!;
  const film = (p: Pt): Pt => [(p[0] + AROUND.l) * k, (p[1] + AROUND.t) * k];

  const chunks: Chunk[] = [];
  let failed: unknown = null;
  const video = new VideoEncoder({
    output: (chunk) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      chunks.push({ data, timeMs: chunk.timestamp / 1000, key: chunk.type === 'key' });
    },
    error: (e) => (failed = e),
  });
  video.configure({ codec: 'vp09.00.31.08', width: W, height: H, bitrate: 3_800_000, framerate: FPS, latencyMode: 'quality' });

  const stills: Record<number, string> = {};
  const frames = o.only ?? Array.from({ length: T.end }, (_, i) => i);
  const t0 = performance.now();
  for (const f of frames) {
    const ps = pose(b, f);
    const card = cardAt(b, f, ps);
    eng.setProject(card);
    await eng.whenIdle();
    const px = inner.renderer.renderToPixels(inner.renderInput(card), k);
    raw.width = px.width;
    raw.height = px.height;
    const img = rg.createImageData(px.width, px.height);
    img.data.set(px.data);
    rg.putImageData(img, 0, 0);
    g.drawImage(raw, 0, 0, W, H);

    // the cut as far as the scissors have come, and the scissors
    if (ps.snipped !== null) {
      const path = (b.daycare ? b.rig.daycare.cut : b.rig.cut).map((p) => film(b.c(p)));
      const lens = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1]));
      let left = lens.reduce((a, c2) => a + c2, 0) * ps.snipped;
      let tip: Pt = path[0], dir = Math.PI;
      const done: Pt[] = [path[0]];
      for (let i = 0; i < lens.length && left > 0; i++) {
        const q = Math.min(1, left / (lens[i] || 1));
        tip = [lerp(path[i][0], path[i + 1][0], q), lerp(path[i][1], path[i + 1][1], q)];
        dir = Math.atan2(path[Math.min(i + 2, path.length - 1)][1] - path[i][1], path[Math.min(i + 2, path.length - 1)][0] - path[i][0]);
        done.push(tip);
        left -= lens[i];
      }
      for (const [dx, colour, w] of [[1.2, 'rgba(255,250,238,0.95)', 2.6], [0, 'rgba(28,14,8,0.92)', 2.2]] as const) {
        g.strokeStyle = colour;
        g.lineWidth = w;
        g.lineJoin = 'round';
        g.beginPath();
        done.forEach(([x, y], i) => (i ? g.lineTo(x + dx, y + dx) : g.moveTo(x, y + dx)));
        g.stroke();
      }
      const shut = (T.snips as readonly number[]).includes(f);
      const sc = 0.95;
      scissors(g, tip[0] - Math.cos(dir) * 62 * sc, tip[1] - Math.sin(dir) * 62 * sc, dir, shut ? 0.04 : 0.3, sc);
    }
    if (ps.pin) {
      const [x, y] = film(ps.pin.at);
      fastener(g, x, y, 17 * ps.pin.size * (o.animal === 'cat' ? 1.08 : 1) * (W / 1280), ps.pin.rot, ps.pin.lift);
    }

    if (o.stills?.includes(f)) stills[f] = out.toDataURL('image/png');
    const frame = new VideoFrame(out, { timestamp: (f * 1e6) / FPS, duration: 1e6 / FPS });
    video.encode(frame, { keyFrame: f % 36 === 0 || f === frames[0] });
    frame.close();
    while (video.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 5));
    if (f % 24 === 0) o.log?.(`frame ${f} (${Math.round((performance.now() - t0) / 1000)} s)`);
  }
  await video.flush();
  video.close();
  const msPerFrame = (performance.now() - t0) / frames.length;

  // ---- sound -------------------------------------------------------------------------------------------------------------
  const sound = soundtrack(o.animal);
  const audio: Chunk[] = [];
  let head: Uint8Array | null = null;
  const enc = new AudioEncoder({
    output: (chunk, meta) => {
      const desc = meta?.decoderConfig?.description;
      if (desc) head = new Uint8Array(ArrayBuffer.isView(desc) ? desc.buffer.slice(desc.byteOffset, desc.byteOffset + desc.byteLength) : desc);
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      audio.push({ data, timeMs: chunk.timestamp / 1000, key: true });
    },
    error: (e) => (failed = e),
  });
  enc.configure({ codec: 'opus', sampleRate: RATE, numberOfChannels: 1, bitrate: 128_000 });
  for (let at = 0; at < sound.length; at += 4800) {
    const slice = sound.slice(at, at + 4800);
    const data = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: slice.length, numberOfChannels: 1, timestamp: Math.round((at / RATE) * 1e6), data: slice });
    enc.encode(data);
    data.close();
  }
  await enc.flush();
  enc.close();
  if (failed) throw failed;
  if (!head) throw new Error('no OpusHead');
  eng.releaseGpu();
  eng.detach();
  tableFrame.rect = null;
  const webm = writeWebm(chunks, { width: W, height: H, codec: 'V_VP9', durationMs: (T.end * 1000) / FPS, audio: { chunks: audio, head, sampleRate: RATE } });
  return { webm, wav: wav(sound), stills, report: { frames: frames.length, seconds: T.end / FPS, width: W, height: H, msPerFrame: Math.round(msPerFrame) } };
}
