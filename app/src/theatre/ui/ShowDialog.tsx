/** File > Put on a show: who plays, then one press. */
import { openExportOn, openSendOn } from '../../export/opening';
import { useStore } from '../../state/store';
import { Button, Dialog, DialogCloseButton } from '../../ui/kit';
import '../../ui/dialogs/dialogs.css';
import { putOnShow } from '../show';
import { CastList } from './CastList';

export function startShow(): void {
  const { project, closeDialog } = useStore.getState();
  closeDialog();
  void putOnShow(project, {
    onChange: () => useStore.getState().openDialog('show'),
    onFilm: () => {
      openExportOn('send');
      openSendOn('show');
      useStore.getState().openDialog('export');
    },
  });
}

export default function ShowDialog() {
  const close = useStore((s) => s.closeDialog);
  return (
    <Dialog
      title="Put on a show"
      onClose={close}
      width={520}
      footer={
        <>
          <DialogCloseButton variant="plain">Cancel</DialogCloseButton>
          <Button variant="primary" size="lg" autoFocus onClick={startShow}>
            Start the show
          </Button>
        </>
      }
    >
      <p className="pk-dlg-hint">The things on your card act a little play in a toy theatre. The card itself is not changed. It is silent here; the film of it has sound.</p>
      <CastList />
    </Dialog>
  );
}
