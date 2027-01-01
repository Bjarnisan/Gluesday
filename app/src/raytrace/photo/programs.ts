/** Programs the painted films of a photo need and the app's own start does not make, so that they can be compiled beside the page. */
import { TAPE_VS, tapeFS } from '../../glue/shaders';
import { TAPE_KIND_ID } from '../../glue/tapeLook';
import { burnsAsPaper } from '../../burn/tape';
import type { Project, TapeKind } from '../../model/types';

/** Tape without its painted shadow (gluePass.ts drawTape, PassContext.noTapeShadow): name and sources, for the tapes on this card. */
export function tapePrograms(project: Project): [name: string, vs: string, fs: string][] {
  const kinds = new Set<TapeKind>(), burnt = new Set<number>();
  for (const l of project.layers) {
    if (l.kind === 'tape') kinds.add(l.tape), l.burn && burnsAsPaper(l) && burnt.add(TAPE_KIND_ID[l.tape]);
    else if (JSON.stringify(l).includes('"tape-corners"')) for (const k of ['clear', 'masking', 'washi'] as const) kinds.add(k);
  }
  return [
    ...[...new Set([...kinds].map((k) => TAPE_KIND_ID[k]))].map((id): [string, string, string] => [`glue-tape-${id}-d5`, TAPE_VS, tapeFS(id, 5)]),
    ...[...burnt].map((id): [string, string, string] => [`glue-tape-${id}-fire-d5`, TAPE_VS, tapeFS(id, 5, true)]),
  ];
}
