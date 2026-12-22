/**
 * materialdebug.html?real=1 : small cards through the app's own Engine, drawn by the '3D paper' mode and by the standard renderer.
 * shoot.mjs calls __shots.<name>(); every shot leaves its picture on the page's canvas.
 */
import '../../../fonts/loadFonts';
import { engine } from '../../../engine/Engine';
import type { RenderModeId } from '../../../engine/renderModes';
import { ornamentPhoto, treePhoto } from '../../../harness/testImages';
import { createImageLayer, createProject, createShapeLayer, createTapeLayer, createTextLayer } from '../../../model/factory';
import type { CutToolId, Layer, PaperTypeId, Project } from '../../../model/types';
import { setSeededRandom } from '../../../util/random';

const out = document.createElement('canvas');
document.body.appendChild(out);
const glCanvas = document.createElement('canvas');
glCanvas.width = glCanvas.height = 16;
glCanvas.style.cssText = 'position:absolute;left:-10000px';
document.body.appendChild(glCanvas);

type Box = [x: number, y: number, w: number, h: number];
interface LookArgs {
  paper?: PaperTypeId;
  tint?: string | null;
  tool?: CutToolId;
  skill?: number;
  wrinkle?: number;
  aging?: number;
}

/** `w` x `h` mm card; all positions in mm. */
class Card {
  p: Project;
  constructor(w: number, h: number) {
    setSeededRandom(4711);
    this.p = createProject({ styleId: 'cartoon', sizeMm: { w, h }, name: 'real' });
    this.p.id = 'p_real';
    this.p.background.paper = { ...this.p.background.paper, type: 'cardstock', tint: '#f6f3ec', wrinkle: 0, aging: 0 };
  }
  private px(mm: number): number {
    return (mm / 25.4) * this.p.canvas.dpi;
  }
  private put(l: Layer): void {
    l.id = `l${this.p.layers.length}`;
    this.p.layers.push(l);
  }
  private add(l: Layer, o: LookArgs): void {
    l.look = {
      ...l.look,
      paper: { ...l.look.paper, type: o.paper ?? 'printer', tint: o.tint ?? null, wrinkle: o.wrinkle ?? 0, aging: o.aging ?? 0 },
      cut: { ...l.look.cut, tool: o.tool ?? 'scissors', skill: o.skill ?? 0.6, roughness: 0.3, seed: 100 + this.p.layers.length },
    };
    this.put(l);
  }
  rect([x, y, w, h]: Box, color: string, o: LookArgs, rotation = 0): void {
    const l = createShapeLayer(this.p, 'rect', color);
    l.width = this.px(w);
    l.height = this.px(h);
    l.transform = { ...l.transform, x: this.px(x), y: this.px(y), rotation, scale: 1 };
    this.add(l, o);
  }
  photo(a: Awaited<ReturnType<typeof treePhoto>>, x: number, y: number, frac: number, o: LookArgs, masked = true): void {
    this.p.assets[a.image.id] = a.image;
    this.p.assets[a.mask.id] = a.mask;
    const l = createImageLayer(this.p, { sourceAssetId: a.image.id, maskAssetId: masked ? a.mask.id : null, crop: { x: 0, y: 0, w: 900, h: 900 }, fitFraction: frac });
    l.transform = { ...l.transform, x: this.px(x), y: this.px(y), rotation: 0 };
    this.add(l, o);
  }
  text(t: string, x: number, y: number, sizeMm: number): void {
    const l = createTextLayer(this.p, t);
    l.sizeMm = sizeMm;
    l.transform = { ...l.transform, x: this.px(x), y: this.px(y), rotation: 0 };
    this.put(l);
  }
  tape(x: number, y: number, rotation: number, lengthMm: number): void {
    const l = createTapeLayer(this.p, this.px(x), this.px(y), rotation);
    l.tape = 'masking';
    l.color = '#e6d3a3';
    l.lengthMm = lengthMm;
    l.widthMm = 12;
    this.put(l);
  }
}

