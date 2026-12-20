/**
 * The glitter deposit and its file format `GLS1` (docs/GLITTER.md 1.4).
 *
 * A deposit is a set of flake slot lattices, one per (colour, flake size), anchored at the card's top-left corner in
 * absolute card millimetres, with a pitch equal to the flake size (fine 0.2 mm, medium 0.5 mm, chunky 1.0 mm). One
 * byte per slot:
 *   bit 0       a flake held in glue
 *   bit 1       a flake caught at a seam
 *   bits 2-4    loose flakes in the slot, 0..7 (7 = a deep drift)
 *   bits 5-7    with bit 1 set: the blow direction that caught the flake (0..7 = N NE E SE S SW W NW), so a later blow from
 *               another side can shake it loose; otherwise reserved, always 0
 * One flake is drawn per occupied slot; a loose count above 1 draws the slot larger and denser (a drift).
 *
 * File: magic "GLS1", a version byte, the card width and height in 0.01 mm (u32), the number of flakes that have left the card\n * in all the actions so far (u32, saturating), the lattice count, then per lattice:
 * its key (u8 length + ascii), its colour id (u8 length + ascii), the pitch in 0.01 mm (u16), a mode byte
 * (0 = run-length coded, 1 = raw), the payload length (u32) and the payload. A run-length payload is pairs of
 * (value byte, run length as a LEB128 varint). The zip deflates the whole file. Lattice sizes follow from the card
 * size and the pitch (ceil), so a file cannot claim a size that disagrees with its header.
 *
 * `decodeDeposit` dispatches on the version byte (the seam for the later GLD1 reader) and treats every byte as hostile:
 * every length is checked against what is left and against hard limits before anything is allocated.
 *
 * Pure and DOM-free.
 */

export const GLS_MAGIC = [0x47, 0x4c, 0x53, 0x31] as const; // "GLS1"
export const GLS_VERSION = 1;

/** Slot byte bits. */
export const SLOT_HELD = 1;
export const SLOT_CAUGHT = 2;
export const COUNT_SHIFT = 2;
export const COUNT_MASK = 0x1c;
export const MAX_LOOSE = 7;
export const RESERVED_MASK = 0xe0;
/** Bits 5-7 of a caught slot: the blow direction (index 0..7) that caught it. */
export const CATCH_DIR_SHIFT = 5;
export const CATCH_DIR_MASK = 0xe0;
/** True when a slot byte is legal: the top three bits are used only by a caught slot. */
export const slotByteOk = (v: number): boolean => !(v & RESERVED_MASK) || (v & SLOT_CAUGHT) !== 0;

/** Limits (a hostile file can claim anything: nothing past these is ever allocated). */
export const MAX_LATTICES = 8;
export const MAX_CARD_CENTI_MM = 100_000; // 1000 mm
export const MIN_PITCH_CENTI_MM = 10; // 0.1 mm (ultrafine, a later slice)
export const MAX_PITCH_CENTI_MM = 500;
export const MAX_TOTAL_SLOTS = 12_000_000;
export const MAX_ID_LENGTH = 24;

/** Flake sizes of the slice: pitch in mm. */
export const SIZE_PITCH_MM = { ultrafine: 0.1, fine: 0.2, medium: 0.5, chunky: 1.0 } as const;
export type FlakeSize = keyof typeof SIZE_PITCH_MM;

export class DepositError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DepositError';
  }
}

export interface Lattice {
  /** Lattice key (colour id, plus ':medium' / ':chunky' for the larger flakes): the entry of `GlitterLayer.inks`. */
  key: string;
  /** Colour id (an entry of GLITTER_INKS). */
  ink: string;
  /** Slot pitch = flake size in mm (a multiple of 0.01). */
  pitchMm: number;
  w: number;
  h: number;
  data: Uint8Array;
}

export interface Deposit {
  version: 1;
  /** Card size the deposit was made on, in mm (a multiple of 0.01). */
  wMm: number;
  hMm: number;
  /** Flakes that blew or fell off the card in all the actions so far (the Layers panel's count). */
  offCard: number;
  lattices: Lattice[];
}

const centi = (mm: number): number => Math.round(mm * 100);

/** Lattice size in slots for a card and a pitch (both in 0.01 mm: exact integer maths). */
export function latticeDims(wCenti: number, hCenti: number, pitchCenti: number): { w: number; h: number } {
  return { w: Math.max(1, Math.ceil(wCenti / pitchCenti)), h: Math.max(1, Math.ceil(hCenti / pitchCenti)) };
}

/** The key of the lattice a pour of this colour and size goes into. */
export function latticeKey(ink: string, size: FlakeSize): string {
  return size === 'fine' ? ink : `${ink}:${size}`;
}
/** The colour id of a lattice key. */
export function inkOfKey(key: string): string {
  const i = key.indexOf(':');
  return i < 0 ? key : key.slice(0, i);
}

export function emptyDeposit(wMm: number, hMm: number): Deposit {
  return { version: 1, wMm: centi(wMm) / 100, hMm: centi(hMm) / 100, offCard: 0, lattices: [] };
}

