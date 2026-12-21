/**
 * How the app itself should look made (SKL-51, SKL-52, SKL-68): a preference of the person, like the theme. It is never in
 * a card, an autosave or an undo step.
 *
 * One key, `gluesday.ui.look`, versioned. `normalizeCraftPrefs` is the ONE way in for stored values: anything it does
 * not understand becomes the default, field by field. Storage may be missing or throw; the choice then lasts for the session.
 */
import { create } from 'zustand';
import { SKILL_LADDER } from '../../model/skill';
import type { CraftSource } from './craft';

export const CRAFT_STORAGE_KEY = 'gluesday.ui.look';

export const POINTER_SIZES = ['normal', 'large', 'xlarge'] as const;
export type PointerSize = (typeof POINTER_SIZES)[number];

export interface CraftPrefs {
  /** Who the interface is made by: the open card's maker, or always one level. */
  source: CraftSource;
  /** Hand-made pointers (off = the system's own). */
  pointer: boolean;
  pointerSize: PointerSize;
  /** The last open card's skill: used when no card is open. */
  lastCard: number | null;
}

export const DEFAULT_CRAFT_PREFS: CraftPrefs = { source: { by: 'card' }, pointer: true, pointerSize: 'normal', lastCard: null };

export interface CraftStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const skillOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1 ? v : null);

/** Any stored text -> the preference. Never throws. */
export function normalizeCraftPrefs(raw: string | null): CraftPrefs {
  let o: Record<string, unknown>;
  try {
    const v: unknown = JSON.parse(raw ?? '');
    if (!v || typeof v !== 'object' || (v as { v?: unknown }).v !== 1) return DEFAULT_CRAFT_PREFS;
    o = v as Record<string, unknown>;
  } catch {
    return DEFAULT_CRAFT_PREFS;
  }
  const fixed = skillOrNull(o.fixed);
  return {
    source: fixed === null ? { by: 'card' } : { by: 'fixed', skill: fixed },
    pointer: o.pointer !== false,
    pointerSize: POINTER_SIZES.find((s) => s === o.pointerSize) ?? DEFAULT_CRAFT_PREFS.pointerSize,
    lastCard: skillOrNull(o.lastCard),
  };
}

export function serializeCraftPrefs(p: CraftPrefs): string {
  return JSON.stringify({ v: 1, fixed: p.source.by === 'fixed' ? p.source.skill : null, pointer: p.pointer, pointerSize: p.pointerSize, lastCard: p.lastCard });
}

function browserStorage(): CraftStorage | null {
  try {
    const s = (globalThis as { localStorage?: CraftStorage }).localStorage;
    return s && typeof s.getItem === 'function' ? s : null;
  } catch {
    return null;
  }
}

export interface CraftPrefsState extends CraftPrefs {
  set(patch: Partial<CraftPrefs>): void;
}

/** One store; the app has exactly one (`useCraftPrefs`), tests make their own with a fake storage. */
export function createCraftPrefs(storage: CraftStorage | null = browserStorage()) {
  let first = DEFAULT_CRAFT_PREFS;
  try {
    first = normalizeCraftPrefs(storage?.getItem(CRAFT_STORAGE_KEY) ?? null);
  } catch {
    /* blocked storage: the defaults */
  }
  return create<CraftPrefsState>()((set, get) => ({
    ...first,
    set(patch) {
      const before = serializeCraftPrefs(get());
      const after = serializeCraftPrefs({ ...get(), ...patch });
      if (before === after) return;
      set(patch);
      try {
        storage?.setItem(CRAFT_STORAGE_KEY, after);
      } catch {
        /* blocked storage: it lasts for this session */
      }
    },
  }));
}

export const useCraftPrefs = createCraftPrefs();

/** The choices of "Who made the app": the open card's maker, then the five levels. */
export const CRAFT_SOURCES: readonly { id: string; name: string; source: CraftSource }[] = [
  { id: 'card', name: "The card's maker", source: { by: 'card' } },
  ...SKILL_LADDER.map((s) => ({ id: s.id, name: `Always ${s.name}`, source: { by: 'fixed', skill: s.value } as CraftSource })),
];
export const sameSource = (a: CraftSource, b: CraftSource): boolean => a.by === b.by && (a.by === 'card' || (b.by === 'fixed' && a.skill === b.skill));
