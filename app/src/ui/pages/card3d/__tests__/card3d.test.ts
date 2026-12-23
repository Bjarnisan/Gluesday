import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { PageId } from '../../../../model/pages';
import type { Scene3D } from '../../../../three/scene3d/types';
import { bookSize, edgeIn, poseBook,type Book, type Pose } from '../book';
import { swingStep, type Swing } from '../motion';
import { eyeProjector, ORBIT_FOV } from '../project';

/** A page with nothing on it. */
const page = { version: 'p', sheets: [{ id: 'card', material: { thicknessMm: 0.3 }, materialVersion: 'm' }], solids: [], lights: [], camera: { position: [0, 0, 500], target: [0, 0, 0] } } as unknown as Scene3D;
const pages = { front: page, 'inside-left': page, 'inside-right': page, back: page } as Record<PageId, Scene3D>;
const book = (fold: 'side' | 'top'): Book => ({ fold, W: 100, H: 140, t: 0.3, pages, crease: { off: 0, skew: 0 } });
const at = (p: Partial<Pose>): Pose => ({ theta: Math.PI, lag: 0, stand: 0, flip: 0, ...p });
const shut = 0.08;

describe('the folded card, posed', () => {
  it('side fold: open it covers two pages across, closed one (the right one)', () => {
    const b = book('side');
    const open = poseBook(b, at({}), 'a');
    expect(open.min[0]).toBeLessThan(3);
    expect(open.max[0]).toBeCloseTo(200, 0);
    const closed = poseBook(b, at({ theta: shut }), 'b');
    expect(closed.min[0]).toBeGreaterThan(98);
    expect(closed.max[0]).toBeLessThan(202);
    expect([closed.min[1], closed.max[1]]).toEqual([expect.closeTo(-140, 3), expect.closeTo(0, 3)]);
  });

  it('top fold: the same, up and down, with the pages their own way up', () => {
    const b = book('top');
    expect(bookSize(b)).toEqual({ Wc: 140, Hc: 100 });
    const open = poseBook(b, at({}), 'a');
    expect(open.scene.heightMm).toBe(280);
    expect([open.min[0], open.max[0]]).toEqual([expect.closeTo(0, 3), expect.closeTo(100, 3)]);
    expect(open.max[1]).toBeGreaterThan(-3);
    expect(open.min[1]).toBeCloseTo(-280, 0);
    const closed = poseBook(b, at({ theta: shut }), 'b');
    expect(closed.max[1]).toBeLessThan(-138);
  });

  it('standing or turned over it rests on the table, not in it', () => {
    for (const fold of ['side', 'top'] as const) {
      for (const stand of [0.3, 0.7, 1]) expect(poseBook(book(fold), at({ theta: 1.4, stand }), 's').min[2]).toBeCloseTo(0, 3);
      for (const flip of [0.5, 1]) expect(poseBook(book(fold), at({ theta: shut, flip }), 'f').min[2]).toBeCloseTo(0, 3);
    }
    // a card opening upwards stands as a tent: the fold on top
    const tent = poseBook(book('top'), at({ theta: 1.3, stand: 1 }), 't');
    expect(tent.max[2]).toBeGreaterThan(100);
  });

  it('a tent has both feet on the table however far it is opened', () => {
    for (const theta of [0.7, 1.3, Math.PI / 2, 2.1]) {
      const { scene, max } = poseBook(book('top'), at({ theta, stand: 1 }), 't'), y: number[] = [];
      let fold = 0;
      for (const { mesh } of scene.sheets.filter((s) => s.id.startsWith('card-'))) for (let i = 0; i < mesh.position.length; i += 3) {
        if (mesh.position[i + 2] < 1) y.push(mesh.position[i + 1]);
        if (mesh.position[i + 2] === max[2]) fold = mesh.position[i + 1];
      }
      const [far, near] = [Math.max(...y), Math.min(...y)];
      expect(far - near, `${theta}`).toBeCloseTo(280 * Math.sin(theta / 2), -1);
      expect(Math.abs(fold - (far + near) / 2), `${theta}`).toBeLessThan(2);
    }
  });

  it('a hand finds the edge of a standing card where the card is drawn', () => {
    for (const fold of ['side', 'top'] as const) {
      const b = book(fold), turn = { angle: 0.7, pivot: [40, -60] as [number, number] };
      for (const theta of [0.6, 1.4, 2.2]) {
        const pose = at({ theta, stand: 1 });
        const drawn = poseBook(b, pose, 's', turn).edge;
        edgeIn(b, pose, turn).forEach((p, i) => p.forEach((v, k) => expect(Math.abs(v - drawn[i][k]), `${fold} ${theta}`).toBeLessThan(1)));
      }
    }
  });

  it('the outer edge goes from one side of the card to the other', () => {
    const b = book('side');
    expect(Math.abs(poseBook(b, at({}), 'a').edge[0][0] - 0)).toBeLessThan(4);
    expect(poseBook(b, at({ theta: shut }), 'b').edge[0][0]).toBeGreaterThan(190);
  });
});

describe('the eye on the grip', () => {
  it('puts a point where three.js does', () => {
    for (const orbit of [{ yawDeg: -18, tiltDeg: 38, zoom: 1.45 }, { yawDeg: 140, tiltDeg: 70, zoom: 0.8 }, { yawDeg: 30, tiltDeg: 0, zoom: 1 }]) {
      const eye = { target: [100, -70, 1] as [number, number, number], widthMm: 200, heightMm: 140, orbit, viewW: 900, viewH: 700 };
      const c = new THREE.PerspectiveCamera(ORBIT_FOV, 900 / 700, 1, 9000);
      const dist = (0.56 * Math.hypot(200, 140)) / Math.tan((ORBIT_FOV * Math.PI) / 360) / Math.min(1, c.aspect) / orbit.zoom;
      const yaw = THREE.MathUtils.degToRad(orbit.yawDeg), tilt = THREE.MathUtils.degToRad(orbit.tiltDeg);
      c.position.set(100 + dist * Math.sin(tilt) * Math.sin(yaw), -70 - dist * Math.sin(tilt) * Math.cos(yaw), 1 + dist * Math.cos(tilt));
      c.up.set(-Math.sin(yaw), Math.cos(yaw), 0);
      if (tilt > 0.02) c.up.set(0, 0, 1);
      c.lookAt(100, -70, 1);
      c.updateMatrixWorld();
      const q = new THREE.Vector3(30, -20, 40).project(c);
      const [x, y] = eyeProjector(eye)([30, -20, 40]);
      expect(x).toBeCloseTo(((q.x + 1) / 2) * 900, 3);
      expect(y).toBeCloseTo(((1 - q.y) / 2) * 700, 3);
    }
  });
});

describe('let go', () => {
  it('falls to the side it is past, and stays', () => {
    for (const [from, to] of [[1.2, 0], [2, Math.PI]]) {
      const s: Swing = { theta: from, speed: 0 };
      for (let i = 0; i < 120; i++) swingStep(s, 1 / 30, null);
      expect(s.theta).toBeCloseTo(to, 2);
    }
  });
});
