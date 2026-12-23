/** Reads the quick card's note in a project (it may come from a file, so nothing in it is trusted) and makes the card's input again. */
import { STOCK, type Stock } from '../model/occasions';
import type { LevelId } from '../model/compositionRecipes';
import { groupIndex } from '../model/groups';
import type { ID, Layer, Project } from '../model/types';
import { BLURRED_DPI, composeCard, MOST_PHOTOS, SOFT_DPI, type QuickEdit, type QuickInput, type QuickMeta, type QuickPart, type QuickPhoto } from './composeCard';
import { motifRing } from './motifs';
import { greetingOf, QUICK_THEMES } from './themes';

const LEVELS: readonly string[] = ['daycare', 'kindergarten', 'weekend', 'master', 'god'];
export const MOST_LETTERS = 300;

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Raw) : null);
const real = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const count = (v: unknown): number => (real(v) ? Math.max(0, Math.min(9999, Math.floor(v))) : 0);
const stock = (v: unknown): v is Stock => typeof v === 'string' && Object.keys(STOCK).includes(v);
const OWN_SHAPES = new Set(QUICK_THEMES.flatMap((t) => [...t.heroes, ...t.small]));
const shapeId = (v: unknown): v is string => typeof v === 'string' && (OWN_SHAPES.has(v) || !!motifRing(v));

function readEdit(v: unknown): QuickEdit | null {
  const e = obj(v);
  if (!e) return null;
  const out: QuickEdit = {};
  if (shapeId(e.shape)) out.shape = e.shape;
  if (stock(e.colour)) out.colour = e.colour;
  if (e.off === true) out.off = true;
  if (Array.isArray(e.at) && real(e.at[0]) && real(e.at[1])) out.at = [e.at[0], e.at[1]];
  if (real(e.size)) out.size = Math.max(0.1, Math.min(8, e.size));
  return Object.keys(out).length ? out : null;
}

function readPhoto(v: unknown): NonNullable<QuickMeta['photos']>[number] | null {
  const p = obj(v), b = obj(p?.box);
  if (!p || typeof p.asset !== 'string') return null;
  const box = b && real(b.x) && real(b.y) && real(b.w) && real(b.h) && b.w > 0 && b.h > 0 ? { x: b.x, y: b.y, w: b.w, h: b.h } : null;
  return { asset: p.asset, ...(typeof p.mask === 'string' && box ? { mask: p.mask, box } : {}), ...(p.whole === true ? { whole: true as const } : {}) };
}

/** null = this card was not made by the quick view. */
export function quickOf(project: { quick?: unknown }): QuickMeta | null {
  const q = obj(project.quick);
  if (!q || q.v !== 1 || !LEVELS.includes(q.skill as string) || !QUICK_THEMES.some((t) => t.occasion.id === q.theme)) return null;
  const theme = q.theme as string;
  const lang = q.lang === 'nb' ? 'nb' : 'en';
  const edits: Record<string, QuickEdit> = {};
  for (const [role, v] of Object.entries(obj(q.edits) ?? {})) {
    const e = readEdit(v);
    if (e && /^(hero|photo[12]?|note|(small|fine|words)[0-9]{1,3})$/.test(role)) edits[role] = e;
  }
  const parts = (Array.isArray(q.parts) ? q.parts : []).flatMap((v): QuickPart[] => {
    const p = obj(v);
    if (!p || typeof p.role !== 'string' || typeof p.label !== 'string' || !Array.isArray(p.ids)) return [];
    return [{ role: p.role, label: p.label, ids: p.ids.filter((id): id is ID => typeof id === 'string'), ...(shapeId(p.shape) ? { shape: p.shape } : {}), ...(stock(p.colour) ? { colour: p.colour } : {}) }];
  });
  const photos = (Array.isArray(q.photos) ? q.photos : []).slice(0, MOST_PHOTOS).flatMap((v) => readPhoto(v) ?? []);
  return {
    v: 1, theme, skill: q.skill as LevelId, lang, take: count(q.take), set: count(q.set) % 3, parts,
    greeting: typeof q.greeting === 'string' ? q.greeting.slice(0, MOST_LETTERS) : greetingOf(theme, lang),
    recipe: typeof q.recipe === 'string' ? q.recipe : '',
    ...(typeof q.words === 'string' ? { words: q.words.slice(0, MOST_LETTERS) } : {}),
    ...(q.setPicked === true ? { setPicked: true as const } : {}),
    ...(Object.keys(edits).length ? { edits } : {}),
    ...(count(q.letters) ? { letters: count(q.letters) } : {}),
    ...(count(q.ink) ? { ink: count(q.ink) } : {}),
    ...(photos.length ? { photos } : {}),
  };
}

