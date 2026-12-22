/**
 * Parity gate of the piece defaults (docs/PIECE_DEFAULTS.md gate 1): with NO project defaults, resolveLook gives
 * exactly what it gave before the defaults existed, for every built-in style x every layer kind x a few piece
 * overrides. The fixture (pieceDefaultsParity.fixture.json) was recorded from the code BEFORE the defaults were
 * added; it must never be re-recorded to make a change pass.
 *
 * Since 22 Dec a skill that differs from the style's own also grades paper and glue (model/materials.ts), so the rows with a
 * skill of their own are compared with the recorded look plus that grade; every other row is compared as recorded.
 *
 * To record (only when the style data itself changes on purpose): PIECE_FIXTURE_RECORD=1 npx vitest run <this file>.
 */
import { describe, expect, it } from 'vitest';
import { resolveLook } from '../look';
import { applyMaterials } from '../materials';
import { followsPieceDefaults } from '../pieceDefaults';
import { STYLES } from '../styles';
import type { LayerKind, LookOverrides, PieceLook } from '../types';

interface NodeFs {
  readFileSync(p: string, enc: 'utf8'): string;
  writeFileSync(p: string, data: string, enc: 'utf8'): void;
}
// node:fs without @types/node (the app tsconfig is browser-only), as cutSkillReads.test.ts
const nodeFs = async (): Promise<NodeFs> => (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs;
const proc = (globalThis as unknown as { process: { cwd(): string; env: Record<string, string | undefined> } }).process;
const cwd = proc.cwd().replace(/\\/g, '/');
const SRC = cwd.endsWith('/src') ? cwd : cwd + '/src';
const FIXTURE = `${SRC}/model/__tests__/pieceDefaultsParity.fixture.json`;

const KINDS: LayerKind[] = ['image', 'text', 'shape', 'tape', 'glue'];
const SEED = 4242;
const OVERRIDES: Record<string, LookOverrides> = {
  none: {},
  'cut.skill': { cut: { skill: 0.9 } },
  'glue.type': { glue: { type: 'hot-glue' } },
  'glue.amount+mess': { glue: { amount: 0.3, mess: 0.8 } },
  'paper.wrinkle': { paper: { wrinkle: 0.7 } },
};
const STYLE_IDS_UNDER_TEST = [...STYLES.map((s) => s.id), 'no-such-style'];

/** Stable text of a value: keys sorted, undefined dropped (the JSON round trip of the fixture). */
function canon(v: unknown): string {
  const sort = (x: unknown): unknown => (Array.isArray(x) ? x.map(sort) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x as object).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, y]) => [k, sort(y)])) : x);
  return JSON.stringify(sort(JSON.parse(JSON.stringify(v))));
}

/** What a row must give now: as recorded, plus the grade of materials where the piece has a skill of its own. */
function expected(before: Record<string, PieceLook>, key: string): PieceLook {
  const [style, kind, name] = key.split('|');
  const was = before[key]!;
  if (name !== 'cut.skill' || !followsPieceDefaults(kind as LayerKind)) return was;
  const { skill } = was.cut;
  const { skill: styleSkill } = before[`${style}|${kind}|none`]!.cut;
  return applyMaterials(was, skill, styleSkill);
}

function record(): Record<string, PieceLook> {
  const out: Record<string, PieceLook> = {};
  for (const styleId of STYLE_IDS_UNDER_TEST) {
    for (const kind of KINDS) {
      for (const [name, look] of Object.entries(OVERRIDES)) {
        out[`${styleId}|${kind}|${name}`] = resolveLook({ styleId }, { kind, look: structuredClone(look), seed: SEED });
      }
    }
  }
  return out;
}

describe('resolveLook parity with no piece defaults', () => {
  it('records or matches the fixture for every style x kind x override', async () => {
    const fs = await nodeFs();
    const now = record();
    if (proc.env.PIECE_FIXTURE_RECORD === '1') {
      fs.writeFileSync(FIXTURE, JSON.stringify(now, null, 1) + '\n', 'utf8');
    }
    const before = JSON.parse(fs.readFileSync(FIXTURE, 'utf8')) as Record<string, PieceLook>;
    expect(Object.keys(before).length).toBe(STYLE_IDS_UNDER_TEST.length * KINDS.length * Object.keys(OVERRIDES).length);
    expect(Object.keys(now).sort()).toEqual(Object.keys(before).sort());
    const bad: string[] = [];
    for (const k of Object.keys(before)) {
      // JSON drops undefined; compare through the same round trip
      if (canon(now[k]) !== canon(expected(before, k))) bad.push(k);
    }
    expect(bad).toEqual([]);
  });

  it('an empty pieceDefaults object changes nothing either', async () => {
    // (also holds once the field exists: an empty set is "use the style")
    const fs = await nodeFs();
    const before = JSON.parse(fs.readFileSync(FIXTURE, 'utf8')) as Record<string, PieceLook>;
    const bad: string[] = [];
    for (const styleId of STYLE_IDS_UNDER_TEST) {
      for (const kind of KINDS) {
        for (const [name, look] of Object.entries(OVERRIDES)) {
          const got = resolveLook({ styleId, pieceDefaults: {} }, { kind, look: structuredClone(look), seed: SEED });
          if (canon(got) !== canon(expected(before, `${styleId}|${kind}|${name}`))) bad.push(`${styleId}|${kind}|${name}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});

