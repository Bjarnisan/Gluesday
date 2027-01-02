/**
 * An old card brought up to date (project/newestLook.ts): nothing the person chose moves, twice is once, a card made today has
 * nothing to bring up, and no mark can be added to the program without a place in the table.
 */
import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { packStroke } from '../../build/drawing';
import { createCraftLayer } from '../../craftbox/model';
import { cardOutline } from '../../cut/cardOutline';
import { bounds } from '../../geometry/polygon';
import { TAPE_LAID_VERSION, tapeLaid } from '../../glue/tapeSkill';
import { createGlitterLayer } from '../../glitter/model';
import { makeHoles } from '../../holes/make';
import { createGlueLayer, createImageLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer, startStickingOut } from '../../model/factory';
import { resolveLook } from '../../model/look';
import { GLITTER_METAL, glueLaid } from '../../model/newMarks';
import { DEFAULT_STICKER } from '../../model/sticker';
import type { Layer, Project } from '../../model/types';
import { hasOlderLook, MARKS, olderLook, toNewestLook } from '../newestLook';
import { packProject, unpackProject } from '../zip';

// (node:fs without @types/node: the app tsconfig is browser-only)
const fsName = 'node:fs';
const fs = (await import(/* @vite-ignore */ fsName)) as { readFileSync(p: string, enc?: string): Uint8Array; readdirSync(p: string, o?: { recursive: boolean }): string[] };
const at = (rel: string): string => decodeURIComponent(new URL(rel, import.meta.url).pathname).replace(/^\/(?=[A-Za-z]:)/, '');
const src = at('../../');
const text = (file: string): string => strFromU8(fs.readFileSync(src + file));
const samples = fs.readdirSync(at('./samples/')).filter((f) => f.endsWith('.gluesday'));
const sample = (f: string): Project => unpackProject(new Uint8Array(fs.readFileSync(at('./samples/') + f))).project;

/** A card without any of the fields the walk may write, for comparing what was chosen. */
const MARK_KEYS = new Set(['burnedAs', 'cordSim', 'knotV', 'bentV', 'edgeSeen', 'foldedAs', 'easedAs', 'printedAs', 'softFold', 'finishedAs', 'dustedAs', 'curledAs', 'rimmedAs', 'mirroredAs', 'creasedAs', 'crossedAs', 'liesAs', 'snippedAs', 'onTape', 'bodyV', 'lit', 'hole', 'foot', 'stampFit', 'drawV', 'handV', 'clipV', 'charV', 'usedV', 'pageV', 'coreV', 'pressingV', 'sewV', 'holeV', 'cottonV', 'metal', 'e', 'wave', 'f', 'o', 'met', 'folds', 'over', 'meet', 'shade', 'gel', 'bridge', 'film', 'flow', 'bite', 'dent', 'fibredAs', 'tracedAs', 'fitV', 'foiledAs', 'pokedAs', 'flakeV', 'furV', 'leggedAs', 'measuredAs', 'woodAs', 'backedAs', 'thread', 'sheenAs', 'markedAs', 'crackedAs', 'rubbedAs', 'edgeV', 'underV', 'across', 'roundV', 'stemV']);
// (the card's own "over the edge" is a mark while nobody was asked: absent. A chosen 'cut' is checked below)
const chosen = (p: Project): unknown => JSON.parse(JSON.stringify({ ...p, background: { ...p.background, overEdge: undefined } }, (k, v) => (MARK_KEYS.has(k) ? undefined : k === 'v' && typeof v === 'number' && v > 1 ? undefined : v)));

describe.each(samples)('%s brought up to date', (file) => {
  const was = sample(file);
  const now = toNewestLook(was);
  it('keeps every choice: only marks differ', () => {
    expect(chosen(now)).toEqual(chosen(was));
  });
  it('is once: a second time gives the same card and finds nothing older', () => {
    expect(toNewestLook(now)).toBe(now);
    expect(olderLook(now).items).toEqual([]);
  });
  it('is saved and opened with every mark', () => {
    const bytes = packProject(now, []);
    const again = unpackProject(bytes).project;
    expect(olderLook(again).items).toEqual([]);
    expect(again.layers).toEqual(now.layers);
    expect([again.burnedAs, again.edgeSeen, again.foldedAs, again.easedAs, again.printedAs, again.softFold, again.curledAs, again.rimmedAs, again.mirroredAs, again.foiledAs, again.woodAs, again.crease?.lit]).toEqual([now.burnedAs, now.edgeSeen, now.foldedAs, now.easedAs, now.printedAs, now.softFold, now.curledAs, now.rimmedAs, now.mirroredAs, now.foiledAs, now.woodAs, now.crease?.lit]);
  });
  it('leaves the card it was given alone', () => {
    expect(was).toEqual(sample(file));
  });
});

