/** EXPERIMENT (time machine): the test card. Several construction papers, a photo, tape, newsprint, felt-tip and crayon. */
import { putAsset } from '../assets/assetStore';
import { createImageLayer, createProject, createShapeLayer, createTapeLayer } from '../model/factory';
import type { Layer, PaperTypeId, Project, Vec2 } from '../model/types';
import { mulberry } from './noise';

/** How a layer's material ages. */
export type Material = 'construction' | 'white' | 'newsprint' | 'photo' | 'ink' | 'glitter' | 'felt' | 'tape';

export interface Card {
  project: Project;
  material: Record<string, Material>;
  id: Record<'snow' | 'tree' | 'star' | 'bauble' | 'bauble2' | 'heart' | 'news' | 'photo' | 'label' | 'tape1' | 'tape2', string>;
}

export const CARD_COLOR = '#b02a30';

const blobOf = (c: OffscreenCanvas) => c.convertToBlob({ type: 'image/png' });

/** A snapshot print of the dog with a white border. */
async function photoPrint() {
  const src = await createImageBitmap(await (await fetch('/samples/dog-corgi.jpg')).blob());
  const c = new OffscreenCanvas(900, 760);
  const g = c.getContext('2d')!;
  g.fillStyle = '#f6f3ea';
  g.fillRect(0, 0, 900, 760);
  const w = 824, h = 684;
  const s = Math.max(w / src.width, h / src.height);
  g.drawImage(src, (src.width - w / s) / 2, (src.height - h / s) * 0.35, w / s, h / s, 38, 38, w, h);
  return putAsset(await blobOf(c), 'source', 'dog-print.png');
}

async function newsClipping() {
  const c = new OffscreenCanvas(720, 420);
  const g = c.getContext('2d')!;
  g.fillStyle = '#dedbd0';
  g.fillRect(0, 0, 720, 420);
  g.fillStyle = '#1d1c1a';
  g.textAlign = 'center';
  g.font = '900 54px "Playfair Display"';
  g.fillText('SNOW FOR CHRISTMAS', 360, 70, 680);
  g.fillRect(24, 90, 672, 4);
  g.font = '22px "Courier Prime"';
  g.fillText('THE EVENING POST  ·  22 DECEMBER', 360, 122);
  g.fillRect(24, 136, 672, 2);
  g.textAlign = 'left';
  g.font = '17px "Playfair Display"';
  const words = 'the first flakes fell on the town last night and children were out before breakfast with sledges mittens and very large plans the baker says the ovens stay warm'.split(' ');
  const r = mulberry(5);
  for (let col = 0; col < 3; col++)
    for (let y = 166; y < 405; y += 21) {
      let line = '';
      while (line.length < 24) line += words[(r() * words.length) | 0] + ' ';
      g.fillText(line, 28 + col * 232, y, 208);
    }
  return putAsset(await blobOf(c), 'source', 'clipping.png');
}

/** A wax crayon stroke: many small grainy dabs with paper showing through. */
function crayon(g: OffscreenCanvasRenderingContext2D, pts: [number, number][], color: string, width: number, seed: number) {
  const r = mulberry(seed);
  g.fillStyle = color;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 1.5);
    for (let k = 0; k < n; k++)
      for (let d = 0; d < 7; d++) {
        const x = ax + ((bx - ax) * k) / n + (r() - 0.5) * width;
        const y = ay + ((by - ay) * k) / n + (r() - 0.5) * width;
        g.globalAlpha = 0.35 + r() * 0.6;
        g.fillRect(x, y, 2.4, 2.4);
      }
  }
  g.globalAlpha = 1;
}

/** The white label: felt-tip writing and a crayon heart. */
async function label() {
  const c = new OffscreenCanvas(900, 380);
  const g = c.getContext('2d')!;
  g.fillStyle = '#f7f5ee';
  g.fillRect(0, 0, 900, 380);
  g.fillStyle = '#3a2f9e';
  g.font = '700 108px "Caveat"';
  g.fillText('To Grandma,', 40, 130);
  g.font = '700 78px "Caveat"';
  g.fillText('I drew you our dog', 64, 228);
  g.fillText('love from Ida, age 6', 120, 326);
  const heart: [number, number][] = [];
  for (let i = 0; i <= 48; i++) {
    const t = (i / 48) * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3, y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    heart.push([775 + x * 5.4, 130 - y * 5.4]);
  }
  crayon(g, heart, '#d8202c', 17, 3);
  for (let k = 0; k < 7; k++) crayon(g, [[738 + k * 4, 98 + k * 13], [808 + k * 3, 82 + k * 13]], '#e2343c', 12, 20 + k);
  return putAsset(await blobOf(c), 'source', 'label.png');
}

