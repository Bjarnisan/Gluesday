/** Which choice the Save or send dialog is to open on (File > Print: printing at home). Null = "What is it for?". */
import type { ExportChoice } from './choices';

let next: ExportChoice | null = null;

export const openExportOn = (choice: ExportChoice | null): void => void (next = choice);
export const openingChoice = (): ExportChoice | null => next;

/** "Save as a film" of the show: the send page opens with that already picked. */
let send: 'show' | 'cardfile' | null = null;
/** 'cardfile': File > A copy to give to somebody. */
export const openSendOn = (what: 'show' | 'cardfile' | null): void => void (send = what);
export const openingSend = (): 'show' | 'cardfile' | null => send;
