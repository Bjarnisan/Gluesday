/**
 * Tape, glue, glitter, ink and everything without a shape of its own for the tracer. The 3D paper mode's DecalPainter paints each one once with the app's own passes; here
 * the picture is read back, cut to the part that is painted, and kept as long as the painter keeps it.
 */
import type { GluePassApi } from '../render/contracts';
import type { GLKit } from '../render/glkit';
import { DecalPainter, type DecalSource } from '../three/render/decals';
import { FlatPainter } from '../three/render/flat';
import { toSrgb } from '../three/render/mixing';
import { srgbToLinear, type Ink3D, type Scene3D } from '../three/scene3d';
import type { RtTexture } from './scene';

/** A painted film: sRGB-encoded colour already multiplied by its opacity (alpha, linear). */
export interface RtFilm {
  tex: RtTexture;
  /** The part of the sheet's uv the picture covers: x, y, width, height. Outside it there is nothing. */
  crop: [number, number, number, number];
  /** Which cells of an N x N grid over the whole uv have paint in or beside them. */
  cells: Uint8Array;
}
export const FILM_CELLS = 128;

/** Cuts the picture to what is painted. Null = nothing is. */
export function cutFilm(data: Uint8Array, width: number, height: number): RtFilm | null {
  const px = new Uint32Array(data.buffer, data.byteOffset, width * height);
  const N = FILM_CELLS;
  const hit = new Uint8Array(N * N);
  const col = Uint8Array.from({ length: width }, (_, x) => Math.floor(((x + 0.5) * N) / width));
  let x0 = width, x1 = -1, y0 = height, y1 = -1;
  for (let y = 0; y < height; y++) {
    const row = Math.floor(((y + 0.5) * N) / height) * N;
    let any = false;
    for (let x = 0, i = y * width; x < width; x++, i++) {
      if (px[i] === 0) continue;
      any = true;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      hit[row + col[x]] = 1;
    }
    if (any) { y1 = y; if (y < y0) y0 = y; }
  }
  if (x1 < 0) return null;
  // one clear texel all round, so that the paint ends softly and not at the cut
  x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(width - 1, x1 + 1); y1 = Math.min(height - 1, y1 + 1);
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const out = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) out.set(px.subarray((y0 + y) * width + x0, (y0 + y) * width + x0 + w), y * w);
  const cells = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!hit[y * N + x]) continue;
    for (let j = Math.max(0, y - 1); j <= Math.min(N - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(N - 1, x + 1); i++) cells[j * N + i] = 1;
  }
  return { tex: { width: w, height: h, data: new Uint8Array(out.buffer) }, crop: [x0 / width, y0 / height, w / width, h / height], cells };
}

const inkFilms = new WeakMap<object, { key: string; film: RtFilm | null }>();
/**
 * Handwriting and drawing as a film. The app lays ink over paper in sRGB, the tracer in linear light: the coverage is worked out for the
 * mean colour of the sheet (three/render/mixing.ts gmCover). Felt-tip filters the paper: what it takes from a sheet of that colour. Relief
 * and shine of crayon and paint are left out.
 */
export function inkFilm(q: Ink3D): RtFilm | null {
  const { piece } = q, key = [q.opacity, ...q.under].join('|');
  const old = inkFilms.get(piece);
  if (old?.key === key) return old.film;
  const { data } = piece.albedo, n = piece.width * piece.height, out = new Uint8Array(n * 4);
  const under = q.under.map(toSrgb), felt = piece.ink!.multiply;
  for (let i = 0; i < 4 * n; i += 4) {
    let A = 0;
    const lin = [0, 0, 0];
    if (felt) {
      const T = [0, 1, 2].map((c) => 1 + (Math.pow(data[i + c] / 255, 2.2) - 1) * q.opacity), rest = Math.min(...T);
      A = 1 - rest;
      for (let c = 0; c < 3; c++) lin[c] = q.under[c] * (T[c] - rest);
    } else if (data[i + 3] > 0) {
      const a = (data[i + 3] / 255) * q.opacity;
      let sum = 0, of = 0;
      for (let c = 0; c < 3; c++) {
        const ink = Math.min(1, data[i + c] / data[i + 3]), d = ink - under[c], w = d * d + 1e-4;
        lin[c] = srgbToLinear(ink);
        const far = Math.abs(d) >= 0.02 ? (srgbToLinear(under[c] + d * a) - q.under[c]) / (lin[c] - q.under[c]) : a;
        sum += far * w;
        of += w;
      }
      A = Math.min(1, Math.max(0, sum / of));
      for (let c = 0; c < 3; c++) lin[c] *= A;
    }
    if (A < 0.004) continue;
    for (let c = 0; c < 3; c++) out[i + c] = Math.round(255 * toSrgb(lin[c]));
    out[i + 3] = Math.round(255 * A);
  }
  const film = cutFilm(out, piece.width, piece.height);
  inkFilms.set(piece, { key, film });
  return film;
}

