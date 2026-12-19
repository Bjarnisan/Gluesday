/**
 * Properties of a picked glitter layer (docs/GLITTER.md 1.7). A glitter layer has no position: its glitter lies in card
 * millimetres and no group move touches it, so the Position section is not shown for it.
 *
 *   Simple: Colour (for the next pour), Blow again, Remove glitter.
 *   All adds: Flake size (for the next pour) and Pour more.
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
          columns={3}
          options={GLITTER_SIZES.map((s) => ({ value: s, label: T.sizes[s].label, hint: T.sizes[s].hint }))}
          onChange={(v) => set({ glitterSize: v })}
        />
      </Setting>
      <Setting level="simple">
        <div className="gl-props-actions">
          <Button size="lg" icon="glitter" disabled={busy !== null || !poured} title={T.blowAgainHint} onClick={() => void blowGlitter()}>
            {T.blowAgain}
          </Button>
        </div>
      </Setting>
      <Setting level="all">
        <div className="gl-props-actions">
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
        </div>
      </Setting>
      <Setting level="simple">
        <div className="gl-props-actions">
          <Button size="lg" variant="danger" icon="trash" disabled={busy !== null} title={T.props.removeHint} onClick={() => void removeGlitter(layer.id)}>
            {T.props.remove}
          </Button>
        </div>
      </Setting>
    </Section>
  );
}
