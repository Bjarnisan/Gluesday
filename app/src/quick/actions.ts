/** Every choice in the quick card: a changed input, a new card, one undo step. */
import { STOCK, type Stock } from '../model/occasions';
import type { ID, Layer, Project } from '../model/types';
import { inTheLookOf } from '../project/sameLook';
import { useStore } from '../state/store';
import { composeCard, movePart, shows, type QuickEdit, type QuickInput, type QuickPart, type QuickProject } from './composeCard';
import { inputOf, isAsMade, quickOf } from './meta';
import { FIXED, MIXED, NATURAL } from './motifs';
import { ensureNote } from './note';
import { greetingOf, themeById, type GreetingLang } from './themes';

const project = (): Project => useStore.getState().project;

/** Norwegian greetings on a Norwegian computer, else English. */
export const greetingLang = (languages: readonly string[] = navigator.languages ?? []): GreetingLang => (/^(nb|nn|no)\b/i.test(languages[0] ?? '') ? 'nb' : 'en');

/**
 * Puts `next` in place of the open card, as one undo step. Only a version of the open card itself (the same id): never
 * another card, which a list kept from before would write over the open one and so over its saved file. False = refused.
 */
export function replaceCard(next: Project | QuickProject, label: string): boolean {
  if (next.id !== project().id) return false;
  useStore.getState().updateProject((d) => {
    const to = d as unknown as Record<string, unknown>, from = next as unknown as Record<string, unknown>;
    for (const k of Object.keys(to)) if (!(k in from)) delete to[k];
    Object.assign(to, from);
  }, { label });
  return true;
}

export function startCard(input: QuickInput): void {
  const now = Date.now();
  const card = composeCard({ ...input, id: `p_quick_${now.toString(36)}`, now });
  useStore.getState().setProject(card as Project, { kind: 'new' });
}

/** Asked before a card that was changed in the full app is laid out again. */
let askFirst: () => Promise<boolean> = () => Promise.resolve(true);
export const setAskFirst = (fn: () => Promise<boolean>): void => void (askFirst = fn);

/**
 * Makes the card again with `patch` on top of what it was made from. False = the person kept the old one. A function
 * `patch` is made from the card as it is when the change is laid down (photos that came in one after the other).
 */
export async function change(patch: Partial<QuickInput> | ((input: QuickInput) => Partial<QuickInput>), label: string): Promise<boolean> {
  const before = project(), input = inputOf(before), made = isAsMade(before);
  if (!input) return false;
  if (!made && !(await askFirst())) return false;
  // (an old card stays drawn as it was: only "Update the card" gives it the new look)
  const next = inTheLookOf(composeCard({ ...input, ...(typeof patch === 'function' ? patch(input) : patch) }) as QuickProject & Project, before);
  await ensureNote(next);
  // something else was done while the note was drawn: go on from that card
  if (project() !== before) return change(patch, label);
  // nothing new (a double click: the first one did it): no second undo step
  if (made && JSON.stringify(quickOf(next)) === JSON.stringify(quickOf(before))) return true;
  return replaceCard(next, label);
}

/** What stays when the layout changes: shapes, colours and what was taken off. Places and sizes belonged to the old layout. */
export function withoutPlaces(edits: Record<string, QuickEdit> | undefined): Record<string, QuickEdit> {
  const out: Record<string, QuickEdit> = {};
  for (const [role, { shape, colour, off }] of Object.entries(edits ?? {})) if (shape || colour || off) out[role] = { ...(shape ? { shape } : {}), ...(colour ? { colour } : {}), ...(off ? { off } : {}) };
  return out;
}

/** A new occasion keeps the photo, and in the words only its own greeting is changed ("Happy birthday Ella" -> "Get well soon Ella"). */
export function wordsFor(words: string | undefined, from: string, to: string, lang: GreetingLang): string | undefined {
  if (words === undefined || !words.trim()) return words;
  const old = greetingOf(from, lang), at = words.toLocaleLowerCase().indexOf(old.toLocaleLowerCase());
  return at < 0 ? words : words.slice(0, at) + greetingOf(to, lang) + words.slice(at + old.length);
}

