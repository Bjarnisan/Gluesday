/** Foil in a photo mirrors the room (RND-229): only on cards with the mark, only foil, and nothing of it is in the shader of any other card. */
import { describe, expect, it } from 'vitest';
import { createProject } from '../../../model/factory';
import { getPaperType } from '../../../model/papers';
import type { PaperTypeId } from '../../../model/types';
import { packProject, unpackProject } from '../../../project/zip';
import type { Sheet3D } from '../../../three/scene3d';
import { sheetMaterials } from '../../materials';
import { NEEDS, type Need } from '../../photo/needs';
import { traceWgsl } from '../../shaders';

const sheet = (id: PaperTypeId): Sheet3D => ({
  id: 'a', kind: 'card', layerId: null,
  mesh: { position: Float32Array.from([0, 0, 0, 40, 0, 0, 40, -30, 0, 0, -30, 0]), paperMm: Float32Array.from([0, 0, 40, 0, 40, 30, 0, 30]), edgeMm: new Float32Array(4).fill(5) },
  material: { faceColor: [0.8, 0.8, 0.8], backColor: [0.8, 0.8, 0.8], coreColor: [0.8, 0.8, 0.8], paper: getPaperType(id), gloss: getPaperType(id).gloss, albedo: null, thicknessMm: 0.2, seed: 1, tornBandMm: 0 },
}) as unknown as Sheet3D;
const front = (id: PaperTypeId, o: { mirrors?: 1 | 2; quality?: 'live' | 'photo' }) => sheetMaterials(sheet(id), { quality: 'photo', ...o }).front;

describe('foil mirrors the room in a photo', () => {
  it('a new card has the mark, it is saved and opened, and an old card stays without it', () => {
    const p = createProject();
    expect(p.mirroredAs).toBe(3);
    expect(unpackProject(packProject(p, [])).project.mirroredAs).toBe(3);
    delete p.mirroredAs;
    expect('mirroredAs' in unpackProject(packProject(p, [])).project).toBe(false);
  });
  it('is said of foil only: not of glitter card, glossy or plain paper, nor in the live picture', () => {
    expect(front('foil', { mirrors: 1 }).mirrors).toBe(1);
    for (const id of ['glitter', 'glossy-photo', 'cardstock'] as const) expect(front(id, { mirrors: 1 }).mirrors, id).toBeUndefined();
    expect(front('foil', { mirrors: 1, quality: 'live' }).mirrors).toBeUndefined();
    expect(front('foil', {})).not.toHaveProperty('mirrors');
    const { mirrors: _, ...rest } = front('foil', { mirrors: 1 });
    expect(rest).toEqual(front('foil', {})); // (nothing else about it changes)
  });
  it('dims what foil throws on, and nothing else, on a card made since: white paper and fur beside it keep their light', () => {
    const dims = (...n: Need[]) => /if \(([^{]*)s\.m > 0\.5 && max\(col\.r/.exec(traceWgsl('photo', new Set<Need>(n)))?.[1];
    expect(dims('foil', 'mirror', 'lone')).toBe('!gleamFoil && m.paper > 0.5 && m.metal > 0.5 && m.extra.x == 0.0 && ');
    expect(dims('foil', 'mirror')).toBe('!gleamFoil && '); // (as older cards were photographed)
    expect(dims('foil')).toBe('');
    expect(dims()).toBeUndefined();
  });
  it('without the need not a word of it is in the shader', () => {
    const old = new Set<Need>(NEEDS.filter((n) => n !== 'mirror'));
    expect(traceWgsl('photo', old)).not.toMatch(/mirrorL|gleamFoil|calmFoil|MIRROR_|ROOM_/);
    expect(traceWgsl('live', new Set(NEEDS))).not.toMatch(/mirrorL|gleamFoil/);
    const t = traceWgsl('photo', new Set<Need>(['foil', 'mirror']));
    for (const w of ['fn mirrorL', 'fn holder', 'fn calmFoil', 'var<private> gleamFoil']) expect(t.split(w).length, w).toBe(2);
  });
});
