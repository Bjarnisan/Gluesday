/**
 * What a piece is cut from, as a short text: two sources with the same text give the same piece, byte for byte. A word of thirty
 * letters in which one was changed is then cut again only where something is different (builder.ts, `letters`).
 *
 * What is printed on a letter is a function that draws with Canvas2D. It is run once on a context that draws nothing and writes down
 * every call and every setting. Whatever that context cannot answer for (a picture, a width asked for, a setting read that was never
 * made) makes the source one of a kind: null, and it is cut as ever.
 */
import type { FillSpec, PieceSource } from './types';

/** Two 32-bit sums side by side (cyrb53's mixing), over words. */
class Sum {
  private a = 0xdeadbeef;
  private b = 0x41c6ce57;
  word(v: number): void {
    this.a = Math.imul(this.a ^ v, 2654435761);
    this.b = Math.imul(this.b ^ v, 1597334677);
    this.a ^= this.a >>> 15;
    this.b ^= this.b >>> 13;
  }
  text(s: string): void {
    this.word(s.length);
    for (let i = 0; i < s.length; i++) this.word(s.charCodeAt(i));
  }
  bytes(d: Uint8Array | Uint8ClampedArray): void {
    this.word(d.length);
    const whole = d.byteOffset % 4 === 0 ? d.length >> 2 : 0, w = new Uint32Array(d.buffer, whole ? d.byteOffset : 0, whole);
    for (let i = 0; i < whole; i++) this.word(w[i]);
    for (let i = whole * 4; i < d.length; i++) this.word(d[i]);
  }
  toString(): string {
    return `${(this.a >>> 0).toString(36)}.${(this.b >>> 0).toString(36)}`;
  }
}

class Unknown extends Error {}

/** Calls that give nothing back. */
const PLAIN = new Set([
  'save', 'restore', 'translate', 'scale', 'rotate', 'transform', 'setTransform', 'resetTransform', 'beginPath', 'closePath', 'moveTo', 'lineTo',
  'quadraticCurveTo', 'bezierCurveTo', 'arc', 'arcTo', 'ellipse', 'rect', 'roundRect', 'fill', 'stroke', 'clip', 'fillRect', 'strokeRect', 'clearRect',
  'fillText', 'strokeText', 'setLineDash',
]);
const GRADIENTS = new Set(['createLinearGradient', 'createRadialGradient', 'createConicGradient']);

const numbers = new Float64Array(1), halves = new Uint32Array(numbers.buffer);

/** Writes down what is drawn on it. */
function notes(sum: Sum): OffscreenCanvasRenderingContext2D {
  const made = new Map<object, number>(), set = new Map<string, unknown>(), kept: Map<string, unknown>[] = [];
  const note = (v: unknown): void => {
    if (typeof v === 'number') {
      numbers[0] = v;
      sum.word(halves[0]);
      sum.word(halves[1]);
    } else if (typeof v === 'string') sum.text(v);
    else if (typeof v === 'boolean' || v === undefined || v === null) sum.text(String(v));
    else if (Array.isArray(v)) (sum.word(v.length), v.forEach(note));
    else if (made.has(v as object)) sum.word(made.get(v as object)!);
    else throw new Unknown();
  };
  const calls = new Map<string, (...args: unknown[]) => unknown>();
  const call = (name: string): ((...args: unknown[]) => unknown) => {
    let f = calls.get(name);
    if (!f) {
      f = (...args) => {
        sum.text(name);
        note(args);
        if (name === 'save') kept.push(new Map(set));
        else if (name === 'restore') {
          const was = kept.pop();
          if (was) (set.clear(), was.forEach((v, k) => set.set(k, v)));
        }
        if (!GRADIENTS.has(name)) return undefined;
        const id = made.size + 1, g = { addColorStop: (at: number, colour: string) => (sum.word(id), note(at), note(colour)) };
        made.set(g, id);
        return g;
      };
      calls.set(name, f);
    }
    return f;
  };
  return new Proxy({}, {
    get: (_, k) => {
      const name = String(k);
      if (PLAIN.has(name) || GRADIENTS.has(name)) return call(name);
      if (set.has(name)) return set.get(name);
      throw new Unknown();
    },
    set: (_, k, v) => {
      sum.text(String(k));
      note(v);
      set.set(String(k), v);
      return true;
    },
  }) as unknown as OffscreenCanvasRenderingContext2D;
}

function fillSign(sum: Sum, f: FillSpec, w: number, h: number): void {
  if (f.kind === 'image') throw new Unknown();
  sum.text(f.kind);
  if (f.kind === 'color') return sum.text(f.color);
  sum.text(f.paperColor);
  f.draw(notes(sum), w, h);
}

/** The text of a source; null: nothing can be said, it has to be cut. `how`: what else the cutting goes by. */
export function sourceSign(src: PieceSource, how: string): string | null {
  // (a mask that is made in the worker belongs to a picture)
  if (src.fill.kind === 'image' || src.subject || Object.getPrototypeOf(src.mask) !== Object.prototype) return null;
  const { mask, outline, fill, subject: _, ...plain } = src, sum = new Sum();
  try {
    sum.text(how);
    sum.text(JSON.stringify(plain));
    sum.word(mask.width);
    sum.word(mask.height);
    sum.bytes(mask.data as Uint8Array);
    sum.text(outline ? JSON.stringify(outline) : '');
    fillSign(sum, fill, mask.width, mask.height);
  } catch (e) {
    if (e instanceof Unknown) return null;
    throw e;
  }
  return `${src.key} ${mask.width}x${mask.height} ${sum}`;
}
