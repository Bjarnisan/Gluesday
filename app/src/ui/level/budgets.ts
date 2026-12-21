/**
 * The ceilings of the Simple interface (docs/SIMPLE_INTERFACE.md sections 7 and 12, amendments A9 and A13): how many
 * controls each surface may show in Simple at 1440x900 in its default state. A WARNING test until the tier tables settle
 * (BUDGET_MODE), then a gate. A number may go down freely; it goes up only with the owner's OK.
 *
 * Counting unit (A9): a Setting is one labelled control however many options it has; dynamic children (letter chips,
 * palette swatches, the pictures of the grid) are not counted. Panels count `Setting`s (`[data-level]`); chips, section
 * headers, tabs and list rows are chrome and counted separately. Dialogs and flyouts count every interactive element
 * visible at once (`unit: 'interactive'`), including the close X, footer buttons and chips.
 */

/** 'warn' now (the runner prints what is over); 'fail' once the tier tables have settled. */
export const BUDGET_MODE: 'warn' | 'fail' = 'fail';

/** A surface with this many controls in All, or more, must show at most MAX_SIMPLE_SHARE of them in Simple. */
export const SHARE_FROM_ALL_COUNT = 10;
export const MAX_SIMPLE_SHARE = 0.5;

export interface BudgetTarget {
  /** Stable surface id, the same one a coverage fixture uses (`level/__tests__/surfaces/<name>.tsx`). */
  surface: string;
  /** Plain name. */
  name: string;
  /** The ceiling in Simple. */
  simple: number;
  /** What All showed when the design was written, for reference (not asserted). */
  allToday?: number;
  unit: 'settings' | 'interactive';
  note?: string;
  /**
   * The surface is over its ceiling and cannot get under it: a bar or a tab row stays complete (UI-84), and something was added
   * to it after the ceiling was set. `count` is what it has now; more than that still fails. The ceiling itself is not raised:
   * that needs the owner's OK, and then this entry goes away.
   */
  awaitingOwner?: { count: number; why: string };
}