const cards: Record<string, () => Promise<Card>> = {
  /** Torn edges of printed (white core), dyed, rough and thin papers; a folded flap. */
  async torn() {
    const [orn, tree] = await Promise.all([ornamentPhoto(), treePhoto()]);
    const c = new Card(120, 80);
    c.photo(orn, 22, 22, 0.5, { paper: 'magazine', tool: 'torn' });
    c.photo(tree, 60, 22, 0.5, { paper: 'printer', tool: 'torn' });
    c.rect([99, 20, 28, 26], '#c8302c', { paper: 'construction', tint: '#c8302c', tool: 'torn' });
    c.rect([20, 60, 28, 24], '#e3ddcf', { paper: 'newspaper', tool: 'torn' });
    c.rect([54, 60, 26, 24], '#b58a5a', { paper: 'kraft', tool: 'torn' });
    c.rect([88, 60, 24, 26], '#5a9a4a', { paper: 'construction', tint: '#5a9a4a', tool: 'folded', skill: 0.2 });
    c.photo(orn, 109, 62, 0.3, { paper: 'printer', skill: 0 });
    return c;
  },
  /** Crumpled and aged sheets (paper.wrinkle, paper.aging). */
  async wrinkle() {
    const tree = await treePhoto();
    const c = new Card(120, 80);
    [0, 0.3, 0.8].forEach((w, i) => {
      const x = 22 + 38 * i;
      const last = i === 2;
      c.photo(tree, x, 21, 0.45, { paper: 'printer', wrinkle: w }, false);
      c.rect([x, 59, 32, 28], last ? '#b58a5a' : '#3f74b0', { paper: last ? 'kraft' : 'construction', tint: last ? null : '#3f74b0', wrinkle: w, aging: last ? 0.5 : 0 });
    });
    return c;
  },
  /** Tissue and vellum over print, lettering, tape and each other. */
  async see() {
    const [orn, tree] = await Promise.all([ornamentPhoto(), treePhoto()]);
    const c = new Card(120, 80);
    c.photo(tree, 24, 24, 0.55, { paper: 'printer' });
    c.photo(orn, 62, 24, 0.55, { paper: 'printer' });
    c.text('NOEL', 98, 22, 9);
    c.tape(24, 62, 0.1, 34);
    c.rect([62, 60, 24, 18], '#2b5f9e', { paper: 'construction', tint: '#2b5f9e' });
    c.rect([26, 34, 28, 34], '#e8425a', { paper: 'tissue', tint: '#e8425a' }, 0.08);
    c.rect([64, 36, 28, 34], '#ffffff', { paper: 'vellum' }, -0.06);
    c.rect([101, 28, 26, 28], '#ffffff', { paper: 'tissue', tint: '#ffffff' }, 0.05);
    c.rect([24, 64, 20, 22], '#ffffff', { paper: 'vellum' }, 0.1);
    // overlapping see-through sheets
    c.rect([94, 62, 22, 20], '#f2c230', { paper: 'tissue', tint: '#f2c230' }, 0.05);
    c.rect([105, 66, 20, 20], '#3a86c8', { paper: 'tissue', tint: '#3a86c8' }, -0.1);
    return c;
  },
};

async function draw(c: Card, mode: RenderModeId, scale: number): Promise<ImageBitmap> {
  const ok = await engine.setRenderMode(mode);
  if (!ok.ok) throw new Error(ok.reason);
  engine.setProject(c.p);
  await engine.whenIdle();
  return createImageBitmap(await engine.exportPng(scale, 'final'));
}

const ready = (async () => {
  engine.attach(glCanvas);
  await document.fonts.ready;
  await engine.whenWarm();
})();

const shots: Record<string, () => Promise<unknown>> = {};
for (const name of Object.keys(cards)) {
  shots[`real-${name}`] = async () => {
    await ready;
    const c = await cards[name]();
    const t0 = performance.now();
    const three = await draw(c, 'three', 1.5);
    const ms = Math.round(performance.now() - t0);
    const std = await draw(c, 'standard', 1.5);
    out.width = three.width;
    out.height = three.height + std.height + 6;
    const g = out.getContext('2d')!;
    g.drawImage(three, 0, 0);
    g.drawImage(std, 0, three.height + 6);
    return { size: [three.width, three.height], ms3d: ms, order: 'top: 3D paper, bottom: standard' };
  };
}
(window as unknown as { __shots: typeof shots }).__shots = shots;
