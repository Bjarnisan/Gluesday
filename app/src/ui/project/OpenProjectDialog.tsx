/** Open a saved project. OWNER: project/IO agent. PLACEHOLDER. */
import { useStore } from '../../state/store';
import { Dialog } from '../kit';

export function OpenProjectDialog() {
  const close = useStore((s) => s.closeDialog);
  return (
    <Dialog title="Open card" onClose={close}>
      <p>No saved cards yet.</p>
    </Dialog>
  );
}
