/**
 * Project save/load (zip with project.json + assets), backend storage, autosave, photo import.
 * OWNER: project/IO agent. PLACEHOLDER — the function names/signatures below are the agreed API
 * (menus, dialogs and drag&drop call them). Implement them; keep the signatures.
 */
import type { AssetMeta } from '../model/types';

export interface SavedProjectInfo {
  name: string;
  updatedAt: number;
  size: number;
}

/** Save to the backend under the project's current saved name (asks for a name the first time). */
export async function saveProject(): Promise<void> {
  throw new Error('saveProject not implemented yet');
}

/** Save under a new name (backend). */
export async function saveProjectAs(name: string): Promise<void> {
  void name;
  throw new Error('saveProjectAs not implemented yet');
}

/** Download the current project as a .xmascard file (browser download). */
export async function downloadProjectFile(): Promise<void> {
  throw new Error('downloadProjectFile not implemented yet');
}

/** Open a .xmascard file chosen by the user. */
export async function openProjectFile(file: File): Promise<void> {
  void file;
  throw new Error('openProjectFile not implemented yet');
}

export async function listBackendProjects(): Promise<SavedProjectInfo[]> {
  return [];
}

export async function loadProjectFromBackend(name: string): Promise<void> {
  void name;
  throw new Error('loadProjectFromBackend not implemented yet');
}

export async function deleteBackendProject(name: string): Promise<void> {
  void name;
}

/**
 * Import photos (files from a picker, drag&drop or paste) as source assets of the project.
 * Returns their metas. Callers usually open the cutting mat on the first one.
 */
export async function importPhotos(files: File[]): Promise<AssetMeta[]> {
  void files;
  return [];
}

/** Starts periodic autosave (IndexedDB) of the current project. Idempotent. */
export function startAutosave(): void {}

/** If an autosave newer than the last explicit save exists, offers/performs restore. */
export async function restoreAutosaveIfAny(): Promise<boolean> {
  return false;
}
