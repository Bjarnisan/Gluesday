/**
 * The card maker, task by task (SKL-02; model/tasks.ts), under the overall Skill slider of "Every piece": a line in plain
 * words when some tasks have a level of their own (at both interface levels, no control in it), and in All settings a
 * folded part with one fader per task. A fader not moved follows the overall one; a moved one shows where that is with a
 * notch, and let go next to the notch it follows again (SKL-09).
 */
import { useState } from 'react';
import { formatSkill, skillName } from '../../model/skill';
import { FOLLOW_SNAP, TASKS_OF_THE_MAKER } from '../../model/tasks';
import type { PieceDefaults, TaskChannel } from '../../model/types';
import { endCoalesce, useStore } from '../../state/store';
import { clearTaskLevels, setTaskLevel } from '../../state/pieceDefaults';
import { Button, Slider } from '../kit';
import type { ThumbFxKey } from '../kit/thumbFx';
import { ovrLabel, storedCollapse } from './controls';
import { ALL_FOLLOW, ALL_FOLLOW_HINT, TASKS_INTRO, TASKS_TITLE, taskDiffLine, tasksSetNote, taskSetStatus } from './taskText';

/** Under the overall slider: which tasks differ from it. Nothing when none does. */
export function TaskDiffLine(props: { defaults: PieceDefaults | undefined }) {
  const line = taskDiffLine(props.defaults?.tasks);
  return line ? <p className="pp-desc sp-every-note sp-task-diff">{line}</p> : null;
}

/** What the knob of each fader shows: the task itself, done badly at the left end and perfectly at the right. */
export const TASK_FX: Record<TaskChannel, ThumbFxKey> = { cutting: 'skill', gluing: 'skillGluing', lettering: 'skillLettering', materials: 'skillMaterials', tidiness: 'skillTidiness', taping: 'skillTaping', placing: 'skillPlacing' };

const KEY = 'pp-collapsed:style-tasks';

/** `overall`: the level of the slider above. */
export function TaskFaders(props: { defaults: PieceDefaults | undefined; overall: number }) {
  const { overall } = props;
  const tasks = props.defaults?.tasks;
  const [open, setOpen] = useState(() => storedCollapse(KEY) === false);
  const set = Object.keys(tasks ?? {}).length;
  const toggle = () => {
    setOpen(!open);
    try {
      localStorage.setItem(KEY, open ? '1' : '0');
    } catch {
      /* ignore */
    }
  };
  // (read at release, not from the render: the last move of the drag may not be drawn yet)
  const letGo = (task: TaskChannel) => {
    const d = useStore.getState().project.pieceDefaults;
    const v = d?.tasks?.[task];
    const snapped = v !== undefined && Math.abs(v - overall) <= FOLLOW_SNAP + 1e-9;
    if (snapped) setTaskLevel(task, undefined, { coalesce: true });
    endCoalesce();
    // (the drag's status line was written at its first move: say where it ended)
    if (v !== undefined) useStore.getState().setUi({ status: taskSetStatus(task, snapped ? undefined : v) });
  };
  return (
    <div className="sp-tasks">
      <button type="button" className="pp-sec-toggle sp-tasks-toggle" aria-expanded={open} onClick={toggle}>
        <span className={`pp-caret ${open ? '' : 'is-collapsed'}`} aria-hidden>
          ▾
        </span>
        {TASKS_TITLE}
        {set > 0 && <span className="sp-tasks-count">{tasksSetNote(set)}</span>}
      </button>
      {open && (
        <div className="sp-tasks-body">
          <p className="pp-desc sp-every-note">{TASKS_INTRO}</p>
          {TASKS_OF_THE_MAKER.map((t) => {
            const own = tasks?.[t.id];
            return (
              <div key={t.id} className="sp-task" data-task={t.id} data-own={own !== undefined ? 'true' : undefined}>
                <Slider
                  label={ovrLabel(t.name, own !== undefined, () => setTaskLevel(t.id, undefined), 'Set for this task: click to follow the overall skill again')}
                  ariaLabel={t.name}
                  fx={TASK_FX[t.id]}
                  value={own ?? overall}
                  mark={own !== undefined ? overall : undefined}
                  min={0}
                  max={1}
                  step={0.01}
                  format={own !== undefined ? formatSkill : (v) => `follows: ${skillName(v)}`}
                  valueText={formatSkill}
                  hint={t.what}
                  onGesture={(on) => (on ? undefined : letGo(t.id))}
                  onChange={(v) => void setTaskLevel(t.id, v, { coalesce: true })}
                />
              </div>
            );
          })}
          <Button size="sm" disabled={!set} onClick={clearTaskLevels} title={ALL_FOLLOW_HINT}>
            {ALL_FOLLOW}
          </Button>
        </div>
      )}
    </div>
  );
}