it('an old card says what is older, in plain words and with how many pieces', () => {
  const look = olderLook(sample('1.0.0-demo.gluesday'));
  expect(look.items.map((i) => i.id)).toContain('cut');
  expect(look.items.find((i) => i.id === 'cut')!.text).toBe(`${look.items.find((i) => i.id === 'cut')!.count} pieces are cut and handled more like a real hand does it.`);
  expect(look.pieces).toBeGreaterThan(3);
  expect(look.items.map((i) => i.text).join(' ')).not.toMatch(/drawV|mark|version|migrat|schema/i);
});

/** One of every kind, made as the program makes them today. */
function today(): Project {
  const p = startStickingOut(createProject({ styleId: 'cutglue' }));
  const text = createTextLayer(p, 'Hello');
  const written = createTextLayer(p, 'Hi');
  written.written = { v: 1, tool: 'poster', strokes: [packStroke('poster', '#c00000', 3, [[0, 0], [5, 5]], 0.5, 1)] };
  const tape = createTapeLayer(p, 10, 10);
  tape.laid = tapeLaid(0.5);
  const hot = createGlueLayer(p);
  hot.glue = 'hot-glue';
  hot.laid = glueLaid('hot-glue', 0.5);
  const glitter = createGlitterLayer(p);
  glitter.metal = GLITTER_METAL;
  const sticker = createShapeLayer(p, 'star');
  sticker.sticker = { ...DEFAULT_STICKER };
  p.layers = [createImageLayer(p, { sourceAssetId: 'a', maskAssetId: null, crop: { x: 0, y: 0, w: 10, h: 10 } }), text, written, sticker, createShapeLayer(p, 'heart'), tape, createTapeLayer(p, 0, 0), hot, createGlueLayer(p), glitter, createCraftLayer('yarn', 0, 0), createCraftLayer('thread', 0, 0), createCraftLayer('button', 0, 0), createCraftLayer('eyes', 0, 0)];
  p.pokes = { v: 1, list: makeHoles([[50, 50]], { tool: 'awl', mm: 2, gapMm: 3, skill: 0.5, seed: 1, dpi: 300 }) };
  return p;
}

it('a card made today has nothing older, and is left as it is', () => {
  const p = today();
  expect(olderLook(p).items).toEqual([]);
  expect(hasOlderLook(p)).toBe(false);
  expect(toNewestLook(p)).toBe(p);
});

/** Every field of a thing whose name says how it is drawn, with its value. */
function marksOf(o: unknown, at = ''): string[] {
  if (!o || typeof o !== 'object') return [];
  return Object.entries(o).flatMap(([k, v]) => (/(V|As|Fold|Seen)$|^(v|metal|laid|e|wave|f)$/.test(k) && typeof v === 'number' ? [`${at}${k}=${v}`] : marksOf(v, `${at}${k}.`))).sort();
}

it('an old piece brought up to date carries what a new piece of its kind carries', () => {
  const made = today();
  const key = (l: Layer): string => `${l.kind}${l.kind === 'craft' ? `:${l.craft}` : ''}`;
  const wanted = new Map(made.layers.filter((l) => !(l.kind === 'text' && l.written) && !(l.kind === 'shape' && l.sticker)).map((l) => [key(l), marksOf({ ...l, laid: undefined, look: undefined })]));
  for (const file of samples) {
    for (const l of toNewestLook(sample(file)).layers) {
      const want = wanted.get(key(l));
      if (!want) continue;
      const have = marksOf({ ...l, laid: undefined, look: undefined, sticker: undefined, written: undefined, fromDesk: undefined, burn: undefined, spill: undefined, pokes: undefined, mend: undefined, holds: undefined });
      expect(have, `${file}: ${l.name}`).toEqual(expect.arrayContaining(want));
    }
  }
});

