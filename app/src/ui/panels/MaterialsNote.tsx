/**
 * One small "Materials" line under the Every piece skill slider: what the skill level gives you to work with, in plain
 * words (model/materials.ts). Read-only; skill never limits which paper, glue or tool you can pick.
 */
import { materialsLines } from '../../model/materials';

export function MaterialsNote(props: { skill: number }) {
  const m = materialsLines(props.skill);
  return (
    <p className="pp-desc sp-every-note" data-testid="materials-note">
      <b>Materials:</b> {m.paper} {m.glue} {m.blades} You can still pick any paper, glue or tool.
    </p>
  );
}
