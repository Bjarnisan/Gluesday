/**
 * UI audit (impl-panels, P1-P50): plain words and one number style in the panels this job owns.
 * - no brand or product names in any user-facing string of a panel file (the print mode with the id "riso" is
 *   called "Stencil print (two inks)");
 * - the skill stops are the five ladder names, in order; no other skill names;
 * - retired labels are gone (Re-cut, Halftone screen, Align (one line), "em" letter spacing, the "Brush size" smear
 *   slider);
 * - the shared number formats: 40%, 3.5 mm (two decimals below 1 mm), 1.20×, 12.5°.
 */
import { describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, String(v)), removeItem: (k: string) => void data.delete(k) },
    configurable: true,
    writable: true,
  });
});
vi.mock('../../../engine/Engine', () => ({ effectiveElevationMm: () => 0, engine: {} }));

import { GLUE_SHORT, PRINT_MODES, SKILL_STOPS } from '../LookSections';
import { SKILL_LADDER } from '../../../model/skill';
import { deg, mm, mmNum, mult, pct, pctFlip, pctFlipText, pctText } from '../format';
import { lightLabel } from '../scene/LightPad';

type Fs = { readFileSync(p: string, e: 'utf8'): string; readdirSync(p: string, o: { withFileTypes: true }): { name: string; isDirectory(): boolean }[] };
async function fsAndSrc(): Promise<{ fs: Fs; src: string }> {
  const fs = (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as Fs;
  const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
  return { fs, src: cwd.endsWith('/src') ? cwd : cwd + '/src' };
}
/** This job's panel files (not the tests; not ScenePanel / sceneOps / captureUi, which another job owns). */
const NOT_MINE = new Set(['scene/ScenePanel.tsx', 'scene/sceneOps.ts', 'scene/captureUi.ts']);
async function panelSources(): Promise<{ file: string; text: string }[]> {
  const { fs, src } = await fsAndSrc();
  const root = `${src}/ui/panels`;
  const out: { file: string; text: string }[] = [];
  const walk = (dir: string, rel: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) {
        if (e.name !== '__tests__') walk(`${dir}/${e.name}`, `${rel}${e.name}/`);
      } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && !NOT_MINE.has(rel + e.name)) {
        out.push({ file: rel + e.name, text: fs.readFileSync(`${dir}/${e.name}`, 'utf8') });
      }
    }
  };
  walk(root, '');
  return out;
}
/** The text a user can read: string literals, template literals and JSX text (comments dropped). */
function userText(code: string): string {
  const noComments = code.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
  const parts: string[] = [];
  for (const m of noComments.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) parts.push(m[1] ?? m[2] ?? m[3] ?? '');
  for (const m of noComments.matchAll(/>\s*([^<>{}]*[A-Za-z][^<>{}]*)\s*</g)) parts.push(m[1]);
  return parts.join('\n');
}

const BRANDS = [
  'Polaroid', 'Instax', 'SX-70', 'Spectra', 'Lomo', 'Holga', 'Diana', 'Kodak', 'Portra', 'Ektar', 'Tri-X', 'Fuji', 'Neopan', 'Ilford', 'HP5',
  'CineStill', 'Xerox', 'Riso', 'Risograph', 'Game Boy', 'Nintendo', 'Sega', 'Commodore', 'Amiga', 'Spectrum', 'Windows', 'Mac', 'MS Paint',
  'Photoshop', 'Trinitron', 'Sony', 'Cyber-shot', 'Nikon', 'Coolpix', 'Canon', 'PowerShot', 'Casio', 'Exilim', 'Pentax', 'iPhone', 'Huawei',
  'Galaxy', 'HTC', 'Oppo', 'Super 8', 'Betacam', 'U-matic', 'JVC', 'Panasonic', 'Blender', 'Cycles', 'Octane', 'POV-Ray', 'Pritt', 'UHU',
  'Elmer', 'Scotch', 'Sellotape', 'Washi Tape Co',
];
const brandRe = (b: string) => new RegExp(`\\b${b.replace(/[-]/g, '\\-')}\\b`);