it('a new card and an old one brought up to date are cut and glued by the same rules', () => {
  const old = toNewestLook(sample('1.0.0-demo.gluesday'));
  const p = createProject({ styleId: old.styleId });
  for (const l of old.layers.filter((x) => x.kind === 'shape' || x.kind === 'image')) {
    const fresh = l.kind === 'shape' ? createShapeLayer(p, 'star') : createImageLayer(p, { sourceAssetId: 'a', maskAssetId: null, crop: { x: 0, y: 0, w: 10, h: 10 } });
    const a = resolveLook(old, l), b = resolveLook(p, { ...fresh, seed: l.seed, look: l.look, gluedAt: l.gluedAt });
    expect(a, l.name).toEqual(b);
  }
});

it('tape that was laid is laid as tape is laid today, by the same hand; a strip nobody laid stays', () => {
  const p = startStickingOut(createProject());
  const old = createTapeLayer(p, 10, 10);
  old.laid = { v: 1, skill: 0.25 };
  p.layers = [old, createTapeLayer(p, 0, 0)];
  const up = toNewestLook(p);
  expect(up.layers.map((l) => l.kind === 'tape' && l.laid)).toEqual([{ v: TAPE_LAID_VERSION, skill: 0.25 }, undefined]);
  expect(olderLook(p).items.map((i) => i.id)).toEqual(['tape']);
});

it('an older glue smear takes what a smear of its glue gets today, and keeps its hand', () => {
  const p = createProject();
  const g = createGlueLayer(p);
  g.glue = 'glitter-glue';
  g.laid = { v: 1, skill: 0.75, gel: 1 };
  p.layers = [g];
  expect((toNewestLook(p).layers[0] as typeof g).laid).toEqual({ v: 1, skill: 0.75, gel: 2 });
});

it('holes of the first form get the form new holes have, knowing what lay above', () => {
  const was = sample('holes-v1.gluesday');
  const now = toNewestLook(was);
  expect(olderLook(was).items.map((i) => i.id)).toContain('holes');
  expect(now.pokes!.list.every((q) => q.f === 2)).toBe(true);
  expect(now.pokes!.list.map((q) => [q.x, q.y, q.d, q.n])).toEqual(was.pokes!.list.map((q) => [q.x, q.y, q.d, q.n]));
  // (as the tool writes them: the card under it all knows how many sheets each hole went through before it)
  expect(now.pokes!.list.map((q) => q.o ?? 0)).toEqual(was.pokes!.list.map((q) => was.layers.filter((l) => l.pokes?.list.some((x) => x.n === q.n)).length));
  expect(now.pokes!.list.some((q) => q.o === 1)).toBe(true);
});

it('a card from before the choice lets its pieces stick out; a chosen trim, a card a photo fills and one that opens stay', () => {
  const p = createProject();
  const star = createShapeLayer(p, 'star');
  star.transform = { ...star.transform, x: p.canvas.widthPx };
  p.layers = [star];
  const up = toNewestLook(p);
  expect(up.background.overEdge).toBe('out');
  expect(up.layers[0]).toEqual(toNewestLook(startStickingOut(structuredClone(p))).layers[0]);
  expect(olderLook(p).items.map((i) => i.id)).toContain('over');
  expect(unpackProject(packProject(up, [])).project.background.overEdge).toBe('out');

  const inside = createProject();
  inside.layers = [createShapeLayer(inside, 'star')];
  expect(olderLook(inside).items.map((i) => i.id)).not.toContain('over');
  expect(toNewestLook(inside).background.overEdge).toBe('out');

  const cut: Project = { ...p, background: { ...p.background, overEdge: 'cut' } };
  const photo: Project = { ...p, background: { ...p.background, imageAssetId: 'a' } };
  const folded: Project = { ...p, opening: {} as Project['opening'] };
  for (const q of [cut, photo]) expect(toNewestLook(q).background.overEdge).toBe(q.background.overEdge);
  expect(toNewestLook(folded).background.overEdge).toBeUndefined();
  expect(unpackProject(packProject(cut, [])).project.background.overEdge).toBe('cut');
});

