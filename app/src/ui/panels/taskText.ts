/** The words of the task faders (TaskFaders.tsx). Pure, so they are tested as plain strings. */
import { skillName } from '../../model/skill';
import { TASKS_OF_THE_MAKER } from '../../model/tasks';
import type { TaskChannel, TaskLevels } from '../../model/types';

export const TASKS_TITLE = 'Each task on its own';
export const TASKS_INTRO = 'Left: messy. Right: neat. A task you have not moved follows the Skill slider above.';
export const ALL_FOLLOW = 'All follow Skill again';
export const ALL_FOLLOW_HINT = 'Forget the levels set for single tasks';
export const tasksSetNote = (n: number): string => ` (${n} set)`;

/** "Not all alike: Cutting is Master paper artist, Gluing is Daycare. The rest follow this slider." Empty when all do. */
export function taskDiffLine(tasks: TaskLevels | undefined): string {
  const own = TASKS_OF_THE_MAKER.filter((t) => tasks?.[t.id] !== undefined);
  if (!own.length) return '';
  const list = own.map((t) => `${t.name} is ${skillName(tasks![t.id]!)}`).join(', ');
  return `Not all alike: ${list}.${own.length < TASKS_OF_THE_MAKER.length ? ' The rest follow this slider.' : ''}`;
}

/** The status line when a fader is let go: "Gluing: Daycare. Ctrl+Z takes it back." (no level = it follows Skill again). */
export const taskSetStatus = (task: TaskChannel, v: number | undefined): string =>
  `${TASKS_OF_THE_MAKER.find((t) => t.id === task)!.name}${v === undefined ? ' follows Skill again' : `: ${skillName(v)}`}. Ctrl+Z takes it back.`;
