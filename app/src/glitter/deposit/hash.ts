/**
 * The deposit id (docs/GLITTER.md 1.4): two FNV-1a 32 passes over the GLS1 bytes (the second seeded with the first and the
 * length), written as 'gd' + 16 hex digits. Synchronous, because WebCrypto is async and a pour must commit in ONE
 * `updateProject`. Equal bytes give equal ids (one shared asset). Pure, no imports.
 */
function fnv1a32(bytes: Uint8Array, basis: number): number {
  let h = basis >>> 0;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i];
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}
const hex8 = (n: number): string => (n >>> 0).toString(16).padStart(8, '0');

/** 'gd' + 16 hex digits: the content hash of the deposit bytes. */
export function depositIdOf(bytes: Uint8Array): string {
  const a = fnv1a32(bytes, 0x811c9dc5);
  const b = fnv1a32(bytes, (a ^ Math.imul(bytes.length, 0x9e3779b1) ^ 0x2545f491) >>> 0);
  return `gd${hex8(a)}${hex8(b)}`;
}
