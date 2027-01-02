/**
 * Gives the finished picture of a crumpled card its wavy outline and bent corners (crumple/edge.ts). The card is painted as flat as
 * ever, with everything on it; then the picture near the edge is moved to where the paper really is, so pieces, ink, burn marks and
 * candlelight all follow. Around it lies the table (it stays where it is, only the shadow follows the edge), or on screen the desk, or
 * nothing at all in a file that can be see-through.
 *
 * Nothing here runs, compiles or allocates for a card without creases.
 */
import { finish } from '../util/steps';
import { creaseEdgeSteps, type CreaseEdge, type CutOutline } from '../crumple/edge';
import { cardOutline } from '../cut/cardOutline';
import { distanceTo } from '../geometry/cutAway';
import type { Ring } from '../geometry/polygon';
import { resolveCapture } from '../model/capture';
import { beyondCard } from '../model/cardShapes';
import type { Project } from '../model/types';
import { layoutOf } from './capture/caps';
import { screenLookFor } from './capture/screenLook';
import type { GLKit, Program, RenderTarget } from './glkit';
import { EDGE_SCENE_FS, EDGE_SHEET_FS } from './shaders/creaseEdge';
import type { DeskLight } from './shaders/desk';
import { FULLSCREEN_VS } from './shaders/finish';

/**
 * Where the wavy edge is made: 'scene' = in the picture, something is around the card there; 'sheet' = when the picture is laid on the
 * desk or written to a file. Null: the edge is straight (also on an old television or in a paper border, where the picture's own rim
 * is the end of the world).
 */
export const wavyEdge = (p: Project): { edge: CreaseEdge; in: 'scene' | 'sheet' } | null => finish(wavyEdgeSteps(p));
/** wavyEdge() in small parts. */
export function* wavyEdgeSteps(p: Project): Generator<void, { edge: CreaseEdge; in: 'scene' | 'sheet' } | null> {
  if (!p.crease || p.crease.edge === 'straight') return null;
  // (with something that sticks out: its edge stays where it was cut)
  const beyond = beyondCard(p), room = beyond?.edge ? undefined : beyond; // (a torn rectangle waves as it did)
  if (room && room.px > 0) return null;
  const l = layoutOf(p);
  if (l.surround === 'none' && (l.border || l.presentAs !== 'card' || screenLookFor(resolveCapture(p.finish)).kind > 0)) return null;
  // (a card with a shape is made in the picture, also alone ('cut': see-through around it, render/cutSheet.ts): EDGE_SHEET_FS knows
  // only a rectangle's edge)
  if (room && l.surround === 'none') return null;
  const edge = yield* creaseEdgeSteps(p, room ? shapeCut(p) : undefined);
  return edge && { edge, in: l.surround === 'none' ? 'sheet' : 'scene' };
}

const cuts = new WeakMap<object, CutOutline>();
/** A card with a shape: how far a place is in from its own outline (card mm, y down), for crumple/edge.ts. */
export function shapeCut(p: Project): CutOutline | undefined {
  const o = cardOutline(p);
  if (!o) return undefined;
  let c = cuts.get(o);
  if (!c) {
    const away = distanceTo(o.rings.map((q) => q.map(([x, y]) => [x / o.pxPerMm, y / o.pxPerMm]) as Ring), 60);
    cuts.set(o, (c = { key: o.key, inside: (x, y) => -away(x, y) }));
  }
  return c;
}

const straight = new WeakMap<Project, Project>();
/** The card as a file shows it: without anything around it the edge is straight, unless the file was asked to be see-through there. */
export function forFile(p: Project): Project {
  if (!p.crease || p.crease.edge || layoutOf(p).surround !== 'none') return p;
  let s = straight.get(p);
  if (!s) straight.set(p, (s = { ...p, crease: { ...p.crease, edge: 'straight' } }));
  return s;
}

/** What was burnt out of the card, when one sees through it. */
export type Holes = WebGLTexture | null;

/** Only some cards need them: rarePrograms.ts. */
export const CREASE_EDGE_SHEET = ['crease-edge-sheet', FULLSCREEN_VS, EDGE_SHEET_FS] as const, CREASE_EDGE_SCENE = ['crease-edge-scene', FULLSCREEN_VS, EDGE_SCENE_FS] as const;

export class EdgeWarp {
  /** As CreasePass.soon. */
  static soon = (kit: GLKit): Promise<unknown> => Promise.all([kit.programAsync(...CREASE_EDGE_SHEET), kit.programAsync(...CREASE_EDGE_SCENE)]);

  private map: { key: string; tex: WebGLTexture } | null = null;
  private copy: RenderTarget | null = null;
  private tables = new Map<RenderTarget, RenderTarget>();

  constructor(private readonly kit: GLKit, private readonly float: boolean) {}

  /** The way back as a texture (also for the candle, candle/pass.ts). */
  back(e: CreaseEdge): WebGLTexture {
    if (this.map?.key === e.key) return this.map.tex;
    const { gl } = this.kit;
    if (this.map) gl.deleteTexture(this.map.tex);
    const tex = this.kit.texture({ width: e.back.width, height: e.back.height, internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.FLOAT, data: e.back.data, filter: gl.LINEAR, wrap: gl.CLAMP_TO_EDGE });
    this.map = { key: e.key, tex };
    return tex;
  }

  private target(w: number, h: number, n: number): RenderTarget {
    const { gl } = this.kit;
    const a = this.float ? { internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT } : { internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE };
    return this.kit.target(w, h, Array.from({ length: n }, () => a));
  }

