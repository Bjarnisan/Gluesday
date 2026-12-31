/**
 * Coarse app breadcrumbs for the log, from one store subscription (nothing per pointer move):
 *   ui.dialog changes, ui.status messages, ui.busy start/end (saving, exporting, AI…),
 *   the card being replaced (new / open / restore), project-style switches, UI theme switches.
 * Installed by the project lifecycle (installProjectLifecycle). Idempotent.
 */
import { useStore, type AppState } from '../state/store';
import { keepAwake, stir } from './awake';
import { log } from './log';

let installed = false;

function cardLine(s: AppState): string {
  const p = s.project;
  return `“${p.name}” (${p.layers.length} piece${p.layers.length === 1 ? '' : 's'}${s.savedName ? `, saved as “${s.savedName}”` : ', not saved yet'})`;
}

export function installBreadcrumbs(): void {
  if (installed) return;
  installed = true;
  let busySince = 0;
  useStore.subscribe((s, prev) => {
    keepAwake(!!s.ui.busy);
    stir(); // (whatever changes here is drawn, laid out or saved next: diag/awake.ts)
    try {
      if (s.ui.dialog !== prev.ui.dialog) log.info('ui', s.ui.dialog ? `dialog opened: ${s.ui.dialog}` : `dialog closed: ${prev.ui.dialog}`);
      if (s.ui.status !== prev.ui.status && s.ui.status) log.info('ui', `status: ${s.ui.status}`);
      if (s.ui.busy !== prev.ui.busy) {
        if (s.ui.busy) {
          if (!prev.ui.busy) busySince = Date.now();
          log.info('ui', `busy: ${s.ui.busy}`);
        } else if (prev.ui.busy) log.info('ui', `done: ${prev.ui.busy} (${((Date.now() - busySince) / 1000).toFixed(1)} s)`);
      }
      if (s.project.id !== prev.project.id) log.info('io', `card changed to ${cardLine(s)}`);
      else if (s.project.styleId !== prev.project.styleId) log.info('ui', `project style: ${prev.project.styleId} → ${s.project.styleId}`);
      if (s.ui.theme !== prev.ui.theme) log.info('ui', `UI theme: ${s.ui.theme}`);
      if (s.savedName !== prev.savedName && s.savedName && s.project.id === prev.project.id) log.info('io', `card saved as “${s.savedName}”`);
    } catch {
      /* breadcrumbs never break the app */
    }
  });
  const s = useStore.getState();
  log.info('io', `card at start: ${cardLine(s)}, UI theme ${s.ui.theme}`);
}
