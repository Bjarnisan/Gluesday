/** Floating zoom / view controls in the viewport corner. OWNER: panels/viewport agent. */
import { memo } from 'react';
import { useStore } from '../../state/store';
import { Button, IconButton } from '../kit';
import { zoom100, zoomBy, zoomToFit } from './viewActions';

export const ViewControls = memo(function ViewControls() {
  const zoom = useStore((s) => s.ui.zoom);
  const showCutLines = useStore((s) => s.ui.showCutLines);
  const setUi = useStore((s) => s.setUi);
  const pct = Math.round(zoom * 100);
  return (
    <div className="vp-viewctl vp-ui" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <IconButton icon="scissors" size="sm" label="Show the cut lines of every piece" active={showCutLines} onClick={() => setUi({ showCutLines: !showCutLines })} />
      <span className="vp-viewctl-sep" />
      <IconButton icon="zoom-out" size="sm" label="Zoom out (Ctrl -)" onClick={() => zoomBy(0.8)} />
      <Button variant="plain" size="sm" className="vp-viewctl-pct" title="Zoom to 100% (Ctrl 1) — one card pixel per screen pixel" onClick={zoom100}>
        {pct}%
      </Button>
      <IconButton icon="zoom-in" size="sm" label="Zoom in (Ctrl +)" onClick={() => zoomBy(1.25)} />
      <IconButton icon="fit" size="sm" label="Fit the card in the window (Ctrl 0)" onClick={() => zoomToFit()} />
    </div>
  );
});
