/**
 * The sample card: the birthday card the quick composer makes at Weekend crafter (paper shapes and lettering only, no
 * photo). The older Christmas sample (./demo.ts, ?demo=1) stays as the second example and as the fixed card the browser
 * tests measure.
 */
import { composeCard } from '../../quick/composeCard';
import type { Project } from '../../model/types';
import { engine } from '../../engine/Engine';
import { useStore } from '../../state/store';
import { newId } from '../../util/random';

export function birthdayExample(): Project {
  return { ...(composeCard({ theme: 'birthday', skill: 'weekend', id: newId('p_'), now: Date.now() }) as Project), name: 'Birthday card' };
}

export async function loadBirthdayExample(): Promise<void> {
  const s = useStore.getState();
  s.setProject(birthdayExample(), { savedName: null });
  s.select([]);
  s.setUi({ status: 'Example card loaded — click a piece to edit it', tool: 'select' });
  await engine.whenIdle();
}
