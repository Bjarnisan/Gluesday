/** Top menu bar (File / Edit / Style / AI / View / Help). OWNER: UI theme agent. PLACEHOLDER. */
import { useStore } from '../../state/store';
import { Button, CutoutTitle } from '../kit';

export function MenuBar() {
  const openDialog = useStore((s) => s.openDialog);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  return (
    <div className="menubar">
      <CutoutTitle text="Cut & Paste Christmas" size={22} />
      <Button onClick={() => openDialog('new-project')}>New</Button>
      <Button onClick={() => openDialog('cutting-mat')}>Cut out a photo</Button>
      <Button onClick={() => openDialog('generate')}>AI asset</Button>
      <Button onClick={undo}>Undo</Button>
      <Button onClick={redo}>Redo</Button>
      <Button onClick={() => openDialog('export')}>Export</Button>
    </div>
  );
}