describe('says that pieces will stick out only where the edge cuts something off', () => {
  type Shape = NonNullable<Project['background']['shape']>['kind'];
  /** A card made today but for the choice, with one piece at (x, y), as shares of the card. */
  const card = (kind: Shape | null, x: number, y: number, piece = 'star' as Parameters<typeof createShapeLayer>[1], share = 0.3): Project => {
    const p = createProject();
    p.id = 'the-card';
    if (kind) p.background = { ...p.background, edge: 'scissors', shape: { v: 1, kind, ...(kind === 'stamp' ? { hole: 0.5 } : {}) } };
    const { widthPx: W, heightPx: H } = p.canvas, l = createShapeLayer(p, piece);
    p.layers = [{ ...l, width: share * W, height: share * W, transform: { ...l.transform, x: x * W, y: y * H, rotation: 0 } }];
    return p;
  };
  const kinds = (p: Project, cut?: Parameters<typeof olderLook>[1]): string[] => olderLook(p, cut).items.map((i) => i.id);

  it('a piece in the middle of a card with a shape: nothing is older', () => {
    for (const kind of ['heart', 'circle', 'oval', 'rounded', 'house', 'bauble', 'tag', 'stamp'] as const) {
      const p = card(kind, 0.5, 0.5);
      expect(kinds(p), kind).toEqual([]);
      expect(hasOlderLook(p), kind).toBe(false);
      // (a new piece dragged out later sticks out all the same, once the card is updated)
      expect(toNewestLook(p).background.overEdge).toBe('out');
    }
  });

  it('a piece across the edge of the shape is told, also where the rectangle goes on', () => {
    expect(kinds(card('heart', 0.95, 0.35))).toEqual(['over']);
    expect(kinds(card('circle', 0.85, 0.3))).toEqual(['over']);
    // (over the notch of the heart, and quite beside the card)
    expect(kinds(card('heart', 0.5, 0.2, 'circle', 0.25))).toEqual(['over']);
    expect(kinds(card('circle', 0.05, 0.05, 'circle', 0.08))).toEqual(['over']);
  });

  it('a piece over the hole for the string is told: the hole is cut out of it too', () => {
    const p = card('tag', 0.5, 0.5, 'circle', 0.4), hole = cardOutline(p)!.rings[1], b = bounds([hole]);
    p.layers[0].transform.x = (b.minX + b.maxX) / 2;
    p.layers[0].transform.y = (b.minY + b.maxY) / 2 + 0.05 * p.canvas.widthPx;
    expect(kinds(p)).toEqual(['over']);
  });

  it('goes by the line a piece is really cut along, when that is known', () => {
    // (the corner of the box of this disc is over the edge of the round card, the disc is not)
    const p = card('circle', 0.5, 0.5, 'circle', 0.4), { widthPx: W, heightPx: H } = p.canvas, l = p.layers[0], off = 0.27 * W * Math.SQRT1_2;
    l.transform.x = W / 2 + off;
    l.transform.y = H / 2 + off;
    const disc = (r: number) => () => [Array.from({ length: 90 }, (_, i): [number, number] => [l.transform.x + r * W * Math.cos((i * Math.PI) / 45), l.transform.y + r * W * Math.sin((i * Math.PI) / 45)])];
    expect(kinds(p)).toEqual(['over']);
    expect(kinds(p, disc(0.2))).toEqual([]);
    expect(kinds(p, disc(0.25))).toEqual(['over']);
    // (not cut yet: by its box)
    expect(kinds(p, () => [])).toEqual(['over']);
    // a plain card: near the side, and across it
    const q = card(null, 0.845, 0.5, 'circle'), right = (r: number) => () => [[[0.5 * W, 0.4 * H], [r * W, 0.5 * H], [0.5 * W, 0.6 * H]]] as [number, number][][];
    expect(kinds(q, right(0.995))).toEqual([]);
    expect(kinds(q, right(1.02))).toEqual(['over']);
  });

  it('a plain card with a torn or fancy edge too: told where its edge takes something off, not where it only comes near', () => {
    for (const edge of ['scissors', 'knife', 'laser', 'deckle', 'pinking', 'torn', 'burned'] as const) {
      const p = card(null, 0.845, 0.5), { widthPx: W, heightPx: H, dpi } = p.canvas, to = (mm: number) => () => [[[0.5 * W, 0.4 * H], [W - (mm * dpi) / 25.4, 0.5 * H], [0.5 * W, 0.6 * H]]] as [number, number][][];
      p.background.edge = edge;
      expect(kinds(p, to(7)), edge).toEqual([]);
      expect(kinds(p, to(-1)), edge).toEqual(['over']);
      // (as near as that, only a tool that strays so far can reach it)
      if (edge !== 'torn' && edge !== 'burned') expect(kinds(p, to(2)), edge).toEqual([]);
    }
    // a torn card has a line of its own: where that lies further in, it counts
    const p = card(null, 0.845, 0.5);
    p.background.edge = 'torn';
    const { widthPx: W, dpi } = p.canvas, mm = dpi / 25.4, right = cardOutline(p)!.rings[0].filter(([x]) => x > 0.9 * W), [x, y] = right.reduce((a, b) => (b[1] > 200 && b[1] < 1900 && b[0] < a[0] ? b : a), [W, 0]);
    const tip = (more: number) => () => [[[0.6 * W, y - 9], [x + more * mm, y], [0.6 * W, y + 9]]] as [number, number][][];
    p.layers[0].transform.y = y;
    expect(kinds(p, tip(1))).toEqual(['over']);
    expect(kinds(p, tip(-0.5))).toEqual([]);
  });

  it('not for what is hidden, glued behind, or was set by hand', () => {
    const p = card('heart', 0.95, 0.35), one = (more: Partial<Layer>): Project => ({ ...p, layers: [{ ...p.layers[0], ...more } as Layer] });
    for (const more of [{ visible: false }, { behind: true }, { overEdge: 'out' }, { overEdge: 'cut' }] as const) expect(kinds(one(more)), JSON.stringify(more)).toEqual([]);
  });
});

