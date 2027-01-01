/**
 * What the rest of the program asks about the folded card in 3D paper: is it looked at, and from where. By itself, so that asking does not bring
 * in the whole view (cardView.ts, with the 3D scene behind it): nothing is posed until that has been loaded.
 */
import { create } from 'zustand';
import { getPaperType } from '../../../model/papers';
import type { Project } from '../../../model/types';
import { useRenderMode } from '../../../state/renderMode';
import type { Mesh3D } from '../../../three/scene3d';
import type { V3 } from './book';
import type { CardPose } from './folded';
import type { Eye as SeenFrom } from './project';

/** What the control shows; null: not looking at the card (flat editing, or a plain tilt). */
export const useCardView = create<{ pose: CardPose | null }>(() => ({ pose: null }));

/** The last picture's frame: what the grip is drawn from. */
export interface Seen { target: V3; widthMm: number; heightMm: number; edge: V3[]; card: Mesh3D[]; desk: readonly [number, number] }
let now: () => Seen | null = () => null;
/** (cardView.ts, when it is there) */
export const seenBy = (ask: () => Seen | null): void => void (now = ask);
export const seenNow = (): Seen | null => now();
/** The eye of the tilted view on this card in a viewport of this size; null: straight down. */
export function eyeNow({ canvas, background }: Pick<Project, 'canvas' | 'background'>, viewW: number, viewH: number): SeenFrom | null {
  const { orbit } = useRenderMode.getState(), posed = seenNow();
  if (!orbit) return null;
  const mm = 25.4 / canvas.dpi, widthMm = canvas.widthPx * mm, heightMm = canvas.heightPx * mm;
  const paper = background.paper, thick = paper.thicknessMm ?? getPaperType(paper.type).thicknessMm;
  return { target: posed?.target ?? [widthMm / 2, -heightMm / 2, thick], widthMm: posed?.widthMm ?? widthMm, heightMm: posed?.heightMm ?? heightMm, orbit, viewW, viewH };
}
