/**
 * The crumpled sheet as a file (assets/<id>.creases): the mesh, the height of every point once the card had settled, how sharply
 * every hinge had been bent in the ball, and where the paper shows white when it cracks. Little endian, about 90 KB for a card.
 */
import { hingesOf } from './sim';

export interface CreaseSheet {
  /** Card size, mm. */
  w: number;
  h: number;
  /** mm, origin at the card centre, y up. */
  mat: Float32Array;
  tris: Uint32Array;
  /** Per hinge: opposite, opposite, edge a, edge b (sim.ts hingesOf: made from `tris`, not stored). */
  bend: Uint32Array;
  /** Height of the settled sheet over the table per point, mm. */
  z: Float32Array;
  /** How far every point has come from its place in the plane, mm (x, y; y up): what makes the outline wavy. Absent: it is straight. */
  off?: Float32Array;
  /** Per hinge: sharpest bend in the ball, and what is left of it (rad). */
  peak: Float32Array;
  rest: Float32Array;
  /** What a sharp fold shows of the top paper (survey.ts): 1 the pale core under its print or coating, 2 its own colour, paler (first row at the top of the card). */
  core: { w: number; h: number; data: Uint8Array };
  /** Its folds run along a ruler and its print cracks as in cracks.ts. Absent: it is from version 1.0.0 and goes on looking as it did (cracksV1.ts). */
  ruled?: boolean;
  /** What the paper it was made of had to say (feel.ts), 1 thin .. -1 thick: flat facets between sharp creases. Absent: crumpled before that, and baked as it was. */
  feel?: number;
}

const MAGIC = 0x32524347; // 'GCR2'
/** The same without `off`. */
const MAGIC_1 = 0x31524347;
/** The two again, for a sheet with paper of one colour all through on it: two bits per place instead of one. */
const TWO_BITS = 0x02000000;
/** Here a `ruled` sheet has a 1. Version 1.0.0 leaves it 0 and never looks: it opens such a sheet and draws it in its own way. */
const RULED_AT = 28;
/** A byte that was always 0: 1 + 100 x (feel + 1). Who does not know it draws the sheet as a ruled one. */
const FEEL_AT = 29;
const Z_UNIT = 0.002;
const ANGLE_UNIT = 2.8 / 127;
const MAX_POINTS = 60000;

export function encodeSheet(s: CreaseSheet): Uint8Array {
  const nv = s.mat.length / 2, nt = s.tris.length / 3, nb = s.peak.length;
  const two = s.core.data.some((v) => v > 1), row = Math.ceil(s.core.data.length / 8), bits = two ? 2 * row : row;
  const out = new Uint8Array(32 + nv * (s.off ? 10 : 6) + nt * 6 + nb * 2 + bits);
  const d = new DataView(out.buffer);
  d.setUint32(0, (s.off ? MAGIC : MAGIC_1) + (two ? TWO_BITS : 0), true);
  d.setUint8(RULED_AT, s.ruled ? 1 : 0);
  d.setUint8(FEEL_AT, s.feel === undefined ? 0 : 101 + Math.round(Math.min(1, Math.max(-1, s.feel)) * 100));
  d.setFloat32(4, s.w, true);
  d.setFloat32(8, s.h, true);
  d.setUint32(12, nv, true);
  d.setUint32(16, nt, true);
  d.setUint32(20, nb, true);
  d.setUint16(24, s.core.w, true);
  d.setUint16(26, s.core.h, true);
  let o = 32;
  const q = (v: number, lo: number, hi: number) => Math.round(Math.min(hi, Math.max(lo, v)));
  for (let i = 0; i < nv; i++, o += 6) {
    d.setUint16(o, q((s.mat[i * 2] / s.w + 0.5) * 65535, 0, 65535), true);
    d.setUint16(o + 2, q((s.mat[i * 2 + 1] / s.h + 0.5) * 65535, 0, 65535), true);
    d.setInt16(o + 4, q(s.z[i] / Z_UNIT, -32767, 32767), true);
  }
  for (const v of s.off ?? []) d.setInt16(o, q(v / Z_UNIT, -32767, 32767), true), (o += 2);
  for (const t of s.tris) d.setUint16(o, t, true), (o += 2);
  for (const v of s.peak) d.setInt8(o++, q(v / ANGLE_UNIT, -127, 127));
  for (const v of s.rest) d.setInt8(o++, q(v / ANGLE_UNIT, -127, 127));
  s.core.data.forEach((v, i) => v && (out[o + (v > 1 ? row : 0) + (i >> 3)] |= 1 << (i & 7)));
  return out;
}

