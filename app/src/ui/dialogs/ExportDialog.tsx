/** Export to PNG/JPEG. OWNER: UI theme agent. PLACEHOLDER. */
import { useStore } from '../../state/store';
import { Button, Dialog } from '../kit';
import { engine } from '../../engine/Engine';

export function ExportDialog() {
  const close = useStore((s) => s.closeDialog);
  const name = useStore((s) => s.project.name);
  return (
    <Dialog title="Export" onClose={close}>
      <Button
        variant="primary"
        onClick={async () => {
          const blob = await engine.exportPng(1);
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = `${name}.png`;
          a.click();
        }}
      >
        Save PNG (300 dpi)
      </Button>
    </Dialog>
  );
}