export const TARGETS: readonly BudgetTarget[] = [
  // Properties, by kind of piece (Settings)
  { surface: 'props:image', name: 'Photo piece', simple: 12, allToday: 23, unit: 'settings', note: '11 on a flat style; 12 on a depth style, where Simple also shows Height (owner answer interface-height-simple)' },
  { surface: 'props:text', name: 'Lettering', simple: 14, unit: 'settings', note: 'Letter chips and swatches are dynamic and not counted; 13 on a flat style, 14 on a depth style (Height)' },
  { surface: 'props:shape', name: 'Paper shape', simple: 8, unit: 'settings', note: '7 on a flat style, 8 on a depth style (Height)' },
  { surface: 'props:tape', name: 'Tape', simple: 6, unit: 'settings' },
  { surface: 'props:glue', name: 'Glue smear layer', simple: 4, unit: 'settings' },
  { surface: 'props:glitter', name: 'Glitter layer', simple: 3, unit: 'settings', note: 'Colour, Blow again, Remove glitter; All adds Flake size and Pour more' },
  { surface: 'props:multi', name: 'Several pieces', simple: 10, unit: 'settings', note: '9 on a flat style, 10 on a depth style (Height)' },
  // the other panels
  { surface: 'layers', name: 'Layers', simple: 8, unit: 'interactive', note: 'Fixed controls; Group and Ungroup count once they exist (A9)' },
  { surface: 'tabs', name: 'Tabs', simple: 5, unit: 'interactive', awaitingOwner: { count: 6, why: 'the History tab came after the ceiling of 5, and tabs never hide (UI-84)' } },
  { surface: 'style', name: 'Style tab', simple: 7, allToday: 10, unit: 'settings' },
  { surface: 'assets', name: 'Assets', simple: 7, unit: 'settings' },
  { surface: 'refs', name: 'Refs', simple: 4, unit: 'settings' },
  { surface: 'render', name: 'Render tab', simple: 12, allToday: 43, unit: 'settings', note: 'Ceiling stays 12; 14 after the capture waves B and C ship' },
  // toolbar flyouts: 3 each
  { surface: 'flyout:shape', name: 'Shape flyout', simple: 3, unit: 'interactive' },
  { surface: 'flyout:freehand', name: 'Freehand cut flyout', simple: 3, unit: 'interactive' },
  { surface: 'flyout:tape', name: 'Tape flyout', simple: 3, unit: 'interactive' },
  { surface: 'flyout:glue', name: 'Glue flyout', simple: 3, unit: 'interactive' },
  { surface: 'flyout:glitter', name: 'Glitter flyout', simple: 4, unit: 'settings', note: 'Counted in Settings: the steps, Colour, Amount and the step button (Q1: four, owner OK pending). The chips of one Setting are not counted separately' },
  { surface: 'flyout:text', name: 'Letters flyout', simple: 3, unit: 'interactive' },
  // chrome: ceilings so a regression shows (menus never follow the level)
  { surface: 'menubar', name: 'Menu bar strip', simple: 12, unit: 'interactive', note: 'Six menus, Demo card, undo, redo, save, export, the switch' },
  { surface: 'statusbar', name: 'Status bar', simple: 3, unit: 'interactive' },
  { surface: 'toolstrip', name: 'Tool strip', simple: 8, unit: 'interactive', awaitingOwner: { count: 9, why: 'the Glitter tool came after the ceiling of 8, and tools never hide (UI-84)' } },
  { surface: 'viewbar', name: 'View bar', simple: 6, unit: 'interactive' },
  // dialogs: every interactive element at once, including the X and chips
  { surface: 'dialog:new-card', name: 'New card', simple: 7, unit: 'interactive' },
  { surface: 'dialog:about', name: 'About', simple: 3, unit: 'interactive' },
  { surface: 'dialog:open', name: 'Open a card', simple: 6, unit: 'interactive' },
  { surface: 'dialog:ai-status', name: 'AI server', simple: 4, unit: 'interactive' },
  { surface: 'dialog:export', name: 'Export', simple: 7, unit: 'interactive' },
  { surface: 'dialog:generate', name: 'Make a picture with AI', simple: 9, unit: 'interactive' },
  { surface: 'dialog:mat', name: 'Cutting mat', simple: 18, allToday: 50, unit: 'interactive' },
  { surface: 'dialog:references', name: 'References', simple: 6, unit: 'interactive' },
  { surface: 'dialog:crash-log', name: 'Crash log', simple: 5, unit: 'interactive' },
];

export function targetFor(surface: string): BudgetTarget | undefined {
  return TARGETS.find((t) => t.surface === surface);
}

export interface BudgetFinding {
  surface: string;
  message: string;
  /** The rule "at most half of All" (the others are about the ceiling). */
  share?: boolean;
}

/**
 * What is wrong with the numbers of one surface (empty when fine): over its ceiling, or (surfaces with 10 or more controls
 * in All) more than half of All's count shown in Simple. Pure.
 */
export function checkBudget(surface: string, simpleCount: number, allCount: number): BudgetFinding[] {
  const out: BudgetFinding[] = [];
  const t = targetFor(surface);
  if (t && simpleCount > Math.max(t.simple, t.awaitingOwner?.count ?? 0)) out.push({ surface, message: `${t.name}: ${simpleCount} controls in Simple, the ceiling is ${t.simple}` });
  if (allCount >= SHARE_FROM_ALL_COUNT && simpleCount > allCount * MAX_SIMPLE_SHARE) {
    out.push({ surface, message: `${t?.name ?? surface}: Simple shows ${simpleCount} of ${allCount} (more than ${Math.round(MAX_SIMPLE_SHARE * 100)} percent of All)`, share: true });
  }
  if (simpleCount > allCount) out.push({ surface, message: `${t?.name ?? surface}: Simple (${simpleCount}) shows more than All (${allCount})` });
  return out;
}
