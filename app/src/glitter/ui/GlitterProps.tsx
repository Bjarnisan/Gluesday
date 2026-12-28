/**
 * Properties of a picked glitter layer (docs/GLITTER.md 1.7). A glitter layer has no position: its glitter lies in card
 * millimetres and no group move touches it, so the Position section is not shown for it.
 *
 *   Simple: Blow again and Remove glitter (side by side, first), what is stuck and loose, Colour (for the next pour).
 *   All adds: Pour more (the three buttons fit a small window without scrolling) and Flake size (for the next pour).
 */
import { useState } from 'react';
import { ChoiceChips, Button, Slider } from '../../ui/kit';
import { useStore } from '../../state/store';
import { setSpotSliders } from '../spots/make';
import { readSpots, spotCount, spotsGlueOf, type GlueSpots } from '../spots/record';
import { Section } from '../../ui/panels/controls';
import { Setting } from '../../ui/level/Setting';
import { setTool } from '../../ui/viewport/shortcuts';
import { useToolPrefs } from '../../ui/panels/toolPrefs';
import { blowGlitter, removeGlitter } from '../actions';
import { GLITTER_SIZES, type GlitterLayer, type GlitterSize } from '../model';
import { GLITTER_TEXT, approxCount } from '../text';
import { InkPicker } from './InkPicker';
import './glitter.css';

/** Glitter made by "Glitter on bright spots": its two sliders (they lay it again) and Remove. */
function SpotsProps(props: { layer: GlitterLayer; spots: GlueSpots }) {
  const { layer, spots } = props;
  const busy = useToolPrefs((s) => s.glitterBusy);
  // while the glitter is being laid the slider stays where the hand put it
  const [held, setHeld] = useState<{ many?: number; much?: number }>({});
  const move = (patch: { many?: number; much?: number }) => {
    setHeld((h) => ({ ...h, ...patch }));
    void setSpotSliders(layer.id, patch).then(() => setHeld({}));
  };
  const many = held.many ?? spots.many;
  const much = held.much ?? spots.much;
  const T = GLITTER_TEXT;
  return (
    <Section title={T.props.title} id="glitter-layer" level="simple" className="pp-glitter" chip="none">
      {spots.list.length > 0 && (
        <Setting level="simple">
        <Slider label={T.spots.many} fx="count" value={many} min={0} max={1} step={0.05} defaultValue={0.5} format={() => String(spotCount({ ...spots, many }))} hint={T.spots.manyHint} onChange={(v) => move({ many: v })} />
      </Setting>
      )}
      <Setting level="simple">
        <Slider label={T.spots.much} fx="size" value={much} min={0} max={1} step={0.05} defaultValue={0.5} format={(v) => `${Math.round(v * 100)}%`} hint={T.spots.muchHint} onChange={(v) => move({ much: v })} />
      </Setting>
      <Setting level="simple">
        <Button size="lg" variant="danger" icon="trash" disabled={busy !== null} title={T.props.removeHint} onClick={() => void removeGlitter(layer.id)}>
          {T.props.remove}
        </Button>
      </Setting>
    </Section>
  );
}

export function GlitterProps(props: { layer: GlitterLayer }) {
  const made = useStore((s) => spotsGlueOf(s.project, props.layer)?.spots);
  const spots = made && readSpots(made);
  return spots ? <SpotsProps layer={props.layer} spots={spots} /> : <HandProps layer={props.layer} />;
}

function HandProps(props: { layer: GlitterLayer }) {
  const { layer } = props;
  const ink = useToolPrefs((s) => s.glitterInk);
  const size = useToolPrefs((s) => s.glitterSize);
  const busy = useToolPrefs((s) => s.glitterBusy);
  const set = useToolPrefs((s) => s.set);
  const T = GLITTER_TEXT;
  const poured = layer.depositId !== null;
  return (
    <Section title={T.props.title} id="glitter-layer" level="simple" className="pp-glitter" chip="none">
      {/* the buttons come first and sit side by side, so they are in view without scrolling the panel on a small window */}
      <div className="gl-props-top">
        <Setting level="simple">
          <Button size="lg" icon="glitter" disabled={busy !== null || !poured} title={T.blowAgainHint} onClick={() => void blowGlitter()}>
            {T.blowAgain}
          </Button>
        </Setting>
        <Setting level="all">
          <Button
            size="lg"
            icon="brush"
            title={T.props.pourMoreHint}
            onClick={() => {
              set({ glitterStep: 'pour' });
              setTool('glitter');
            }}
          >
            {T.props.pourMore}
          </Button>
        </Setting>
        <Setting level="simple">
          <Button size="lg" variant="danger" icon="trash" disabled={busy !== null} title={T.props.removeHint} onClick={() => void removeGlitter(layer.id)}>
            {T.props.remove}
          </Button>
        </Setting>
      </div>
      {poured ? (
        <ul className="gl-props-counts">
          <li>{T.props.stuck(approxCount(layer.stats.held))}</li>
          {layer.stats.seam > 0 && <li>{T.props.caught(approxCount(layer.stats.seam))}</li>}
          <li>{T.props.loose(approxCount(layer.stats.stray))}</li>
          {layer.stats.offCard > 0 && <li>{T.props.gone(approxCount(layer.stats.offCard))}</li>}
        </ul>
      ) : (
        <p className="pp-desc">{T.props.empty}</p>
      )}
      <Setting level="simple">
        <div className="pp-sub">{T.props.nextColour}</div>
        <InkPicker value={ink} onChange={(id) => set({ glitterInk: id })} />
      </Setting>
      <Setting level="all">
        <div className="pp-sub">{T.size}</div>
        <ChoiceChips<GlitterSize>
          ariaLabel={T.size}
          value={size}
          columns={2}
          options={GLITTER_SIZES.map((s) => ({ value: s, label: T.sizes[s].label, hint: T.sizes[s].hint }))}
          onChange={(v) => set({ glitterSize: v })}
        />
      </Setting>    </Section>
  );
}
