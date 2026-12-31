/**
 * Grain section (CUT-107): the direction the sheet's fibres run in the piece, shown and editable. Section level "all". A copy cut
 * with the template quarter-turned on the sheet (low skill) arrives here with its grain turned 90 degrees. Off = the sheet's own
 * grain (the layer has no grainAngle, outputs unchanged); on = a grain angle written to layer.grainAngle (radians, -90..90 deg
 * in the panel). Every edit is one undo step (dragging coalesces).
 */
import type { Layer } from '../../model/types';
import { wrapGrainAngle } from '../../model/grain';
import { Slider, Toggle } from '../kit';
import { Section } from './controls';
import { Setting } from '../level/Setting';
import { editLayers } from './layerOps';
import { useWho } from './who';

const RAD = Math.PI / 180;

/** The grain angle of a layer in degrees (-90..90), or undefined when the layer has none (the sheet's own grain). */
export function grainDegOf(l: Pick<Layer, 'grainAngle'>): number | undefined {
  return Number.isFinite(l.grainAngle) ? Math.round(wrapGrainAngle(l.grainAngle as number) / RAD) : undefined;
}

/** Sets (deg a number, -90..90) or clears (undefined) the grain angle of the given layers: one undo step. */
export function setGrainAngle(ids: string[], deg: number | undefined, label: string, coalesce?: string): void {
  const v = deg === undefined ? undefined : wrapGrainAngle(Math.min(90, Math.max(-90, deg)) * RAD);
  editLayers(
    ids,
    (l) => {
      if (v === undefined) delete l.grainAngle;
      else l.grainAngle = v;
    },
    label,
    coalesce,
  );
}

export function GrainSection(props: { layers: Layer[] }) {
  const { layers } = props;
  const ids = useWho(layers);
  const degs = layers.map(grainDegOf);
  const set = degs.some((d) => d !== undefined);
  const first = degs.find((d) => d !== undefined) ?? 0;
  const mixed = degs.some((d) => d !== degs[0]);
  return (
    <Section title="Grain" id="grain" level="all" sectionChanged={set} className="pp-grain">
      <Setting level="more" changed={set}>
        <Toggle
          label="Set the grain by hand"
          checked={set}
          hint="Choose which way the fibres of the sheet run through this piece. Off follows the sheet's own grain."
          onChange={(on) => setGrainAngle(ids(), on ? 0 : undefined, on ? 'Set grain' : 'Reset grain')}
        />
      </Setting>
      {set && (
        <Setting level="more" changed>
          <Slider
            label="Grain angle"
            fx="rotation"
            value={first}
            min={-90}
            max={90}
            step={1}
            mark={0}
            typed
            mixed={mixed}
            ends={['-90°', '+90°']}
            format={(v) => `${Math.round(v)}°`}
            hint="The direction the paper fibres run in the piece. 90° is a quarter turn: tears and cuts follow the fibres a little."
            onChange={(v) => setGrainAngle(ids(), v, 'Grain angle', 'grain-angle')}
          />
        </Setting>
      )}
    </Section>
  );
}
