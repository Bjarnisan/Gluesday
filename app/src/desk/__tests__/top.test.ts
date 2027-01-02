import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { lyingOf, placeOf } from '../../papermill/lie';
import { layDesk, paintedTiles } from '../../raytrace/desk';
import type { RtScene } from '../../raytrace/scene';
import type { LightUniforms } from '../../three/render/lighting';
import { DeskThings } from '../../three/render/desk';
import { hides, tableUnder, eyeProjector, type Eye } from '../../ui/pages/card3d/project';
import { cornersOf, crumpledBodies, flatArea, FLAT_MOST_PX, FLAT_MOST_SIDE, pressed, roomUnder, sheetUnder, type DeskTop, type Lying, type V3 } from '../top';
import type { DeskScene, PlacedScrap } from '../types';

const scrap = (over: Partial<PlacedScrap>): PlacedScrap => ({
  key: 'a:0', event: 'a', kind: 'piece', rings: [[[-10, -10], [10, -10], [10, 10], [-10, 10]]], off: [0, 0], area: 400,
  edge: { tool: 'scissors', span: 'all', side: 'piece', heatMm: 0, smoke: null }, paper: { t: 'cardstock' }, part: 0, seed: 7,
  x: -40, y: 60, rot: 0, faceDown: false, z: 0, tidied: false, ...over,
} as PlacedScrap);
const scene = (...scraps: PlacedScrap[]): DeskScene => ({ card: { w: 148, h: 210 }, clearMm: 5, hand: 'right', scraps });
const ball = (over: Partial<PlacedScrap> = {}) => ({ scrap: scrap({ kind: 'ball', ...over }), face: [[0.5, 0.1, 0.1]] as V3[], back: [0.8, 0.8, 0.8] as V3 });

