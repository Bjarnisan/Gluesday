/** One line for whoever shows a warning or an error note: "one came up now" (DOC-155). No text is passed on. Imports nothing. */
let heard: (() => void) | null = null;
export const noticeShown = (): void => heard?.();
export function onNotice(fn: (() => void) | null): void {
  heard = fn;
}
