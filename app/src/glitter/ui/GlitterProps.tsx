/**
 * Properties of a picked glitter layer (docs/GLITTER.md 1.7). A glitter layer has no position: its glitter lies in card
 * millimetres and no group move touches it, so the Position section is not shown for it.
 *
 *   Simple: Blow again and Remove glitter (side by side, first), what is stuck and loose, Colour (for the next pour).
 *   All adds: Pour more (the three buttons fit a small window without scrolling) and Flake size (for the next pour).
 */
import { ChoiceChips, Button } from '../../ui/kit';
import { Section } from '../../ui/panels/controls';
import { Setting } from '../../ui/level/Setting';
import { setTool } from '../../ui/viewport/shortcuts';
import { useToolPrefs } from '../../ui/panels/toolPrefs';
import { blowGlitter, removeGlitter } from '../actions';
import { GLITTER_SIZES, type GlitterLayer, type GlitterSize } from '../model';
import { GLITTER_TEXT, approxCount } from '../text';
import { InkPicker } from './InkPicker';
import './glitter.css';

export function GlitterProps(props: { layer: GlitterLayer }) {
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
