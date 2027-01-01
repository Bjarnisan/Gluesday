/** The memory of a result, to be handed over instead of copied: every piece of it once. */
export function memoryOf(v: unknown): ArrayBuffer[] {
  if (v instanceof ArrayBuffer) return [v];
  if (ArrayBuffer.isView(v)) return [v.buffer as ArrayBuffer];
  return v && typeof v === 'object' ? [...new Set(Object.values(v).flatMap(memoryOf))] : [];
}
