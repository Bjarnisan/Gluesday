/** What of the open card is drawn an older way, asked with the lines its pieces are really cut along (the engine has them). */
import type { PieceLines } from '../../cut/overEdge';
import { engine } from '../../engine/Engine';
import type { Project } from '../../model/types';
import { hasOlderLook, olderLook, type OlderLook } from '../../project/newestLook';

const cutLines: PieceLines = (id) => engine.outlines?.(id);

export const olderNow = (open: Project): OlderLook => olderLook(open, cutLines);
export const looksOlder = (open: Project): boolean => hasOlderLook(open, cutLines);
