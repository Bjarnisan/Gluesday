/** Left tool strip. OWNER: panels/viewport agent. PLACEHOLDER. */
import { useStore, type ToolId } from '../../state/store';
import { IconButton, type IconName } from '../kit';

const TOOLS: { id: ToolId; icon: IconName; label: string }[] = [
  { id: 'select', icon: 'select', label: 'Select / move (V)' },
  { id: 'pan', icon: 'pan', label: 'Pan (H / Space)' },
  { id: 'text', icon: 'text', label: 'Cut-out letters (T)' },
  { id: 'shape', icon: 'shape', label: 'Cut a paper shape (S)' },
  { id: 'lasso', icon: 'lasso', label: 'Freehand cut (L)' },
  { id: 'tape', icon: 'tape', label: 'Tape (P)' },
  { id: 'glue', icon: 'glue', label: 'Glue smear brush (G)' },
];

export function Toolbar() {
  const tool = useStore((s) => s.ui.tool);
  const setUi = useStore((s) => s.setUi);
  return (
    <div className="toolbar">
      {TOOLS.map((t) => (
        <IconButton key={t.id} icon={t.icon} label={t.label} active={tool === t.id} onClick={() => setUi({ tool: t.id })} />
      ))}
    </div>
  );
}
