/**
 * Entry points other modules use to open the AI workspaces. OWNER: AI frontend agent.
 * Keep these signatures.
 */
import { useStore } from '../../state/store';

/** Open the cutting mat on a source asset (new cut-out) or on an existing image layer (re-cut / edit mask). */
export function openCuttingMat(opts: { assetId?: string; layerId?: string } = {}): void {
  useStore.getState().openDialog('cutting-mat', opts);
}

/** Open the AI asset generator. */
export function openGenerate(opts: { prompt?: string } = {}): void {
  useStore.getState().openDialog('generate', opts);
}
