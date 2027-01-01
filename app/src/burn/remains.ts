/**
 * What is still there of a thing that has burnt away, while the match is held: a pom-pom draws together to a charred lump and of a tinsel stem
 * the wires are left (craftbox/model.ts staysBurnt). The live view (view.ts) shows, where a thing burns away, what lay under it; so for these
 * it is given one picture more a level: the card with them burnt right through, cut out to what is left of them. Without it a hole stood in
 * the ball, and the card in it, until the fire was out and the builder's own picture came.
 */
import { buildCraft } from '../craftbox/build';
import { craftSpec, staysBurnt } from '../craftbox/model';
import type { Sprite } from '../craftbox/canvas';
import { getPiecePool } from '../build/worker/pool';
import { emptyGrid, encodeBurn } from '../model/burn';
import type { CraftLayer, Layer, Project } from '../model/types';
import { pxPerMm } from '../model/units';
import type { RenderInput } from '../render/contracts';
import { mat3Mul, mat3Translate, type Mat3 } from '../render/glkit';

/** So far round a thing its fire reaches, mm (a stem of wire bends sideways). */
const ROOM_MM = 8;

/**
 * How far a ball has drawn together there, of 255. Burnt from one side it stays larger than one that is burnt right through (pompom.ts singed), and that is
 * the usual case: with all of it gone a ring of card was seen round the lump until the fire was out. Wires are bare from far less.
 */
const DRAWN_IN = 110;
/** The same thing, charred all over. */
export function burntThrough(layer: CraftLayer, dpi: number): CraftLayer {
  const k = pxPerMm(dpi), path = layer.path?.length ? layer.path : [[0, 0]], room = (layer.sizeMm + ROOM_MM) * k, xs = path.map((p) => p[0]), ys = path.map((p) => p[1]);
  const x0 = Math.min(...xs) - room, y0 = Math.min(...ys) - room, cell = k, g = emptyGrid(x0, y0, cell, Math.ceil((Math.max(...xs) + room - x0) / cell), Math.ceil((Math.max(...ys) + room - y0) / cell));
  g.scorch.fill(255);
  g.gone.fill(DRAWN_IN);
  return { ...layer, burn: encodeBurn(g) };
}

/** The levels of the live view that have such a thing: what of the card each of them shows, and those things burnt through. */
export function levelsThatStay(p: Project, level: ReadonlyMap<string, number>): { level: number; layers: Layer[]; things: CraftLayer[] }[] {
  return Array.from({ length: Math.max(0, ...level.values()) }, (_, k) => k + 1).flatMap((l) => {
    const things = p.layers.filter((x): x is CraftLayer => level.get(x.id) === l && staysBurnt(x)).map((x) => burntThrough(x, p.canvas.dpi));
    return things.length ? [{ level: l, things, layers: p.layers.filter((x) => (level.get(x.id) ?? 0) <= l) }] : [];
  });
}

/** What is drawn with these things in place of the ones on the card. (A picture is made of the pieces the card on screen has: they are not built for it.) */
const inPlaceOf = (made: ReadonlyMap<string, { layer: CraftLayer; sprite: Sprite }>, matrix: (l: Layer) => Mat3) => (input: RenderInput): RenderInput => ({
  ...input,
  layers: input.layers.map((rl) => {
    const m = made.get(rl.layer.id);
    return m ? { ...rl, layer: m.layer, layerMatrix: matrix(m.layer), built: { layerId: m.layer.id, buildScale: 1, pieces: [], craft: m.sprite, version: `burnt through ${m.layer.seed} ${m.layer.sizeMm} ${m.layer.color} ${m.layer.burn!.x0}` } } : rl;
  }),
});

/**
 * Those pictures, by level (null: nothing of that level stays). `picture`: draws these layers of the card, `scale` px to a canvas px, with `edit` made to
 * what is drawn; `matrix`: where a layer lies on it, from its own units to canvas px.
 */
export async function remainsOf(p: Project, level: ReadonlyMap<string, number>, scale: number, picture: (layers: Layer[], edit: (input: RenderInput) => RenderInput) => Promise<ImageBitmap>, matrix: (l: Layer) => Mat3): Promise<(ImageBitmap | null)[]> {
  const out: (ImageBitmap | null)[] = [];
  for (const { level: l, layers, things } of levelsThatStay(p, level)) {
    const made = new Map<string, { layer: CraftLayer; sprite: Sprite }>();
    for (const layer of things) made.set(layer.id, { layer, sprite: (await buildCraft(craftSpec(p, layer, 1), pxPerMm(p.canvas.dpi), 1, getPiecePool(), new AbortController().signal, 1)).sprite });
    const whole = await picture(layers, inPlaceOf(made, matrix)), c = new OffscreenCanvas(whole.width, whole.height), g = c.getContext('2d')!;
    for (const { layer, sprite: s } of made.values()) {
      const m = mat3Mul(matrix(layer), mat3Translate(s.x0, s.y0)), cut = new OffscreenCanvas(s.w, s.h);
      cut.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(s.alb), s.w, s.h), 0, 0);
      g.setTransform(scale * m[0], scale * m[1], scale * m[3], scale * m[4], scale * m[6], scale * m[7]);
      g.drawImage(cut, 0, 0);
    }
    g.resetTransform();
    g.globalCompositeOperation = 'source-in';
    g.drawImage(whole, 0, 0);
    whole.close();
    out[l] = c.transferToImageBitmap();
  }
  return Array.from({ length: out.length }, (_, l) => out[l] ?? null);
}
