/** What sticks a sheet down flat on what is under it, and how near it draws it: a glue that stays wet for a while draws it closer. The others hold it up, or only here and there: foam, hot glue, tape, thread. */
import type { BuiltPiece } from '../build/types';
import type { GlueTypeId } from '../model/types';

export const DRAWS: Partial<Record<GlueTypeId, number>> = { 'glue-stick': 1, pva: 0.8, 'rubber-cement': 0.9, spray: 1, 'glitter-glue': 1 };
export const isStuckDown = (p: Pick<BuiltPiece, 'look'>): boolean => DRAWS[p.look.glue.type] !== undefined;
