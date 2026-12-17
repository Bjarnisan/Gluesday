/** Shared paper presets for the project/reference UI (built on the kit's PaperSheet). */
import { PaperSheet, type EdgeSet, type TapeMode } from '../kit';

/** White photo/print paper (reference photos, card thumbnails) — the same in every theme. */
export const PRINT_PAPER = '#fbf8f0';
export const CUT: EdgeSet = ['cut', 'cut', 'cut', 'cut'];
export const KNIFE: EdgeSet = ['knife', 'knife', 'knife', 'knife'];
export const NOTEPAD: EdgeSet = ['perforated', 'cut', 'cut', 'cut'];
export const TORN_BOTTOM: EdgeSet = ['straight', 'straight', 'torn', 'straight'];

/** A scissor-cut print behind the content of a `.pp-sheeted` container. */
export function PrintSheet(props: { seed: string | number; color?: string; edges?: EdgeSet; tape?: TapeMode; amp?: number; curl?: boolean }) {
  return <PaperSheet seed={props.seed} color={props.color ?? PRINT_PAPER} edges={props.edges ?? CUT} tape={props.tape ?? 'none'} amp={props.amp} curl={props.curl} />;
}
