/** The Properties panel, once per kind of piece and for several pieces (props:image, props:text, ...). */
import { PropertiesPanel } from '../../../panels/PropertiesPanel';
import type { SurfaceFixture } from '../coverageKit';
import { setCard, type PieceKind } from './_project';

const kind = (id: string, title: string, pick: PieceKind[]): SurfaceFixture => ({
  id: `props:${id}`,
  title,
  render: () => {
    setCard(pick);
    return <PropertiesPanel />;
  },
  // the depth styles show Height at Simple as well: the ceiling holds there too
  also: [
    {
      name: 'on a depth style',
      render: () => {
        setCard(pick, 'diorama');
        return <PropertiesPanel />;
      },
    },
  ],
});

export const surfaces: SurfaceFixture[] = [
  kind('image', 'Photo piece', ['image']),
  kind('text', 'Lettering', ['text']),
  kind('shape', 'Paper shape', ['shape']),
  kind('tape', 'Tape', ['tape']),
  kind('glue', 'Glue smear layer', ['glue']),
  kind('multi', 'Several pieces', ['image', 'text']),
];
