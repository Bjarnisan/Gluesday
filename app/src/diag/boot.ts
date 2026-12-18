/**
 * Imported FIRST by main.tsx: installs diagnostics before any other app module is evaluated, so
 * even an error while the rest of the app loads is logged and the session marker exists.
 */
import { installDiagnostics } from './install';

installDiagnostics();

export {};
