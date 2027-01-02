/** How a child writes since flow 3 (TXT-24). */
import { describe, expect, it } from 'vitest';
import { createProject, createTextLayer } from '../../../model/factory';
import { olderLook, toNewestLook } from '../../../project/newestLook';
import { packProject, unpackProject } from '../../../project/zip';
import { mulberry32 } from '../../../util/random';
import { expand } from '../alphabet';
import { atEdge, kidGlyph, kidStroke, squeezed } from '../child';
import { HAND_IDS, newWriting } from '../hands';
import { writeText, type WriteOptions } from '../write';

const ALL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZÆØÅ abcdefghijklmnopqrstuvwxyzæøå 0123456789 .,:;!?\'"-–_()/\\&+=*#%@€£$<>°♥★☺ ÉÈÊËÁÀÂÄÃÍÌÎÏÓÒÔÖÕÚÙÛÜÝÑÇŠŽ éèêëáàâäãíìîïóòôöõúùûüýÿñçšžčřěőűąęłśźżŁĐđÞþÐðŒœß ¿¡';
const opts = (text: string, skill: number, seed = 1, more: Partial<WriteOptions> = {}): WriteOptions => ({
  text, skill, seed, handSeed: seed * 31, tool: 'felt', sizeMm: 8, maxWidthMm: 130, maxHeightMm: 170, align: 'center',
  letterSpacing: 0.08, lineSpacing: 1.35, wonkiness: 0.4, colorOf: () => '#222222', flow: 3, hand: 'round', ...more,
});
const typed = (t: string) => [...t.normalize('NFC')].map((c) => expand(c)).join('').replace(/\s/g, '');
/** Share of `n` tries. */
const share = (n: number, f: (seed: number) => boolean) => Array.from({ length: n }, (_, i) => f(i + 1)).filter(Boolean).length / n;

