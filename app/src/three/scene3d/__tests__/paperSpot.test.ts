/**
 * Every piece is cut from its own spot of the sheet. Two pieces of the same paper (a copy keeps layer.seed: Duplicate, Paste,
 * Exact copy) must not show the same patch of fibres; the same piece keeps its spot after a reload and in an export.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { Vector2, Vector4 } from 'three';
import { createProject, createShapeLayer } from '../../../model/factory';
import type { Project, ShapeLayer } from '../../../model/types';
import { buildScene3D, type Sheet3D } from '..';
import { paperMaterialsForSheet } from '../../material/fromSheet';
import { hash01 } from '../../../render/util';
import { paperSpot } from '../../../render/paperGrainAngle';
import rendererSrc from '../../../render/Renderer.ts?raw';
import { sheetMaterials } from '../../../raytrace/materials';
import materialsSrc from '../../../raytrace/materials.ts?raw';

type EngineModule = typeof import('../../../engine/Engine');
let E: EngineModule;

beforeAll(async () => {
  const g = globalThis as { requestAnimationFrame?: (cb: () => void) => number };
  if (!g.requestAnimationFrame) g.requestAnimationFrame = () => 0;
  E = await import('../../../engine/Engine');
  E.engine.builder.setWorkers(false);
});

/** Kraft squares side by side, all with ONE layer.seed and cut seed (as copies have), each with its own id. */
function card(n: number): Project {
  const p = createProject({ dpi: 100 });
  p.id = 'spot-test';
  p.layers = Array.from({ length: n }, (_, i) => {
    const l = createShapeLayer(p, 'rect', '#b48c64') as ShapeLayer;
    l.id = `layer-${i}`;
    l.seed = 4242;
    l.transform = { ...l.transform, x: ((i + 0.5) / n) * p.canvas.widthPx, y: 0.5 * p.canvas.heightPx, rotation: 0, scale: 0.3 };
    l.look = { ...l.look, cut: { ...l.look.cut, seed: 7 }, paper: { ...l.look.paper, type: 'kraft' } };
    return l;
  });
  return p;
}

async function scene(p: Project) {
  for (const l of p.layers) await E.engine.builder.ensure(p, l);
  return buildScene3D(E.engine.renderInput(p));
}

const pieces = (sheets: Sheet3D[]) => sheets.filter((s) => s.kind === 'paper');
/** What the 3D paper shader gets: where its fibre, tooth and form tiles start, and where its clouds lie. */
function offsets(s: Sheet3D): number[] {
  const m = paperMaterialsForSheet(s);
  const u = m.front.userData.paperUniforms as Record<string, { value: unknown }>;
  const o = u.pOffset.value as Vector4, at = u.pFlocAt.value as Vector2;
  const r = [o.x, o.y, o.z, o.w, at.x, at.y];
  m.dispose();
  return r;
}

describe('the spot of the sheet a piece was cut from', { timeout: 60000 }, () => {
  it('is its own for every piece, also for copies with the same seed (3D paper)', async () => {
    const all = pieces((await scene(card(2))).sheets);
    expect(all).toHaveLength(2);
    const [a, b] = all;
    expect(a.layerId).not.toBe(b.layerId);
    expect(a.material.clouds).not.toEqual(b.material.clouds);
    const oa = offsets(a), ob = offsets(b);
    for (let k = 0; k < oa.length; k++) expect(oa[k], `offset ${k}`).not.toBeCloseTo(ob[k], 3);
  });

  it('is the same after a reload (a saved card read back)', async () => {
    const p = card(2);
    const a = pieces((await scene(p)).sheets), b = pieces((await scene(JSON.parse(JSON.stringify(p)) as Project)).sheets);
    expect(b.map((s) => s.material.clouds)).toEqual(a.map((s) => s.material.clouds));
    expect(b.map(offsets)).toEqual(a.map(offsets));
  });

  it('3D paper puts its clouds where Standard starts the paper of that piece (paperSpot of layer id and piece key)', async () => {
    const all = pieces((await scene(card(2))).sheets);
    expect(all).toHaveLength(2);
    for (const s of all) {
      const [x, y] = paperSpot(s.layerId!, s.piece!.key);
      // build.ts cloudsAt with the grain of a square cut along its side (0 or 90 degrees, a little off)
      const c = s.material.clouds!;
      expect(Math.hypot(c[1], c[2])).toBeCloseTo(Math.hypot(x, y), 6);
    }
  });

  it('the card keeps its own sheet', async () => {
    const p = card(1), c = (await scene(p)).sheets.find((s) => s.kind === 'card')!;
    expect(Math.hypot(c.material.clouds![1], c.material.clouds![2])).toBeCloseTo(Math.hypot(300 * hash01(p.id, 'bx'), 300 * hash01(p.id, 'by')), 6);
  });

  it('differs between two layers, is stable, and stays the same for one piece', () => {
    expect(paperSpot('l_a', 'main')).toEqual(paperSpot('l_a', 'main'));
    expect(paperSpot('l_a', 'main')).not.toEqual(paperSpot('l_b', 'main'));
    expect(paperSpot('l_a', 'main')).not.toEqual(paperSpot('l_a', 'g1'));
    for (const v of paperSpot('l_a', 'main')) expect(v >= 0 && v < 400).toBe(true);
  });

  it('Standard draws a piece where paperSpot says, in the view and in every export (one draw for both)', () => {
    const sets = [...rendererSrc.matchAll(/\.f\('u_seedOff', ([^\n]+)\)\n/g)].map((m) => m[1]);
    // the card and the piece; the card keeps its project-wide sheet
    expect(sets).toEqual(["hash01(project.id, 'bx') * 300, hash01(project.id, 'by') * 300", '...paperSpot(rl.layer.id, piece.key)']);
  });

  it('copies get their own paper detail in 3D paper and in the photo (SheetMaterial.seed from the layer id)', async () => {
    const [a, b] = pieces((await scene(card(2))).sheets);
    expect(a.material.seed).not.toBe(b.material.seed);
  });

  it('the photo starts its print and the page behind it where Standard starts the paper', async () => {
    const p = card(2);
    for (const l of p.layers) l.look = { ...l.look, paper: { ...l.look.paper, type: 'printer', printMode: 'inkjet' } };
    const all = pieces((await scene(p)).sheets);
    expect(all).toHaveLength(2);
    for (const s of all) {
      const place = sheetMaterials(s, { quality: 'photo' }).front.print?.place;
      expect(place).toBeDefined();
      expect([place![2], place![3]]).toEqual(paperSpot(s.layerId!, s.piece!.key));
    }
    // (backPage, inside faceTexture, gets the same spot: no place of a piece from its seed is left)
    expect(materialsSrc).not.toMatch(/hash01\(s\.piece\.seed/);
    expect(materialsSrc.match(/paperSpot\(s\.layerId!?, s\.piece\.key\)/g)?.length).toBe(2);
  });
});
