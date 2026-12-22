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
const picture = (p: Project): Promise<Blob> => (p.crease ? engine.exportPng(1, 'final', cutOut(p)) : engine.exportPng(1));

/** Saves the card to the Downloads folder; returns the file name. */
export async function savePicture(project: Project): Promise<string> {
  const url = URL.createObjectURL(await picture(project));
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
 */
export async function keepCard(): Promise<void> {
  try {
    if ((await refreshAiStatus()).state !== 'online') return;
    const { savedName, project } = useStore.getState();
    const base = sanitizeProjectName(project.name) || 'Card';
    let name = savedName ?? base;
    if (!savedName) {
      const taken = new Set((await listBackendProjects()).map((p) => p.name.toLowerCase()));
      for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${base} ${i}`;
    }
    await saveProjectAs(name);
  } catch {
    /* the picture is saved; that is what was asked for */
  }
}