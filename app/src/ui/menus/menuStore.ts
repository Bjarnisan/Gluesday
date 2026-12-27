/**
 * Small local UI state for the menus module: modals that are not part of the global DialogId
 * union (AI server status), which menu is open, and the text helpers for a health report (the
 * health poll itself is shared: ai/status.ts). OWNER: UI theme agent.
 * (The save-as name prompt belongs to the project module: io.saveProjectAsInteractive().)
 */
import { create } from 'zustand';
import type { Health } from '../../ai/client';
import { isWarming } from '../../ai/status';

export type LocalDialog = null | 'ai-status';

interface MenuUiState {
  local: LocalDialog;
  /** Which top menu is open (null = none). */
  openMenu: string | null;
  setLocal(d: LocalDialog): void;
  setOpenMenu(id: string | null): void;
}

export const useMenuUi = create<MenuUiState>((set) => ({
  local: null,
  openMenu: null,
  setLocal: (d) => set({ local: d }),
  setOpenMenu: (id) => set({ openMenu: id }),
}));

export const LOCAL_DIALOGS: Exclude<LocalDialog, null>[] = ['ai-status'];

export interface ModelInfo {
  available: boolean;
  loaded: boolean;
  /** The first request would still wait for it. */
  warming?: boolean;
  name: string;
  note?: string;
}

/** The models a health report lists (skipping empty entries). */
export function listModels(h: Health | null | undefined): [string, ModelInfo][] {
  if (!h?.models) return [];
  const out: [string, ModelInfo][] = [];
  for (const [k, m] of Object.entries(h.models)) {
    if (m && typeof m === 'object') out.push([k, m as ModelInfo]);
  }
  return out;
}

/** Short human summary of the AI server state. */
export function aiSummary(h: Health | null | undefined): { level: 'unknown' | 'off' | 'partial' | 'ready'; text: string } {
  if (h === undefined) return { level: 'unknown', text: 'AI: checking…' };
  if (h === null || !h.ok) return { level: 'off', text: 'AI offline' };
  if (h.ai === false) return { level: 'partial', text: 'AI not installed' };
  if (isWarming(h)) return { level: 'partial', text: 'AI warming up…' };
  const models = listModels(h).map(([, m]) => m);
  const avail = models.filter((m) => m.available).length;
  const dev = h.gpu ? 'GPU' : h.device || 'CPU';
  if (models.length && avail === models.length) return { level: 'ready', text: `AI ready · ${dev}` };
  if (avail > 0) return { level: 'partial', text: `AI ${avail}/${models.length} · ${dev}` };
  return { level: 'partial', text: `AI server up · no models` };
}