describe('the desk of the tilted view', () => {
  it('paints the part where flat things lie, balls not counted, within the limits', () => {
    expect(flatArea(scene())).toBeNull();
    expect(flatArea(scene(scrap({ kind: 'ball' })))).toBeNull();
    const { rect } = flatArea(scene(scrap({})))!;
    expect(rect[0]).toBeLessThan(-50);
    expect(rect[2]).toBeGreaterThan(-30);
    expect(rect[1]).toBeLessThan(50);
    expect(rect[3]).toBeGreaterThan(70);
    const far = flatArea(scene(scrap({}), scrap({ x: 5000, y: 5000 })))!;
    const w = (far.rect[2] - far.rect[0]) * far.pxPerMm, h = (far.rect[3] - far.rect[1]) * far.pxPerMm;
    expect(Math.max(w, h)).toBeLessThanOrEqual(FLAT_MOST_SIDE + 1);
    expect(w * h).toBeLessThanOrEqual(FLAT_MOST_PX * 1.001);
  });

  it('makes a ball that stands on the desk at its place, faces outwards, and is the same ball again', () => {
    const { bodies, feet } = crumpledBodies([ball()]);
    expect(feet).toHaveLength(1);
    let low = Infinity, high = 0, inward = 0, faces = 0, volume = 0;
    for (const b of bodies) {
      const p = b.position;
      for (let i = 0; i < b.index.length; i += 3) {
        const [a, c, d] = [0, 1, 2].map((k) => Array.from(p.subarray(3 * b.index[i + k], 3 * b.index[i + k] + 3)));
        const mid = [0, 1, 2].map((k) => (a[k] + c[k] + d[k]) / 3);
        low = Math.min(low, a[2], c[2], d[2]);
        high = Math.max(high, a[2], c[2], d[2]);
        expect(Math.hypot(mid[0] + 40, mid[1] - 60)).toBeLessThan(15);
        const n = b.normal.subarray(3 * b.index[i], 3 * b.index[i] + 3);
        if (n[0] * (mid[0] + 40) + n[1] * (mid[1] - 60) + n[2] * (mid[2] - feet[0].h / 2) < 0) inward++;
        faces++;
        volume += (a[0] * (c[1] * d[2] - c[2] * d[1]) - a[1] * (c[0] * d[2] - c[2] * d[0]) + a[2] * (c[0] * d[1] - c[1] * d[0])) / 6;
      }
    }
    expect(low).toBeGreaterThan(0);
    expect(low).toBeLessThan(0.1);
    expect(high).toBeLessThanOrEqual(feet[0].h + 0.1);
    expect(volume).toBeGreaterThan(0);
    expect(inward / faces).toBeLessThan(0.05);
    expect(crumpledBodies([ball()])).toEqual({ bodies, feet });
    expect(crumpledBodies([ball({ seed: 8 })]).bodies[0].position).not.toEqual(bodies[0].position);
  });

  it('a page that comes down on a ball presses it; one that lies on it leaves nothing; beside it nothing changes', () => {
    const top = crumpledBodies([ball()]);
    const page = (z: number, x0: number, x1: number) => ({ position: [x0, -200, z, x1, -200, z, x1, 0, z, x0, 0, z], index: [0, 1, 2, 0, 2, 3] });
    const room = (z: number, x0 = -148, x1 = 0) => roomUnder(top.feet, [page(z, x0, x1)], [0, 0]);
    expect(room(200)).toEqual([1]);
    expect(room(0.3)).toEqual([0]);
    expect(room(top.feet[0].h / 2)[0]).toBeCloseTo(0.5);
    expect(room(0.3, 0, 148)).toEqual([1]);
    // (an edge near the ball counts, also of a page that stands)
    expect(roomUnder(top.feet, [{ position: [-45, -200, 0, -45, 0, 0, -45, 0, 100, -45, -200, 100], index: [0, 1, 2, 0, 2, 3] }], [0, 0])).toEqual([0]);
    // (the desk goes with the card)
    expect(roomUnder(top.feet, [page(0.3, 0, 148)], [100, 0])).toEqual([0]);
    expect(pressed(top, [1])).toEqual(top);
    expect(pressed(top, [0])).toEqual({ bodies: [], feet: [] });
    const half = pressed(top, [0.5]);
    expect(Math.max(...half.bodies.flatMap((b) => Array.from(b.position).filter((_, i) => i % 3 === 2)))).toBeLessThanOrEqual(top.feet[0].h / 2 + 0.1);
  });

  it('asks no triangle of a sheet that lies nowhere near a ball', () => {
    let asked = 0;
    const far = { position: Float32Array.from([300, 0, 0, 400, 0, 0, 400, 90, 0]), index: new Proxy([0, 1, 2] as number[], { get: (t, k) => (k !== 'length' && asked++, Reflect.get(t, k)) }) };
    const foot = { x: 50, y: 50, r: 8, h: 12 } as DeskTop['feet'][number];
    expect([roomUnder([foot], [far], [0, 0]), asked]).toEqual([[1], 0]);
    expect(roomUnder([{ ...foot, x: 380, y: -30 }], [far], [0, 0])).toEqual([0]);
    expect(asked).toBeGreaterThan(0);
  });

  it('finds the sheet at a point, the topmost first, turned as it lies', () => {
    const a: Lying = { id: 'a', x: 0, y: 0, w: 80, h: 58, turn: 0 }, b: Lying = { ...a, id: 'b', x: 40, turn: Math.PI / 2 };
    expect(sheetUnder([a, b], [5, 5])).toBe('a');
    expect(sheetUnder([a, b], [70, 30])).toBe('b');
    expect(sheetUnder([a, b], [80, -8])).toBe('b');
    expect(sheetUnder([a, b], [5, 100])).toBeNull();
    const [[x, y]] = cornersOf(b);
    expect([x, y].map(Math.round)).toEqual([109, -11]);
  });

  it('a sheet lies on the desk where it is seen straight down, and beside the card when there is no desk to see', () => {
    const view = { zoom: 0.4, panX: 330, panY: 60, dpi: 300, cardW: 1748 }, host = { w: 1400, h: 900 };
    const s = { id: 'x', x: 200, y: 90, seed: 45 };
    const px = placeOf(s, 0, view, host), mm = lyingOf(s, 0, view, host), k = view.zoom / (25.4 / view.dpi);
    expect(mm.x * k + view.panX).toBeCloseTo(px.x);
    expect(mm.y * k + view.panY).toBeCloseTo(px.y);
    expect(mm.w * k).toBeCloseTo(px.w);
    expect(lyingOf(s, 0, { ...view, zoom: 3, panX: -900 }, host).x).toBeGreaterThanOrEqual(148);
    const left = lyingOf({ ...s, x: 10 }, 0, { ...view, zoom: 3, panX: -900 }, host);
    expect(left.x + left.w).toBeLessThan(0);
  });
});

