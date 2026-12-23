/**
 * Crash / log UI API. Call sites (diag/startup.ts, diag/install.ts, menus) import from here only,
 * so the components behind it can be restyled or re-hosted without touching them.
 *
 *   showCrashNote(info): Promise<CrashNoteChoice>   step 1 of the crash note
 *   askViewLog(opts): Promise<ViewLogChoice>        step 2 ("Do you want to view the log file?"),
 *                                                   and the AI helper crash note
 *   openLogViewer(opts?)                            the Crash log dialog
 *   showErrorToast({ message })                     "Something went wrong (it's in the log)." + View log
 *
 * The error boundaries and the crash screen (./ErrorBoundary.tsx, ./CrashScreen.tsx) are imported
 * directly by main.tsx / App.tsx (not from here, so this module stays light).
 */
export { askViewLog, isLogViewerOpen, openLogViewer, openReport, pickRecoveryStep, showCrashNote, showErrorToast } from './DiagHost';
export type { AskViewLogOptions, BackendCrashInfo, CrashNoteCard, CrashNoteChoice, CrashNoteInfo, LogViewerOptions, ReportOptions, StepPickerOptions, ViewLogChoice } from './types';
