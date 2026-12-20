/**
 * The editing-mode switch (DOC-092): a three-part control in the status bar, Dry fit / Stuck down / For keeps. Picking one is
 * one undoable step labelled with the mode (DOC-091). With no mode chosen yet, the part for the derived mode is lit.
 * Also listens for the "tug" warning (a refused move in For keeps) and says it on the status line.
 */
import { useEffect } from 'react';
import { useStore } from '../../state/store';
import { EDIT_MODES, EDIT_MODE_NAME, EDIT_MODE_TIP, TUG_MESSAGE, onTug, storedMode, type EditMode } from '../../state/mode';
import { Setting } from '../level/Setting';

export function setEditMode(mode: EditMode): void {
  const s = useStore.getState();
  if (storedMode(s.project) === mode) return;
  s.updateProject((d) => {
    d.editMode = mode;
  }, { label: EDIT_MODE_NAME[mode] });
}

/** `shown` = the mode that is lit now (the chosen one, else the derived one the status chip shows). */
export function ModeSwitch({ shown }: { shown: EditMode }) {
  useEffect(
    () =>
      onTug(() => {
        const ui = useStore.getState().ui;
        useStore.setState({ ui: { ...ui, status: TUG_MESSAGE } });
      }),
    [],
  );
  return (
    <Setting level="simple">
      <span className="pk-mode-switch" role="radiogroup" aria-label="Editing mode" data-testid="mode-switch">
        {EDIT_MODES.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={m === shown} className={`pk-mode-opt${m === shown ? ' on' : ''}`} title={EDIT_MODE_TIP[m]} data-testid={`mode-${m}`} onClick={() => setEditMode(m)}>
            {EDIT_MODE_NAME[m]}
          </button>
        ))}
      </span>
    </Setting>
  );
}
