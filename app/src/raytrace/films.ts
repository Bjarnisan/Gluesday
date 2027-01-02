/**
 * Tape, glue, glitter, ink and everything without a shape of its own for the tracer. The 3D paper mode's DecalPainter paints each one once with the app's own passes; here
 * the picture is read back, cut to the part that is painted, and kept as long as the painter keeps it.
 */
import { FILM_CELLS, paintedTriangles } from './filmCells';
import { FELT_FULL } from '../build/marks/bite';
import { DENT, heightAt } from '../build/marks/dent';
import type { GluePassApi } from '../render/contracts';
import type { GLKit } from '../render/glkit';
import { DecalPainter, type DecalSource } from '../three/render/decals';
import { FlatPainter } from '../three/render/flat';
import { INK } from '../three/render/markLook';
import { overInLight, toSrgb } from '../three/render/mixing';
import type { Ink3D, Scene3D } from '../three/scene3d';
import type { RtTexture } from './scene';
import { FLAT, GRAPHITE, pressedTexel, skinTexel } from './skin';

/** A painted film: sRGB-encoded colour already multiplied by its opacity (alpha, linear). */
export interface RtFilm {
  tex: RtTexture;
  /** How it mirrors, over the same crop (skinByte); none = it does not, or its glints are painted. */
  skin?: RtTexture;
  /** Writing whose paper is asked by the shader (matter/grip.ts): `tex` is what a full touch leaves, `skin` how hard the tip bore down there. */
  grip?: NonNullable<NonNullable<Ink3D['piece']['ink']>['grip']>['tool'];
  /** Ink of a pen that pressed its sheet: the skin's second and third channels are the slope of the groove (skin.ts pressedTexel). */
  dent?: true;
  /** The part of the sheet's uv the picture covers: x, y, width, height. Outside it there is nothing. */
  crop: [number, number, number, number];
  /** Which cells of an N x N grid over the whole uv have paint in or beside them. */
  cells: Uint8Array;
}
export { FILM_CELLS, paintedTriangles };

/** Cuts the picture to what is painted or mirrors. Null = nothing does. */
export function cutFilm(data: Uint8Array, width: number, height: number, skin?: Uint8Array, there?: (i: number) => boolean): RtFilm | null {
  const px = new Uint32Array(data.buffer, data.byteOffset, width * height), sk = skin && new Uint32Array(skin.buffer, skin.byteOffset, width * height);
  const N = FILM_CELLS;
  const hit = new Uint8Array(N * N);
  const col = Uint8Array.from({ length: width }, (_, x) => Math.floor(((x + 0.5) * N) / width));
  let x0 = width, x1 = -1, y0 = height, y1 = -1;
  for (let y = 0; y < height; y++) {
    const row = Math.floor(((y + 0.5) * N) / height) * N;
    let any = false;
    for (let x = 0, i = y * width; x < width; x++, i++) {
      if (px[i] === 0 && !(there ? there(i) : skin?.[4 * i + 2])) continue;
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
  const part = (from: Uint32Array): RtTexture => {
    const out = new Uint32Array(w * h);
    for (let y = 0; y < h; y++) out.set(from.subarray((y0 + y) * width + x0, (y0 + y) * width + x0 + w), y * w);
    return { width: w, height: h, data: new Uint8Array(out.buffer) };
  };
  const cells = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!hit[y * N + x]) continue;
    for (let j = Math.max(0, y - 1); j <= Math.min(N - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(N - 1, x + 1); i++) cells[j * N + i] = 1;
  }
  return { tex: part(px), ...(sk ? { skin: part(sk) } : {}), crop: [x0 / width, y0 / height, w / width, h / height], cells };
}

/** Loose glitter: a flake is about this wide, leans this much (RMS slope, as on glitter card) and mirrors this sharply. */
const LOOSE_FLAKE_MM = 0.4, LOOSE_TILT = 0.42, LOOSE_ALPHA = 0.05;
const flakeSkins = new WeakMap<Uint8Array | Uint8ClampedArray, { mm: number; skin: RtTexture }>();
const chance = (x: number, y: number, k: number): number => {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(k, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};
/**
 * A skin for a painted film of loose glitter: every flake leans its own way, so its glint comes and goes as the card is tilted.
 * `mm`: how wide the picture is on the card. (The flakes of the skin are not the painted ones; at this size the eye cannot tell.)
 */
export function flakeSkin(tex: RtTexture, mm: number): RtTexture {
  const old = flakeSkins.get(tex.data);
  if (old && old.mm === mm) return old.skin;
  const { width, height, data } = tex, out = new Uint8Array(width * height * 4);
  const per = mm / width / LOOSE_FLAKE_MM; // flakes per texel
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) {
    if (!data[i + 3]) continue;
    const gx = (x + 0.5) * per, gy = (y + 0.5) * per, cx = Math.floor(gx), cy = Math.floor(gy);
    let best = 9, fx = 0, fy = 0;
    for (let v = cy - 1; v <= cy + 1; v++) for (let u = cx - 1; u <= cx + 1; u++) {
      const dx = gx - u - chance(u, v, 1), dy = gy - v - chance(u, v, 2), d = dx * dx + dy * dy;
      if (d < best) { best = d; fx = u; fy = v; }
    }
    const r = LOOSE_TILT * Math.sqrt(-Math.log(1 - 0.999 * chance(fx, fy, 3))), a = 2 * Math.PI * chance(fx, fy, 4), l = Math.hypot(r, 1);
    skinTexel(out, i, (r * Math.cos(a)) / l, (r * Math.sin(a)) / l, 0, LOOSE_ALPHA);
  }
  const skin = { width, height, data: out };
  flakeSkins.set(tex.data, { mm, skin });
  return skin;
}

/** The slope of a pen's groove (build/marks/dent.ts) at every dot of an ink, mm up per mm, canvas axes; and whether the sheet is pressed there. */
function grooveOf(q: Ink3D): { at: (i: number) => [number, number]; there: (i: number) => boolean } {
  const { width: W, height: H } = q.piece, { map } = q.piece.ink!, [a, b, c, d] = q.toUv, k = 0.5 * DENT.mm;
  const z = (x: number, y: number): number => heightAt(map, Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x)));
  return {
    at: (i) => {
      const x = i % W, y = Math.floor(i / W), u = k * W * (z(x + 1, y) - z(x - 1, y)), v = k * H * (z(x, y + 1) - z(x, y - 1));
      return [u * a + v * b, -(u * c + v * d)];
    },
    there: (i) => heightAt(map, i) !== 0,
  };
}

