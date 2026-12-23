/**
 * Cards saved with an earlier release open whole: every value in the file is still in the card that is read from it, every
 * picture is there, and nothing is complained about. The files are made once per release (scripts/sample-cards.mjs).
 *
 * If this fails, the reader has to learn the old way of saving. The samples are never changed to fit.
 */
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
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
  it('has all its pictures', () => {
    for (const id of referencedAssetIds(up.project)) expect(up.assets.get(id)?.bytes.length, id).toBeGreaterThan(0);
  });
});

it('notices a value that is dropped or changed', () => {
  expect(lost({ a: [1, { b: 2 }], c: 'x' }, { a: [1, { b: 3 }], d: 1 })).toEqual(['card.a.1.b: 2 is now 3', 'card.c: "x" is now undefined']);
});
