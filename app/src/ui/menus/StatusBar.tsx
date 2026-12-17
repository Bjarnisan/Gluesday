/** Status bar. OWNER: UI theme agent. PLACEHOLDER. */
import { useStore } from '../../state/store';

export function StatusBar() {
  const status = useStore((s) => s.ui.status);
  const busy = useStore((s) => s.ui.busy);
  const zoom = useStore((s) => s.ui.zoom);
  return (
    <div className="statusbar">
      <span>{busy ?? status}</span>
      <span>{Math.round(zoom * 100)}%</span>
    </div>
  );
}
