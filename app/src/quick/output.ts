/**
 * The two ways out of the quick card: a picture, or paper. The screens call these two functions and nothing else, so the
 * export work (app/src/export on team/print-send: planExport + makeFile, choice 'home') can take over inside them.
 */
import { refreshAiStatus } from '../ai/status';
import { engine } from '../engine/Engine';
import type { Project } from '../model/types';
import { listBackendProjects, saveProjectAs } from '../project/io';
import { sanitizeProjectName } from '../project/zip';
import { useStore } from '../state/store';

const fileName = (s: string): string => s.trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').slice(0, 60) || 'card';

/** The whole card at print size (300 dpi). */
const picture = (): Promise<Blob> => engine.exportPng(1);

/** Saves the card to the Downloads folder; returns the file name. */
export async function savePicture(project: Project): Promise<string> {
  const url = URL.createObjectURL(await picture());
  const a = document.createElement('a');
  a.href = url;
  a.download = `${fileName(project.name)}.png`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return a.download;
}

/** Opens the browser's print window with the card in its true size on the sheet. */
export async function printCard(project: Project): Promise<void> {
  const url = URL.createObjectURL(await picture());
  const { widthPx, heightPx, dpi } = project.canvas;
  const mm = (px: number): string => `${((px / dpi) * 25.4).toFixed(2)}mm`;
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
  document.body.append(frame);
  const doc = frame.contentDocument!;
  const style = doc.createElement('style');
  style.textContent = `@page{size:${widthPx > heightPx ? 'landscape' : 'portrait'};margin:10mm}body{margin:0}img{display:block;width:${mm(widthPx)};height:${mm(heightPx)}}`;
  const img = doc.createElement('img');
  img.src = url;
  doc.head.append(style);
  doc.body.append(img);
  await img.decode();
  const done = (): void => {
    frame.remove();
    URL.revokeObjectURL(url);
  };
  frame.contentWindow!.addEventListener('afterprint', () => setTimeout(done, 500));
  frame.contentWindow!.focus();
  frame.contentWindow!.print();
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