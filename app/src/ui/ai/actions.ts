/**
 * Entry points other modules use to open the AI workspaces. OWNER: AI frontend agent.
 * Keep these signatures (extra options are optional).
 */
import { useStore } from '../../state/store';

/**
 * Open the cutting mat on a source asset (new cut-out) or on an existing image layer (re-cut / edit mask).
 * With no options it shows the picture picker (project pictures / import / paste / drop).
 * `maskAssetId` pre-fills the selection (e.g. the mask that came with an AI-generated picture).
 * `returnTo: 'generate'` goes back to the AI generator when the mat is cancelled.
 */
export function openCuttingMat(opts: { assetId?: string; layerId?: string; maskAssetId?: string; returnTo?: 'generate' } = {}): void {
  useStore.getState().openDialog('cutting-mat', opts);
}

/** Open the AI asset generator. */
export function openGenerate(opts: { prompt?: string } = {}): void {
  useStore.getState().openDialog('generate', opts);
}

/** The paper a message about something that went wrong is written on. */
export const ERROR_PAPER = '#fde2dc';