/** Adds an empty lattice (throws when the lattice limit is reached). Returns it. */
export function addLattice(d: Deposit, key: string, ink: string, pitchMm: number): Lattice {
  if (d.lattices.length >= MAX_LATTICES) throw new DepositError('too many kinds of glitter in one layer');
  const pc = centi(pitchMm);
  const { w, h } = latticeDims(centi(d.wMm), centi(d.hMm), pc);
  // never build a deposit the reader would refuse (ultrafine on a big card is the way to reach this)
  let used = w * h;
  for (const o of d.lattices) used += o.w * o.h;
  if (used > MAX_TOTAL_SLOTS) throw new DepositError('the glitter data is too big');
  const lat: Lattice = { key, ink, pitchMm: pc / 100, w, h, data: new Uint8Array(w * h) };
  d.lattices.push(lat);
  return lat;
}

export function cloneDeposit(d: Deposit): Deposit {
  return { version: 1, wMm: d.wMm, hMm: d.hMm, offCard: d.offCard, lattices: d.lattices.map((l) => ({ ...l, data: l.data.slice() })) };
}

/** Counts per state over a whole deposit (loose = flakes lying loose, in all slots). */
export function depositCounts(d: Deposit): { held: number; caught: number; loose: number } {
  let held = 0;
  let caught = 0;
  let loose = 0;
  for (const l of d.lattices) {
    const a = l.data;
    for (let i = 0; i < a.length; i++) {
      const v = a[i];
      if (!v) continue;
      held += v & SLOT_HELD;
      caught += (v >> 1) & 1;
      loose += (v & COUNT_MASK) >> COUNT_SHIFT;
    }
  }
  return { held, caught, loose };
}

// ---------------------------------------------------------------------------
// encode
// ---------------------------------------------------------------------------

class Writer {
  buf: Uint8Array;
  n = 0;
  constructor(cap = 1024) {
    this.buf = new Uint8Array(cap);
  }
  private grow(extra: number): void {
    if (this.n + extra <= this.buf.length) return;
    let cap = this.buf.length * 2;
    while (cap < this.n + extra) cap *= 2;
    const nb = new Uint8Array(cap);
    nb.set(this.buf.subarray(0, this.n));
    this.buf = nb;
  }
  u8(v: number): void {
    this.grow(1);
    this.buf[this.n++] = v & 255;
  }
  u16(v: number): void {
    this.u8(v);
    this.u8(v >>> 8);
  }
  u32(v: number): void {
    this.u16(v & 0xffff);
    this.u16(v >>> 16);
  }
  varint(v: number): void {
    while (v >= 128) {
      this.u8((v & 127) | 128);
      v = Math.floor(v / 128);
    }
    this.u8(v);
  }
  bytes(a: ArrayLike<number>): void {
    this.grow(a.length);
    this.buf.set(a as ArrayLike<number>, this.n);
    this.n += a.length;
  }
  str(s: string): void {
    this.u8(s.length);
    for (let i = 0; i < s.length; i++) this.u8(s.charCodeAt(i) & 127);
  }
  done(): Uint8Array {
    return this.buf.slice(0, this.n);
  }
}

const isId = (s: string): boolean => s.length > 0 && s.length <= MAX_ID_LENGTH && /^[\x21-\x7e]+$/.test(s);

/** Run-length payload of a slot array. */
function rleEncode(a: Uint8Array): Uint8Array {
  const w = new Writer(Math.min(a.length * 2 + 16, 1 << 16));
  let i = 0;
  while (i < a.length) {
    const v = a[i];
    let j = i + 1;
    while (j < a.length && a[j] === v) j++;
    w.u8(v);
    w.varint(j - i);
    i = j;
  }
  return w.done();
}

/** Encodes a deposit to `GLS1` bytes. Deterministic: the same deposit always gives the same bytes. */
export function encodeDeposit(d: Deposit): Uint8Array {
  if (d.lattices.length > MAX_LATTICES) throw new DepositError('too many kinds of glitter in one layer');
  const wc = centi(d.wMm);
  const hc = centi(d.hMm);
  const w = new Writer(4096);
  w.bytes(GLS_MAGIC);
  w.u8(GLS_VERSION);
  w.u32(wc);
  w.u32(hc);
  w.u32(Math.min(0xffffffff, Math.max(0, Math.floor(d.offCard))));
  w.u8(d.lattices.length);
  for (const l of d.lattices) {
    const pc = centi(l.pitchMm);
    const dims = latticeDims(wc, hc, pc);
    if (!isId(l.key) || !isId(l.ink)) throw new DepositError('bad lattice id');
    if (l.w !== dims.w || l.h !== dims.h || l.data.length !== dims.w * dims.h) throw new DepositError('lattice size does not match the card');
    w.str(l.key);
    w.str(l.ink);
    w.u16(pc);
    const rle = rleEncode(l.data);
    if (rle.length < l.data.length) {
      w.u8(0);
      w.u32(rle.length);
      w.bytes(rle);
    } else {
      w.u8(1);
      w.u32(l.data.length);
      w.bytes(l.data);
    }
  }
  return w.done();
}

