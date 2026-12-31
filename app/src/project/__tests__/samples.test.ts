/**
 * Cards saved with an earlier release open whole: every value in the file is still in the card that is read from it, every
 * picture is there, and nothing is complained about. The files are made once per release (scripts/sample-cards.mjs).
 *
 * If this fails, the reader has to learn the old way of saving. The samples are never changed to fit.
 */
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { cardHoles } from '../../holes/drawn';
import { holeRing, holeShape } from '../../holes/shape';
import { NEW_CARD_MARKS, NEW_PIECE_MARKS } from '../../model/factory';
import type { Project } from '../../model/types';
import { hashSeed } from '../../util/random';
import { PROJECT_JSON, referencedAssetIds, unpackProject } from '../zip';

// (node:fs without @types/node: the app tsconfig is browser-only)
const fsName = 'node:fs';
const fs = (await import(/* @vite-ignore */ fsName)) as { readFileSync(p: string): Uint8Array; readdirSync(p: string): string[] };
const dir = decodeURIComponent(new URL('./samples/', import.meta.url).pathname).replace(/^\/(?=[A-Za-z]:)/, '');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.gluesday'));

/** What of `was` is no longer in `now`, by its place in the card. */
function lost(was: unknown, now: unknown, at = 'card'): string[] {
  if (was === null || typeof was !== 'object') return Object.is(was, now) || (typeof was === 'number' && typeof now === 'number' && Math.abs(was - now) < 1e-9 * Math.max(1, Math.abs(was))) ? [] : [`${at}: ${JSON.stringify(was)} is now ${JSON.stringify(now)}`];
  if (now === null || typeof now !== 'object') return [`${at}: gone`];
  if (Array.isArray(was) && (!Array.isArray(now) || was.length !== now.length)) return [`${at}: ${was.length} entries, now ${Array.isArray(now) ? now.length : 'none'}`];
  return Object.entries(was).flatMap(([k, v]) => lost(v, (now as Record<string, unknown>)[k], `${at}.${k}`));
}

it('there are samples of the first release', () => {
  expect(files.filter((f) => f.startsWith('1.0.0-')).sort()).toEqual(['1.0.0-burnt-crumpled-folded.gluesday', '1.0.0-demo.gluesday', '1.0.0-every-kind.gluesday']);
});

describe.each(files)('%s', (file) => {
  const bytes = new Uint8Array(fs.readFileSync(dir + file));
  const raw = unzipSync(bytes);
  const up = unpackProject(bytes);
  it('opens without a complaint and with nothing lost', () => {
    expect(up.warnings).toEqual([]);
    expect(lost(JSON.parse(strFromU8(raw[PROJECT_JSON])), up.project)).toEqual([]);
  });
  it('keeps its look: no mark of a new card is added', () => {
    expect([up.project.edgeSeen, up.project.burnedAs]).toEqual([(JSON.parse(strFromU8(raw[PROJECT_JSON])) as Project).edgeSeen, (JSON.parse(strFromU8(raw[PROJECT_JSON])) as Project).burnedAs]);
  });
  it('keeps the look of every piece: none is given the mark of a new one, nor the card', () => {
    // (a mark that comes in on opening changes how a piece is cut, and is saved with the card from then on)
    const was = JSON.parse(strFromU8(raw[PROJECT_JSON])) as Project, of = (x: object, marks: object) => Object.keys(marks).map((k) => `${k} ${String((x as Record<string, unknown>)[k])}`);
    expect(of(up.project, NEW_CARD_MARKS)).toEqual(of(was, NEW_CARD_MARKS));
    for (const l of was.layers) expect([l.id, ...of(up.project.layers.find((q) => q.id === l.id)!, NEW_PIECE_MARKS)]).toEqual([l.id, ...of(l, NEW_PIECE_MARKS)]);
  });
  it('has all its pictures', () => {
    for (const id of referencedAssetIds(up.project)) expect(up.assets.get(id)?.bytes.length, id).toBeGreaterThan(0);
  });
});

it('sewing of version 2 keeps its mark, on the thread and on the stitched piece', () => {
  const { project } = unpackProject(new Uint8Array(fs.readFileSync(`${dir}sew-v2.gluesday`)));
  expect(project.layers.map((l) => (l.kind === 'craft' ? l.sewV : l.look?.glue?.sewV))).toEqual([2, 2]);
});

it('notices a value that is dropped or changed', () => {
  expect(lost({ a: [1, { b: 2 }], c: 'x' }, { a: [1, { b: 3 }], d: 1 })).toEqual(['card.a.1.b: 2 is now 3', 'card.c: "x" is now undefined']);
});

/** Every hole of a card as the outline it is cut along, in one number (a hundredth of a canvas px counts). */
function outlinesOf(p: Project): number {
  const rings = [
    ...cardHoles(p, p.pokes!, undefined).map((h) => h.ring),
    ...p.layers.flatMap((l) => (l.pokes?.list ?? []).map((q) => holeRing(q, holeShape(q, { angle: 0.4, strength: 0.6 }), p.canvas.dpi / 25.4))),
  ];
  return hashSeed(rings.map((r) => r.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ')).join('|'));
}

it('poked holes (their first saved form) are cut along the very lines they had when the card was saved', () => {
  const { project } = unpackProject(new Uint8Array(fs.readFileSync(`${dir}holes-v1.gluesday`)));
  expect([project.pokes!.v, project.pokes!.list.length, ...project.layers.map((l) => l.pokes?.list.length ?? 0)]).toMatchInlineSnapshot(`
    [
      1,
      47,
      10,
      1,
    ]
  `);
  expect(outlinesOf(project)).toMatchInlineSnapshot(`208743159`);
  // (control: another hand's hole is another line)
  const other = structuredClone(project);
  other.pokes!.list[0].n ^= 1;
  expect(outlinesOf(other)).not.toBe(outlinesOf(project));
});

it('holes of version 2 keep their mark when a card is opened, and are other lines than the first ones', () => {
  const of = (v: 1 | 2): Project => unpackProject(new Uint8Array(fs.readFileSync(`${dir}holes-v${v}.gluesday`))).project;
  expect(of(2).pokes!.list.every((q) => q.f === 2)).toBe(true);
  expect(of(1).pokes!.list.every((q) => q.f === undefined)).toBe(true);
  expect(outlinesOf(of(2))).not.toBe(outlinesOf(of(1)));
});
