/**
 * The whole photo as a piece, made while it lies on the mat. To unpack it, cut it and work out its paper takes the workers half a
 * second, and that used to start only when the button was pressed: the mat closed on a card without the photo.
 *
 * Nothing of it is on the card: the builder keeps what it made under the piece's id and everything that decides how it looks. Laid
 * down with that id, it is there at once (its textures are on the graphics card too: Engine.readyAhead); if anything was changed since, it is made anew as always.
 */
import { engine } from '../../../engine/Engine';
import type { ID } from '../../../model/types';
import { newId } from '../../../util/random';
import { useStore } from '../../../state/store';
import type { MatDoc } from './MatDoc';
import { newPiece, type CommitArgs } from './place';
import { planPlacement } from './placement';

/** So long nothing changes on the mat first (ms): whoever wants a part of the photo has begun by then, or is reading the buttons. */
const CALM_MS = 500;

const ids = new WeakMap<MatDoc, ID>();
/** The id the photo on the mat is to be laid down with, if it was made ahead. Good for one piece. */
export function idAhead(doc: MatDoc): ID | undefined {
  const id = ids.get(doc);
  ids.delete(doc);
  return id;
}

/** Makes the piece in a calm moment. Returns how to call it off. */
export function pieceAhead(args: CommitArgs): () => void {
  let letGo: (() => void) | undefined;
  const t = setTimeout(() => {
    const { doc, mat } = args, { project } = useStore.getState();
    const id = ids.get(doc) ?? newId('l_');
    ids.set(doc, id);
    const p = planPlacement(project, doc, null, mat.marginMm);
    letGo = engine.readyAhead(project, { ...newPiece(project, args, p.crop, p.sourceScale, null), id });
  }, CALM_MS);
  return () => {
    clearTimeout(t);
    letGo?.();
  };
}
