/**
 * Engine: glue between the store (document), the layer builder (CPU) and the renderer (GPU).
 *  - watches the project, (re)builds changed layers in the background
 *  - renders the card on demand and presents it in the viewport canvas
 *  - hit testing, export
 */
import type { Layer, Project } from '../model/types';
import type { BuiltLayer } from '../build/types';
import { LayerBuilder, isPieceLayer } from '../build/builder';
import { GLKit, mat3Apply, mat3Invert, mat3Mul, mat3Rotate, mat3Scale, mat3Translate, type Mat3 } from '../render/glkit';
import { Renderer, type RenderResult, type ViewState } from '../render/Renderer';
import { createGluePass } from '../glue/gluePass';
import type { RenderInput, RenderLayer } from '../render/contracts';
import { getStyle } from '../model/styles';
import { resolveLook } from '../model/look';
import { getAssetBitmap } from '../assets/assetStore';
import { getPaperType } from '../model/papers';

export function layerMatrix(layer: Layer, built: BuiltLayer | null | undefined): Mat3 {
  const t = layer.transform;
  const k = built ? t.scale / built.buildScale : t.scale;
  let m = mat3Translate(t.x, t.y);
  m = mat3Mul(m, mat3Rotate(t.rotation));
  m = mat3Mul(m, mat3Scale(t.flipX ? -k : k, k));
  return m;
}

