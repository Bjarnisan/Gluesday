/** Floating zoom / view controls in the viewport corner. OWNER: panels/viewport agent. */
import { memo } from 'react';
import { useStore } from '../../state/store';
import { Button, IconButton, Switch, type SwitchProps } from '../kit';
import { setRenderView } from '../menus/actions';
import { zoom100, zoomBy, zoomToFit } from './viewActions';

export const RENDER_SWITCH_HINT =
  "Render view: the card with the Render tab's lights, room and camera (R). Off: plain work light (on evenly lit cards the two look alike). Exports always use the full render.";
/** The tag shown above the switch while the Render view is off: on evenly lit cards the picture barely changes. */
export const WORK_LIGHT_TAG = 'Work light';
export const WORK_LIGHT_TAG_HINT = 'Render view is off: plain work light, no room, mood or camera effects. R or the Render switch turns it back on.';

/** The viewport's Render switch: visible "Render", accessible name "Render view", R, checked = ui.renderOn. */
export function renderSwitchProps(renderOn: boolean): SwitchProps {
  return { label: 'Render', ariaLabel: 'Render view', keyShortcut: 'R', checked: renderOn, onChange: setRenderView, hint: RENDER_SWITCH_HINT };
}

export const ViewControls = memo(function ViewControls() {
  const zoom = useStore((s) => s.ui.zoom);
  const showCutLines = useStore((s) => s.ui.showCutLines);
  const renderOn = useStore((s) => s.ui.renderOn);
  const setUi = useStore((s) => s.setUi);
  const pct = Math.round(zoom * 100);
  return (
    <div className="vp-viewctl vp-ui" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      {/* the view control that changes the picture most comes first */}
      <Switch size="sm" className="vp-render-switch" {...renderSwitchProps(renderOn)} />
      <span className="vp-viewctl-sep" />
      <IconButton icon="scissors" size="sm" label="Show the cut lines of every piece" active={showCutLines} onClick={() => setUi({ showCutLines: !showCutLines })} />
      <span className="vp-viewctl-sep" />
      <IconButton icon="zoom-out" size="sm" label="Zoom out (Ctrl -)" onClick={() => zoomBy(0.8)} />
      <Button variant="plain" size="sm" className="vp-viewctl-pct" title="Zoom to 100% (Ctrl 1) — one card pixel per screen pixel" onClick={zoom100}>
        {pct}%
      </Button>
      <IconButton icon="zoom-in" size="sm" label="Zoom in (Ctrl +)" onClick={() => zoomBy(1.25)} />
      <IconButton icon="fit" size="sm" label="Fit the card in the window (Ctrl 0)" onClick={() => zoomToFit()} />
      {/* while off: a small tag stuck above the switch (absolutely placed; last in the DOM so the switch stays the
          first control and first Tab stop), so the state shows even where the picture barely changes (evenly lit
          styles such as Cut & Glue). UI chrome inside the strip (.vp-ui): no canvas hit testing under it */}
      {!renderOn && (
        <span className="vp-worklight-tag" title={WORK_LIGHT_TAG_HINT}>
          {WORK_LIGHT_TAG}
        </span>
      )}
    </div>
  );
});