describe('a child writes', () => {
  it('every character, and stays on the card, whatever it does where the room ends', () => {
    const long = 'Thank you grandma for the lovely presents and the big chocolate cake we ate';
    for (const skill of [0, 0.2, 0.25, 0.4]) for (let seed = 1; seed <= 12; seed++) {
      expect(writeText(opts(ALL, skill, seed)).lines.join('')).toBe(typed(ALL));
      const w = writeText(opts(long, skill, seed, { maxWidthMm: 90, maxHeightMm: 80 }));
      expect(w.lines.join('')).toBe(typed(long));
      expect(w.box[3] - w.box[1]).toBeLessThanOrEqual(80);
      expect(w.box[2] - w.box[0]).toBeLessThan(90 * 1.15);
      for (const s of w.strokes) for (const p of s.points) expect(p.every(Number.isFinite)).toBe(true);
    }
  });
  it('from Weekend crafter up exactly as before', () => {
    for (const skill of [0.5, 0.75, 1]) for (const hand of ['plain', ...HAND_IDS] as const)
      expect(writeText(opts('Dear Jazz, 37 songs', skill, 3, { hand }))).toEqual(writeText(opts('Dear Jazz, 37 songs', skill, 3, { hand, flow: 2 })));
  });
  it('mostly in capitals, with a small letter now and then, the same ones each time, never first in a word', () => {
    for (const skill of [0, 0.25]) {
      const small = [...'aehimnrtu'].map((ch) => share(3000, (s) => kidGlyph(ch, skill, s, false, mulberry32(s * 7))!.base === ch));
      const mean = small.reduce((a, b) => a + b, 0) / small.length;
      expect(mean).toBeGreaterThan(0.06);
      expect(mean).toBeLessThan(0.25);
      for (let s = 1; s < 200; s++) expect(kidGlyph('a', skill, s, true, mulberry32(s))!.base).toBe('A');
      for (const ch of 'bdpql') expect(kidGlyph(ch, skill, 5, false, mulberry32(1))!.base).toBe(ch.toUpperCase());
    }
    // (an å keeps its ring, an é its accent)
    expect(kidGlyph('å', 0, 1, false, mulberry32(1))!.strokes).toHaveLength(4);
    expect(kidGlyph('é', 0, 1, false, mulberry32(1))!.strokes).toHaveLength(5);
  });
  it('turns one in eight of S N J Z 3 7 round at Daycare, one in twenty at Kindergarten, no other letter, and nobody else does', () => {
    for (const [skill, want] of [[0, 1 / 8], [0.25, 1 / 20], [0.5, 0]] as const) for (const ch of 'SNJZ37')
      expect(Math.abs(share(6000, (s) => kidGlyph(ch, skill, 1, true, mulberry32(s * 13))!.turned) - want)).toBeLessThan(0.02);
    for (const ch of 'ABCDEFGHKLPQR2456') expect(share(500, (s) => kidGlyph(ch, 0, 1, true, mulberry32(s))!.turned)).toBe(0);
  });
  it('does not quite close a ring, or goes over it twice; at Kindergarten less', () => {
    const ring = Array.from({ length: 61 }, (_, i): [number, number] => [5 + 5 * Math.sin((i / 60) * 2 * Math.PI), -7.5 - 7.5 * Math.cos((i / 60) * 2 * Math.PI)]);
    const neat = (skill: number) => share(2000, (s) => { const r = kidStroke(ring, skill, mulberry32(s * 5)); return r.length === 1 && r[0].length === ring.length; });
    expect(neat(0)).toBeLessThan(0.25);
    expect(neat(0.25)).toBeGreaterThan(neat(0) + 0.15);
    expect(share(2000, (s) => kidStroke(ring, 0, mulberry32(s * 5)).length === 2)).toBeGreaterThan(0.15);
  });
  it('begins large, and squeezes what is left at the edge into the room there is', () => {
    const tall = (w: ReturnType<typeof writeText>, from: number, to: number) => { const p = w.strokes.slice(from, to).flatMap((s) => s.points.map((q) => q[1])); return Math.max(...p) - Math.min(...p); };
    let first = 0, last = 0;
    for (let s = 1; s <= 60; s++) { const w = writeText(opts('IIIIIIII', 0, s)); first += tall(w, 0, 1); last += tall(w, -1, w.strokes.length); }
    expect(first / last).toBeGreaterThan(1.12);
    const w = [8, 9, 8, 7, 9], k = squeezed(w, 1.5, 34);
    expect(w.reduce((a, v, i) => a + v * k[i] + (i ? 1.5 * k[i] : 0), 0)).toBeCloseTo(34, 2);
    expect(k[0]).toBeGreaterThan(k[4]);
    expect(k[4]).toBeGreaterThan(0.3);
    // (a word is never cut after one letter, and only the last one turns down)
    for (let u = 0; u < 1; u += 0.01) { expect(atEdge(0, u, 10, 50, 1, 6, true)).toBe(null); expect(atEdge(0, u, 30, 50, 4, 6, false)).not.toBe('down'); expect(atEdge(0.5, u, 45, 50, 4, 6, true)).toBe(null); }
  });
  it('keeps the mark of the time it was written, and an update speaks of a child\'s writing only', () => {
    const p = createProject(), l = createTextLayer(p, 'Hi');
    l.written = { v: 1, tool: 'felt', ...newWriting(p), flow: 2 };
    const at = (skill: number) => { const q = { ...structuredClone(p), layers: [{ ...structuredClone(l), look: { cut: { skill } } }] }; return q; };
    const flow = (q: typeof p) => q.layers.map((x) => x.kind === 'text' && x.written?.flow);
    for (const f of [2, 3] as const) expect(flow(unpackProject(packProject({ ...p, layers: [{ ...l, written: { ...l.written!, flow: f } }] }, [])).project)).toEqual([f]);
    expect(flow(toNewestLook(at(0)))).toEqual([3]);
    expect(olderLook(at(0)).items.map((i) => i.id)).toContain('pens');
    expect(olderLook(at(0.5)).items.map((i) => i.id)).not.toContain('pens');
  });
  it('is the same every time', () => {
    expect(writeText(opts('Hei på deg', 0))).toEqual(writeText(opts('Hei på deg', 0)));
  });
});
