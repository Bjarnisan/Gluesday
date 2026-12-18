/**
 * The level kit: what a panel SHOWS at Simple and at All settings (docs/SIMPLE_INTERFACE.md). Simple removes nothing and
 * locks nothing: a hidden setting keeps its value and keeps shaping the card.
 *
 *   levels.ts          InterfaceLevel, ControlLevel, SectionLevel, effectiveTier, isShown (pure)
 *   levelPrefs.ts      the stored form (gluesday.ui.level), normalizeLevelPrefs, resolveInitialLevel
 *   levelStore.ts      useLevel: level, peeked, setLevel, toggleLevel, peek (its own tiny store)
 *   useInterfaceLevel  LevelOverride (tests) and useInterfaceLevel()
 *   Setting            one labelled row that can hide
 *   LevelScope         the group (a Section, a dialog, a flyout): counts what it hides, draws the chip
 *   MoreSettings       the 44 px "3 more settings" chip
 *   LevelRoot          one per panel: footnote, focus repair, scroll keeping
 *   LevelSwitch        the "All settings" switch (mounted by the menu bar)
 *   budgets.ts         the ceilings per surface (a warning until the tier tables settle)
 */
export { effectiveTier, isShown, isSectionShown, isInterfaceLevel, isControlLevel, isSectionLevel, INTERFACE_LEVELS, CONTROL_LEVELS, type InterfaceLevel, type ControlLevel, type SectionLevel } from './levels';
export { LEVEL_STORAGE_KEY, LEVEL_PREFS_VERSION, DEFAULT_LEVEL, normalizeLevelPrefs, serializeLevelPrefs, levelFromSearch, readStoredLevel, writeStoredLevel, resolveInitialLevel, defaultLevelStorage, type LevelPrefs, type LevelStorage } from './levelPrefs';
export { useLevel, createLevelStore, setLevelAnnouncer, levelAnnouncement, type LevelState, type LevelStoreOptions } from './levelStore';
export { LevelOverride, useInterfaceLevel, type LevelOverrideValue } from './useInterfaceLevel';
export { Setting, type SettingProps } from './Setting';
export { LevelScope, type LevelScopeProps } from './LevelScope';
export { MoreSettings, MoreSettingsView, type MoreSettingsViewProps } from './MoreSettings';
export { LevelRoot, Footnote, type LevelRootProps } from './LevelRoot';
export { LevelSwitch } from './LevelSwitch';
export { PeekLink } from './PeekLink';
export { useScopeInfo, type ScopeInfo } from './scopeContext';
export { summarize, scopeShape, createScopeStore, createRootStore, type ScopeSummary, type ScopeShape, type SettingEntry } from './registry';
export { chipWords, footnoteText, joinNames, moreCount, resetNote, singularNoun, SWITCH_HINT, SWITCH_LABEL, SWITCH_NAME, LEVEL_KEY, LEVEL_KEY_HELP, LEVEL_MENU_LABEL, LEVEL_MENU_HINT, SHOW_ALL_LABEL, SHOW_ALL_HINT, type ChipWords, type FootnoteData } from './wording';
export { warnMissingDeclaration, missingDeclarations, resetDeclarationWarnings } from './warn';
export { BUDGET_MODE, TARGETS, checkBudget, targetFor, type BudgetTarget, type BudgetFinding } from './budgets';
