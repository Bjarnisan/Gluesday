/** Cutting mat: AI selection + cut preview for a photo. OWNER: AI frontend agent. PLACEHOLDER. */
import { useStore } from '../../state/store';
import { Dialog } from '../kit';

export function CuttingMat() {
  const close = useStore((s) => s.closeDialog);
  return (
    <Dialog title="Cutting mat" onClose={close} width="90vw">
      <p>Coming soon: open a photo, click to select with AI, choose your scissors, cut it out.</p>
    </Dialog>
  );
}