export async function buildCard(): Promise<Card> {
  await Promise.all(['700 40px "Caveat"', '900 40px "Playfair Display"', '20px "Courier Prime"', '17px "Playfair Display"'].map((f) => document.fonts.load(f)));
  const p = createProject({ styleId: 'cutglue', dpi: 150 });
  const W = p.canvas.widthPx, H = p.canvas.heightPx;
  p.background = { ...p.background, paper: { ...p.background.paper, type: 'construction', tint: null }, color: CARD_COLOR, edge: 'clean', imageAssetId: null };
  p.finish = { ...p.finish, showSurface: false, vignette: 0, grain: 0 };
  if (p.finish.capture) p.finish = { ...p.finish, capture: { ...p.finish.capture, mode: 'clean' } };

  const material: Record<string, Material> = {};
  const id = {} as Card['id'];
  const add = (key: keyof Card['id'], l: Layer, m: Material) => {
    p.layers.push(l);
    id[key] = l.id;
    material[l.id] = m;
    l.name = key;
  };
  const shape = (kind: Parameters<typeof createShapeLayer>[1], color: string, x: number, y: number, w: number, h: number, rot: number, paper: PaperTypeId = 'construction', glue = 'glue-stick', points?: Vec2[]) => {
    const l = createShapeLayer(p, kind, color);
    l.width = w * W;
    l.height = h * W;
    if (points) l.points = points;
    l.transform = { ...l.transform, x: x * W, y: y * H, rotation: rot };
    l.look = { cut: { tool: 'scissors', skill: 0.45 }, paper: { type: paper }, glue: { type: glue as 'glue-stick' } };
    return l;
  };
  add('tree', shape('tree', '#1f7a43', 0.72, 0.43, 0.46, 0.66, 0.04), 'construction');
  add('star', shape('star', '#e6b93c', 0.725, 0.19, 0.19, 0.19, -0.1, 'glitter', 'pva'), 'glitter');
  add('bauble', shape('circle', '#f0c02e', 0.79, 0.45, 0.095, 0.095, 0), 'construction');
  add('bauble2', shape('circle', '#2c62c4', 0.73, 0.565, 0.11, 0.11, 0), 'construction');
  // the snow hill: a wavy polygon, layer-local px around the centre
  const hill: Vec2[] = [];
  const hw = 0.56 * W, hh = 0.09 * H;
  for (let i = 0; i <= 24; i++) {
    const u = i / 24;
    hill.push({ x: -hw + 2 * hw * u, y: -hh * (0.55 + 0.45 * Math.sin(u * 7.5 + 0.4)) });
  }
  hill.push({ x: hw, y: hh }, { x: -hw, y: hh });
  add('snow', shape('polygon', '#eef0ee', 0.5, 0.93, (2 * hw) / W, (2 * hh) / W, 0, 'construction', 'pva', hill), 'white');

  const image = async (key: 'news' | 'photo' | 'label', asset: Awaited<ReturnType<typeof label>>, frac: number, x: number, y: number, rot: number, paper: PaperTypeId, glue: string, m: Material) => {
    p.assets[asset.id] = asset;
    const l = createImageLayer(p, { sourceAssetId: asset.id, maskAssetId: null, crop: { x: 0, y: 0, w: asset.width, h: asset.height }, fitFraction: frac });
    l.transform = { ...l.transform, x: x * W, y: y * H, rotation: rot };
    l.look = { cut: { tool: 'scissors', skill: 0.6, marginMm: 0.01, roughness: 0.1 }, paper: { type: paper }, glue: { type: glue as 'pva' } };
    add(key, l, m);
  };
  await image('news', await newsClipping(), 0.52, 0.31, 0.135, -0.07, 'newspaper', 'glue-stick', 'newsprint');
  await image('photo', await photoPrint(), 0.62, 0.38, 0.45, -0.05, 'matte-photo', 'none', 'photo');
  await image('label', await label(), 0.72, 0.43, 0.79, 0.035, 'cardstock', 'pva', 'ink');
  add('heart', shape('heart', '#7a3fa8', 0.85, 0.72, 0.15, 0.14, 0.2, 'construction', 'hot-glue'), 'construction');

  const tape = (key: 'tape1' | 'tape2', x: number, y: number, rot: number) => {
    const t = createTapeLayer(p, x * W, y * H, rot);
    t.tape = 'masking';
    t.color = '#e9e0bd';
    t.lengthMm = 27;
    t.widthMm = 12;
    add(key, t, 'tape');
  };
  tape('tape1', 0.105, 0.312, -0.75);
  tape('tape2', 0.655, 0.283, 0.68);
  return { project: p, material, id };
}