// --------------------------------------------------------------------------------------------- nobody forgets the table

const DECLARED_IN = ['model/types.ts', 'model/sticker.ts', 'model/pokes.ts', 'model/burn.ts', 'model/spill.ts', 'model/pinches.ts', 'model/fromDesk.ts', 'model/cardShapes.ts', 'model/candle.ts', 'glue/tapeSkill.ts', 'build/drawing.ts', 'crumple/record.ts', 'model/advent.ts'];
/** Records inside these are of the shape `v: 1` for ever; only their marks of looks matter. */
const WORDS = /as (it was )?(before|in 1\.0\.0)|(saved|made|laid|drawn|poured|cut) (before|since)|before that|before there|keeps? (its|their) (old )?look|drawn as it was|as it looked|from now on|version (mark|seam)/i;

/** Every field declared in a file, as Type.field(.inner), with its type and the comment above it. */
function fields(file: string): { name: string; type: string; doc: string }[] {
  const out: { name: string; type: string; doc: string }[] = [];
  const stack: string[] = [];
  let doc = '', depth: number[] = [], level = 0;
  const source = text(file).replace(/\r/g, '');
  const token = /\/\*\*?([\s\S]*?)\*\/|\/\/([^\n]*)|\b(?:interface|type)\s+(\w+)|(\w+)\??:\s*([^;{}\n,)]*)|([{}])/g;
  // (only what is inside an interface or a type: an object in the code is not a declaration)
  let pending = '', named = false;
  for (let m = token.exec(source); m; m = token.exec(source)) {
    if (m[1] !== undefined || m[2] !== undefined) doc = (m[1] ?? m[2]).replace(/\s*\*\s*/g, ' ').trim();
    else if (m[3]) (pending = m[3]), (named = true);
    else if (m[4]) {
      if (stack.length) out.push({ name: [...stack, m[4]].join('.'), type: m[5].trim(), doc });
      pending = stack.length ? m[4] : '';
      named = false;
      if (!m[5].trim()) continue;
      doc = '';
    } else if (m[6] === '{') {
      level++;
      if (pending && (named || stack.length)) (stack.push(pending), depth.push(level));
      pending = '';
      named = false;
    } else {
      if (depth[depth.length - 1] === level) (depth.pop(), stack.pop());
      level--;
      doc = '';
      pending = '';
    }
  }
  return out;
}
const isMark = (f: { name: string; type: string; doc: string }): boolean => {
  const leaf = f.name.split('.').pop()!;
  return /(?:[a-z]V|As|Seen|Fold)$|^v$/.test(leaf) || /^(\d( \| \d)*|typeof \w*VERSION)$/.test(f.type) || WORDS.test(f.doc);
};

it('every field that says how something is drawn is in the table', () => {
  const declared = DECLARED_IN.flatMap(fields);
  expect(declared.length).toBeGreaterThan(300);
  // (a record's own `v: 1` is its shape, not a look: only the ones listed as updated matter there)
  const missing = declared.filter((f) => isMark(f) && !(f.name in MARKS) && !(f.name.endsWith('.v') && f.type === '1') && !/^Capture|Capture\.|Caption/.test(f.name)).map((f) => `${f.name}: ${f.type}  // ${f.doc.slice(0, 90)}`);
  expect(missing).toEqual([]);
});

