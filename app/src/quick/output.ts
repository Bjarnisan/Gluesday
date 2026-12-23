/** The two ways out of the quick card: a picture, or paper. The screens call these two functions and nothing else. */
import { refreshAiStatus } from '../ai/status';
import { engine } from '../engine/Engine';
import { cutOut } from '../crumple/record';
import type { Project } from '../model/types';
import { listBackendProjects, saveProjectAs } from '../project/io';
import { sanitizeProjectName } from '../project/zip';
import { useStore } from '../state/store';

const fileName = (s: string): string => s.trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').slice(0, 60) || 'card';

/** The whole card at print size (300 dpi). */
/** (A crumpled card without a table: see-through beyond its wavy edge.) */
const picture = (p: Project): Promise<Blob> => engine.exportPng(1, 'final', p.crease ? cutOut(p) : p);

/**
 * Saves the card to the Downloads folder; returns the file name. Null = the card was changed while its picture was made:
 * the engine draws with the pieces of the card that is open, so the picture may be of neither card and is not saved.
 */
export async function savePicture(project: Project): Promise<string | null> {
  const png = await picture(project);
  if (useStore.getState().project !== project) return null;
  const url = URL.createObjectURL(png);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${fileName(project.name)}.png`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return a.download;
}

/** Opens the browser's print window with the card in its true size on the sheet (the same way as File > Print). */
export async function printCard(project: Project): Promise<void> {
  await (await import('../ui/menus/printCard')).printCard(project);
}

/**
 * Keeps the card itself among "Cards I made", so that it can be opened again. Never over another card, never a question.
 * Without the program's own server there is no such list; then only the picture is saved.
 * `project` is the card the picture was made of. It is kept only while it is still the open card (a save takes the open
 * card with its own undo steps). True = it still is when this is done: what was saved is what is on screen.
 */
export async function keepCard(project: Project): Promise<boolean> {
  let shown = project;
  try {
    if ((await refreshAiStatus()).state !== 'online') return useStore.getState().project === shown;
    const { savedName } = useStore.getState();
    const base = sanitizeProjectName(project.name) || 'Card';
    let name = savedName ?? base;
    if (!savedName) {
      const taken = new Set((await listBackendProjects()).map((p) => p.name.toLowerCase()));
      for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${base} ${i}`;
    }
    // changed (or another card opened) while the picture was made or the list was read: that card is not the one shown
    if (useStore.getState().project !== project) return false;
    const saving = saveProjectAs(name);
    shown = useStore.getState().project; // (the save gives the open card the saved name)
    await saving;
  } catch {
    /* the picture is saved; that is what was asked for */
  }
  return useStore.getState().project === shown;
}