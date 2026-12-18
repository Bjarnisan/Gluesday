/**
 * App-level project lifecycle. App.tsx calls `useProjectLifecycle()` once (and the project UI
 * modules schedule `installProjectLifecycle()` as a fallback, see autoInstall.ts):
 *  - starts the 20 s IndexedDB autosave and offers to restore unsaved work from the last session
 *  - lettering follows a project-style switch (font + palette, unless picked by hand; styleFollow.ts)
 *  - keyboard shortcuts: Ctrl+S save, Ctrl+Shift+S save as, Ctrl+O open dialog
 *  - warns before closing the tab with changes that are not even autosaved
 *  - window-level drop fallback: a dropped .gluesday (or older .xmascard) opens; dropped photos nobody else handled
 *    are imported and the cutting mat opens on the first one
 */
import { useEffect } from 'react';
import { useStore } from '../state/store';
import { hasUnautosavedChanges, restoreAutosaveIfAny, startAutosave } from './autosave';
import { importPhotos, openProjectFile, saveProject, saveProjectAsInteractive } from './io';
import { isImageFile, isProjectFile } from './photos';
import { mountReferenceLibraryHost } from '../ui/references/ReferenceLibrary';
import { installDevHooks } from './devHooks';
import { installStyleFollow } from './styleFollow';

function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return el.isContentEditable || el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['checkbox', 'radio', 'range', 'button'].includes((el as HTMLInputElement).type));
}

function onKey(e: KeyboardEvent): void {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 's') {
    e.preventDefault(); // never show the browser's "save page" dialog
    if (e.repeat) return;
    if (e.shiftKey) void saveProjectAsInteractive();
    else void saveProject();
  } else if (k === 'o' && !e.shiftKey) {
    e.preventDefault();
    if (e.repeat || isTypingTarget(e.target)) return;
    useStore.getState().openDialog('open-project');
  }
}

function onBeforeUnload(e: BeforeUnloadEvent): void {
  if (hasUnautosavedChanges()) {
    e.preventDefault();
    e.returnValue = '';
  }
}

function hasFiles(e: DragEvent): boolean {
  return !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
}

function onDragOver(e: DragEvent): void {
  // Prevent the browser from navigating away to a dropped file anywhere in the app.
  if (hasFiles(e)) e.preventDefault();
}

function onDrop(e: DragEvent): void {
  if (!hasFiles(e)) return;
  const handled = e.defaultPrevented;
  e.preventDefault();
  if (handled) return; // a panel/viewport handled it
  const files = [...(e.dataTransfer?.files ?? [])];
  const proj = files.find(isProjectFile);
  if (proj) {
    void openProjectFile(proj).catch(() => {});
    return;
  }
  if (files.some(isImageFile)) {
    void importPhotos(files).then((metas) => {
      if (metas[0]) useStore.getState().openDialog('cutting-mat', { assetId: metas[0].id });
    });
  }
}

let installedOnce = false;

/**
 * Installs the lifecycle for the whole page. Idempotent; listeners stay for the page's lifetime.
 * Called by useProjectLifecycle(), and (as a fallback, so the app works even before App.tsx calls
 * the hook) scheduled when the project UI modules are first imported - see autoInstall.ts.
 */
export function installProjectLifecycle(): void {
  if (installedOnce || typeof window === 'undefined') return;
  installedOnce = true;
  installDevHooks();
  installStyleFollow();
  startAutosave();
  void restoreAutosaveIfAny();
  mountReferenceLibraryHost();
  window.addEventListener('keydown', onKey);
  window.addEventListener('beforeunload', onBeforeUnload);
  window.addEventListener('dragover', onDragOver);
  window.addEventListener('drop', onDrop);
}

export function isProjectLifecycleInstalled(): boolean {
  return installedOnce;
}

/** Install once for the whole app (App.tsx). */
export function useProjectLifecycle(): void {
  useEffect(() => {
    installProjectLifecycle();
  }, []);
}