// ---------------------------------------------------------------------------
// decode
// ---------------------------------------------------------------------------

class Reader {
  n = 0;
  readonly b: Uint8Array;
  constructor(b: Uint8Array) {
    this.b = b;
  }
  left(): number {
    return this.b.length - this.n;
  }
  need(k: number): void {
    if (k < 0 || this.n + k > this.b.length) throw new DepositError('the glitter data is cut short');
  }
  u8(): number {
    this.need(1);
    return this.b[this.n++];
  }
  u16(): number {
    const lo = this.u8();
    return lo | (this.u8() << 8);
  }
  u32(): number {
    const lo = this.u16();
    return (lo | (this.u16() << 16)) >>> 0;
  }
  str(): string {
    const len = this.u8();
    if (len < 1 || len > MAX_ID_LENGTH) throw new DepositError('bad lattice id');
    this.need(len);
    let s = '';
    for (let i = 0; i < len; i++) {
      const c = this.b[this.n++];
      if (c < 0x21 || c > 0x7e) throw new DepositError('bad lattice id');
      s += String.fromCharCode(c);
    }
    return s;
  }
}

/** Decodes a run-length payload into exactly `total` slots (anything else is an error). */
function rleDecode(p: Uint8Array, total: number): Uint8Array {
  const out = new Uint8Array(total);
  let o = 0;
  let i = 0;
  while (i < p.length) {
    const v = p[i++];
    if (!slotByteOk(v)) throw new DepositError('bad slot value');
    let run = 0;
    let mul = 1;
    let k = 0;
    for (;;) {
      if (i >= p.length || k >= 5) throw new DepositError('bad run length');
      const b = p[i++];
      run += (b & 127) * mul;
      k++;
      if (b < 128) break;
      mul *= 128;
    }
    if (run < 1 || o + run > total) throw new DepositError('runs do not fit the lattice');
    if (v) out.fill(v, o, o + run);
    o += run;
  }
  if (o !== total) throw new DepositError('runs do not fill the lattice');
  return out;
}

function decodeV1(r: Reader): Deposit {
  const wc = r.u32();
  const hc = r.u32();
  if (wc < 100 || hc < 100 || wc > MAX_CARD_CENTI_MM || hc > MAX_CARD_CENTI_MM) throw new DepositError('bad card size');
  const offCard = r.u32();
  const count = r.u8();
  if (count > MAX_LATTICES) throw new DepositError('too many kinds of glitter in one layer');
  const lattices: Lattice[] = [];
  let slots = 0;
  const keys = new Set<string>();
  for (let li = 0; li < count; li++) {
    const key = r.str();
    const ink = r.str();
    if (keys.has(key)) throw new DepositError('duplicate lattice');
    keys.add(key);
    const pc = r.u16();
    if (pc < MIN_PITCH_CENTI_MM || pc > MAX_PITCH_CENTI_MM) throw new DepositError('bad flake size');
    const { w, h } = latticeDims(wc, hc, pc);
    slots += w * h;
    if (slots > MAX_TOTAL_SLOTS) throw new DepositError('the glitter data is too big');
    const mode = r.u8();
    const len = r.u32();
    r.need(len);
    const payload = r.b.subarray(r.n, r.n + len);
    r.n += len;
    let data: Uint8Array;
    if (mode === 0) data = rleDecode(payload, w * h);
    else if (mode === 1) {
      if (len !== w * h) throw new DepositError('raw lattice has the wrong size');
      data = payload.slice();
      for (let i = 0; i < data.length; i++) if (!slotByteOk(data[i])) throw new DepositError('bad slot value');
    } else throw new DepositError('bad lattice mode');
    lattices.push({ key, ink, pitchMm: pc / 100, w, h, data });
  }
  if (r.left() !== 0) throw new DepositError('extra bytes after the glitter data');
  return { version: 1, wMm: wc / 100, hMm: hc / 100, offCard, lattices };
}

/** Decodes `GLS1` bytes. Throws a DepositError on anything wrong (never any other error, never a huge allocation). */
export function decodeDeposit(bytes: Uint8Array): Deposit {
  const r = new Reader(bytes);
  for (let i = 0; i < 4; i++) if (r.u8() !== GLS_MAGIC[i]) throw new DepositError('not glitter data');
  const version = r.u8();
  // version dispatch: the later reader for GLD1 (explicit flakes) goes in here
  if (version === 1) return decodeV1(r);
  throw new DepositError(`glitter data version ${version} is not supported`);
}

/** `decodeDeposit` that answers null instead of throwing. */
export function tryDecodeDeposit(bytes: Uint8Array): Deposit | null {
  try {
    return decodeDeposit(bytes);
  } catch (e) {
    if (e instanceof DepositError) return null;
    throw e;
  }
}
