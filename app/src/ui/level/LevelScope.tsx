/**
 * `LevelScope`: the primitive that groups Settings under one id so the Simple option can count what it hides, draw ONE
 * "more settings" chip for them and tell the panel footnote what is not shown (docs/SIMPLE_INTERFACE.md section 4).
 * `Section` (panels/controls.tsx) is a LevelScope plus the Panel chrome; dialogs, flyouts and the layer list use LevelScope
 * directly.
 *
 *  - `level="all"`: a section that is not shown in Simple at all. Its children never mount (so nothing in it is in the Tab
 *    order) and the panel footnote names it. The name is a link: it opens the section in its own place for this session
 *    (a peek, like a chip), and the section then ends in a "Hide Height" button.
 *  - `level="simple"`: shown. At Simple, hidden `more` Settings are counted into a chip drawn at the foot of the scope
 *    (`chip="auto"`; `"manual"` lets a dialog place `<MoreSettings/>` itself; `"none"` is the quiet scope of a list row).
 *    The chip appears only when it hides at least two Settings (A10): with one hidden `more` Setting the row is shown instead.
 *  - a scope with NO Setting of tier `simple` and at least two of tier `more` is chip-only (a header plus the chip, no caret);
 *    a `simple` scope with nothing but `all` Settings has no frame at all (and is a declaration mistake: the coverage test
 *    fails it).
 *  - `peeked` (the chip is open) is session-only state of the level store; it is cleared whenever the level changes.
 *
 * `level` and `id` are required (every surface is declared: levelCoverage.test.tsx fails otherwise). Should one be missing at
 * run time all the same, the scope is INERT: it renders only its children (no markup, no chip) and every Setting inside shows,
 * so a mistake shows too much and never hides anything. It is noted once (warn.ts).
 */
