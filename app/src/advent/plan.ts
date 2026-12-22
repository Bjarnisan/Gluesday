/**
 * Where the doors of THIS card go: what the program knows of the card (where the lettering is, where a pet's face is) and the
 * owner's choices, handed to layout.ts. The dialog and the maker both ask here, so that they agree.
 */
import { getAssetBitmap, getMaskData } from '../assets/assetStore';
import type { AdventSettings } from '../model/advent';
import { groupIndex } from '../model/groups';
import { styleDefaultOf } from '../model/pieceDefaults';
import { isWindow } from '../model/candle';
import { geoOf } from '../mech/art';
import { engine, type Engine } from '../engine/Engine';
import type { Project, Vec2 } from '../model/types';
import { LOOK, suggestFace, type Face } from '../puppet/face';
import { sitters, type Sitter } from '../puppet/sitters';
import { layoutDoors, type Box, type DoorPlan } from './layout';

/** Cut outlines of everything, canvas px. */
export function outlineBox(e: Engine, p: Project, id: string): Box | null {
  let b: Box | null = null;
  for (const piece of geoOf(e, p).rings(id) ?? [])
    for (const ring of piece) for (const [x, y] of ring) b = b ? [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)] : [x, y, x, y];
  return b;
}

export function skillOf(p: Project): number {
  return p.pieceDefaults?.skill ?? styleDefaultOf(p.styleId, 'skill');
}

/** The box round a face's points, with the forehead and the ears. */
function faceBox(s: Sitter, f: Face): Box {
  const pts: Vec2[] = [f.left, f.right, f.chin, f.eyeA, f.eyeB].map((q) => s.onCanvas(q));
  const xs = pts.map((q) => q[0]);
  const ys = pts.map((q) => q[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const w = x1 - x0;
  const h = y1 - y0;
  return [x0 - w * 0.48, y0 - h * 0.8, x1 + w * 0.48, y1 + h * 0.15];
}

const guesses = new Map<string, Promise<{ face: Face; found: boolean }>>();

/** Where a face seems to be (puppet/face.ts), remembered per picture and crop. */
function guess(s: Sitter): Promise<{ face: Face; found: boolean }> {
  const key = `${s.assetId}|${s.maskAssetId}|${s.crop.x},${s.crop.y},${s.crop.w},${s.crop.h}`;
  let g = guesses.get(key);
  if (!g) {
    g = (async () => {
      const bmp = await getAssetBitmap(s.assetId);
      const k = Math.min(1, LOOK / Math.max(s.crop.w, s.crop.h));
      const c = new OffscreenCanvas(Math.max(8, Math.round(bmp.width * k)), Math.max(8, Math.round(bmp.height * k)));
      const x = c.getContext('2d', { willReadFrequently: true })!;
      x.drawImage(bmp, 0, 0, c.width, c.height);
      let keep: Uint8Array | undefined;
      if (s.maskAssetId) {
        const m = await getMaskData(s.maskAssetId);
        keep = new Uint8Array(c.width * c.height);
        for (let j = 0; j < c.height; j++)
          for (let i = 0; i < c.width; i++) keep[j * c.width + i] = m.data[Math.min(m.height - 1, Math.floor((j * m.height) / c.height)) * m.width + Math.min(m.width - 1, Math.floor((i * m.width) / c.width))];
      }
      const fx = c.width / bmp.width;
      const fy = c.height / bmp.height;
      return suggestFace({ data: x.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height }, { x: s.crop.x * fx, y: s.crop.y * fy, w: s.crop.w * fx, h: s.crop.h * fy }, keep);
    })();
    guesses.set(key, g);
    g.catch(() => guesses.delete(key));
  }
  return g;
}

/**
 * What no door line should cross, mm: all lettering, windows cut in the card, and faces. A face the owner marked for the
 * singing pet is used as it is; else the upper middle of every picture, and the place a face seems to be.
 */
export async function keepClear(p: Project, e: Engine = engine): Promise<Box[]> {
  const k = p.canvas.dpi / 25.4;
  const out: Box[] = [];
  const add = (b: Box, grow = 0) => out.push([b[0] / k - grow, b[1] / k - grow, b[2] / k + grow, b[3] / k + grow]);
  const groups = groupIndex(p);
  for (const l of p.layers) {
    if (!groups.visible(l) || (l.kind !== 'text' && !isWindow(l))) continue;
    const b = outlineBox(e, p, l.id);
    // lettering counts five times over: a door may sooner lie on a little of a face than on a word
    if (b) for (let i = 0; i < 5; i++) add(b, 1);
  }
  for (const s of sitters(p)) {
    if (p.puppet && p.puppet.layerId === s.id) {
      add(faceBox(s, p.puppet.face), 1);
      continue;
    }
    const b: Box | null = s.id ? outlineBox(e, p, s.id) : [0, 0, p.canvas.widthPx, p.canvas.heightPx];
    if (!b) continue;
    const [w, h] = [b[2] - b[0], b[3] - b[1]];
    add([b[0] + w * 0.2, b[1] + h * 0.02, b[2] - w * 0.2, b[1] + h * 0.45]);
    const seen = await guess(s).catch(() => null);
    if (seen?.found) add(faceBox(s, seen.face));
  }
  return out;
}

export function planDoors(p: Project, s: AdventSettings, clear: readonly Box[]): DoorPlan[] {
  const k = p.canvas.dpi / 25.4;
  return layoutDoors(p.canvas.widthPx / k, p.canvas.heightPx / k, { keepClear: clear, skill: skillOf(p), seed: s.seed, doors: s.doors, moved: s.at });
}
