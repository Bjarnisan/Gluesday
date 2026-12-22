/**
 * The direct-read scan (docs/LAYER_GROUPS.md section 5 and the G3 lane): whether a piece is shown or can be moved is a question
 * for the group index (`groupIndex(project).visible(layer)` / `.locked(layer)`), never for the layer's own `visible` / `locked`
 * flag, because a hidden or locked group above the piece decides too. This test reads every source file and fails on a raw read
 * or write of `.visible` / `.locked` that is neither in a file that OWNS those flags (the model, the saved-file reader, the tree
 * rows that draw the own eye and lock) nor marked on its line with `// own flag`.
 *
 * `PENDING_FILES` is the list of files still to be routed through the helpers. It is EMPTY and must stay empty: a new raw read
 * goes through the helpers, or into SANCTIONED with its reason.
 */
import { describe, expect, it } from 'vitest';
import { readSources } from '../../ui/panels/__tests__/readSources';

/** Files that own the flags, with the reason. A read in one of these is the display or the edit of the own flag itself. */
const SANCTIONED: Record<string, string> = {
  'model/groups.ts': 'the index: it combines the own flag with the groups above',
  'model/groupsHeal.ts': 'reads a saved file and normalises the flags of groups and pieces',
  'model/groupsOps.ts': 'bakes, copies and patches own flags when pieces move between groups',
  'project/zip.ts': 'the saved-file reader: it normalises the own flags',
  'state/groupUi.ts': 'row data of the Layers tree: own flags next to the inherited ones',
  'state/groupOps.ts': 'the group operations: they read the own flag of a group to toggle it',
  'state/groupTurn.ts': 'the lock refusal names a locked group',
  'ui/panels/LayersPanel.tsx': 'the row of a piece draws and toggles its OWN eye and lock',
  'ui/panels/GroupRow.tsx': 'the row of a group draws its OWN eye and lock',
  'ui/panels/GroupCard.tsx': 'the group card disables Turn and Flip while the group itself is locked',
  'ui/panels/treeWords.ts': 'the words of the eye and lock titles',
  'three/render/litMaterial.ts': 'not a piece: the light record of a Three.js shader',
  'three/render/sheets.ts': 'not a piece: Three.js meshes and materials',
  'three/render/table.ts': 'not a piece: the Three.js mesh of the table',
  'three/render/workDesk.ts': 'not a piece: the Three.js group of the cutting mat and its table',
};

/** Files still to be routed through the group index. Empty on purpose. */
const PENDING_FILES: string[] = [];

const RAW = /\.(visible|locked)\b(?!\s*\()/;

/** The code of a line, without a trailing // comment and without a line that is only comment. */
function code(line: string): string {
  const t = line.trim();
  if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return '';
  return line;
}

async function offenders(): Promise<string[]> {
  const out: string[] = [];
  for (const { file, text } of await readSources('.')) {
    const rel = file.replace(/^\.\//, '');
    if (SANCTIONED[rel] || PENDING_FILES.includes(rel)) continue;
    text.split(/\r?\n/).forEach((line, i) => {
      const c = code(line);
      if (!c) return;
      // the part before a trailing comment is what counts
      const body = c.replace(/\/\/.*$/, '');
      if (RAW.test(body) && !/\/\/\s*own flag/.test(c)) out.push(`${rel}:${i + 1}: ${line.trim()}`);
    });
  }
  return out;
}

describe('direct reads of layer.visible / layer.locked (groupReads)', () => {
  it('the pending list is empty', () => {
    expect(PENDING_FILES).toEqual([]);
  });

  it('every sanctioned file exists and says why', async () => {
    const files = new Set((await readSources('.')).map((s) => s.file.replace(/^\.\//, '')));
    for (const [f, why] of Object.entries(SANCTIONED)) {
      expect(files.has(f), `${f} is sanctioned but is not a source file`).toBe(true);
      expect(why.length, `${f} has no reason`).toBeGreaterThan(10);
    }
  });

  it('no other file reads or writes the own flag of a piece without marking it "own flag"', async () => {
    expect(await offenders()).toEqual([]);
  });

  it('the canvas, the menus and the hit test route through the group index', async () => {
    const all = await readSources('.');
    for (const f of ['ui/viewport/Viewport.tsx', 'ui/viewport/Overlay.tsx', 'ui/viewport/geometry.ts', 'ui/menus/actions.ts', 'ui/menus/MenuBar.tsx', 'ui/menus/StatusBar.tsx', 'ui/viewport/shortcuts.ts']) {
      const t = all.find((s) => s.file.replace(/^\.\//, '') === f);
      expect(t, f).toBeDefined();
      expect(SANCTIONED[f], `${f} must not be sanctioned: it goes through the index`).toBeUndefined();
    }
  });

  it('the scan notices a raw read (self-check of the rule)', () => {
    expect(RAW.test('if (l.visible && !l.locked) x();')).toBe(true);
    expect(RAW.test('d.locked = false;')).toBe(true);
    expect(RAW.test('gi.visible(l) && !gi.locked(l)')).toBe(false);
    expect(RAW.test('gi.visible (l)')).toBe(false);
  });
});
