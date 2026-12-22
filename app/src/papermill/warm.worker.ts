/** Draws a sheet's full maps off the main thread, so laying it on the card does not stall the program. */
import type { HandSheet } from '../model/types';
import { sheetMap } from './maps';

const scope = self as unknown as { onmessage: (e: MessageEvent<HandSheet>) => void; postMessage(m: unknown, t: Transferable[]): void };
scope.onmessage = (e) => {
  const map = sheetMap(e.data);
  if (map) scope.postMessage({ sheet: e.data, map }, [map.data.buffer, map.height.buffer]);
  self.close();
};
