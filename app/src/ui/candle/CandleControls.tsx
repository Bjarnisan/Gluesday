/** The candle's switch (top of the Render tab: nothing changes the picture more), a window's tissue, "glued behind the card", and the note while looking behind it. */
import { TISSUES, TISSUE_YELLOW, candleOf, isBehind, type WindowLayer } from '../../model/candle';
import type { Layer } from '../../model/types';
import { useStore } from '../../state/store';
import { Button, ColorSwatch, Panel, Slider, Toggle } from '../kit';
import { LevelScope } from '../level/LevelScope';
import { Setting } from '../level/Setting';
import { Section } from '../panels/controls';
import { cardIsDark, setBehind, setBehindView, setCandle, setCandleLight, setTissue, startWindow, thinnerHelps, makeCardThin } from './ops';
import './candle.css';
import { useWho } from '../panels/who';

export function CandleSetting() {
  const candle = useStore((s) => s.project.candle);
  const thick = useStore((s) => !!s.project.candle?.on && cardIsDark(s.project));
  const thinner = useStore((s) => thinnerHelps(s.project));
  const { on, light } = candleOf({ candle });
  return (
    <LevelScope id="scene-candle" title="Candle" level="simple">
      <Panel title="Candle" seed="candle" className="pp-section sc-sec">
      <Setting level="simple">
        <Toggle label="Candle behind the card" checked={on} onChange={setCandle} hint="Turns the lamp off and lights a candle behind the card: thin paper glows, thick card stays dark, windows shine" />
        {thick && (
          <div className="cd-thick" data-testid="candle-thick">
            <p className="pp-desc">{thinner ? 'This card is thick. A window lets the candle shine.' : 'Hardly any light comes through this card. A window lets the candle shine.'}</p>
            <div className="cd-two">
              <Button variant="primary" onClick={startWindow} title="Freehand cut: draw a loop on the card and it becomes a hole">Cut a window</Button>
              {thinner && <Button variant="plain" onClick={makeCardThin} title="Makes the card itself of thin office paper, in the same colour. The pieces on it stay as they are.">Use thinner paper</Button>}
            </div>
          </div>
        )}
      </Setting>
      {on && (
        <Setting level="more" changed={light !== candleOf({}).light}>
            <Slider label="Candle light" fx="roomLight" value={light} min={0} max={1} step={0.01} ends={['Dim', 'Bright']} format={(v) => `${Math.round(v * 100)}%`} hint="How brightly the candle burns" onChange={setCandleLight} />
        </Setting>
      )}
      </Panel>
    </LevelScope>
  );
}

/** What is behind a window: nothing, or tissue paper of a colour. */
export function TissuePick(props: { value: string | null; onChange(c: string | null): void }) {
  return (
    <div className="tb-colour">
      <ColorSwatch color={props.value ?? TISSUE_YELLOW} swatches={[...TISSUES]} onChange={props.onChange} label="Tissue paper colour" className={props.value ? undefined : 'cd-no-tissue'} />
      <Button size="sm" variant={props.value ? 'plain' : 'chip'} active={!props.value} onClick={() => props.onChange(props.value ? null : TISSUE_YELLOW)} title="Nothing behind the window: you look straight through">
        open hole
      </Button>
    </div>
  );
}

export function WindowTissue(props: { layer: WindowLayer }) {
  return (
    <Setting level="simple">
      <div className="pp-sub">Tissue paper behind the window</div>
      <TissuePick value={props.layer.window.tissue} onChange={(c) => setTissue(props.layer.id, c)} />
    </Setting>
  );
}

export function BehindSection(props: { layers: Layer[] }) {
  const { layers } = props;
  const view = useStore((s) => s.ui.behindView);
  const on = layers.every(isBehind);
  const who = useWho(layers);
  return (
    <Section title="Behind the card" id="behind" level={on ? 'simple' : 'all'} sectionChanged={on} className="pp-behind">
      <Setting level={on ? 'simple' : 'more'} changed={on}>
        <Toggle label="Glue behind the card" checked={on} onChange={(v) => setBehind(who(), v)} hint="A secret: by day nobody sees it. With a candle behind the card it shows through thin paper and in windows." />
        {on && (
          <Button size="sm" active={view} onClick={() => setBehindView(!view)}>
            {view ? 'Back to the front' : 'Look behind the card'}
          </Button>
        )}
      </Setting>
    </Section>
  );
}

/** Over the card while its back is shown: where you are, and the way out. */
export function BehindNote() {
  const on = useStore((s) => s.ui.behindView);
  if (!on) return null;
  return (
    <div className="cd-note vp-ui" role="status" onPointerDown={(e) => e.stopPropagation()}>
      <span>Behind the card. What you add now is glued here.</span>
      <Button size="sm" onClick={() => setBehindView(false)}>Back to the front</Button>
    </div>
  );
}