export function photosOf(project: Project): QuickPhoto[] {
  return (quickOf(project)?.photos ?? []).flatMap((p): QuickPhoto[] => {
    const asset = project.assets[p.asset], mask = p.mask ? project.assets[p.mask] : undefined;
    return asset ? [{ asset, ...(mask && p.box ? { cutout: { mask, box: p.box } } : {}), ...(p.whole ? { whole: true } : {}) }] : [];
  });
}

/** Which photo a thing on the card is; -1 = none. */
export const photoIndex = (role: string): number => (/^photo[12]?$/.test(role) ? Number(role.slice(5) || 0) : -1);

/** How the photos will look on paper at the size they have now, by the dots per inch of the poorest one. */
export function photoOnPaper(project: Project): 'fine' | 'soft' | 'blurred' {
  const ids = new Set(quickOf(project)?.parts.flatMap((p) => (photoIndex(p.role) < 0 ? [] : p.ids)));
  const dpi = Math.min(...project.layers.map((l) => (l.kind === 'image' && ids.has(l.id) ? project.canvas.dpi / l.sourceScale : Infinity)));
  // a hair under is not worth a word
  return dpi < BLURRED_DPI ? 'blurred' : dpi < SOFT_DPI * 0.97 ? 'soft' : 'fine';
}

/** What composeCard needs to make this card again; with changes on top it is how every choice works. */
export function inputOf(project: Project): QuickInput | null {
  const q = quickOf(project);
  if (!q) return null;
  return {
    theme: q.theme, skill: q.skill, take: q.take, lang: q.lang, photos: photosOf(project),
    ...(q.words !== undefined ? { words: q.words } : {}),
    ...(q.edits ? { edits: q.edits } : {}),
    ...(q.letters ? { letters: q.letters } : {}),
    ...(q.ink ? { ink: q.ink } : {}),
    ...(q.setPicked ? { set: q.set } : {}),
    ...(project.background.shape || project.background.overEdge ? { edge: { shape: project.background.shape, overEdge: project.background.overEdge } } : {}),
    id: project.id, now: project.createdAt,
  };
}

/** The values that tell whether a piece is as it was made: those that must be alike, and lengths that may differ by a rounding. */
function gist(l: Layer, shown: boolean): { same: string; near: number[] } {
  const t = l.transform;
  const [own, sizes] =
    l.kind === 'shape' ? [[l.fill], [l.width, l.height]]
    : l.kind === 'text' ? [[l.text, l.fontId, l.palette], [l.sizeMm * 10]]
    : l.kind === 'image' ? [[l.sourceAssetId, l.maskAssetId ?? null, l.crop], [l.sourceScale * l.crop.w]]
    : [[], []];
  return { same: JSON.stringify([l.id, l.kind, shown, !!t.flipX, own, l.look]), near: [t.x, t.y, t.rotation * 500, t.scale * 500, ...sizes] };
}
const asMade = (a: Layer, b: Layer, shownA: boolean, shownB: boolean): boolean => {
  const p = gist(a, shownA), q = gist(b, shownB);
  return p.same === q.same && p.near.every((v, i) => Math.abs(v - q.near[i]) <= 2.5);
};
/** False when the card was changed in the full app: laying it out again would lose that work. */
export function isAsMade(project: Project): boolean {
  const input = inputOf(project);
  if (!input) return false;
  const again = composeCard(input);
  const was = groupIndex(again), is = groupIndex(project);
  return again.background.color === project.background.color && again.pieceDefaults?.skill === project.pieceDefaults?.skill && again.layers.length === project.layers.length && again.layers.every((l, i) => asMade(l, project.layers[i], was.visible(l), is.visible(project.layers[i])));
}