  private blit(from: RenderTarget, to: RenderTarget, n: number): void {
    const { gl } = this.kit;
    gl.disable(gl.SCISSOR_TEST);
    for (let i = 0; i < n; i++) {
      to.bindDrawBuffers(Array.from({ length: n }, (_, k) => k === i));
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.fbo);
      gl.readBuffer(gl.COLOR_ATTACHMENT0 + i);
      gl.blitFramebuffer(0, 0, from.width, from.height, 0, 0, from.width, from.height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }
    gl.readBuffer(gl.COLOR_ATTACHMENT0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Remembers what is around the card, before the card and its shadow are there. Leaves `acc` ready for colour. */
  keepAround(acc: RenderTarget): void {
    let t = this.tables.get(acc);
    if (!t) this.tables.set(acc, (t = this.target(acc.width, acc.height, 1)));
    this.blit(acc, t, 1);
    acc.bindDrawBuffers([true, false]);
  }

  private common(p: Program, e: CreaseEdge, holes: Holes): Program {
    const map = this.back(e);
    return p.use().tex('u_edge', map).tex('u_burn', holes ?? map).f('u_burnt', holes ? 1 : 0).f('u_cardMm', e.widthMm, e.heightMm);
  }

  /**
   * The finished scene in `acc` (colour and heights). False: nobody kept what is around the card. `cover`: nothing is around it, `acc`
   * holds the colour as if the paper went on and this how much of each pixel is paper (render/cutSheet.ts split); both are moved.
   */
  scene(acc: RenderTarget, e: CreaseEdge, o: { mm: readonly [number, number, number, number]; light: readonly number[]; cast: number; holes: Holes; /** The uniforms of a torn outline (cardTearTex.ts). */ tear: (p: Program) => void; cover?: RenderTarget }): boolean {
    const around = this.tables.get(acc);
    if (!around) return false;
    const { gl } = this.kit;
    if (!this.copy || this.copy.width !== acc.width || this.copy.height !== acc.height) {
      this.copy?.dispose();
      this.copy = this.target(acc.width, acc.height, 2);
    }
    this.blit(acc, this.copy, 2);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.colorMask(true, true, true, true);
    acc.bindDrawBuffers([true, true]);
    const z = Math.max(o.light[2], 0.2);
    const p = this.common(this.kit.program(...CREASE_EDGE_SCENE), e, o.holes);
    o.tear(p);
    p
      .tex('u_pic', this.copy.textures[0]).tex('u_high', this.copy.textures[1]).tex('u_table', around.textures[0])
      .f('u_map', ...(o.mm as [number, number, number, number])).f('u_slope', o.light[0] / z, o.light[1] / z).f('u_cast', o.cast).f('u_cut', o.cover ? 1 : 0);
    this.kit.drawQuad();
    if (o.cover) {
      o.cover.bind();
      p.f('u_cut', 2);
      this.kit.drawQuad();
    }
    acc.bindDrawBuffers([true, false]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return true;
  }

  /** The picture on the desk, premultiplied, over the desk that is drawn there in full. `to`: device px -> texels, (dev - xy) * zw. */
  onDesk(e: CreaseEdge, o: { tex: WebGLTexture; moved: boolean; mips: boolean; exact: boolean; vp: [number, number]; view: { panX: number; panY: number; zoom: number; dpr: number }; pxPerMm: number; to: [number, number, number, number]; perMm: number; last: [number, number]; light: DeskLight; shade: number; holes: Holes }): void {
    const lum = (c: readonly number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    const direct = lum(o.light.col) * o.light.dir[2], amb = lum(o.light.amb), all = direct + amb || 1;
    this.common(this.kit.program(...CREASE_EDGE_SHEET), e, o.holes)
      .tex('u_tex', o.tex).f('u_file', 0).f('u_moved', o.moved ? 1 : 0).f('u_mips', o.mips ? 1 : 0).f('u_exact', o.exact ? 1 : 0)
      .f('u_vp', ...o.vp).f('u_pan', o.view.panX, o.view.panY).f('u_zoom', o.view.zoom).f('u_dpr', o.view.dpr).f('u_pxPerMm', o.pxPerMm)
      .f('u_to', ...o.to).f('u_perMm', o.perMm, o.perMm).f('u_last', ...o.last)
      .f('u_light', ...(o.light.dir as [number, number, number])).f('u_share', direct / all, amb / all).f('u_shade', o.shade);
    this.kit.drawQuad();
  }

  /** The pixels of a file with nothing around the card, in place: see-through beyond the edge. */
  file(e: CreaseEdge, px: { width: number; height: number; data: Uint8Array }, moved: boolean, holes: Holes): void {
    const { gl } = this.kit;
    const { width: w, height: h, data } = px;
    if (Math.max(w, h) > (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number)) return;
    const src = this.kit.texture({ width: w, height: h, data });
    const out = this.kit.target(w, h, [{ internalFormat: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }]);
    try {
      out.bind();
      gl.disable(gl.BLEND);
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.DEPTH_TEST);
      this.common(this.kit.program(...CREASE_EDGE_SHEET), e, holes)
        .tex('u_tex', src).f('u_file', 1).f('u_moved', moved ? 1 : 0).f('u_mips', 0).f('u_exact', 1)
        .f('u_to', 0, 0, 1, 1).f('u_perMm', w / e.widthMm, h / e.heightMm).f('u_last', w - 1, h - 1);
      this.kit.drawQuad();
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      out.dispose();
      gl.deleteTexture(src);
    }
  }

  drop(acc: RenderTarget): void {
    this.tables.get(acc)?.dispose();
    this.tables.delete(acc);
  }

  /** The card on screen has no creases (any more). */
  rest(): void {
    if (this.map) this.kit.gl.deleteTexture(this.map.tex);
    this.map = null;
    this.copy?.dispose();
    this.copy = null;
    for (const a of [...this.tables.keys()]) this.drop(a);
  }
}
