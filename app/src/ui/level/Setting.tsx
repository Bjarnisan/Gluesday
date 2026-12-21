/**
 * `Setting`: one labelled row of a panel, wrapped so the Simple option can hide it
 * (docs/SIMPLE_INTERFACE.md section 4). It owns the row's companions (the Skill stops under the Skill slider, "natural" next
 * to a colour, the round reset arrow): wrap the whole row.
 *
 * ```tsx
 * <Setting level="simple" changed={ovr('printMode')}><Select label="Print" .../></Setting>
 * <Setting level="more"   changed={ovr('wrinkles')}><Slider label="Wrinkles" .../></Setting>
 * <Setting level="all"    keepWhen={layer.locked}>...</Setting>
 * ```
 *  - shown: `<div class="lv-setting" data-level data-changed>` with `display: contents` (it adds no box to the layout; note a
 *    CSS child combinator such as `.pk-panel-body > .x` no longer reaches the wrapped row);
 *  - hidden: renders null (so the control is out of the Tab order and the accessibility tree) and, only while the interface
 *    is Simple, tells its scope what it is from a LAYOUT effect, so the chip count is right before paint;
 *  - a pure context consumer: it never subscribes to a store. Outside a scope (or in a scope with no declared level) it is
 *    always shown: the fail-safe that makes the rollout safe.
 *
 * Conditional controls stay conditional in the parent's JSX: an unmounted Setting is not counted, so counts equal what All
 * would show for that selection. Disabled controls count normally. Required inputs (anything a primary button needs) are
 * always `simple`, and a Simple control is never disabled or reshaped by a hidden one.
 */
import { useContext, useId, useLayoutEffect, type ReactNode } from 'react';
import { effectiveTier, isShown, type ControlLevel } from './levels';
import { SettingScopeContext } from './scopeContext';
import { warnMissingDeclaration } from './warn';
import './level.css';

export interface SettingProps {
  /** ROLLOUT-OPTIONAL: required once every surface declares its levels (a missing one is `simple` and is noted once). */
  level?: ControlLevel;
  /** Differs from the style (the round-arrow dot). A hidden `all` setting that changed is promoted to `more`. Only where the code has a per-field baseline. */
  changed?: boolean;
  /** Stays visible in Simple while its state is not the default (a locked layer's lock, the options of the active tool). */
  keepWhen?: boolean;
  children?: ReactNode;
}

export function Setting(props: SettingProps) {
  const scope = useContext(SettingScopeContext);
  const declared: ControlLevel = props.level ?? 'simple';
  if (props.level === undefined) warnMissingDeclaration(`setting:${scope?.id || '-'}`, `A Setting${scope?.id ? ` in "${scope.id}"` : ''} has no level: it is treated as simple. Give it level="simple", "more" or "all".`);
  const changed = !!props.changed;
  const tier = effectiveTier(declared, { changed, keepWhen: props.keepWhen });
  const key = useId();
  const active = !!scope && !scope.inert;
  const ruleShown = !active || isShown(tier, scope.level, scope.peeked);
  // only the Simple interface keeps count (at All everything is shown and nothing needs counting)
  const store = active && scope.level === 'simple' ? scope.store : null;
  useLayoutEffect(() => {
    store?.set(key, { tier, changed, shown: ruleShown });
  }, [store, key, tier, changed, ruleShown]);
  useLayoutEffect(
    () => () => {
      store?.set(key, null);
    },
    [store, key],
  );
  const shown = ruleShown || (active && scope.lone === key);
  if (!shown) return null;
  return (
    <div className="lv-setting" data-level={declared} data-changed={changed ? 'true' : undefined} data-keep={props.keepWhen ? 'true' : undefined} data-level-scope={active ? scope.id : undefined} data-level-chips={active && scope.noChip ? 'none' : undefined} data-level-section={active && scope.sectionAll ? 'all' : undefined}>
      {props.children}
    </div>
  );
}
