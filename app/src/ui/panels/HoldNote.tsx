/**
 * Top of the selected-piece panel: one line saying whether the picked piece is Loose (dry fit), Glued, Taped or on foam
 * pads, and how to change it. With several picked: a count. Words come from holdState.ts (the same as the Layers list and
 * the status bar).
 */
import type { Layer, Project } from '../../model/types';
import { isStickable, pieceHold } from './holdState';

export function HoldNote({ project, layers }: { project: Pick<Project, 'styleId' | 'pieceDefaults'>; layers: Layer[] }) {
  if (!layers.length) return null;
  if (layers.length === 1) {
    const h = pieceHold(project, layers[0]);
    const stickable = isStickable(layers[0]);
    return (
      <div className={`pp-hold pp-hold-${h.kind}`} title={h.tip} data-testid="hold-note">
        <b>{h.text}</b>
        <span className="pp-hold-sub">{h.kind === 'loose' ? ' · dry fit: just laid down, nothing sticks it' : stickable ? ' · stuck down' : ''}</span>
        {stickable && <span className="pp-hold-sub"> (change under "Stuck down with")</span>}
      </div>
    );
  }
  const stickable = layers.filter(isStickable);
  if (!stickable.length) return null;
  const loose = stickable.filter((l) => pieceHold(project, l).kind === 'loose').length;
  return (
    <div className="pp-hold" title="Loose = a dry fit: laid down, nothing sticks it. Everything else is stuck down with glue, tape or foam pads." data-testid="hold-note">
      <b>{loose === 0 ? 'All stuck down' : loose === stickable.length ? 'All loose (dry fit)' : `${loose} loose, ${stickable.length - loose} stuck down`}</b>
    </div>
  );
}
