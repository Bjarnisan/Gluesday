/**
 * The hands, cut out: the app's own scissors at the skill of the card, out of card with its pale inside showing at the edge, a sleeve and
 * a cuff glued on. Every cut-out is made once and kept; a careful hand cuts clean ones, a small child may well snip off a finger tip.
 */
import type { PieceSource } from '../build/types';
import { cutPiece } from '../cut';
import { rasterizeCoverage } from '../geometry/raster';
import { resolveLook } from '../model/look';
import type { PieceLook, Project, Vec2 } from '../model/types';
import { seeded } from '../motion/handMotion';
import { HAND_CARDS, type HandCard } from './settings';
import { ABOVE, BELOW, distanceTo, POSES, SIDE, type Cutout, type PoseId } from './shape';

/** Pixels of a picture per mm. */
export const PX = 5;
/** A strip at the right of every picture that has the colour of the cut edge. */
const EDGE_PX = 40;
const W = 2 * SIDE * PX;

export interface CutHand {
  picture: HTMLCanvasElement;
  /** mm that the picture goes down from the palm. */
  below: number;
  /** Outlines, mm; as a right hand (a left one is mirrored when it is drawn). Only between these heights is the edge seen: something is glued on the rest. */
  rings: { ring: Vec2[]; from: number; to: number }[];
  over: boolean;
  shape: Cutout;
}
/** Where a point of the hand is in its picture, 0..1. */
export const uvOf = (h: CutHand, x: number, y: number): Vec2 => [((x + SIDE) * PX) / (W + EDGE_PX), (ABOVE - y) / (ABOVE + h.below)];
export const edgeUv: Vec2 = [(W + EDGE_PX * 0.6) / (W + EDGE_PX), 0.5];
export const EDGE_COLOUR = '#fbf4e6';
const CUFF = '#f3eee2';

/** The five levels cut five kinds of hands; in between the nearest. */
const level = (skill: number): number => Math.round(Math.min(1, Math.max(0, skill)) * 4) / 4;
const made = new Map<string, CutHand[]>();

/** The cut-outs of a pose, from the bottom up. */
export function handsOf(pose: PoseId, left: boolean, project: Project, skill: number, card: HandCard): CutHand[] {
  const key = [pose, left, level(skill), card].join();
  let h = made.get(key);
  if (!h) {
    // (the two hands are not cut alike)
    const seed = (left ? 71 : 5) + pose.length * 13 + pose.charCodeAt(0);
    made.set(key, (h = POSES[pose].map((c, i) => cutOut(c, project, level(skill), seed + i * 29, card))));
  }
  return h;
}

function scissors(what: Cutout | readonly Vec2[], w: number, h: number, project: Project, skill: number, seed: number): Vec2[][] {
  const data = new Uint8Array(w * h);
  if ('limbs' in what) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data[j * w + i] = Math.round(255 * Math.min(1, Math.max(0, 0.5 - distanceTo(what.limbs, (i + 0.5) / PX - SIDE, ABOVE - (j + 0.5) / PX) * PX)));
  else rasterizeCoverage([what.map(([x, y]): Vec2 => [(x + SIDE) * PX, (ABOVE - y) * PX])], w, h).forEach((v, i) => (data[i] = Math.round(v * 255)));
  const look: PieceLook = structuredClone(resolveLook(project, { kind: 'shape', look: {}, seed }));
  look.cut = { ...look.cut, tool: 'scissors', skill, marginMm: 0, roughness: 0.2, seed, fillHoles: 'auto' };
  look.paper = { ...look.paper, type: 'cardstock' };
  const src: PieceSource = { key: 'main', mask: { width: w, height: h, data }, originX: 0, originY: 0, fill: { kind: 'color', color: '#ffffff' }, look, elevationMm: 0, seed };
  return cutPiece(src, PX).rings.map((r) => r.map(([x, y]): Vec2 => [x / PX - SIDE, ABOVE - y / PX]));
}

/** A tool: flat shapes (mm) glued on each other from the bottom up, `below` mm down from the palm. */
export function cutThing(parts: readonly { ring: readonly Vec2[]; colour: string }[], below: number, project: Project, skill: number, seed: number): CutHand {
  const h = (ABOVE + below) * PX, picture = document.createElement('canvas');
  picture.width = W + EDGE_PX;
  picture.height = h;
  const g = picture.getContext('2d')!, lay = layer(g, h, seed), all: Vec2[][] = [];
  parts.forEach(({ ring, colour }, i) => {
    const rings = scissors(ring, W, h, project, skill, seed + i * 7);
    lay(rings, colour, i > 0);
    all.push(...rings);
  });
  return { picture, below, rings: all.map((ring) => ({ ring, from: -BELOW, to: ABOVE })), over: true, shape: { limbs: [], arm: false, over: true } };
}

