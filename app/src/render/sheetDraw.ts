/** Draws the shape of the card's sheet (sheet/card.ts) into the light on it. Its picture is uploaded once per sheet. */
import type { CardSheet } from '../sheet/card';
import type { GLKit, Mat3, Program } from './glkit';

export interface SheetFrame {
  view: Mat3;
  widthPx: number;
  heightPx: number;
  pxPerMm: number;
  /** Thickness of the bare card, mm. */
  cardH: number;
  /** Heights so far, up to date. */
  heights: WebGLTexture;
  setRig(p: Program): void;
}

/** Height of the edge as the uniforms of SHEET_RIM. A card that lies flat has none. */
export function setRim(p: Program, sheet: CardSheet | null): void {
  const r = sheet?.rim ?? FLAT;
  for (let k = 0; k < 4; k++) p.f(`u_rim${k}`, r[4 * k], r[4 * k + 1], r[4 * k + 2], r[4 * k + 3]);
}
const FLAT = new Array<number>(16).fill(0);

export class SheetPass {
  private made: { key: string; tex: WebGLTexture } | null = null;

  constructor(private readonly kit: GLKit) {}

  private texture(s: CardSheet): WebGLTexture {
    if (this.made?.key === s.key) return this.made.tex;
    const { gl } = this.kit;
    if (this.made) gl.deleteTexture(this.made.tex);
    const m = s.map();
    const tex = this.kit.texture({ width: m.width, height: m.height, internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.FLOAT, data: m.data, filter: gl.LINEAR });
    this.made = { key: s.key, tex };
    return tex;
  }

  draw(p: Program, s: CardSheet, f: SheetFrame): void {
    const { gl } = this.kit;
    const map = this.texture(s);
    p.use();
    f.setRig(p);
    p.tex('u_map', map).tex('u_hread', f.heights).mat3('u_view', f.view).f('u_size', f.widthPx, f.heightPx).f('u_pxPerMm', f.pxPerMm).f('u_cardH', f.cardH);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.DST_COLOR, gl.SRC_COLOR, gl.ZERO, gl.ONE);
    this.kit.drawQuad();
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  rest(): void {
    if (this.made) this.kit.gl.deleteTexture(this.made.tex);
    this.made = null;
  }
}
