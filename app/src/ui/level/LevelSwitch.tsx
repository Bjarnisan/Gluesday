/**
 * The switch that chooses Simple or All settings (docs/SIMPLE_INTERFACE.md section 2). Off = Simple, on = All settings.
 *
 * The kit Switch at size `lg` (44 px high, 14 px text, a 44 x 24 slot and a hand-cut paper tab seeded from the label), with
 * the label "All settings" which is also its accessible name (the on / off state comes from aria-checked), the shortcut M
 * announced to assistive tech, and the hint of section 2. The menu bar mounts it (right cluster, left of undo), and the M
 * key and the View menu item (which also write the status line) call the same store.
 *
 * The switch announces itself (role switch), so it does not also write the status line.
 */
import { Switch } from '../kit';
import { useLevel } from './levelStore';
import { useInterfaceLevel } from './useInterfaceLevel';
import { LEVEL_KEY, SWITCH_HINT, SWITCH_LABEL, SWITCH_NAME } from './wording';
import './level.css';

export function LevelSwitch() {
  const { level } = useInterfaceLevel();
  return (
    <Switch
      label={SWITCH_LABEL}
      ariaLabel={SWITCH_NAME}
      hint={SWITCH_HINT}
      keyShortcut={LEVEL_KEY}
      size="lg"
      className="lv-switch"
      checked={level === 'all'}
      onChange={(on) => useLevel.getState().setLevel(on ? 'all' : 'simple')}
    />
  );
}