export async function changeOccasion(theme: string): Promise<boolean> {
  const q = quickOf(project());
  if (!q) return false;
  return change({ theme, take: 0, edits: {}, set: undefined, words: wordsFor(q.words, q.theme, theme, q.lang) }, 'Other occasion');
}

export async function anotherOne(): Promise<boolean> {
  const q = quickOf(project());
  return !!q && change({ take: q.take + 1, edits: withoutPlaces(q.edits), set: undefined }, 'Another one');
}

export const partOf = (p: Project, role: string | null): QuickPart | undefined => (role ? quickOf(p)?.parts.find((x) => x.role === role) : undefined);
export const partAt = (p: Project, layer: ID | null): QuickPart | undefined => (layer ? quickOf(p)?.parts.find((x) => x.ids.includes(layer)) : undefined);

const editOne = (role: string, more: QuickEdit): Record<string, QuickEdit> => {
  const edits = quickOf(project())?.edits ?? {};
  return { ...edits, [role]: { ...edits[role], ...more } };
};

/** The colours a shape can have on this card, its usual ones first. */
export function coloursFor(theme: string, shape: string, on: string): Stock[] {
  if (FIXED[shape]) return [FIXED[shape]];
  const o = themeById(theme).occasion;
  return [...new Set<Stock>([...(NATURAL[shape] ?? MIXED[shape] ?? []), ...o.colours])].filter((c) => shows(STOCK[c], on, 1.35));
}

export function shapesFor(theme: string, role: string): string[] {
  const t = themeById(theme);
  return [...new Set(role === 'hero' ? t.heroes : [...t.small, ...t.heroes])];
}

const after = <T,>(list: readonly T[], now: T | undefined): T | undefined => list[(now === undefined ? 0 : list.indexOf(now) + 1) % Math.max(1, list.length)];

export async function anotherShape(role: string): Promise<boolean> {
  const p = project(), q = quickOf(p), part = partOf(p, role);
  if (!q || !part) return false;
  // a new shape comes in its own colour
  const { colour: _, ...rest } = editOne(role, {})[role];
  return change({ edits: { ...(q.edits ?? {}), [role]: { ...rest, shape: after(shapesFor(q.theme, role), part.shape) } } }, 'Another shape');
}

export async function anotherColour(role: string): Promise<boolean> {
  const p = project(), q = quickOf(p), part = partOf(p, role);
  if (!q || !part?.shape) return false;
  return change({ edits: editOne(role, { colour: after(coloursFor(q.theme, part.shape, p.background.color), part.colour) }) }, 'Another colour');
}

/** Moves a thing and makes it larger or smaller. Done in place, so that a card changed in the full app keeps its changes. */
export function placePart(role: string, at: [number, number], size: number): void {
  const part = partOf(project(), role);
  if (!part) return;
  useStore.getState().updateProject((d) => {
    const p = d as unknown as { layers: Layer[]; canvas: Project['canvas']; quick: { edits?: Record<string, QuickEdit> } };
    movePart(p, part.ids, at, size);
    const old = p.quick.edits?.[role] ?? {};
    p.quick.edits = { ...p.quick.edits, [role]: { ...old, at, ...(size === 1 && !old.size ? {} : { size: (old.size ?? 1) * size }) } };
  }, { label: size === 1 ? `Move ${part.label.toLowerCase()}` : `Size of ${part.label.toLowerCase()}`, coalesce: `quick-place-${role}` });
}

export function takeOff(role: string): void {
  const part = partOf(project(), role);
  if (!part) return;
  useStore.getState().updateProject((d) => {
    const q = d.quick as unknown as { edits?: Record<string, QuickEdit>; parts: QuickPart[] };
    d.layers = d.layers.filter((l) => !part.ids.includes(l.id));
    q.edits = { ...q.edits, [role]: { ...q.edits?.[role], off: true } };
    q.parts = q.parts.filter((x) => x.role !== role);
    if (d.groups) {
      const parent = d.groups.parent;
      for (const id of part.ids) delete parent[id];
      d.groups.list = d.groups.list.filter((g) => Object.values(parent).includes(g.id));
    }
  }, { label: `Take off ${part.label.toLowerCase()}` });
}