/** Effective elevation (mm) of a layer above what it rests on. */
export function effectiveElevationMm(project: Project, layer: Layer): number {
  const style = getStyle(project.styleId);
  let e = layer.elevationMm * style.depthScale;
  if (isPieceLayer(layer)) {
    const glue = resolveLook(project, layer, style).glue.type;
    if (glue === 'foam-pads') e += 2.0 * Math.max(0.5, style.depthScale / 2);
    else if (glue === 'hot-glue') e += 0.8;
  }
  return e;
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export class Engine {
  readonly builder = new LayerBuilder();
  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private kit: GLKit | null = null;
  private renderer: Renderer | null = null;
  private project: Project | null = null;
  private view: ViewState = { zoom: 0.4, panX: 0, panY: 0, viewportW: 800, viewportH: 600, dpr: 1 };
  private raf = 0;
  private bgImage: { id: string; bmp: ImageBitmap } | null = null;
  private lastResult: RenderResult | null = null;
  private interacting = false;
  private listeners = new Set<() => void>();
  /** Called after every frame (overlays redraw). */
  onFrame(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  constructor() {
    this.builder.onBuilt(() => this.requestRender());
  }

  attach(canvas: HTMLCanvasElement): void {
    if (this.canvas === canvas) return;
    this.detach();
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 is not available');
    this.canvas = canvas;
    this.gl = gl;
    this.kit = new GLKit(gl);
    this.renderer = new Renderer(this.kit, createGluePass(this.kit));
    this.requestRender();
  }

  detach(): void {
    this.renderer?.dispose();
    this.renderer = null;
    this.kit = null;
    this.gl = null;
    this.canvas = null;
  }

  setView(v: Partial<ViewState>): void {
    this.view = { ...this.view, ...v };
    this.requestRender();
  }

  setInteracting(on: boolean): void {
    this.interacting = on;
    if (!on) this.requestRender();
  }

  setProject(p: Project): void {
    if (p === this.project) return;
    this.project = p;
    const ids = new Set(p.layers.map((l) => l.id));
    this.builder.prune(ids);
    for (const l of p.layers) if (l.visible) void this.builder.ensure(p, l);
    if (p.background.imageAssetId && this.bgImage?.id !== p.background.imageAssetId) {
      const id = p.background.imageAssetId;
      getAssetBitmap(id).then((bmp) => {
        this.bgImage = { id, bmp };
        this.requestRender();
      }, () => {});
    }
    this.requestRender();
  }

  getProject(): Project | null {
    return this.project;
  }

  requestRender(): void {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.frame();
    });
  }

  /** Builds the render input from the current project and the latest (possibly stale) builds. */
  renderInput(project: Project): RenderInput {
    const style = getStyle(project.styleId);
    const layers: RenderLayer[] = [];
    const boxes: { box: Box; top: number }[] = [];
    for (const layer of project.layers) {
      if (!layer.visible) continue;
      const built = isPieceLayer(layer) ? this.builder.latest(layer.id) ?? null : null;
      if (isPieceLayer(layer) && !built) continue;
      const m = layerMatrix(layer, built);
      const box = built ? worldBox(built, m) : null;
      let base = 0;
      if (box) for (const b of boxes) if (overlaps(b.box, box)) base = Math.max(base, b.top);
      const elevationMm = effectiveElevationMm(project, layer);
      if (box && built) {
        const thick = Math.max(0, ...built.pieces.map((p) => p.paper.thicknessMm + p.elevationMm));
        boxes.push({ box, top: base + elevationMm + thick });
      }
      layers.push({ layer, built, baseHeightMm: base, elevationMm, layerMatrix: m });
    }
    const bgImage = project.background.imageAssetId && this.bgImage?.id === project.background.imageAssetId ? this.bgImage.bmp : null;
    return { project, style, layers, backgroundImage: bgImage };
  }

  private frame(): void {
    if (!this.renderer || !this.project || !this.canvas) return;
    const c = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    const W = Math.round(c.clientWidth * dpr);
    const H = Math.round(c.clientHeight * dpr);
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
    }
    this.view.viewportW = c.clientWidth;
    this.view.viewportH = c.clientHeight;
    this.view.dpr = dpr;
    const input = this.renderInput(this.project);
    // Render the composite at the resolution the viewport needs (never above full res).
    let scale = Math.min(1, this.view.zoom * dpr * 1.25);
    if (this.interacting) scale = Math.min(scale, 0.5);
    scale = Math.max(0.05, scale);
    try {
      this.lastResult = this.renderer.render(input, scale);
      this.renderer.present(this.lastResult, this.view, input);
      // GPU memory hygiene
      const keep = new Set<string>();
      for (const rl of input.layers) rl.built?.pieces.forEach((p) => keep.add(p.version));
      this.renderer.gc(keep);
    } catch (e) {
      console.error('render failed', e);
    }
    this.listeners.forEach((f) => f());
  }

  /** Top-most visible, unlocked layer whose cut outline contains the canvas point. */
  hitTest(x: number, y: number, opts: { includeLocked?: boolean } = {}): string | null {
    const p = this.project;
    if (!p) return null;
    for (let i = p.layers.length - 1; i >= 0; i--) {
      const l = p.layers[i];
      if (!l.visible || (l.locked && !opts.includeLocked)) continue;
      if (l.kind === 'tape') {
        const inv = mat3Invert(layerMatrix(l, null));
        const [lx, ly] = mat3Apply(inv, x, y);
        const pxmm = p.canvas.dpi / 25.4;
        if (Math.abs(lx) <= (l.lengthMm * pxmm) / 2 && Math.abs(ly) <= (l.widthMm * pxmm) / 2) return l.id;
        continue;
      }
      const built = this.builder.latest(l.id);
      if (!built) continue;
      const inv = mat3Invert(layerMatrix(l, built));
      const [lx, ly] = mat3Apply(inv, x, y);
      for (const piece of built.pieces) if (pointInRings(piece.rings, lx, ly)) return l.id;
    }
    return null;
  }

  /** World-space (canvas px) outline rings of a layer's pieces, for selection overlays. */
  outlines(layerId: string): [number, number][][] {
    const p = this.project;
    const l = p?.layers.find((x) => x.id === layerId);
    const built = l ? this.builder.latest(l.id) : undefined;
    if (!l || !built) return [];
    const m = layerMatrix(l, built);
    return built.pieces.flatMap((pc) => pc.rings.map((r) => r.map(([x, y]) => mat3Apply(m, x, y))));
  }

  /** Bounding box (canvas px) of a layer, or null. */
  layerBounds(layerId: string): Box | null {
    const p = this.project;
    const l = p?.layers.find((x) => x.id === layerId);
    if (!l) return null;
    if (l.kind === 'tape') {
      const pxmm = p!.canvas.dpi / 25.4;
      const hw = (l.lengthMm * pxmm) / 2;
      const hh = (l.widthMm * pxmm) / 2;
      const m = layerMatrix(l, null);
      const pts = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([a, b]) => mat3Apply(m, a / l.transform.scale, b / l.transform.scale));
      return ptsBox(pts);
    }
    const built = this.builder.latest(l.id);
    if (!built) return null;
    return worldBox(built, layerMatrix(l, built));
  }

  /** Waits until all visible layers are built for the current project. */
  async whenIdle(): Promise<void> {
    const p = this.project;
    if (!p) return;
    await Promise.all(p.layers.filter((l) => l.visible).map((l) => this.builder.ensure(p, l)));
  }

  /** Renders the card at `scale` × canvas resolution and returns a PNG blob. */
  async exportPng(scale = 1): Promise<Blob> {
    if (!this.renderer || !this.project) throw new Error('engine not attached');
    await this.whenIdle();
    const px = this.renderer.renderToPixels(this.renderInput(this.project), scale);
    const c = new OffscreenCanvas(px.width, px.height);
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(px.width, px.height);
    img.data.set(px.data);
    ctx.putImageData(img, 0, 0);
    this.requestRender();
    return c.convertToBlob({ type: 'image/png' });
  }

  getView(): ViewState {
    return this.view;
  }
}

function worldBox(built: BuiltLayer, m: Mat3): Box {
  const pts: [number, number][] = [];
  for (const p of built.pieces) {
    pts.push(mat3Apply(m, p.x, p.y), mat3Apply(m, p.x + p.width, p.y), mat3Apply(m, p.x, p.y + p.height), mat3Apply(m, p.x + p.width, p.y + p.height));
  }
  return ptsBox(pts);
}

function ptsBox(pts: number[][]): Box {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1 };
}

function overlaps(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

export function pointInRings(rings: [number, number][][], x: number, y: number): boolean {
  let inside = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i];
      const [xj, yj] = r[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

export const engine = new Engine();
// Paper registry is used by overlays; re-exported for convenience.
export { getPaperType };
