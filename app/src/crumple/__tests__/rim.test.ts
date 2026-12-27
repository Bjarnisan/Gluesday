import { describe, expect, it } from 'vitest';
import { decodeSheet, encodeSheet } from '../format';
import { bakeSheet } from '../bake';
import { creaseMap, creaseRim, startBake, whenCreasesReady, whenRimsReady } from '../maps';
import { CREASE_MIME } from '../record';
import { makeSheet } from '../sim';

/** A sheet whose edges have come in, so that it has a rim. */
function sheetBlob(): { blob: Blob; bytes: Uint8Array } {
  const s = makeSheet(127, 177.8, 4, 1), n = s.mat.length / 2, springs = s.bend.length / 4;
  const off = new Float32Array(n * 2), z = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    off[i * 2] = -s.mat[i * 2] / 60;
    off[i * 2 + 1] = Math.sin(s.mat[i * 2] / 9);
    z[i] = 1 + Math.cos(s.mat[i * 2 + 1] / 11);
  }
  const bytes = encodeSheet({ ...s, z, off, peak: new Float32Array(springs), rest: new Float32Array(springs), core: { w: 1, h: 1, data: new Uint8Array(1) } });
  return { bytes, blob: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: CREASE_MIME }) };
}

describe('the rim of a sheet, ahead of its map', () => {
  it('is there when a card opens, and is the same numbers as the rim of the finished map', async () => {
    const { blob, bytes } = sheetBlob();
    const baked = startBake('cr_rim', blob);
    await whenRimsReady();
    const early = creaseRim('cr_rim');
    expect(early).toBeTruthy();
    await baked;
    await whenCreasesReady();
    const whole = bakeSheet(decodeSheet(bytes)).rim!;
    expect(early).toEqual(whole);
    // once the map is there it is the map's own rim that is read
    expect(creaseRim('cr_rim')).toBe(creaseMap('cr_rim')!.rim);
  });

  it('is not asked for again for a map that is there, and an unreadable sheet has none', async () => {
    await startBake('cr_bad', new Blob([new Uint8Array([1, 2, 3])], { type: CREASE_MIME }));
    await whenRimsReady();
    expect(creaseRim('cr_bad')).toBeNull();
    expect(creaseRim('cr_never_asked')).toBeUndefined();
  });
});
