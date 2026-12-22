import { describe, expect, it } from 'vitest';
import { compose, extent, layWords, overlapArea, suggestPieces, type ComposeInput, type Composition, type Piece } from '../compose';
import { LEVEL_STYLE, RECIPES, type LevelId, type Orientation, type Recipe } from '../compositionRecipes';

const CARDS = { portrait: { w: 127, h: 177.8 }, landscape: { w: 177.8, h: 127 } };
const LEVELS: LevelId[] = ['daycare', 'kindergarten', 'weekend', 'master', 'god'];
const GROWN: LevelId[] = ['weekend', 'master', 'god'];
const WORDS = ['God jul', 'Happy birthday Ella', 'Gratulerer med konfirmasjonen Christoffer-Alexander', ''];
const SEEDS = Array.from({ length: 25 }, (_, i) => i * 7 + 1);

type Kind = 'photo' | 'shapes' | 'text';
function input(recipe: Recipe, level: LevelId, seed: number, o: Orientation, kind: Kind, words: string): ComposeInput {
  const n = suggestPieces(recipe, level, seed, o);
  const pieces: Piece[] = [];
  if (kind === 'photo') pieces.push({ id: 'photo', kind: 'photo', aspect: 0.75 });
  if (kind === 'shapes') pieces.push({ id: 'main', kind: 'shape', aspect: 0.8, main: true });
  for (let i = 0; i < n.mats; i++) pieces.push({ id: `mat${i}`, kind: 'mat', aspect: 0.8 });
  for (let i = 0; i < n.strips; i++) pieces.push({ id: `strip${i}`, kind: 'strip', aspect: 8 });
  if (n.ground) pieces.push({ id: 'ground', kind: 'ground', aspect: 4 });
  for (let i = 0; i < n.fillers; i++) pieces.push({ id: `f${i}`, kind: 'shape', aspect: 1 });
  return { card: CARDS[o], pieces, words };
}

function each(levels: LevelId[], f: (c: Composition, i: ComposeInput, level: LevelId, tag: string) => void): void {
  for (const recipe of RECIPES) for (const level of levels) for (const o of ['portrait', 'landscape'] as const)
    for (const kind of ['photo', 'shapes', 'text'] as const) for (const [k, seed] of SEEDS.entries()) {
      const words = kind === 'text' ? WORDS[k % 3] : WORDS[k % 4];
      const i = input(recipe, level, seed, o, kind, words);
      f(compose(recipe, level, seed, i), i, level, `${recipe.id} ${level} ${o} ${kind} seed ${seed}`);
    }
}

const letters = (s: string) => s.replace(/\s+/g, '');

describe('compose', () => {
  it('is deterministic', () => {
    for (const level of LEVELS) {
      const i = input(RECIPES[0], level, 3, 'portrait', 'photo', 'God jul');
      expect(compose(RECIPES[0], level, 3, i)).toEqual(compose(RECIPES[0], level, 3, i));
    }
  });

  it('places every unlocked piece once and never moves a locked one', () => {
    const lock = { x: 20, y: 30, w: 25, h: 25, rot: 0.4 };
    for (const recipe of RECIPES) for (const level of LEVELS) {
      const i = input(recipe, level, 9, 'portrait', 'shapes', 'Tusen takk');
      const c = compose(recipe, level, 9, { ...i, pieces: [...i.pieces, { id: 'mine', kind: 'shape', aspect: 1, locked: lock }] });
      expect(c.placed.map((p) => p.id).sort()).toEqual(i.pieces.map((p) => p.id).sort());
    }
  });

  it('keeps the margin and leaves the words uncovered from Weekend crafter up', () => {
    const bad: string[] = [];
    each(GROWN, (c, i, level, tag) => {
      const m = (LEVEL_STYLE[level].margin / 100) * Math.min(i.card.w, i.card.h) - 0.01;
      const kinds = new Map(i.pieces.map((p) => [p.id, p.kind]));
      for (const p of c.placed) {
        const kind = kinds.get(p.id);
        if (kind !== 'shape' && kind !== 'photo') continue;
        const e = extent(p);
        if (e.x - e.w / 2 < m || e.y - e.h / 2 < m || e.x + e.w / 2 > i.card.w - m || e.y + e.h / 2 > i.card.h - m) bad.push(`margin ${tag} ${p.id}`);
        // the main thing keeps its recipe place; accents must stay off the words
        if (p.id.startsWith('f') && c.words.some((w) => overlapArea(e, w) > 0.01)) bad.push(`covered ${tag} ${p.id}`);
      }
      for (const w of c.words) if (w.x - w.w / 2 < 0 || w.x + w.w / 2 > i.card.w || w.y - w.h / 2 < 0 || w.y + w.h / 2 > i.card.h) bad.push(`words off ${tag}`);
    });
    expect(bad.slice(0, 8)).toEqual([]);
  }, 120000);

  it('keeps every letter, in order, at every level', () => {
    for (const level of LEVELS) for (const words of WORDS.filter(Boolean)) for (const seed of SEEDS) {
      for (const boxW of [110, 60, 30]) {
        const runs = layWords(words, level, { x: 64, y: 140, w: boxW, h: 34 }, CARDS.portrait, seed);
        expect(letters(runs.flatMap((r) => r.lines).join(''))).toBe(letters(words));
      }
    }
  });

  it('breaks inside a word only at Daycare', () => {
    for (const level of LEVELS.filter((l) => l !== 'daycare')) for (const seed of SEEDS) {
      const words = 'Gratulerer med konfirmasjonen Christoffer-Alexander';
      const runs = layWords(words, level, { x: 64, y: 90, w: 100, h: 90 }, CARDS.portrait, seed);
      expect(runs.flatMap((r) => r.lines).join(' ').split(/\s+/)).toEqual(words.split(' '));
    }
  });

  it('gives Master an off-centre main thing and three sizes of accent', () => {
    const recipe = RECIPES[0];
    for (const seed of SEEDS) {
      const c = compose(recipe, 'master', seed, input(recipe, 'master', seed, 'portrait', 'photo', 'God jul'));
      const photo = c.placed.find((p) => p.id === 'photo')!;
      expect(Math.abs(photo.x - 63.5)).toBeGreaterThan(3);
      const sizes = c.placed.filter((p) => p.id.startsWith('f')).map((p) => Math.max(p.w, p.h)).sort((a, b) => b - a);
      expect(sizes.length).toBeGreaterThanOrEqual(3);
      expect(sizes[0] / sizes[sizes.length - 1]).toBeGreaterThan(1.8);
    }
  });
});
