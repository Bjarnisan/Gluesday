/**
 * The one place the glitter actions take the simulation from: the real sliced simulation (glitter/sim/port.ts, lane G1,
 * calibrated in lane G4). The stub (glitter/sim/stub.ts) stays as the written contract and for the types; nothing else
 * imports the simulation directly, so a swap is one file.
 */
export { depositForJob, depositIdOf, looseCountOf, runBlow, runPour } from './sim/port';
export type { Pt, BlowAction, BlowJob, GlueCover, PourAction, PourJob, RunOptions, SimGlueLayer, SimOutcome, SimPiece, SimScene, SimStroke } from './sim/stub';
