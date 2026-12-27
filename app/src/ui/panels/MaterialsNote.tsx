/**
 * One small "Materials" line under the Every piece skill slider: what the skill level gives you to work with, in plain
 * words (model/materials.ts). Read-only; skill never limits which paper, glue or tool you can pick.
 */
import { materialsLines } from '../../model/materials';

/** `glue` and `blades`: the levels of the gluing and cutting tasks where they differ (model/tasks.ts). */
export function MaterialsNote(props: { skill: number; glue?: number; blades?: number }) {
  const m = { paper: materialsLines(props.skill).paper, glue: materialsLines(props.glue ?? props.skill).glue, blades: materialsLines(props.blades ?? props.skill).blades };
  return (
    <p className="pp-desc sp-every-note" data-testid="materials-note">
      <b>Materials:</b> {m.paper} {m.glue} {m.blades} You can still pick any paper, glue or tool.
    </p>
  );
}
