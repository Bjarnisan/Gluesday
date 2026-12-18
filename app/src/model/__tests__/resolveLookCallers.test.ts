/**
 * Source scan of the readers of a piece's look (docs/PIECE_DEFAULTS.md section 3, ledger DOC-241): the project's piece
 * defaults only reach a piece when the caller of resolveLook passes the WHOLE project (or at least styleId and
 * pieceDefaults). A caller that has only a style id and decides a piece's cut or glue would silently ignore the
 * defaults. This test fails on:
 *   1. `resolveLook({` : an object literal as the first argument (the old `resolveLook({ styleId }, ...)` form);
 *   2. a style-id-only call of the mat's look helpers (`styleImageLook(x.styleId`, mat `effectiveLook(x.styleId`);
 *   3. a read of a style's own piece look for a piece (`<style>.look.cut`, `.look.glue`, `getStyle(..).look`,
 *      `.lookByKind`) outside model/ (where the style data and resolveLook live).
 * Each allow-list entry must still match something (a stale entry fails), so a fixed caller is removed from the list.
 * Tests are not scanned; the debug harnesses are (listed where they read a style).
 */
import { describe, expect, it } from 'vitest';

interface Dirent {
  name: string;
  isDirectory(): boolean;
}
interface NodeFs {
  readFileSync(p: string, enc: 'utf8'): string;
  readdirSync(p: string, o: { withFileTypes: true }): Dirent[];
}
// node:fs without @types/node (the app tsconfig is browser-only), as cutSkillReads.test.ts
const nodeFs = async (): Promise<NodeFs> => (await import(/* @vite-ignore */ ['node', 'fs'].join(':'))) as NodeFs;
const cwd = (globalThis as unknown as { process: { cwd(): string } }).process.cwd().replace(/\\/g, '/');
const SRC = cwd.endsWith('/src') ? cwd : cwd + '/src';

function sources(fs: NodeFs, dir = SRC, rel = ''): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) {
      if (!['__tests__', 'node_modules'].includes(e.name)) out.push(...sources(fs, `${dir}/${e.name}`, r));
    } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) out.push(r);
  }
  return out;
}

/** Code of a line without its // comment; doc-comment lines are dropped. */
const code = (line: string): string => (/^\s*(\*|\/\*\*?)/.test(line) ? '' : line.replace(/\/\/.*$/, ''));

interface Rule {
  id: string;
  re: RegExp;
}
const RULES: Rule[] = [
  { id: 'resolveLook-literal', re: /\bresolveLook\(\s*\{/ },
  { id: 'mat-style-id-only', re: /\b(styleImageLook|effectiveLook)\(\s*[\w.]*\.styleId\b/ },
  // a style's own look read for a piece: getStyle(..).look, style.look.cut / .glue, any `*Style*.look.(cut|glue)`, .lookByKind
  { id: 'style-look-read', re: /(getStyle\(.*\)\.look\b|\b\w*[sS]tyle\w*\.look\.(cut|glue)\b|\.lookByKind\b)/ },
];

/**
 * Allowed hits: file -> rule id -> why. A file is scanned with every rule; model/ is exempt from style-look-read (the
 * style data, resolveLook, styleDefaultOf and the capture code read it by design).
 */
const ALLOW: Record<string, Partial<Record<string, string>>> = {
  // The cutting mat (ui/ai/CuttingMat.tsx, owned by the interface lane) still calls the helpers with a bare style id,
  // so a project default does not reach its preview and its "Following the project style" test. TO FIX: pass `project`
  // (styleImageLook / effectiveLook accept a whole project since this change). Then delete this entry.
  'ui/ai/CuttingMat.tsx': { 'mat-style-id-only': 'pending interface lane: pass the project to styleImageLook / effectiveLook' },
  // Test tooling: standalone debug harnesses that build their own look from a style by id, never a card's piece.
  'harness/cutDebug.ts': { 'style-look-read': 'cut debug page: a style picked by URL, no project' },
};

function hits(text: string): { rule: string; line: number; text: string }[] {
  const out: { rule: string; line: number; text: string }[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const c = code(raw);
    if (!c) return;
    for (const r of RULES) if (r.re.test(c)) out.push({ rule: r.id, line: i + 1, text: raw.trim() });
  });
  return out;
}

describe('callers of resolveLook pass the whole project', () => {
  it('no style-id-only caller and no direct read of a style look for a piece outside the allow-list', async () => {
    const fs = await nodeFs();
    const files = sources(fs);
    expect(files.length).toBeGreaterThan(50); // the walk found the sources
    const bad: string[] = [];
    const used = new Set<string>();
    for (const f of files) {
      const text = fs.readFileSync(`${SRC}/${f}`, 'utf8');
      for (const h of hits(text)) {
        if (h.rule === 'style-look-read' && f.startsWith('model/')) continue;
        if (ALLOW[f]?.[h.rule]) {
          used.add(`${f}|${h.rule}`);
          continue;
        }
        bad.push(`${f}:${h.line} [${h.rule}] ${h.text}`);
      }
    }
    expect(bad).toEqual([]);
    // every allow-list entry still matches: a fixed caller must leave the list
    const stale = Object.entries(ALLOW).flatMap(([f, rules]) => Object.keys(rules).filter((r) => !used.has(`${f}|${r}`)).map((r) => `${f}|${r}`));
    expect(stale).toEqual([]);
  });

  it('the rules do catch what they are for', () => {
    const t = (s: string) => hits(s).map((h) => h.rule);
    expect(t('const l = resolveLook({ styleId }, layer);')).toContain('resolveLook-literal');
    expect(t('resolveLook({styleId: p}, layer)')).toContain('resolveLook-literal');
    expect(t('resolveLook(project, layer)')).toEqual([]);
    expect(t('styleImageLook(project.styleId, seed)')).toContain('mat-style-id-only');
    expect(t('effectiveLook(p.styleId, o, seed)')).toContain('mat-style-id-only');
    expect(t('styleImageLook(project, seed)')).toEqual([]);
    expect(t('const k = getStyle(id).look.cut.skill;')).toContain('style-look-read');
    expect(t('const g = style.look.glue.type;')).toContain('style-look-read');
    expect(t('const g = ctx.style.look.glue.type;')).toContain('style-look-read');
    expect(t('const g = s.lookByKind?.shape;')).toContain('style-look-read');
    expect(t('const g = piece.look.glue.type;')).toEqual([]);
    expect(t('// resolveLook({ styleId }, layer)')).toEqual([]);
    expect(t(' * resolveLook({ styleId }, layer)')).toEqual([]);
  });
});
