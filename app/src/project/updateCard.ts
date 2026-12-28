/**
 * What the person does about a card with an older look: bring it up to date (one undo step) or keep it as it is, and what
 * keeps the old file from being lost when the updated card is saved over it. Which things are older: newestLook.ts.
 */
import { original } from 'immer';
import type { ID, Project } from '../model/types';
import { useStore } from '../state/store';
import { olderLook, toNewestLook } from './newestLook';
import { sanitizeProjectName, unpackProject } from './zip';

/** Card ids kept in this browser, newest last. */
const KEPT = 'gluesday.keptOld';
const UPDATED = 'gluesday.updated';
const MOST = 200;

function ids(key: string): ID[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is ID => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
function remember(key: string, id: ID, on: boolean): void {
  const rest = ids(key).filter((x) => x !== id);
  try {
    localStorage.setItem(key, JSON.stringify(on ? [...rest, id].slice(-MOST) : rest));
  } catch {
    /* no storage: asked again next time */
  }
}

/** "Keep the old look" was said for this card: the line by the view says nothing more about it. */
export const keptOld = (id: ID): boolean => ids(KEPT).includes(id);
export const keepOldLook = (id: ID): void => remember(KEPT, id, true);

/** The whole card as things are drawn today, in one undo step. The saved file changes only when the person saves. */
export function updateCard(): void {
  const id = useStore.getState().project.id;
  useStore.getState().updateProject((d) => void Object.assign(d, toNewestLook(original(d) as Project)), { label: 'Update the card' });
  remember(UPDATED, id, true);
  remember(KEPT, id, false);
}

const older = (p: Project): number => olderLook(p).items.reduce((n, i) => n + i.count, 0);

export interface OlderFileStore {
  names(): Promise<string[]>;
  read(name: string): Promise<Uint8Array>;
  write(name: string, bytes: Uint8Array): Promise<void>;
}

/**
 * Before an updated card is saved over its file: the file as it looks now is copied beside it, once, under "<name> (older
 * look)". Gives that name, or null when there is nothing to keep. Throws when the copy could not be made: then nothing is
 * to be written over.
 */
export async function keepOlderFile(name: string, saving: Project, store: OlderFileStore): Promise<string | null> {
  if (!ids(UPDATED).includes(saving.id)) return null;
  const taken = new Set((await store.names()).map((n) => n.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return null;
  const bytes = await store.read(name);
  let there: Project;
  try {
    there = unpackProject(bytes).project;
  } catch {
    return null; // (not a card that can be opened: nothing this program could give back)
  }
  if (there.id !== saving.id || older(there) <= older(saving)) return null;
  let copy = '';
  for (let i = 1; !copy || taken.has(copy.toLowerCase()); i++) copy = sanitizeProjectName(`${name.slice(0, 60)} (older look${i > 1 ? ` ${i}` : ''})`);
  await store.write(copy, bytes);
  remember(UPDATED, saving.id, false);
  return copy;
}
