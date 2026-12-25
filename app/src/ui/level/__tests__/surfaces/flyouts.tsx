/** The options that open beside a tool of the tool strip. */
import { Toolbar } from '../../../panels/Toolbar';
import { useStore } from '../../../../state/store';
import type { ToolId } from '../../../../state/store';
import type { SurfaceFixture } from '../coverageKit';
import { setCard } from './_project';

const flyout = (id: string, title: string, tool: ToolId): SurfaceFixture => ({
  id: `flyout:${id}`,
  title,
  render: () => {
    setCard();
    useStore.getState().setUi({ tool });
    return <Toolbar />;
  },
  only: 'tb-flyout',
});

export const surfaces: SurfaceFixture[] = [
  flyout('shape', 'Shape flyout', 'shape'),
  flyout('freehand', 'Freehand cut flyout', 'lasso'),
  flyout('tape', 'Tape flyout', 'tape'),
  flyout('glue', 'Glue flyout', 'glue'),
  flyout('glitter', 'Glitter flyout', 'glitter'),
  flyout('text', 'Letters flyout', 'text'),
  flyout('hole', 'Holes flyout', 'hole'),
];