describe('the mouse in the tilted view', () => {
  const eye: Eye = { target: [74, -105, 0.3], widthMm: 148, heightMm: 210, orbit: { yawDeg: 35, tiltDeg: 62, zoom: 0.8 }, viewW: 1080, viewH: 890 };
  it('is over the point of the desk that is drawn there', () => {
    for (const p of [[-40, -60, 0], [180, -150, 0], [74, -105, 0]] as V3[]) {
      const [x, y] = eyeProjector(eye)(p), { at } = tableUnder(eye, x, y)!;
      expect(at[0]).toBeCloseTo(p[0], 4);
      expect(at[1]).toBeCloseTo(p[1], 4);
    }
    expect(tableUnder({ ...eye, orbit: { ...eye.orbit, tiltDeg: 85 } }, 540, 0)).toBeNull();
  });
  it('is not over what the card hides', () => {
    const wall = { position: [0, -100, 0, 148, -100, 0, 148, -100, 200, 0, -100, 200], index: [0, 1, 2, 0, 2, 3] };
    expect(hides(wall, [74, -400, 100], [74, 0, 0])).toBe(true);
    expect(hides(wall, [74, -400, 100], [74, -150, 0])).toBe(false);
    expect(hides(wall, [400, -400, 100], [400, 0, 0])).toBe(false);
  });
});

describe('the renderers', () => {
  const data = new Uint8Array(4 * 64 * 64);
  data.set([255, 0, 0, 255], 4 * (10 * 64 + 10));
  const desk: DeskTop = { version: 'd1', flat: { width: 64, height: 64, data, rect: [-60, 10, -20, 50] }, ...crumpledBodies([ball()]) };

  it('ray traced: the picture is laid only where there is paint, and the scene is left alone', () => {
    expect(paintedTiles(desk.flat!, 8).reduce((a, b) => a + b, 0)).toBe(1);
    const rt = { meshes: [], materials: [], textures: [] } as unknown as RtScene;
    expect(layDesk(rt, undefined)).toBe(rt);
    const laid = layDesk(rt, desk);
    expect(rt.meshes).toHaveLength(0);
    expect(laid.meshes).toHaveLength(1 + desk.bodies.length);
    expect(laid.meshes.every((m) => laid.materials[m.material])).toBe(true);
    const p = laid.meshes[0].positions, xs = Array.from(laid.meshes[0].indices, (i) => p[3 * i]);
    expect(Math.min(...xs)).toBeGreaterThan(-56);
    expect(Math.max(...xs)).toBeLessThan(-52);
  });

  it('3D paper: laid in the world (y up) and turned the right way; nothing at all in the straight-down view', () => {
    const lights = new Proxy({}, { get: () => ({ value: null }), ownKeys: () => [] }) as unknown as LightUniforms;
    const things = new DeskThings(lights);
    things.show(desk, [148, 0], [0.3, 0.4, 0.85]);
    const meshes = things.group.children as THREE.Mesh[];
    expect(meshes).toHaveLength(2 + desk.bodies.length);
    const box = new THREE.Box3().setFromBufferAttribute(meshes[0].geometry.getAttribute('position') as THREE.BufferAttribute);
    expect([box.min.x, box.max.x, box.min.y, box.max.y]).toEqual([88, 128, -50, -10]);
    // (each face's own direction agrees with its normal)
    const g = meshes[2].geometry, pos = g.getAttribute('position'), n = g.getAttribute('normal'), at = (i: number) => new THREE.Vector3().fromBufferAttribute(pos, g.index!.getX(i));
    const own = at(1).sub(at(0)).cross(at(2).sub(at(0))).normalize();
    expect(own.dot(new THREE.Vector3().fromBufferAttribute(n, g.index!.getX(0)))).toBeGreaterThan(0.99);
    const same = things.group.children[0];
    things.show(desk, [148, 0], [0.3, 0.4, 0.85]);
    expect(things.group.children[0]).toBe(same);
    things.show(null);
    expect(things.group.children).toHaveLength(0);
    things.dispose();
  });
});
