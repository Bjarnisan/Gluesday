import { describe, expect, it } from 'vitest';
import { createProject, createShapeLayer } from '../../model/factory';
import { decodeSpill, emptySpill, encodeSpill, hasSpill, normalizeSpill, sampleSpill } from '../../model/spill';
import { foldCard, switchPage } from '../../model/pages';
import { packProject, unpackProject } from '../../project/zip';
import { spillPieces } from '../../build/spillPiece';
import { spillRelief } from '../relief';
import { keep } from '../keep';
import { useStore } from '../../state/store';
import type { Card } from '../card';
import type { Marks } from '../sim';
import type { BuiltPiece } from '../../build/types';

function map(value = 80) {
  const g = emptySpill(0, 0, 10, 40, 30);
  for (let j = 5; j < 25; j++) for (let i = 5; i < 35; i++) g.bytes[j * 40 + i] = g.bytes[2 * 40 * 30 + j * 40 + i] = value;
  return encodeSpill(g);
}

describe('the stain as part of the card', () => {
  it('is read back as it was written, and anything else is dropped', () => {
    const m = map();
    expect(sampleSpill(decodeSpill(m), 0, 200, 150)).toBe(80);
    expect(sampleSpill(decodeSpill(m), 0, 5, 5)).toBe(0);
    expect(normalizeSpill(JSON.parse(JSON.stringify(m)))?.data).toBe(m.data);
    for (const bad of [{ ...m, v: 2 }, { ...m, w: 41 }, { ...m, data: 'nonsense' }, { ...m, w: 100000, h: 100000 }, null, 'x']) expect(normalizeSpill(bad)).toBeUndefined();
  });

  it('is saved with the card, with each piece and with each page of a card that opens', () => {
    const p = createProject();
    const l = createShapeLayer(p, 'heart', '#c4202b');
    l.spill = map(40);
    p.layers.push(l);
    p.spill = map();
    const back = unpackProject(packProject(p, [])).project;
    expect(back.spill?.data).toBe(p.spill.data);
    expect(back.layers[0].spill?.data).toBe(l.spill.data);

    const inside = switchPage(foldCard(p, 'side'), 'inside-right');
    expect(inside.spill).toBeUndefined();
    const opened = unpackProject(packProject(inside, [])).project;
    expect(switchPage(opened, 'front').spill?.data).toBe(p.spill.data);
  });

  it('leaves a clean card alone, down to the same objects', () => {
    const p = createProject();
    expect(hasSpill(p)).toBe(false);
    expect(spillRelief(p)).toBeNull();
    expect(JSON.stringify(unpackProject(packProject(p, [])).project)).not.toContain('spill');
  });

  it('browns the pixels of a piece it reaches and no others', () => {
    const data = new Uint8ClampedArray(100 * 100 * 4).fill(240);
    const piece = { x: 100, y: 100, width: 100, height: 100, albedo: { width: 100, height: 100, data }, paper: { metallic: 0 }, version: 'a' } as unknown as BuiltPiece;
    const [out] = spillPieces([piece], { map: map(), buildScale: 1, pxPerMm: 10, tag: 's' });
    expect(out.albedo.data[4 * (50 * 100 + 50) + 2]).toBeLessThan(200);
    expect(out.version).toBe('a:s');
    expect(data[0]).toBe(240);
    const far = { ...piece, x: 5000 } as BuiltPiece;
    expect(spillPieces([far], { map: map(), buildScale: 1, pxPerMm: 10, tag: 's' })[0]).toBe(far);
  });

  it('gives a card that was wet uneven waves', () => {
    const p = createProject();
    p.spill = map(200);
    const r = spillRelief(p)!;
    let up = 0, down = 0;
    for (let i = 2; i < r.data.length; i += 4) {
      up = Math.max(up, r.data[i]);
      down = Math.min(down, r.data[i]);
    }
    expect(up).toBeGreaterThan(0.1);
    expect(down).toBeLessThan(-0.1);
    expect(spillRelief(p)).toBe(r);
  });

  it('slides a piece the glue let go of without leaving a torn mark, as a hand would', () => {
    const p = createProject();
    const l = createShapeLayer(p, 'heart', '#c4202b');
    p.layers.push(l);
    useStore.getState().setProject(p, { resetHistory: true });
    const n = 100;
    const f = () => new Float32Array(n);
    const card = { project: p, ground: { w: 10, h: 10, cell: 20, x0: 0, y0: 0 }, pieces: [{ id: l.id, cx: 50, cy: 70 }], owners: [{ id: l.id, takes: false, box: [0, 0, 1, 1] }], owner: new Uint16Array(4), ownerW: 2, ownerH: 2, fine: 0.01 } as unknown as Card;
    const marks: Marks = { s: f(), film: f(), stain: f().fill(1), tide: f(), wetMax: f().fill(1), dye: new Float32Array(3 * n), pill: f() };
    keep(card, marks, [{ id: l.id, dx: 3, dy: 2, rot: 0.02 }], 'Spill cocoa');
    const after = useStore.getState().project;
    expect(after.layers[0].transform.x).not.toBe(l.transform.x);
    expect(after.peels ?? []).toEqual([]);
  });
});