/**
 * Writing with a bite (build/marks/bite.ts) for a photo: the picture is what a full touch of the tip leaves on this sheet, the skin says in its first
 * channel how hard the tip bore down and in its last two how it mirrors (of a felt pen's, which does not: in its second how much wax lies under it). How much of it the bumps of the sheet let through is for the shader.
 */
function gripFilm(q: Ink3D, g: NonNullable<NonNullable<Ink3D['piece']['ink']>['grip']>): RtFilm | null {
  const { width: W, height: H } = q.piece, n = W * H, out = new Uint8Array(n * 4), skin = new Uint8Array(n * 4), under = q.under.map(toSrgb), lin = [0, 0, 0], ink = [0, 0, 0];
  const lead = g.tool === 'pencil', much = lead ? GRAPHITE.shine : 0.5 * INK.shine, alpha = Math.round(255 * (lead ? GRAPHITE.rough : 0.42) ** 2);
  const groove = q.piece.ink!.dent ? grooveOf(q) : null;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    if (groove) pressedTexel(skin, o, ...groove.at(i), g.press[i] / 255, lead ? GRAPHITE.rough ** 2 : 1);
    if (!g.press[i]) continue;
    if (g.tool === 'felt' || g.tool === 'rub') {
      const T = [0, 1, 2].map((j) => 1 + (Math.pow(g.rgba[o + j] / 255, (2.2 * g.rgba[o + 3]) / 255 / FELT_FULL) - 1) * q.opacity), rest = Math.min(...T);
      if (1 - rest < 0.004) continue;
      for (let j = 0; j < 3; j++) out[o + j] = Math.round(255 * Math.min(1, toSrgb(q.under[j] * (T[j] - rest))));
      out[o + 3] = Math.round(255 * (1 - rest));
      if (groove) continue;
      skin[o] = Math.round(255 * toSrgb(g.press[i] / 255));
      // (crayon under it: what the bumps hold of that takes no ink)
      if (g.wax) skin[o + 1] = Math.round(255 * toSrgb(g.wax[i] / 255));
      skin[o + 3] = 255;
      continue;
    }
    for (let j = 0; j < 3; j++) ink[j] = g.rgba[o + j] / 255;
    const A = overInLight(ink, under, q.under, (g.rgba[o + 3] / 255) * q.opacity, lin);
    if (A < 0.004) continue;
    for (let j = 0; j < 3; j++) out[o + j] = Math.round(255 * Math.min(1, toSrgb(lin[j] * (lead ? 1 : INK.gain))));
    out[o + 3] = Math.round(255 * A);
    if (groove) continue;
    skin[o] = Math.round(255 * toSrgb(g.press[i] / 255));
    skin[o + 2] = Math.round(255 * toSrgb(0.5 * much));
    skin[o + 3] = alpha;
  }
  const film = cutFilm(out, W, H, skin, groove?.there);
  return film && { ...film, grip: g.tool, ...(groove ? { dent: true as const } : {}) };
}

