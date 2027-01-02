/**
 * The card's outline (cut/cardOutline.ts: a torn edge, a card with a shape) on the graphics card, read by shaders/cardTear.ts. Making it takes a
 * few tenths of a second, so while a slider is dragged the app keeps the tear it has and makes the new one when the hand rests.
 */
import { cardEdgeField } from '../build/cardEdgeField';
import { cardOutline, cardOutlineKey, type CardOutline } from '../cut/cardOutline';
import type { Project } from '../model/types';
import type { GLKit, Program } from './glkit';

/** As far out as the mip levels of neighbouring strips do not run into each other where they are read. */
const MAX_LOD = 2.5;

/** A picture of the whole card has no neighbours to run into. */
const WHOLE_MAX_LOD = 4;

export interface CardTearOn { tear: CardOutline; tex: WebGLTexture; size: [number, number]; inMm: number; cell: number; outPx: number }

/** Texels of an outline that is only there for its shadow. */
const SHADOW_MOST = 4e5;

/** How long the hand must rest (ms). */
const REST_MS = 160;

export class CardTearTex {
  private made: CardTearOn | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private done: (() => void) | null = null;
  /** Something newer is on its way: resolves when it can be drawn. */
  wait: Promise<void> | null = null;

  constructor(private readonly kit: GLKit) {}

  /** Null: the card is a plain rectangle. `later`: an older outline of a card of this size will do for now (`wait` tells when to draw again). */
  of(p: Project, later = false): CardTearOn | null {
    const key = cardOutlineKey(p);
    if (!key) return this.rest();
    if (this.made?.tear.key === key) return this.settle(), this.made;
    if (later && this.made && this.made.tear.widthPx === p.canvas.widthPx && this.made.tear.heightPx === p.canvas.heightPx) {
      this.wait ??= new Promise((r) => (this.done = r));
      if (this.timer) clearTimeout(this.timer);
      this.timer = setTimeout(() => this.make(p), REST_MS);
      return this.made;
    }
    return this.make(p);
  }

  private settle(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const done = this.done;
    this.done = this.wait = null;
    done?.();
  }

  private make(p: Project): CardTearOn | null {
    this.rest();
    return this.draw(cardOutline(p));
  }

  /** An outline made elsewhere (burntShape.ts), for a shadow: small and quick, because it changes while a match burns. */
  shadowOf(o: CardOutline, most = SHADOW_MOST): CardTearOn | null {
    if (this.made?.tear.key === o.key) return this.made;
    this.rest();
    return this.draw(o, most);
  }

  private draw(tear: CardOutline | null, most?: number): CardTearOn | null {
    if (!tear || this.kit.gl.isContextLost()) return null;
    const { gl } = this.kit, f = cardEdgeField(tear, most);
    const tex = this.kit.texture({ width: f.width, height: f.height, internalFormat: f.channels === 1 ? gl.R16F : gl.RGBA16F, format: f.channels === 1 ? gl.RED : gl.RGBA, type: gl.FLOAT, data: f.data, filter: gl.LINEAR, wrap: gl.CLAMP_TO_EDGE, mipmap: this.kit.colorBufferFloat });
    return (this.made = { tear, tex, size: [f.width, f.height], inMm: f.inMm, cell: f.cell, outPx: f.outPx });
  }

  rest(): null {
    this.settle();
    if (this.made) this.kit.gl.deleteTexture(this.made.tex);
    return (this.made = null);
  }
}

/** The uniforms of CARD_TEAR. `scale`: target px per card px. */
export function setTear(p: Program, kit: GLKit, t: CardTearOn | null, scale: number, dummy: WebGLTexture): Program {
  const lod = t && kit.colorBufferFloat ? Math.min(t.tear.shaped ? WHOLE_MAX_LOD : MAX_LOD, Math.max(0, Math.log2(1 / (scale * t.cell)) - 0.5)) : 0;
  p.tex('u_tear', t?.tex ?? dummy).f('u_tearA', t ? (t.tear.shaped ? 2 : 1) : 0, t?.cell ?? 1, t?.outPx ?? 0, lod);
  return p.f('u_tearSize', t?.size[0] ?? 1, t?.size[1] ?? 1, t?.inMm ?? 0);
}
