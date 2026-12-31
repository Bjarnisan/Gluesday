/** "Write & draw": whether the pen is in the hand, and which one. Not part of the project. */
import { create } from 'zustand';
import type { MarkTool } from '../../build/marks/types';
import { useStore } from '../../state/store';

/** Usual tip width of each pen, mm. */
export const TIP_MM: Record<MarkTool, number> = { felt: 1.4, crayon: 4, pencil: 0.9, poster: 5, ballpoint: 0.45 };

interface DrawState {
  on: boolean;
  tool: MarkTool;
  color: string;
  widthMm: number;
  set: (patch: Partial<Omit<DrawState, 'set'>>) => void;
}

export const useDraw = create<DrawState>((set) => ({ on: false, tool: 'crayon', color: '#c81e32', widthMm: TIP_MM.crayon, set: (patch) => set(patch) }));

/** Takes the pen; the text tool stays picked while drawing. */
export function startDrawing(): void {
  const s = useStore.getState();
  s.setUi({ tool: 'text', status: 'Draw on the card. Done or Esc puts the pen down.' });
  s.select([]);
  useDraw.getState().set({ on: true });
}