const inkFilms = new WeakMap<object, { key: string; film: RtFilm | null }>();
/**
 * Handwriting and drawing as a film. The app lays ink over paper in sRGB, the tracer in linear light: the coverage is worked out for the
 * mean colour of the sheet (three/render/mixing.ts). Felt-tip filters the paper: what it takes from a sheet of that colour. Crayon, pencil
 * and paint have the relief and the shine of their mark map (three/render/markLook.ts INK); crayon and pencil (piece.ink.dry) are a film a few
 * hundredths of a mm high, so of their relief only INK.dryHeight.
 */
export function inkFilm(q: Ink3D, photo = false): RtFilm | null {
  const { piece } = q, asked = photo ? piece.ink!.grip : undefined, key = [q.opacity, ...q.under, ...q.toUv.slice(0, 4), !!asked].join('|');
  const old = inkFilms.get(piece);
  if (old?.key === key) return old.film;
  if (asked) {
    const film = gripFilm(q, asked);
    inkFilms.set(piece, { key, film });
    return film;
  }
  const { data } = piece.albedo, { width: W, height: H } = piece, n = W * H, out = new Uint8Array(n * 4);
  const under = q.under.map(toSrgb), { map, multiply: felt } = piece.ink!, skin = felt ? undefined : new Uint8Array(n * 4);
  // slope per texel of the map -> slope per mm of the card (toUv: mm, y up -> uv)
  const [a, b, c, d] = q.toUv, k = (INK.heightMm * (piece.ink!.dry ? INK.dryHeight : 1) * 0.5) / 255, lin = [0, 0, 0], ink = [0, 0, 0];
  // (strokes saved before wax was thinned lie up to five times as high in the map: none of them stands above INK.dryTop)
  const top = piece.ink!.dry ? INK.dryTop * 255 : 255, high = (i: number): number => Math.min(map[i], top);
  // (in a photo a pencil's groove turns the paper too, so its skin keeps that and not the next to nothing that graphite stands high)
  const groove = photo && piece.ink!.dent && !felt ? grooveOf(q) : null;
  for (let i = 0; i < 4 * n; i += 4) {
    let A = 0;
    if (felt) {
      const T = [0, 1, 2].map((j) => 1 + (Math.pow(data[i + j] / 255, 2.2) - 1) * q.opacity), rest = Math.min(...T);
      A = 1 - rest;
      for (let j = 0; j < 3; j++) lin[j] = q.under[j] * (T[j] - rest);
    } else if (data[i + 3] > 0) {
      for (let j = 0; j < 3; j++) ink[j] = Math.min(1, data[i + j] / data[i + 3]);
      A = overInLight(ink, under, q.under, (data[i + 3] / 255) * q.opacity, lin);
    }
    if (groove) pressedTexel(skin!, i, ...groove.at(i >> 2), 0.5 * INK.shine * A, (INK.rough[0] + ((INK.rough[1] - INK.rough[0]) * map[i + 1]) / 255) ** 2);
    const gloss = piece.ink!.gloss && skin ? map[i + 1] / 255 : 0;
    if (A < 0.004 && gloss < 0.02) { if (skin && !groove) skinTexel(skin, i, 0, 0, 0, INK.rough[0] ** 2); continue; }
    for (let j = 0; j < 3; j++) out[i + j] = Math.round(255 * Math.min(1, toSrgb(lin[j] * (felt ? 1 : INK.gain))));
    out[i + 3] = Math.round(255 * A);
    if (!skin || groove) continue;
    const x = (i >> 2) % W, u = k * W * (high(x + 1 < W ? i + 4 : i) - high(x > 0 ? i - 4 : i));
    const v = k * H * (high(i + 4 * W < 4 * n ? i + 4 * W : i) - high(i >= 4 * W ? i - 4 * W : i));
    const gx = u * a + v * b, gy = u * c + v * d, l = Math.hypot(gx, gy, 1);
    skinTexel(skin, i, -gx / l, gy / l, piece.ink!.gloss ? INK.glossShine * gloss : INK.shine * A, piece.ink!.gloss ? INK.glossRough ** 2 : (INK.rough[0] + ((INK.rough[1] - INK.rough[0]) * map[i + 1]) / 255) ** 2);
  }
  const cut = cutFilm(out, W, H, skin, groove?.there), film = cut && groove ? { ...cut, dent: true as const } : cut;
  inkFilms.set(piece, { key, film });
  return film;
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
/** three/render/decals.ts Decal3D.skin -> skinTexel. */
const SKIN_FS = `#version 300 es
precision highp float;
uniform sampler2D u_pic;
layout(location=0) out vec4 o;
void main() {
  vec4 t = clamp(texelFetch(u_pic, ivec2(gl_FragCoord.xy), 0), 0.0, 1.0);
  vec2 tilt = t.rg * 2.0 - 1.0;
  vec3 l = vec3(${FLAT.toFixed(6)} * (1.0 + 0.98 * mix(tilt, vec2(0.0), lessThan(abs(tilt), vec2(0.002)))), t.b);
  o = vec4(mix(l * 12.92, 1.055 * pow(max(l, vec3(1e-6)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, l)), t.a);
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
  private room = new Map<string, Uint8Array<ArrayBuffer>>();
  /** Pictures read back so far (tests, docs). */
  reads = 0;

  /** `draw`, `free`: the standard renderer's picture of a scene (three/render/flat.ts). */
  constructor(private kit: GLKit, glue: GluePassApi, ...standard: ConstructorParameters<typeof FlatPainter> extends [GLKit, ...infer R] ? R : never) {
    this.painter = new DecalPainter(kit, glue);
    this.flats = new FlatPainter(kit, ...standard);
  }

  /** The painted films by sheet id; one with nothing on it is left out. The same film object = the same picture. */
  sync(scene: Scene3D, src: DecalSource, pxPerMm: number): Map<string, RtFilm> {
    const out = new Map<string, RtFilm>(), decals = this.paint(scene, src, pxPerMm);
    for (const [id, d] of decals) {
      let e = this.made.get(id);
      if (!e || e.key !== d.key) this.made.set(id, (e = { key: d.key, film: this.read(d.tex, d.skin) }));
      if (e.film) out.set(id, e.film);
    }
    for (const id of this.made.keys()) if (!decals.has(id)) this.made.delete(id);
    return out;
  }

  /** Only paints them: who then waits for the graphics card (photo/heavy.ts `painted`) does not stand still in sync(). */
  paint(scene: Scene3D, src: DecalSource, pxPerMm: number): ReturnType<DecalPainter['sync']> {
    // For a tape the painter widens the lamp until the pass draws no shadow, and that also spreads the lamp's gloss over the whole
    // strip: clear tape turns grey on dark paper. As a film it is painted in the real light, with the pass's faint shadow at lifted ends.
    const sheets = scene.sheets.map((s) => (s.kind === 'tape' ? { ...s, kind: 'film' as const } : s));
    const decals = this.painter.sync({ ...scene, sheets }, { ...src, skin: true }, pxPerMm);
    this.flats.sync(scene, src.input, pxPerMm, decals);
    return decals;
  }

  private read(tex: WebGLTexture, skin?: WebGLTexture): RtFilm | null {
    this.reads++;
    const size = this.draw('raytrace-film-size', SIZE_FS, tex, 1, 1);
    const w = size[0] + 256 * size[1], h = size[2] + 256 * size[3];
    return cutFilm(this.draw('raytrace-film', ENCODE_FS, tex, w, h), w, h, skin && this.draw('raytrace-film-skin', SKIN_FS, skin, w, h));
  }

  private draw(name: string, fs: string, tex: WebGLTexture, w: number, h: number): Uint8Array {
    const { kit } = this, { gl } = kit;
    const t = kit.target(w, h, [{ internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE, filter: gl.NEAREST }]);
    // (one buffer for all of them, cutFilm copies what it keeps: a new one of tens of MB each time has the page collecting garbage for a second)
    const n = w * h * 4, kept = this.room.get(name);
    if (!kept || kept.length < n) this.room.set(name, new Uint8Array(n));
    const out = this.room.get(name)!.subarray(0, n);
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
    this.room.clear();
  }
}
