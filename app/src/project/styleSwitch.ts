/**
 * The one way to switch the project style (style panel, Style menu, status bar chip...).
 * One undoable step: styleId + the style's card / lighting / finish. Layers keep their own
 * overrides; everything else follows the new style automatically, and lettering that still uses the
 * old style's font / palette follows too (project/styleFollow.ts watches the styleId change and
 * patches it into the same undo step).
 */
import type { Draft } from 'immer';
import type { Background } from '../model/types';
import { useStore } from '../state/store';
import { applyStyle } from '../model/factory';
import { getStyle } from '../model/styles';

export function applyProjectStyle(id: string): boolean {
  const s = useStore.getState();
  const cur = s.project;
  const style = getStyle(id);
  if (cur.styleId === style.id) {
    s.setUi({ status: `Already using the “${style.name}” style` });
    return false;
  }
  const next = applyStyle(cur, style.id);
  s.updateProject(
    (d) => {
      d.styleId = next.styleId;
      d.background = next.background as Draft<Background>;
      d.lighting = next.lighting;
      d.finish = next.finish;
    },
    { label: `Style: ${style.name}` },
  );
  const overridden = cur.layers.filter((l) => Object.values(l.look).some((sec) => sec && Object.keys(sec).length)).length;
  s.setUi({
    status: `Style “${style.name}” applied${overridden ? ` — ${overridden} piece${overridden > 1 ? 's' : ''} you changed by hand keep${overridden > 1 ? '' : 's'} those changes` : ''} (Ctrl+Z to go back)`,
  });
  return true;
}
