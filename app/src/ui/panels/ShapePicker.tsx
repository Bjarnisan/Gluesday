/** The shape picker: the common shapes first, then one occasion's shapes at a time. Used by the flyout and the properties. */
import { useState, type ReactNode } from 'react';
import type { ShapeKind } from '../../model/types';
import { Select } from '../kit';
import { SHAPE_COMMON, SHAPE_GROUPS } from './shapeIcons';

const groupOf = (k: ShapeKind) => SHAPE_GROUPS.find((g) => g.kinds.includes(k))?.id;

export function ShapePicker(props: { value: ShapeKind; render: (k: ShapeKind) => ReactNode; gridClass: string; /** Whose shape it is: for another piece its own group is shown. */ of?: string; before?: ShapeKind[]; extra?: ReactNode }) {
  const own = groupOf(props.value);
  const [state, setState] = useState({ group: own ?? SHAPE_GROUPS[0].id, value: props.value, of: props.of });
  // a shape picked elsewhere brings its group into view
  if (state.of !== props.of) setState({ group: own ?? SHAPE_GROUPS[0].id, value: props.value, of: props.of });
  else if (state.value !== props.value) setState({ ...state, group: own ?? state.group, value: props.value });
  const group = SHAPE_GROUPS.find((g) => g.id === state.group) ?? SHAPE_GROUPS[0];
  return (
    <>
      <div className={props.gridClass}>{[...(props.before ?? []), ...SHAPE_COMMON].map(props.render)}{props.extra}</div>
      <Select value={group.id} hint="More shapes" options={SHAPE_GROUPS.map((g) => ({ value: g.id, label: g.label }))} onChange={(id) => setState({ group: id, value: props.value, of: props.of })} />
      <div className={props.gridClass}>{group.kinds.map(props.render)}</div>
    </>
  );
}
