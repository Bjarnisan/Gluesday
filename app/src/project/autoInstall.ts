/**
 * Fallback install of the project lifecycle (autosave + restore offer, Ctrl+S / Ctrl+Shift+S /
 * Ctrl+O, drop handling, reference-library host). App.tsx should call useProjectLifecycle(); until
 * it does, importing any project UI module (OpenProjectDialog, ReferencesPanel - both are part of
 * the app shell) schedules the same idempotent install right after the first render.
 * Not in tests/vitest (no window) and not on pages that never import the project UI.
 */
import { installProjectLifecycle } from './lifecycle';

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  setTimeout(() => installProjectLifecycle(), 0);
}

export {};
