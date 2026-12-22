/** The other tabs of the right panel: Layers, Style, Render, Assets, Refs, and the row of tabs itself. */
import { AssetsPanel } from '../../../ai/AssetsPanel';
import { LayersPanel } from '../../../panels/LayersPanel';
import { RightPanel } from '../../../panels/RightPanel';
import { ScenePanel } from '../../../panels/scene/ScenePanel';
import { StylePanel } from '../../../panels/StylePanel';
import { ReferencesPanel } from '../../../references/ReferencesPanel';
import { useStore } from '../../../../state/store';
import type { SurfaceFixture } from '../coverageKit';
import { setCard } from './_project';

export const surfaces: SurfaceFixture[] = [
  {
    id: 'layers',
    title: 'Layers',
    render: () => {
      setCard(['shape']);
      return <LayersPanel />;
    },
  },
  {
    id: 'tabs',
    title: 'Tabs',
    render: () => {
      setCard();
      useStore.getState().setUi({ rightTab: 'layers' });
      return <RightPanel />;
    },
    only: 'rp-tabs',
  },
  {
    id: 'style',
    title: 'Style tab',
    render: () => {
      setCard();
      return <StylePanel />;
    },
    also: [
      {
        name: 'with a piece changed by hand (Reset all pieces to style shows)',
        render: () => {
          setCard([], 'cutglue', (l) => void (l.shape.look = { cut: { skill: 0.1 } }));
          return <StylePanel />;
        },
      },
    ],
  },
  {
    id: 'render',
    title: 'Render tab',
    render: () => {
      setCard();
      return <ScenePanel />;
    },
  },
  {
    id: 'assets',
    title: 'Assets',
    render: () => {
      setCard();
      return <AssetsPanel />;
    },
  },
  {
    id: 'refs',
    title: 'Refs',
    render: () => {
      setCard();
      return <ReferencesPanel />;
    },
  },
];
