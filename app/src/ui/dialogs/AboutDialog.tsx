/** About / help. OWNER: UI theme agent. PLACEHOLDER. */
import { useStore } from '../../state/store';
import { Dialog } from '../kit';

export function AboutDialog() {
  const close = useStore((s) => s.closeDialog);
  return (
    <Dialog title="Cut & Paste Christmas" onClose={close}>
      <p>Make Christmas cards that look printed, cut out by hand and glued together.</p>
    </Dialog>
  );
}
