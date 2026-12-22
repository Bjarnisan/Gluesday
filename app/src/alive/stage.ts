/**
 * EXPERIMENT (the card comes alive): takes a card apart with the real renderer. The bare card (with the peel marks each piece
 * would leave) and one picture per piece, cut along the piece's own outline. A "piece" is a shape or photo layer, or one letter.
 */
import { engine, layerMatrix } from '../engine/Engine';
import { mat3Apply } from '../render/glkit';
import { resolveLook } from '../model/look';
import { getPaperType } from '../model/papers';
import { peelMarksFor } from '../model/peelMarks';
import { getStyle } from '../model/styles';
import type { GlueTypeId, Layer, PeelMark, Project } from '../model/types';

export type Pt = [number, number];

export interface Actor {
  id: string;
  layerId: string;
  kind: 'letter' | 'shape' | 'photo';
  char?: string;
  /** Word number and place in it (letters). */
  word?: number;
  slot?: number;
  /** Centre of the piece's box at home, card mm from the card centre. */
  home: Pt;
  w: number;
  h: number;
  /** Outline rings, mm from the box centre. */
  rings: Pt[][];
  /** The piece's picture: the box grown by PAD px on each side. */
  sprite: HTMLCanvasElement;
  colour: [number, number, number];
  skill: number;
  glue: GlueTypeId;
  glueAmount: number;
  /** Stacking order. */
  order: number;
}

export interface Stage {
  wMm: number;
  hMm: number;
  /** Picture px per mm. */
  k: number;
  ground: HTMLCanvasElement;
  actors: Actor[];
}

export const PAD = 2;
const EXPORT_SCALE = 0.5;

const canvasOf = (w: number, h: number): HTMLCanvasElement => {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  return c;
};

async function render(p: Project): Promise<ImageBitmap> {
  engine.setProject(p);
  await engine.whenIdle();
  return createImageBitmap(await engine.exportPng(EXPORT_SCALE));
}

const area = (r: Pt[]): number => Math.abs(r.reduce((s, [x, y], i) => s + x * r[(i + 1) % r.length][1] - r[(i + 1) % r.length][0] * y, 0) / 2);

export async function buildStage(p: Project): Promise<Stage> {
  const pxmm = p.canvas.dpi / 25.4;
  const wMm = p.canvas.widthPx / pxmm, hMm = p.canvas.heightPx / pxmm;
  const k = pxmm * EXPORT_SCALE;
  const actors: Actor[] = [];
  const peels: PeelMark[] = [];
  const style = getStyle(p.styleId);
  let order = 0;

  for (const layer of p.layers as Layer[]) {
    const shot = await render({ ...p, layers: [layer] });
    const built = engine.builder.latest(layer.id)!;
    const m = layerMatrix(layer, built);
    const toMm = (x: number, y: number): Pt => {
      const [cx, cy] = mat3Apply(m, x, y);
      return [cx / pxmm - wMm / 2, cy / pxmm - hMm / 2];
    };
    const look = resolveLook(p, layer, style);
    const groups = layer.kind === 'text' ? built.pieces.map((pc) => [pc]) : [built.pieces];
    const chars = layer.kind === 'text' ? [...layer.text].map((c, i) => ({ c, i })).filter((q) => q.c.trim()) : [];
    for (let g = 0; g < groups.length; g++) {
      const rings = groups[g].flatMap((pc) => pc.rings.map((r) => r.map(([x, y]): Pt => toMm(x, y))));
      const xs = rings.flat().map((q) => q[0]), ys = rings.flat().map((q) => q[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const home: Pt = [(x0 + x1) / 2, (y0 + y1) / 2];
      const w = x1 - x0, h = y1 - y0;
      const sprite = canvasOf(w * k + 2 * PAD, h * k + 2 * PAD);
      const sg = sprite.getContext('2d')!;
      const ox = (home[0] + wMm / 2) * k - sprite.width / 2, oy = (home[1] + hMm / 2) * k - sprite.height / 2;
      // each part of the piece is clipped on its own (parts of one shape overlap: even-odd across them would punch holes)
      for (const pc of groups[g]) {
        sg.save();
        sg.beginPath();
        for (const r of pc.rings) {
          r.forEach(([x, y], i) => {
            const [mx, my] = toMm(x, y);
            const X = (mx + wMm / 2) * k - ox, Y = (my + hMm / 2) * k - oy;
            if (i) sg.lineTo(X, Y);
            else sg.moveTo(X, Y);
          });
          sg.closePath();
        }
        sg.clip('evenodd');
        sg.drawImage(shot, -ox, -oy);
        sg.restore();
      }
      const d = sg.getImageData(0, 0, sprite.width, sprite.height).data;
      let r = 0, gg = 0, b = 0, n = 0;
      for (let i = 0; i < d.length; i += 4 * 7)
        if (d[i + 3] > 240) {
          r += d[i];
          gg += d[i + 1];
          b += d[i + 2];
          n++;
        }
      const local = rings.map((ring) => ring.map(([x, y]): Pt => [x - home[0], y - home[1]]));
      const ch = chars[g];
      let word = 0, slot = 0;
      if (ch && layer.kind === 'text') {
        const before = layer.text.slice(0, ch.i).split(/\s+/);
        word = before.length - 1;
        slot = before[before.length - 1].length;
      }
      actors.push({
        id: `${layer.id}:${g}`,
        layerId: layer.id,
        kind: layer.kind === 'text' ? 'letter' : layer.kind === 'image' ? 'photo' : 'shape',
        ...(ch ? { char: ch.c.toUpperCase(), word, slot } : {}),
        home,
        w,
        h,
        rings: local,
        sprite,
        colour: n ? [r / n / 255, gg / n / 255, b / n / 255] : [0.8, 0.8, 0.8],
        skill: look.cut.skill,
        glue: look.glue.type,
        glueAmount: look.glue.amount,
        order: order++,
      });
      const big = [...local].sort((a, c) => area(c) - area(a));
      peels.push(
        ...peelMarksFor({
          layerId: layer.id,
          glue: look.glue.type,
          skill: look.cut.skill,
          paper: getPaperType(look.paper.type),
          footprint: { x: home[0] + wMm / 2, y: home[1] + hMm / 2, rotation: 0, w, h, outline: big.slice(0, 2) },
          seed: layer.seed + g,
          event: g,
        }),
      );
    }
  }
  const bare = await render({ ...p, layers: [], peels });
  const ground = canvasOf(bare.width, bare.height);
  ground.getContext('2d')!.drawImage(bare, 0, 0);
  return { wMm, hMm, k, ground, actors };
}
