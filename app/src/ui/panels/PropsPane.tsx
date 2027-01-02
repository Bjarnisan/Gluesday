/**
 * The properties' place on the right, before anything is picked. What is in the panel (PropertiesPanel.tsx and all its sections) is not read at
 * the start: it comes first of all that comes later (util/later.tsx), and RightPanel makes it ready for the first click. A piece picked before that
 * is there gets its properties a moment later, in the same place; until then these words stay, and nothing is empty.
 */
import { useEffect, useState } from 'react';
import type { ID, Project } from '../../model/types';
import { later } from '../../util/later';
import { Panel } from '../kit';
import { GroupCard } from './GroupCard';
import { usePanelView } from './panelPick';

export const PropertiesPanel = later(() => import('./PropertiesPanel').then((m) => m.PropertiesPanel), 'first');

export const NothingPicked = ({ project, selection }: { project: Project; selection: ID[] }) => (
  <Panel tone="note" className="pp-none" seed="pp-none">
    <p>Click a piece on the card (or in the list) to change how it is cut, printed and glued.</p>
    <p className="pp-soft">Shift-click picks several — changes then apply to all of them. Drag on empty card to lasso-select. Right-click a piece for more.</p>
    <GroupCard project={project} selection={selection} />
  </Panel>
);

export function PropsPane() {
  const { project, selection } = usePanelView();
  const picked = project.layers.some((l) => selection.includes(l.id));
  const [there, setThere] = useState(PropertiesPanel.there);
  useEffect(() => {
    if (there || !picked) return;
    let gone = false;
    void PropertiesPanel.load().then(() => gone || setThere(true), () => {}); // (the helper was gone for a moment: asked again at the next pick)
    return () => void (gone = true);
  }, [there, picked, selection]);
  // (once it has shown a piece it stays: its own words for nothing picked are these)
  const [used, setUsed] = useState(false);
  const show = used || (picked && (there || PropertiesPanel.there()));
  useEffect(() => void (show && setUsed(true)), [show]);
  if (show) return <PropertiesPanel />;
  return (
    <>
      <span className="pp-anchor" aria-hidden />
      <NothingPicked project={project} selection={picked ? [] : selection} />
    </>
  );
}