it('every mark in the table still exists', () => {
  const names = new Set(DECLARED_IN.flatMap(fields).map((f) => f.name));
  expect(Object.keys(MARKS).filter((k) => !names.has(k))).toEqual([]);
});

it('and every mark the program writes anywhere is one of them', () => {
  const listed = new Set(Object.keys(MARKS).map((k) => k.split('.').pop()!));
  const written: string[] = [];
  for (const file of (fs.readdirSync(src, { recursive: true }) as string[]).map((f) => f.replace(/\\/g, '/'))) {
    if (!/\.tsx?$/.test(file) || /__tests__|^harness\/|\.test\./.test(file)) continue;
    for (const m of text(file).matchAll(/\b([a-z]\w*(?:V|As))(?:\?)?\s*[:=]\s*[1-9]\b/g)) if (!listed.has(m[1])) written.push(`${file}: ${m[0]}`);
  }
  expect(written).toEqual([]);
});

it('a piece of handV 3 looks older where a hand that is not perfect cut it: it has kinks now', () => {
  const p = createProject(), heart = createShapeLayer(p, 'heart', '#c33');
  const three = (tool: 'scissors' | 'torn', skill: number): Project => ({ ...p, layers: [{ ...heart, handV: 3, look: { ...heart.look, cut: { ...heart.look.cut, tool, skill } } }] });
  for (const [tool, skill, shows] of [['scissors', 0.25, true], ['scissors', 1, false], ['torn', 0.25, false]] as const) {
    expect(olderLook(three(tool, skill)).items.map((i) => i.id), `${tool} ${skill}`).toEqual(shows ? ['held'] : []);
    expect(toNewestLook(three(tool, skill)).layers[0]).toHaveProperty('handV', 4);
  }
});

it('a piece of the version before (drawV 10) looks older only where patterned scissors cut it; all get the mark', () => {
  const p = createProject(), heart = createShapeLayer(p, 'heart', '#c33');
  const ten = (tool: 'scissors' | 'pinking' | 'deckle'): Project => ({ ...p, layers: [{ ...heart, drawV: 10, look: { ...heart.look, cut: { ...heart.look.cut, tool } } }] });
  for (const [tool, shows] of [['scissors', false], ['pinking', true], ['deckle', true]] as const) {
    expect(olderLook(ten(tool)).items.map((i) => i.id), tool).toEqual(shows ? ['cut'] : []);
    expect(toNewestLook(ten(tool)).layers[0], tool).toHaveProperty('drawV', 13);
  }
});

it('a piece of drawV 11 looks older only where a hand up to Kindergarten cut it with scissors', () => {
  const p = createProject(), heart = createShapeLayer(p, 'heart', '#c33');
  const eleven = (tool: 'scissors' | 'pinking' | 'knife', skill: number): Project => ({ ...p, layers: [{ ...heart, drawV: 11, look: { ...heart.look, cut: { ...heart.look.cut, tool, skill } } }] });
  for (const [tool, skill, shows] of [['scissors', 0, true], ['scissors', 0.25, true], ['scissors', 0.5, false], ['pinking', 0, false], ['knife', 0, false]] as const) {
    expect(olderLook(eleven(tool, skill)).items.map((i) => i.id), `${tool} ${skill}`).toEqual(shows ? ['cut'] : []);
    expect(toNewestLook(eleven(tool, skill)).layers[0]).toHaveProperty('drawV', 13);
  }
});

it('a piece of drawV 12 looks older only where a hand below Weekend crafter cut something round with scissors', () => {
  const p = createProject(), of = (shape: 'heart' | 'rect' | 'star', tool: 'scissors' | 'pinking' | 'torn', skill: number): Project => { const l = createShapeLayer(p, shape, '#c33'); return { ...p, layers: [{ ...l, drawV: 12, look: { ...l.look, cut: { ...l.look.cut, tool, skill } } }] }; };
  for (const [shape, tool, skill, shows] of [['heart', 'scissors', 0, true], ['heart', 'scissors', 0.45, true], ['heart', 'scissors', 0.5, false], ['rect', 'scissors', 0, false], ['star', 'scissors', 0.2, false], ['heart', 'pinking', 0, false], ['heart', 'torn', 0, false]] as const) {
    expect(olderLook(of(shape, tool, skill)).items.map((i) => i.id), `${shape} ${tool} ${skill}`).toEqual(shows ? ['cut'] : []);
    expect(toNewestLook(of(shape, tool, skill)).layers[0]).toHaveProperty('drawV', 13);
  }
});
