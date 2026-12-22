/** Which choice the Save or send dialog is to open on (File > Print: printing at home). Null = "What is it for?". */
import type { ExportChoice } from './choices';

let next: ExportChoice | null = null;

export const openExportOn = (choice: ExportChoice | null): void => void (next = choice);
export const openingChoice = (): ExportChoice | null => next;
