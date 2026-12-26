/**
 * A piece that was fetched back from the desk (desk/putBack.ts): what it went through there. An additive field of a layer
 * (`Layer.fromDesk`); a layer without it is stored and built as before. build/keptPiece.ts puts it into the built pieces, so
 * the screen, print and export all see the same piece.
 */
export interface FromDesk {
  v: 1;
  /**
   * Only this much of the piece came back (a torn half, one letter): rings (outer first, then holes), flat x, y in the layer's
   * local canvas px at scale 1. Absent = the whole piece.
   */
  keep?: number[][];
  /** Where that outline was torn: runs of flat x, y in the same px. Bare torn paper shows there. */
  torn?: number[][];
  /** It had been crumpled up and is flattened again: the seed of its creases. */
  creased?: number;
  /** How those creases are drawn: 2 = short ridges and uneven faces (build/crumpledPiece.ts). Absent = as before 25 Dec 2026. */
  folds?: 2;
  /**
   * Put back For keeps (desk/mend.ts); none of these on any other piece. Rings, flat x, y in the same px: `gone` stayed on
   * the card, right through the paper; `skin` lost only its face. `crease` is one soft crease: x, y, x, y, strength.
   */
  gone?: number[][];
  skin?: number[][];
  crease?: number[];
  /** The discard it came from (its seed) and where the whole piece belongs, card mm: another part of it is laid against this. */
  mend?: { k: number; x: number; y: number; rot: number };
  /** Lettering: the text `keep` was made from. A changed text is whole again. */
  text?: string;
}

/** Most rings, and points of one ring. */
export const MAX_KEPT_RINGS = 40;
export const MAX_KEPT_POINTS = 600;

const num = (n: unknown): boolean => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e10;
const isRun = (v: unknown, min: number): v is number[] =>
  Array.isArray(v) && v.length >= min && v.length % 2 === 0 && v.length <= MAX_KEPT_POINTS * 2 && v.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e6);
const runs = (v: unknown, min: number): number[][] | undefined =>
  Array.isArray(v) && v.length && v.length <= MAX_KEPT_RINGS && v.every((r) => isRun(r, min)) ? (v as number[][]).map((r) => r.slice()) : undefined;

/** An untrusted `fromDesk` value. Undefined = nothing usable: the piece is then whole and smooth. */
export function normalizeFromDesk(raw: unknown): FromDesk | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1) return undefined;
  const out: FromDesk = { v: 1 };
  const keep = runs(r.keep, 6);
  if (keep) out.keep = keep;
  const torn = keep && runs(r.torn, 4);
  if (torn) out.torn = torn;
  if (typeof r.creased === 'number' && Number.isFinite(r.creased)) out.creased = r.creased >>> 0;
  if (r.folds === 2 && out.creased !== undefined) out.folds = 2;
  if (typeof r.text === 'string') out.text = r.text;
  const gone = runs(r.gone, 6), skin = runs(r.skin, 6);
  if (gone) out.gone = gone;
  if (skin) out.skin = skin;
  if (Array.isArray(r.crease) && r.crease.length === 5 && r.crease.every(num)) out.crease = (r.crease as number[]).slice();
  const m = r.mend as Record<string, unknown> | undefined;
  if (m && typeof m === 'object' && [m.k, m.x, m.y, m.rot].every(num)) out.mend = { k: (m.k as number) >>> 0, x: m.x as number, y: m.y as number, rot: m.rot as number };
  return out.keep || out.creased !== undefined || out.gone || out.skin || out.crease || out.mend ? out : undefined;
}