describe('plain words in the panels (P8, P9, P22)', () => {
  it('no brand or product names in any user-facing panel string', async () => {
    const files = await panelSources();
    expect(files.length).toBeGreaterThan(10);
    for (const { file, text } of files) {
      const t = userText(text);
      for (const b of BRANDS) expect(brandRe(b).test(t), `${b} in ${file}`).toBe(false);
    }
    const data = [...PRINT_MODES.flatMap((m) => [m.label, m.hint]), ...Object.values(GLUE_SHORT)].join('\n');
    for (const b of BRANDS) expect(brandRe(b).test(data), b).toBe(false);
  });

  it('the stencil print is named in plain words; rubber cement in full', () => {
    expect(PRINT_MODES.find((m) => m.value === 'riso')?.label).toBe('Stencil print (two inks)');
    expect(GLUE_SHORT['rubber-cement']).toBe('Rubber cement');
  });

  it('the skill stops are the five ladder names in order, nothing else', async () => {
    expect(SKILL_STOPS.map((s) => s.label)).toEqual(['Daycare', 'Kindergarten', 'Weekend crafter', 'Master paper artist', 'God-like']);
    expect(SKILL_STOPS.map((s) => s.value)).toEqual(SKILL_LADDER.map((s) => s.value));
    for (const s of SKILL_STOPS) expect(s.hint.startsWith(`${s.label}: `)).toBe(true);
    const all = (await panelSources()).map((f) => userText(f.text)).join('\n');
    expect(all).not.toMatch(/\b(Novice|Beginner|Expert|Pro|Crafter)\b/);
  });

  it('retired labels are gone', async () => {
    const files = await panelSources();
    const all = files.map((f) => userText(f.text)).join('\n');
    // (the sweep reads JSX text and string literals: the new names are in it)
    expect(all).toMatch(/^New wobble$/m);
    expect(all).toContain('Stencil print (two inks)');
    expect(all).not.toMatch(/^Re-cut$/m);
    expect(all).not.toContain('Halftone screen');
    expect(all).not.toContain('Align (one line)');
    expect(all).not.toMatch(/\d em\b|\} em\b/);
    // the short ladder chips ("Master") are not used by the panels
    for (const f of files) expect(f.text, f.file).not.toMatch(/\bSKILL_CHIPS\b/);
    const kind = files.find((f) => f.file === 'KindProps.tsx')!.text;
    expect(kind).not.toMatch(/label="Brush size"/);
    expect(kind).toContain('Brush for new strokes');
  });
});

describe('one number style (P22)', () => {
  it('percent, millimetres, multiples, degrees', () => {
    expect(pct(0.4)).toBe('40%');
    expect(pctText(0.4)).toBe('40 percent');
    expect(pctFlip(0.25)).toBe('75%');
    expect(pctFlipText(0.25)).toBe('75 percent');
    expect(mm(3.5)).toBe('3.5 mm');
    expect(mm(12)).toBe('12.0 mm');
    expect(mm(0.15)).toBe('0.15 mm');
    expect(mm(0)).toBe('0 mm');
    expect(mmNum(0.5)).toBe('0.50');
    expect(mult(1.2)).toBe('1.20×');
    expect(deg(12.5)).toBe('12.5°');
    expect(deg(-3)).toBe('-3.0°');
  });

  it('lights are numbered per kind ("Window 2")', () => {
    const a = { id: 'a', kind: 'window' } as never;
    const b = { id: 'b', kind: 'window' } as never;
    const c = { id: 'c', kind: 'lamp' } as never;
    const lights = [a, b, c];
    expect(lightLabel(a, lights)).toMatch(/ 1$|^[^0-9]*$/);
    expect(lightLabel(b, lights)).toMatch(/ 2$/);
    expect(lightLabel(c, lights)).not.toMatch(/ 2$/);
  });
});