import { useContext, useLayoutEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { isSectionShown, type SectionLevel } from './levels';
import { MoreSettings } from './MoreSettings';
import { createScopeStore, EMPTY_SUMMARY, scopeShape, type ScopeShape, type ScopeStore } from './registry';
import { INERT_SCOPE_INFO, INERT_SETTING_SCOPE, RootContext, ScopeInfoContext, SettingScopeContext, type ScopeInfo, type SettingScope } from './scopeContext';
import { useInterfaceLevel } from './useInterfaceLevel';
import { warnMissingDeclaration } from './warn';
import './level.css';

export interface LevelScopeProps {
  /** The scope id (`props:paper`, `render:mood`, `dialog:generate`): unique, it never changes. */
  id: string;
  /** Plain words, used in the chip's accessible name ("Show 3 more settings in Paper") and the panel footnote. */
  title: string;
  /** `simple` (shown) or `all` (not shown in Simple). */
  level: SectionLevel;
  /** What the chip counts, as a plural: 'settings' (default), 'tools', 'options'. */
  noun?: string;
  /** A short plain list shown muted under the chip's count and in its tooltip (for dialogs): "shape, quality, how many". */
  contains?: string;
  /** One quiet line while the chip is closed, for where a hidden default shapes the result (Generate, Export). */
  recap?: string;
  chip?: 'auto' | 'manual' | 'none';
  /** The content is a list whose rows always show (`data-level-chrome="row"`): `all` Settings alone in it are no mistake. */
  rows?: boolean;
  /** The section differs from the style (A2): the chip says "(differs from the style)" and a hidden section is listed as "(changed)". */
  sectionChanged?: boolean;
  children?: ReactNode;
}

const NO_SHAPE: ScopeShape = { showChip: false, chipOnly: false, frameHidden: false };

export function LevelScope(props: LevelScopeProps) {
  const id = props.id ?? props.title;
  if (props.id === undefined) warnMissingDeclaration(`scope-id:${props.title}`, `The scope "${props.title}" has no id (using its title). Give it id="..." (for example "props:paper").`);
  if (props.level === undefined) {
    warnMissingDeclaration(`scope-level:${id}`, `The scope "${props.title}" has no level: it is treated as simple and hides nothing. Give it level="simple" or level="all".`);
    // inert: no markup of its own, and the nearest Setting contexts say "show everything"
    return (
      <SettingScopeContext.Provider value={INERT_SETTING_SCOPE}>
        <ScopeInfoContext.Provider value={INERT_SCOPE_INFO}>{props.children}</ScopeInfoContext.Provider>
      </SettingScopeContext.Provider>
    );
  }
  return <ActiveScope {...props} id={id} level={props.level} />;
}

function ActiveScope(p: LevelScopeProps & { id: string; level: SectionLevel }) {
  const { level: ui, peeked: peekedIds } = useInterfaceLevel();
  const root = useContext(RootContext);
  const storeRef = useRef<ScopeStore | null>(null);
  storeRef.current ??= createScopeStore();
  const store = storeRef.current;
  const snap = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  const simpleUi = ui === 'simple';
  const peeked = peekedIds.has(p.id);
  const sectionHidden = !isSectionShown(p.level, ui, peeked);
  const opened = simpleUi && p.level === 'all' && peeked;
  const chip = p.chip ?? 'auto';
  const noun = p.noun ?? 'settings';
  // at All the Settings have already dropped out of the store; do not wait for that to show in the numbers
  const summary = simpleUi && !sectionHidden ? snap : EMPTY_SUMMARY;
  const shape = simpleUi && !sectionHidden ? scopeShape(summary, chip, p.rows) : NO_SHAPE;
  const { showChip, chipOnly, frameHidden } = shape;
  if (frameHidden) {
    warnMissingDeclaration(`scope-empty:${p.id}`, `The scope "${p.title}" is simple but has no simple or more Settings (only all): its frame is hidden in Simple. Declare it level="all", or give it a simple Setting.`);
  }

  // tell the panel root what is hidden here (footnote)
  const sectionAll = p.level === 'all';
  const sectionChanged = !!p.sectionChanged;
  const settingsHidden = simpleUi && !sectionHidden && !frameHidden && (summary.hiddenAll > 0 || (chip === 'none' && summary.hiddenMore > 0));
  const reportSection = simpleUi && (sectionHidden || frameHidden);
  useLayoutEffect(() => {
    if (!root) return;
    if (!simpleUi) root.report(p.id, null);
    else root.report(p.id, { title: p.title, sectionHidden: reportSection, sectionChanged, settingsHidden, opens: sectionAll });
  }, [root, p.id, p.title, simpleUi, reportSection, sectionChanged, settingsHidden, sectionAll]);
  useLayoutEffect(
    () => () => {
      root?.report(p.id, null);
    },
    [root, p.id],
  );

  const settingScope = useMemo<SettingScope>(() => ({ id: p.id, inert: false, level: ui, peeked, lone: summary.lone, noChip: chip === 'none', sectionAll, store }), [p.id, ui, peeked, summary.lone, chip, sectionAll, store]);
  const info = useMemo<ScopeInfo>(
    () => ({ id: p.id, title: p.title, inert: false, declared: p.level, level: ui, noun, contains: p.contains, recap: p.recap, chip, sectionChanged, peeked, opened, summary, showChip, chipOnly, frameHidden }),
    [p.id, p.title, p.level, ui, noun, p.contains, p.recap, chip, sectionChanged, peeked, opened, summary, showChip, chipOnly, frameHidden],
  );

  if (sectionHidden) return null;
  return (
    <SettingScopeContext.Provider value={settingScope}>
      <ScopeInfoContext.Provider value={info}>
        {chip === 'auto' ? (
          <>
            {p.children}
            {showChip || opened ? <MoreSettings /> : null}
          </>
        ) : (
          p.children
        )}
      </ScopeInfoContext.Provider>
    </SettingScopeContext.Provider>
  );
}
