/**
 * The outcome of every delete, by undo step id (DOC-149): redo and undo of a step show exactly what was seen. Steps keep
 * their id through undo, redo, save and reopen. In memory only: a step that came with an opened file has no entry, and its
 * outcome is chosen again from the same seed as an unhurried one.
 */
import type { ID } from '../model/types';
import type { Outcome } from './types';

/** More than the undo depth (150), so an entry never goes before its step. */
const MOST = 400;
const byStep = new Map<string, Map<ID, Outcome>>();

export function rememberOutcomes(stepId: string, outcomes: ReadonlyMap<ID, Outcome>): void {
  if (!stepId || !outcomes.size) return;
  byStep.delete(stepId);
  byStep.set(stepId, new Map(outcomes));
  while (byStep.size > MOST) byStep.delete(byStep.keys().next().value as string);
}
/** How each piece of a delete step left, or undefined. For the marks, the desk and For keeps. */
export const outcomesOf = (stepId: string): ReadonlyMap<ID, Outcome> | undefined => byStep.get(stepId);
export const forgetOutcomes = (): void => byStep.clear();
