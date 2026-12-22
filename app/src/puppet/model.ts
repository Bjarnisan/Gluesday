/**
 * What the singing-pet film is made with. Kept in the project (undo, save), and it never changes the card itself: the film
 * reads it. `v` is the version seam. Pure.
 */
import type { Face, P } from './face';
import type { PetSize } from './recordings';
import { TUNES, type TuneId } from './score';

export interface PuppetSettings {
  v: 1;
  /** The picture piece that sings, and where its face is (fractions of its source picture). */
  layerId: string;
  face: Face;
  tune: TuneId;
  /** A recorded dog or cat, the voice the computer makes, or the person's own pet. */
  voice: 'dog' | 'cat' | 'computer' | 'mine';
  /** A small pet sings high, a big one low. */
  size: PetSize;
  /** Words that jump, added in the film only. '' = the card's own lettering. */
  words: string;
  /** Glued-on paper eyes that can look down. */
  eyes: boolean;
  /** 1 = as suggested. */
  eyeSize: number;
  tongue: boolean;
  /** null = as the card's maker would: the jaw falls off, except from God-like hands. */
  falls: boolean | null;
  /** The person's own barks: one sound asset holding only them, one after the other, and which are used. */
  mine?: { assetId: string; clips: { from: number; len: number; hz: number }[]; used: number[] };
}

export const defaultSettings = (layerId: string, face: Face): PuppetSettings => ({ v: 1, layerId, face, tune: 'jingle', voice: 'dog', size: 'middle', words: '', eyes: true, eyeSize: 1, tongue: false, falls: null });

const point = (v: unknown): P | null => (Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Number.isFinite(n)) ? [Math.min(1, Math.max(0, v[0])), Math.min(1, Math.max(0, v[1]))] : null);

/** What a project file holds, trusted in nothing. null = leave the key off. */
export function normalizePuppet(json: unknown, assets: Record<string, unknown>): PuppetSettings | null {
  const j = json as Partial<Record<string, unknown>> | null;
  if (!j || typeof j !== 'object' || j.v !== 1 || typeof j.layerId !== 'string') return null;
  const f = (j.face ?? {}) as Record<string, unknown>;
  const pts = (['left', 'right', 'chin', 'eyeA', 'eyeB'] as const).map((k) => [k, point(f[k])] as const);
  if (pts.some(([, p]) => !p)) return null;
  const out = defaultSettings(j.layerId, Object.fromEntries(pts) as unknown as Face);
  if (typeof j.tune === 'string' && j.tune in TUNES) out.tune = j.tune as TuneId;
  if (j.voice === 'cat' || j.voice === 'computer' || j.voice === 'mine') out.voice = j.voice;
  if (j.size === 'small' || j.size === 'big') out.size = j.size;
  if (typeof j.words === 'string') out.words = j.words.slice(0, 40);
  if (typeof j.eyes === 'boolean') out.eyes = j.eyes;
  if (typeof j.tongue === 'boolean') out.tongue = j.tongue;
  if (typeof j.falls === 'boolean') out.falls = j.falls;
  if (typeof j.eyeSize === 'number' && Number.isFinite(j.eyeSize)) out.eyeSize = Math.min(2, Math.max(0.5, j.eyeSize));
  const m = j.mine as PuppetSettings['mine'] | undefined;
  if (m && typeof m.assetId === 'string' && m.assetId in assets && Array.isArray(m.clips) && Array.isArray(m.used)) {
    const clips = m.clips.filter((c) => c && [c.from, c.len, c.hz].every((n) => Number.isFinite(n) && n >= 0)).slice(0, 16);
    if (clips.length) out.mine = { assetId: m.assetId, clips, used: m.used.filter((i) => Number.isInteger(i) && i >= 0 && i < clips.length) };
  }
  if (out.voice === 'mine' && !out.mine) out.voice = 'dog';
  return out;
}
