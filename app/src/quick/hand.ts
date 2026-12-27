/**
 * How the quick card works the paper at each level, and how those values follow the skill once the card is open in the full
 * program: the quick card writes them on its pieces (its cards were judged with exactly these), so without this a person who
 * moves the skill slider there would see the cut change and nothing else.
 */
import { SKILL_LADDER } from '../model/skill';
import { styleDefaultOf } from '../model/pieceDefaults';
import { cutTaskOf } from '../model/tasks';
import type { LevelId } from '../model/compositionRecipes';
import type { ID, Layer, Project, TaskChannel } from '../model/types';

/**
 * How the paper is worked at each level (spec 5.1: the kindergarten, cutglue and diorama styles' own values).
 * wrinkle, mess, lift and amount are what model/materials.ts gives this style at the same level (a test compares them).
 * margin: paper left round a cut-out; the skilled cut just inside the edge, so no rim of the background is left.
 */
export const HAND: Record<LevelId, { margin: number; rough: number; wrinkle: number; mess: number; lift: number; amount: number; jitter: number }> = {
  daycare: { margin: 5, rough: 0.6, wrinkle: 0.34, mess: 0.8, lift: 0.45, amount: 0.95, jitter: 1 },
  kindergarten: { margin: 3.5, rough: 0.4, wrinkle: 0.2, mess: 0.45, lift: 0.28, amount: 0.8, jitter: 0.75 },
  weekend: { margin: 1, rough: 0.12, wrinkle: 0.06, mess: 0.05, lift: 0.06, amount: 0.5, jitter: 0.36 },
  master: { margin: -0.6, rough: 0.05, wrinkle: 0.02, mess: 0, lift: 0.05, amount: 0.5, jitter: 0.07 },
  god: { margin: -0.6, rough: 0.02, wrinkle: 0, mess: 0, lift: 0.03, amount: 0.5, jitter: 0 },
};
type HandKey = keyof (typeof HAND)['weekend'];
const KEYS = Object.keys(HAND.weekend) as HandKey[];

/** One of those values at any skill: exactly the table's at the five levels, straight lines between them. */
export function handAt(key: HandKey, skill: number): number {
  const x = Math.min(1, Math.max(0, skill)) * (SKILL_LADDER.length - 1);
  const i = Math.min(SKILL_LADDER.length - 2, Math.floor(x));
  const [a, b] = [HAND[SKILL_LADDER[i].id][key], HAND[SKILL_LADDER[i + 1].id][key]];
  return Math.round((a + (b - a) * (x - i)) * 1000) / 1000;
}

/** Where a piece keeps one of them; undefined = this piece has no such value (it follows the skill by itself, or never had one). */
function read(l: Layer, key: HandKey): number | undefined {
  switch (key) {
    case 'margin': return l.kind === 'image' && l.maskAssetId ? l.look.cut?.marginMm : undefined;
    case 'rough': return l.look.cut?.roughness;
    case 'wrinkle': return l.look.paper?.wrinkle;
    case 'jitter': return l.kind === 'text' ? l.jitter : undefined;
    default: return l.look.glue?.[key];
  }
}
function write(l: Layer, key: HandKey, v: number): void {
  if (key === 'jitter') { if (l.kind === 'text') l.jitter = v; }
  else if (key === 'margin') l.look.cut = { ...l.look.cut, marginMm: v };
  else if (key === 'rough') l.look.cut = { ...l.look.cut, roughness: v };
  else if (key === 'wrinkle') l.look.paper = { ...l.look.paper, wrinkle: v };
  else l.look.glue = { ...l.look.glue, [key]: v };
}
/** What the quick card gives this piece (a photo and a printed note lie flatter than the other paper). */
const made = (l: Layer, key: HandKey, skill: number): number => (key === 'wrinkle' && l.kind === 'image' ? Math.round(handAt(key, skill) * 500) / 1000 : handAt(key, skill));

type Skilled = Pick<Project, 'styleId' | 'pieceDefaults'>;
/** The task whose level a value goes with (model/tasks.ts). */
const taskOf = (l: Layer, key: HandKey): TaskChannel => (key === 'wrinkle' ? 'materials' : key === 'jitter' ? 'lettering' : key === 'margin' || key === 'rough' ? cutTaskOf(l.kind) : 'gluing');
const skillOf = (p: Skilled, l: Layer, key: HandKey): number => l.look.cut?.skill ?? p.pieceDefaults?.tasks?.[taskOf(l, key)] ?? p.pieceDefaults?.skill ?? styleDefaultOf(p.styleId, 'skill', l.kind);

/**
 * Call it last in the recipe of every change of skill (`before` = the project as it was): the values the quick card chose go
 * along to the new skill, in the same undo step. One that a person changed does not. Which ones still follow is kept with the
 * card (quick.follows) from the first change on: a value set by hand stays put even when the slider passes the skill it belongs to.
 */
export function quickHandFollows(before: Skilled & Pick<Project, 'layers'>, draft: Skilled & { layers: Layer[]; quick?: unknown }): void {
  const quick = draft.quick as { v?: unknown; follows?: Record<ID, string[]> } | undefined;
  if (!quick || quick.v !== 1) return;
  const was = new Map(before.layers.map((l) => [l.id, l]));
  const known = typeof quick.follows === 'object' && quick.follows !== null ? quick.follows : {};
  const follows: Record<ID, string[]> = {};
  let moved = false;
  for (const l of draft.layers) {
    const old = was.get(l.id);
    if (!old || (l.kind !== 'image' && l.kind !== 'text' && l.kind !== 'shape')) continue;
    const from = (k: HandKey): number => skillOf(before, old, k), to = (k: HandKey): number => skillOf(draft, l, k);
    const listed = Object.hasOwn(known, l.id) && Array.isArray(known[l.id]) ? known[l.id] : null;
    const mine = KEYS.filter((k) => (!listed || listed.includes(k)) && read(l, k) !== undefined && Math.abs(read(l, k)! - made(old, k, from(k))) < 1e-6);
    follows[l.id] = [...mine];
    if (KEYS.every((k) => from(k) === to(k))) continue;
    moved = true;
    for (const k of mine) if (from(k) !== to(k)) write(l, k, made(l, k, to(k)));
  }
  if (moved) quick.follows = follows;
}