function cutOut(shape: Cutout, project: Project, skill: number, seed: number, card: HandCard): CutHand {
  // (the hand itself is a small mask: most of the picture is sleeve, whose sides are two straight cuts)
  const hand = scissors(shape, W, (ABOVE + (shape.arm ? 96 : 40)) * PX, project, skill, seed);
  const below = shape.arm ? BELOW : 40, h = (ABOVE + below) * PX;
  const glued: { rings: Vec2[][]; colour: string; to: number }[] = [];
  if (shape.arm) {
    glued.push({ rings: scissors([[-29, -58], [29, -58], [43, 8 - BELOW], [-43, 8 - BELOW]], W, h, project, skill, seed + 11), colour: HAND_CARDS[card].sleeve, to: -64 });
    glued.push({ rings: scissors([[-33, -46], [33, -47], [34, -66], [-34, -66]], W, (ABOVE + 80) * PX, project, skill, seed + 23), colour: CUFF, to: ABOVE });
  }
  const picture = document.createElement('canvas');
  picture.width = W + EDGE_PX;
  picture.height = h;
  const g = picture.getContext('2d', { willReadFrequently: true })!, lay = layer(g, h, seed);
  lay(hand, HAND_CARDS[card].hand, false);
  for (const { rings, colour } of glued) lay(rings, colour, true);
  g.fillStyle = EDGE_COLOUR;
  g.fillRect(W, 0, EDGE_PX, h);
  return { picture, below, rings: [...hand.map((ring) => ({ ring, from: shape.arm ? -49 : -BELOW, to: ABOVE })), ...glued.flatMap((q) => q.rings.map((ring) => ({ ring, from: -BELOW, to: q.to })))], over: !!shape.over, shape };
}

/** Lays one cut piece of card on what is there already. */
function layer(g: CanvasRenderingContext2D, h: number, seed: number): (rings: Vec2[][], colour: string, shadow: boolean) => void {
  const grain = fibres(seed);
  return (rings: Vec2[][], colour: string, shadow: boolean): void => {
    const path = new Path2D();
    for (const r of rings) {
      r.forEach(([x, y], i) => (i ? path.lineTo((x + SIDE) * PX, (ABOVE - y) * PX) : path.moveTo((x + SIDE) * PX, (ABOVE - y) * PX)));
      path.closePath();
    }
    if (shadow) {
      // (only on what lies under it: it must not hang in the air beside the hand)
      g.save();
      g.globalCompositeOperation = 'source-atop';
      g.shadowColor = 'rgba(30, 14, 6, 0.55)';
      g.shadowBlur = 2.2 * PX;
      g.shadowOffsetX = 0.5 * PX;
      g.shadowOffsetY = 0.9 * PX;
      g.fill(path, 'evenodd');
      g.restore();
    }
    g.save();
    g.clip(path, 'evenodd');
    g.fillStyle = colour;
    g.fillRect(0, 0, W, h);
    g.fillStyle = grain;
    g.fillRect(0, 0, W, h);
    // the cut: the pale inside of the card
    g.strokeStyle = EDGE_COLOUR;
    g.globalAlpha = 0.85;
    g.lineWidth = 0.75 * PX;
    g.stroke(path);
    g.restore();
  };
}

/** The fibres of the card: a pattern to lay over a colour. */
function fibres(seed: number): CanvasPattern {
  const rnd = seeded(seed + 5);
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const q = c.getContext('2d')!;
  const im = q.createImageData(256, 256);
  for (let i = 0; i < im.data.length; i += 4) {
    const v = rnd();
    im.data[i] = im.data[i + 1] = im.data[i + 2] = v < 0.5 ? 0 : 255;
    im.data[i + 3] = Math.abs(v - 0.5) * 34;
  }
  q.putImageData(im, 0, 0);
  for (let i = 0; i < 420; i++) {
    q.strokeStyle = rnd() < 0.5 ? 'rgba(255, 255, 255, 0.10)' : 'rgba(60, 30, 10, 0.08)';
    const x = rnd() * 256, y = rnd() * 256, a = rnd() * 7;
    q.beginPath();
    q.moveTo(x, y);
    q.lineTo(x + Math.cos(a) * 9, y + Math.sin(a) * 9);
    q.stroke();
  }
  return q.createPattern(c, 'repeat')!;
}
