/** Local AI asset generation. OWNER: AI frontend agent. PLACEHOLDER. */
import { useStore } from '../../state/store';
import { Dialog } from '../kit';

export function GenerateDialog() {
  const close = useStore((s) => s.closeDialog);
  return (
    <Dialog title="Make an asset with AI" onClose={close}>
      <p>Coming soon.</p>
    </Dialog>
  );
}
