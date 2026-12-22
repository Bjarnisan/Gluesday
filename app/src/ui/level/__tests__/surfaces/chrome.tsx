/** The bars around the card. They never follow the Simple / All switch (UI-84): the ceilings only make growth visible. */
import { MenuBar } from '../../../menus/MenuBar';
import { StatusBar } from '../../../menus/StatusBar';
import { Toolbar } from '../../../panels/Toolbar';
import { ViewControls } from '../../../viewport/ViewControls';
import { useStore } from '../../../../state/store';
import type { SurfaceFixture } from '../coverageKit';
import { setCard } from './_project';

export const surfaces: SurfaceFixture[] = [
  {
    id: 'menubar',
    title: 'Menu bar strip',
    chrome: true,
    render: () => {
      setCard();
      return <MenuBar />;
    },
  },
  {
    id: 'statusbar',
    title: 'Status bar',
    chrome: true,
    render: () => {
      setCard();
      return <StatusBar />;
    },
  },
  {
    id: 'toolstrip',
    title: 'Tool strip',
    chrome: true,
    render: () => {
      setCard();
      useStore.getState().setUi({ tool: 'select' });
      return <Toolbar />;
    },
  },
  {
    id: 'viewbar',
    title: 'View bar',
    chrome: true,
    render: () => {
      setCard();
      return <ViewControls />;
    },
  },
];
