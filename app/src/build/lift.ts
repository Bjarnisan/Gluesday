/**
 * The largest lift (0..1) anywhere on a piece's paper (channel A of its fields): how far it stands off tells the views how far its shadow and
 * the drape of tape over it reach. The worker that made the piece has looked it up already (worker/handler.ts): over the pieces of a crowded card
 * it is a twentieth of a second, which the first close view in 3D paper took at once. Kept by the fields themselves, so a piece whose
 * fields are others (a hole, a worn corner) is looked at anew. Pure.
 */
const known = new WeakMap<Float32Array, number>();

export function maxLift(fields: Float32Array): number {
  let v = known.get(fields);
  if (v === undefined) {
    v = 0;
    for (let i = 3; i < fields.length; i += 4) if (fields[i] > v) v = fields[i];
    known.set(fields, v);
  }
  return v;
}

/** What a worker found for these fields. */
export function liftKnown(fields: Float32Array, v: number): void {
  known.set(fields, v);
}
