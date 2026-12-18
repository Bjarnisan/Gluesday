/**
 * A good surface, used only by the coverage runner's own tests (a file starting with "_" is not picked up as a real
 * surface). It is also the model for a lane's fixture:
 *
 *   export const surface: SurfaceFixture = { id: 'props:image', title: 'Photo piece', render: () => <PropertiesPanel /> };
 *   // or several kinds of one panel:  export const surfaces: SurfaceFixture[] = [...]
 *
 * The runner renders `render()` once inside `<LevelOverride level="all">` and once at `"simple"`, so the fixture sets up the
 * project and selection itself (store state is read at render time) and returns the element.
 */
import { Select, Slider } from '../../../kit';
import { LevelRoot } from '../../LevelRoot';
import { Setting } from '../../Setting';
import { Section } from '../../../panels/controls';
import type { SurfaceFixture } from '../coverageKit';

const noop = () => {};

export const surface: SurfaceFixture = {
  id: 'selftest:good',
  title: 'Self test panel',
  render: () => (
    <LevelRoot id="props">
      <Section title="Paper" id="paper" level="simple" onReset={noop} canReset>
        <Setting level="simple">
          <Select label="Print" value="a" options={[{ value: 'a', label: 'Photo' }, { value: 'b', label: 'Halftone' }]} onChange={noop} />
        </Setting>
        <Setting level="simple">
          <Slider label="Paper colour" fx="age" value={0.5} min={0} max={1} onChange={noop} />
        </Setting>
        <Setting level="more">
          <Slider label="Age" fx="age" value={0.1} min={0} max={1} onChange={noop} />
        </Setting>
        <Setting level="more">
          <Slider label="Wrinkles" fx="wrinkles" value={0.2} min={0} max={1} onChange={noop} />
        </Setting>
        <Setting level="all">
          <Slider label="Dust" fx="noise" value={0.3} min={0} max={1} onChange={noop} />
        </Setting>
      </Section>
      <Section title="Height" id="height" level="all">
        <Setting level="all">
          <Slider label="Raise" fx="raised" value={0.3} min={0} max={1} onChange={noop} />
        </Setting>
      </Section>
    </LevelRoot>
  ),
};