/** The triangles (index triples from `start`, `count` indices) that have paint on them. */
export function paintedTriangles(film: RtFilm, uv: Float32Array, index: Uint32Array, start: number, count: number): Uint32Array {
  const N = FILM_CELLS, out = new Uint32Array(count);
  const cell = (v: number): number => Math.min(N - 1, Math.max(0, Math.floor(v * N)));
  let n = 0;
  for (let i = start; i < start + count; i += 3) {
    const a = 2 * index[i], b = 2 * index[i + 1], c = 2 * index[i + 2];
    const x0 = cell(Math.min(uv[a], uv[b], uv[c])), x1 = cell(Math.max(uv[a], uv[b], uv[c]));
    const y0 = cell(Math.min(uv[a + 1], uv[b + 1], uv[c + 1])), y1 = cell(Math.max(uv[a + 1], uv[b + 1], uv[c + 1]));
    let any = false;
    for (let y = y0; y <= y1 && !any; y++) for (let x = x0; x <= x1 && !any; x++) any = film.cells[y * N + x] === 1;
    if (any) { out[n++] = index[i]; out[n++] = index[i + 1]; out[n++] = index[i + 2]; }
  }
  return out.slice(0, n);
}

const VS = `#version 300 es
layout(location=0) in vec2 a_unit;
void main() { gl_Position = vec4(a_unit * 2.0 - 1.0, 0.0, 1.0); }`;
const ENCODE_FS = `#version 300 es
precision highp float;
uniform sampler2D u_pic;
layout(location=0) out vec4 o;
void main() {
  vec4 t = clamp(texelFetch(u_pic, ivec2(gl_FragCoord.xy), 0), 0.0, 1.0);
  o = vec4(mix(t.rgb * 12.92, 1.055 * pow(max(t.rgb, vec3(1e-6)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, t.rgb)), t.a);
}`;
/** The painter does not say how large its pictures are; the texture does. */
const SIZE_FS = `#version 300 es
precision highp float;
uniform sampler2D u_pic;
layout(location=0) out vec4 o;
void main() { ivec2 s = textureSize(u_pic, 0); o = vec4(s.x & 255, s.x >> 8, s.y & 255, s.y >> 8) / 255.0; }`;

export class FilmReader {
  private painter: DecalPainter;
  private flats: FlatPainter;
  private made = new Map<string, { key: string; film: RtFilm | null }>();
  /** Pictures read back so far (tests, docs). */
  reads = 0;

  /** `draw`, `free`: the standard renderer's picture of a scene (three/render/flat.ts). */
  constructor(private kit: GLKit, glue: GluePassApi, ...standard: ConstructorParameters<typeof FlatPainter> extends [GLKit, ...infer R] ? R : never) {
    this.painter = new DecalPainter(kit, glue);
    this.flats = new FlatPainter(kit, ...standard);
  }

  /** The painted films by sheet id; one with nothing on it is left out. The same film object = the same picture. */
  sync(scene: Scene3D, src: DecalSource, pxPerMm: number): Map<string, RtFilm> {
    const out = new Map<string, RtFilm>();
    // For a tape the painter widens the lamp until the pass draws no shadow, and that also spreads the lamp's gloss over the whole
    // strip: clear tape turns grey on dark paper. As a film it is painted in the real light, with the pass's faint shadow at lifted ends.
    const sheets = scene.sheets.map((s) => (s.kind === 'tape' ? { ...s, kind: 'film' as const } : s));
    const decals = this.painter.sync({ ...scene, sheets }, src, pxPerMm);
    this.flats.sync(scene, src.input, pxPerMm, decals);
    for (const [id, d] of decals) {
      let e = this.made.get(id);
      if (!e || e.key !== d.key) this.made.set(id, (e = { key: d.key, film: this.read(d.tex) }));
      if (e.film) out.set(id, e.film);
    }
    for (const id of this.made.keys()) if (!decals.has(id)) this.made.delete(id);
    return out;
  }

  private read(tex: WebGLTexture): RtFilm | null {
    this.reads++;
    const size = this.draw('raytrace-film-size', SIZE_FS, tex, 1, 1);
    const w = size[0] + 256 * size[1], h = size[2] + 256 * size[3];
    return cutFilm(this.draw('raytrace-film', ENCODE_FS, tex, w, h), w, h);
  }

  private draw(name: string, fs: string, tex: WebGLTexture, w: number, h: number): Uint8Array {
    const { kit } = this, { gl } = kit;
    const t = kit.target(w, h, [{ internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, filter: gl.NEAREST }]);
    const out = new Uint8Array(w * h * 4);
    try {
      t.bind();
      for (const c of [gl.BLEND, gl.SCISSOR_TEST, gl.DEPTH_TEST, gl.CULL_FACE]) gl.disable(c);
      gl.colorMask(true, true, true, true);
      kit.program(name, VS, fs).use().tex('u_pic', tex);
      kit.drawQuad();
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.pixelStorei(gl.PACK_ALIGNMENT, 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, out);
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      t.dispose();
    }
    return out;
  }

  dispose(): void {
    this.painter.dispose();
    this.flats.dispose();
    this.made.clear();
  }
}