/** Throws on anything that is not a whole sheet. */
export function decodeSheet(bytes: Uint8Array): CreaseSheet {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const first = bytes.length < 32 ? 0 : d.getUint32(0, true), two = first === MAGIC + TWO_BITS || first === MAGIC_1 + TWO_BITS, magic = two ? first - TWO_BITS : first;
  if (magic !== MAGIC && magic !== MAGIC_1) throw new Error('not a crumpled sheet');
  const ruled = d.getUint8(RULED_AT) === 1;
  const felt = d.getUint8(FEEL_AT), feel = felt >= 1 && felt <= 201 ? (felt - 101) / 100 : undefined;
  const w = d.getFloat32(4, true), h = d.getFloat32(8, true);
  const nv = d.getUint32(12, true), nt = d.getUint32(16, true), nb = d.getUint32(20, true);
  const cw = d.getUint16(24, true), ch = d.getUint16(26, true);
  if (!(w > 1 && h > 1 && w < 5000 && h < 5000) || nv < 3 || nv > MAX_POINTS || nt > 3 * nv || nb > 4 * nv) throw new Error('damaged sheet');
  if (bytes.length !== 32 + nv * (magic === MAGIC ? 10 : 6) + nt * 6 + nb * 2 + Math.ceil((cw * ch) / 8) * (two ? 2 : 1)) throw new Error('damaged sheet');
  const mat = new Float32Array(nv * 2), z = new Float32Array(nv);
  let o = 32;
  for (let i = 0; i < nv; i++, o += 6) {
    mat[i * 2] = (d.getUint16(o, true) / 65535 - 0.5) * w;
    mat[i * 2 + 1] = (d.getUint16(o + 2, true) / 65535 - 0.5) * h;
    z[i] = d.getInt16(o + 4, true) * Z_UNIT;
  }
  const off = magic === MAGIC ? new Float32Array(nv * 2) : undefined;
  if (off) for (let i = 0; i < off.length; i++, o += 2) off[i] = d.getInt16(o, true) * Z_UNIT;
  const tris = new Uint32Array(nt * 3);
  for (let i = 0; i < tris.length; i++, o += 2) if ((tris[i] = d.getUint16(o, true)) >= nv) throw new Error('damaged sheet');
  const { bend } = hingesOf(tris, nv);
  if (bend.length !== nb * 4) throw new Error('damaged sheet');
  const peak = new Float32Array(nb), rest = new Float32Array(nb);
  for (let i = 0; i < nb; i++) peak[i] = d.getInt8(o++) * ANGLE_UNIT;
  for (let i = 0; i < nb; i++) rest[i] = d.getInt8(o++) * ANGLE_UNIT;
  const data = new Uint8Array(cw * ch);
  const row = Math.ceil(data.length / 8);
  for (let i = 0; i < data.length; i++) data[i] = two && (bytes[o + row + (i >> 3)] >> (i & 7)) & 1 ? 2 : (bytes[o + (i >> 3)] >> (i & 7)) & 1;
  return { w, h, mat, tris, bend, z, ...(off ? { off } : {}), ...(ruled ? { ruled } : {}), ...(feel === undefined ? {} : { feel }), peak, rest, core: { w: cw, h: ch, data } };
}
