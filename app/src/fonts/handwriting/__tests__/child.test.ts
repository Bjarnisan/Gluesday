/** How a child writes since flow 3 (TXT-24). */
import { describe, expect, it } from 'vitest';
import { createProject, createTextLayer } from '../../../model/factory';
import { olderLook, toNewestLook } from '../../../project/newestLook';
import { packProject, unpackProject } from '../../../project/zip';
import { mulberry32 } from '../../../util/random';
import { expand } from '../alphabet';
import { atEdge, kidGlyph, kidStroke, MIRRORED, squeezed } from '../child';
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
  // the owner, 22 Dec (TXT-17): "Kindergarten now and then (like 10ish%) while daycare about 25 percent of the time"
  it('turns a quarter of the letters round at Daycare, a tenth at Kindergarten, none from Weekend crafter up; S N J Z 3 7 more often than the others', () => {
    for (const [skill, want] of [[0, 0.25], [0.25, 0.1], [0.5, 0], [0.75, 0]] as const) {
      const of = (ch: string) => share(4000, (s) => kidGlyph(ch, skill, 1, true, mulberry32(s * 13))!.turned), mean = (l: string) => [...l].reduce((a, ch) => a + of(ch), 0) / l.length;
      const often = mean('SNJZ37'), rest = mean('BCDEFGKLPQR24569'), all = (6 * often + 16 * rest) / 22;
      expect(Math.abs(all - want)).toBeLessThan(0.01);
      if (want) expect(often).toBeGreaterThan(1.4 * rest);
      // (and so in a message, as its letters happen to come)
      const text = [...'HAPPYBIRTHDAYDEARGRANDMATHANKYOUFORTHELOVELYREDBIKEANDTHESONGS'].filter((ch) => MIRRORED.includes(ch)).join('');
      expect(Math.abs(mean(text) - want)).toBeLessThan(0.02);
      // (what looks the same in a mirror is never counted as turned)
      for (const ch of 'AHIMOTUVWXY018') expect(of(ch)).toBe(0);
    }
  });
  // the owner, 22 Dec (TXT-16): "I think Daycare is too good. I really liked how letters became really hard to read. Kindergarten can get a slight downgrade."
  it('is hard to read at Daycare, harder than it was, and plain to read at Kindergarten', () => {
    const TEXT = 'THANK YOU GRANDMA FOR THE RED BIKE', ends = TEXT.split(' ').reduce<number[]>((a, w) => [...a, (a[a.length - 1] ?? 0) + w.length], []);
    /** Over many children: how much heights differ, how far letters miss their line, and how many spaces are no wider than a gap between letters. */
    const look = (skill: number, flow: 2 | 3) => {
      let tall = 0, seat = 0, run = 0, spaces = 0, odd = 0, n = 0;
      for (let seed = 1; seed <= 80; seed++) {
        const w = writeText(opts(TEXT, skill, seed, { flow, maxWidthMm: 1000, maxHeightMm: 1000, colorOf: (i) => String(i) })), box = new Map<number, number[]>();
        for (const s of w.strokes) for (const p of s.points) { const b = box.get(+s.color) ?? [1e9, 1e9, -1e9, -1e9]; box.set(+s.color, [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])]); }
        const b = Array.from({ length: box.size }, (_, i) => box.get(i)!), h = b.map((v) => v[3] - v[1]), mid = [...h].sort((x, y) => x - y)[h.length >> 1], gaps = b.slice(1).map((v, i) => v[0] - b[i][2]);
        const inner = gaps.filter((_, i) => !ends.includes(i + 1)).sort((x, y) => x - y), wide = inner[Math.floor(0.9 * inner.length)];
        for (const e of ends.slice(0, -1)) { spaces++; if (gaps[e - 1] <= wide) run++; }
        h.forEach((v) => { tall += Math.abs(v / mid - 1); if (v < 0.55 * mid || v > 1.6 * mid) odd++; n++; });
        b.slice(1).forEach((v, i) => (seat += Math.abs(v[3] - b[i][3]) / mid));
      }
      return { tall: tall / n, seat: seat / n, run: run / spaces, odd: odd / n };
    };
    const day = look(0, 3), was = look(0, 2), kin = look(0.25, 3);
    expect(day.tall).toBeGreaterThan(1.25 * was.tall);
    expect(day.tall).toBeGreaterThan(1.5 * kin.tall);
    expect(day.seat).toBeGreaterThan(1.5 * kin.seat);
    // words run together at Daycare, and never at Kindergarten, where no letter is a dwarf or a giant either
    expect(day.run).toBeGreaterThan(0.2);
    expect(kin.run).toBeLessThan(0.02);
    expect(kin.odd).toBeLessThan(0.03);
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
