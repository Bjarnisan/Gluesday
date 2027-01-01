/**
 * The photo on the cutting mat: zoom/pan, selection overlay (tint + marching ants), cut
 * preview outline, AI prompt points/box, brush/lasso/wand interaction.
 * OWNER: AI frontend agent.
 */
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { getAssetBlob } from '../../../assets/assetStore';
import { maskBBox, paintLine, traceContours, unionRect, type Pt, type Rect } from '../../../ai/maskOps';
import type { DirtyRect, MatDoc } from './MatDoc';
import type { CutPreview } from './cutPreview';
import { shrunkBitmap } from './shrink';
import { drawCuttingMat } from './matBackground';
import { wheelPixels, wheelZoomFactor } from '../../viewport/wheelZoom';
import { cursorVar } from '../../craft/cursors';
import { bringIn, moveMark, placeOf } from './keyMark';

export type MatTool = 'ai' | 'brush' | 'eraser' | 'lasso' | 'wand' | 'pan';
export type TintId = 'blue' | 'magenta' | 'yellow' | 'dim';
export interface Mods {
  shift: boolean;
  alt: boolean;
  ctrl: boolean;
}

export interface MatCanvasHandle {
  fit(): void;
  zoomBy(f: number): void;
  actualSize(): void;
  /** Working px → client (CSS) px; for tests. */
  workToClient(x: number, y: number): [number, number];
}

interface Props {
  doc: MatDoc;
  tool: MatTool;
  /** Brush radius in working px. */
  brushRadius: number;
  tint: TintId;
  showAnts: boolean;
  showPreview: boolean;
  preview: CutPreview | null;
  /** Unprinted paper colour (shows where a cut runs past the edge of the photo). */
  paperColor?: string;
  /** Colour of the cut margin round the subject when it isn't the photo ('white'/'paper' margins). */
  marginColor?: string | null;
  aiBusy: boolean;
  /** Screen areas covered by floating panels (fit keeps the photo clear of them). */
  insets?: { left: number; right: number; top: number; bottom: number };
  onAiPoint(p: { x: number; y: number; label: 0 | 1 }, mods: Mods): void;
  onAiBox(box: [number, number, number, number], mods: Mods): void;
  onWand(x: number, y: number, mods: Mods): void;
  onLasso(pts: Pt[], mods: Mods): void;
  /** A brush/eraser stroke finished (mask already modified + checkpointed). */
  onStroke(): void;
  onZoom?(zoomPercent: number): void;
  /** The mouse rests over the photo with the AI tool (working px), or left it (null). */
  onHover?(p: { x: number; y: number } | null): void;
  /** The keyboard is on the photo, moving a mark over it (keyMark.ts), or has left it. */
  onKeys?(on: boolean): void;
  /** What a click there would select (a small mask: drawn as a light outline). */
  hoverMask?: { width: number; height: number; data: Uint8Array } | null;
}

const TINTS: Record<Exclude<TintId, 'dim'>, [number, number, number]> = {
  blue: [36, 140, 255],
  magenta: [255, 36, 168],
  yellow: [255, 214, 0],
};

interface View {
  zoom: number; // css px per working px
  ox: number;
  oy: number;
}

type Drag =
  | { kind: 'pan'; sx: number; sy: number; ox: number; oy: number }
  | { kind: 'ai'; sx: number; sy: number; wx: number; wy: number; box: boolean; label: 0 | 1; mods: Mods }
  | { kind: 'paint'; add: boolean; last: Pt; rect: Rect | null }
  | { kind: 'lasso'; pts: Pt[]; mods: Mods }
  | { kind: 'wand'; sx: number; sy: number };

export const MatCanvas = forwardRef<MatCanvasHandle, Props>(function MatCanvas(props, ref) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLCanvasElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const view = useRef<View>({ zoom: 1, ox: 0, oy: 0 });
  const size = useRef({ w: 0, h: 0, dpr: 1 });
  const fitted = useRef(false);
  /** True while the view is the automatic fit (no manual zoom/pan since). */
  const autoFit = useRef(true);
  const drag = useRef<Drag | null>(null);
  const hover = useRef<Pt | null>(null);
  const spaceDown = useRef(false);
  /** Where the mark of the arrow keys is, working px; null: nobody points with the keyboard. */
  const mark = useRef<Pt | null>(null);
  const [marked, setMarked] = useState(false), [said, setSaid] = useState('');
  const sayTimer = useRef<ReturnType<typeof setTimeout> | 0>(0);
  /** Says where the mark has come to rest, and whether that is selected: also when the selection there has changed. */
  const sayPlace = () => {
    clearTimeout(sayTimer.current || undefined);
    sayTimer.current = setTimeout(() => {
      const at = mark.current, { doc: d } = propsRef.current;
      if (at) setSaid(placeOf(at, d.W, d.H, d.mask.data[Math.floor(at[1]) * d.W + Math.floor(at[0])] >= 128));
    }, 350);
  };
  const needs = useRef(true);
  const raf = useRef(0);
  const antsPhase = useRef(0);
  const antsPath = useRef<Path2D | null>(null);
  const nonEmpty = useRef(false);
  const contourTimer = useRef<ReturnType<typeof setTimeout> | 0>(0);
  const propsRef = useRef(props);
  propsRef.current = props;
  const [cursor, setCursor] = useState('crosshair');

  const { doc } = props;

  // --- overlay canvas (working res, tinted selection) -----------------------
  const overlay = useRef<HTMLCanvasElement | null>(null);
  /** marginColor where the photo is not selected (null when the margin shows the photo). */
  const marginCv = useRef<HTMLCanvasElement | null>(null);
  const display = useRef<ImageBitmap | null>(null);
  /** What the overlay was last painted whole for. */
  const paintedFor = useRef<{ doc: MatDoc; tint: TintId; margin: string | null | undefined } | null>(null);

  const paintOverlay = useCallback((r: DirtyRect) => {
    const d = propsRef.current.doc;
    let c = overlay.current;
    if (!c || c.width !== d.W || c.height !== d.H) {
      c = overlay.current = document.createElement('canvas');
      c.width = d.W;
      c.height = d.H;
      r = 'all';
    }
    const g = c.getContext('2d')!;
    const rect: Rect = r === 'all' ? { x0: 0, y0: 0, x1: d.W, y1: d.H } : { x0: Math.max(0, r.x0), y0: Math.max(0, r.y0), x1: Math.min(d.W, r.x1), y1: Math.min(d.H, r.y1) };
    const w = rect.x1 - rect.x0, h = rect.y1 - rect.y0;
    if (w <= 0 || h <= 0) return;
    const img = g.createImageData(w, h);
    const px = img.data;
    const m = d.mask.data;
    const tint = propsRef.current.tint;
    if (tint === 'dim') {
      for (let y = 0; y < h; y++) {
        let i = (rect.y0 + y) * d.W + rect.x0;
        let o = y * w * 4;
        for (let x = 0; x < w; x++, i++, o += 4) {
          px[o] = 6;
          px[o + 1] = 22;
          px[o + 2] = 14;
          px[o + 3] = ((255 - m[i]) * 150) >> 8;
        }
      }
    } else {
      const [cr, cg, cb] = TINTS[tint];
      for (let y = 0; y < h; y++) {
        let i = (rect.y0 + y) * d.W + rect.x0;
        let o = y * w * 4;
        for (let x = 0; x < w; x++, i++, o += 4) {
          px[o] = cr;
          px[o + 1] = cg;
          px[o + 2] = cb;
          px[o + 3] = (m[i] * 105) >> 8;
        }
      }
    }
    g.putImageData(img, rect.x0, rect.y0);
    // the cut margin's own colour ('white' / 'paper' margins): the colour wherever the photo is NOT selected
    const mc = propsRef.current.marginColor ? hexToRgb(propsRef.current.marginColor) : null;
    if (!mc) {
      marginCv.current = null;
      return;
    }
    let mcv = marginCv.current;
    let mrect = rect;
    if (!mcv || mcv.width !== d.W || mcv.height !== d.H) {
      mcv = marginCv.current = document.createElement('canvas');
      mcv.width = d.W;
      mcv.height = d.H;
      mrect = { x0: 0, y0: 0, x1: d.W, y1: d.H };
    }
    const mw = mrect.x1 - mrect.x0, mh = mrect.y1 - mrect.y0;
    const mimg = new ImageData(mw, mh);
    const mp = mimg.data;
    for (let y = 0; y < mh; y++) {
      let i = (mrect.y0 + y) * d.W + mrect.x0;
      let o = y * mw * 4;
      for (let x = 0; x < mw; x++, i++, o += 4) {
        mp[o] = mc[0];
        mp[o + 1] = mc[1];
        mp[o + 2] = mc[2];
        mp[o + 3] = 255 - m[i];
      }
    }
    mcv.getContext('2d')!.putImageData(mimg, mrect.x0, mrect.y0);
  }, []);

  const scheduleContours = useCallback((delay = 90) => {
    if (contourTimer.current) clearTimeout(contourTimer.current);
    contourTimer.current = setTimeout(() => {
      contourTimer.current = 0;
      if (drag.current?.kind === 'paint') return scheduleContours(150);
      const d = propsRef.current.doc;
      const rings = d.isEmpty() ? [] : traceContours(d.mask, 0.5);
      nonEmpty.current = rings.length > 0;
      const p = new Path2D();
      for (const r of rings) {
        p.moveTo(r[0][0], r[0][1]);
        for (let i = 1; i < r.length; i++) p.lineTo(r[i][0], r[i][1]);
        p.closePath();
      }
      antsPath.current = p;
      needs.current = true;
    }, delay);
  }, []);

  // Doc changes → overlay + contours
  useEffect(() => {
    paintedFor.current = { doc, tint: propsRef.current.tint, margin: propsRef.current.marginColor };
    paintOverlay('all');
    scheduleContours(0);
    needs.current = true;
    const off = doc.subscribe((r) => {
      if (r) {
        paintOverlay(r);
        scheduleContours(r === 'all' ? 30 : 120);
        if (mark.current) sayPlace();
      }
      needs.current = true;
    });
    // display copy at working res (fast to draw)
    let cancelled = false;
    if (doc.k < 1) {
      shrunkBitmap(doc.assetId, getAssetBlob(doc.assetId), doc.bitmap, doc.W, doc.H).then((b) => {
        if (cancelled) b.close();
        else {
          display.current?.close();
          display.current = b;
          needs.current = true;
        }
      }, () => {});
    } else display.current = null;
    fitted.current = false;
    fit();
    return () => {
      cancelled = true;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc]);

  useEffect(() => {
    // (a new picture has just been painted whole, by the effect above)
    const was = paintedFor.current;
    if (was?.doc === propsRef.current.doc && was.tint === props.tint && was.margin === props.marginColor) return;
    paintedFor.current = { doc: propsRef.current.doc, tint: props.tint, margin: props.marginColor };
    paintOverlay('all');
    needs.current = true;
  }, [props.tint, props.marginColor, paintOverlay]);

  useEffect(() => {
    needs.current = true;
  }, [props.preview, props.showPreview, props.showAnts, props.aiBusy, props.brushRadius, props.tool, props.paperColor, props.hoverMask]);

  // --- view helpers -----------------------------------------------------------
  const reportZoom = () => propsRef.current.onZoom?.(Math.round(view.current.zoom * 100 * (1 / propsRef.current.doc.k)));

  const fit = useCallback(() => {
    const { w, h } = size.current;
    const d = propsRef.current.doc;
    if (!w || !h) return;
    const ins = propsRef.current.insets ?? { left: 0, right: 0, top: 0, bottom: 0 };
    const pad = 40;
    const aw = Math.max(80, w - ins.left - ins.right - pad * 2);
    const ah = Math.max(80, h - ins.top - ins.bottom - pad * 2);
    const z = Math.min(aw / d.W, ah / d.H);
    view.current = { zoom: z, ox: ins.left + pad + (aw - d.W * z) / 2, oy: ins.top + pad + (ah - d.H * z) / 2 };
    fitted.current = true;
    autoFit.current = true;
    needs.current = true;
    reportZoom();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // floating panels changed size (e.g. the cut bar wrapped): keep an automatic fit clear of them
  const ins = props.insets;
  useEffect(() => {
    if (autoFit.current && fitted.current) fit();
  }, [ins?.left, ins?.right, ins?.top, ins?.bottom, fit]);

  const zoomAt = (f: number, sx: number, sy: number) => {
    autoFit.current = false;
    const v = view.current;
    const d = propsRef.current.doc;
    const minZ = Math.min(0.05, (size.current.w * 0.2) / d.W);
    const maxZ = 16 * d.k * 2; // up to 32x source px
    const nz = Math.max(minZ, Math.min(Math.max(maxZ, 4), v.zoom * f));
    view.current = { zoom: nz, ox: sx - ((sx - v.ox) * nz) / v.zoom, oy: sy - ((sy - v.oy) * nz) / v.zoom };
    needs.current = true;
    reportZoom();
  };

  useImperativeHandle(ref, () => ({
    fit,
    zoomBy: (f) => zoomAt(f, size.current.w / 2, size.current.h / 2),
    actualSize: () => {
      const d = propsRef.current.doc;
      const target = d.k; // 1 source px = 1 css px
      zoomAt(target / view.current.zoom, size.current.w / 2, size.current.h / 2);
    },
    workToClient: (x, y) => {
      const r = cvRef.current!.getBoundingClientRect();
      const v = view.current;
      return [r.left + v.ox + x * v.zoom, r.top + v.oy + y * v.zoom];
    },
  }));

  // --- resize -------------------------------------------------------------------
  useEffect(() => {
    const el = wrapRef.current!;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
      const prev = size.current;
      size.current = { w, h, dpr };
      if (bgRef.current && (prev.w !== w || prev.h !== h || prev.dpr !== dpr)) drawCuttingMat(bgRef.current, w, h, dpr);
      if (!fitted.current || autoFit.current) fit();
      needs.current = true;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit]);

  // --- draw loop ------------------------------------------------------------------
  useEffect(() => {
    let lastAnts = 0;
    const loop = (t: number) => {
      raf.current = requestAnimationFrame(loop);
      const p = propsRef.current;
      if (p.showAnts && nonEmpty.current && t - lastAnts > 70) {
        lastAnts = t;
        antsPhase.current = (antsPhase.current + 1) % 1000;
        needs.current = true;
      }
      if (p.aiBusy) needs.current = true;
      if (!needs.current) return;
      needs.current = false;
      draw(t);
    };
    raf.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const draw = (t: number) => {
    const cv = cvRef.current;
    if (!cv) return;
    const { w, h, dpr } = size.current;
    const W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (cv.width !== W) cv.width = W;
    if (cv.height !== H) cv.height = H;
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const p = propsRef.current;
    const d = p.doc;
    const v = view.current;
    const pw = d.W * v.zoom, ph = d.H * v.zoom;

    // the print lying on the mat
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.5)';
    g.shadowBlur = 16;
    g.shadowOffsetX = 2;
    g.shadowOffsetY = 6;
    g.fillStyle = '#fff';
    g.fillRect(v.ox, v.oy, pw, ph);
    g.restore();
    g.imageSmoothingEnabled = v.zoom < 3;
    g.imageSmoothingQuality = 'high';
    const useFull = !display.current || v.zoom > 1.05;
    g.drawImage(useFull ? d.bitmap : display.current!, v.ox, v.oy, pw, ph);

    // selection tint
    if (overlay.current) {
      g.globalAlpha = p.showPreview && p.preview && p.preview.rings.length ? (p.tint === 'dim' ? 0 : 0.32) : 1;
      g.imageSmoothingEnabled = true;
      g.drawImage(overlay.current, v.ox, v.oy, pw, ph);
      g.globalAlpha = 1;
    }

    g.save();
    g.translate(v.ox, v.oy);
    g.scale(v.zoom, v.zoom);
    const px = 1 / v.zoom; // one css px in working units

    // cut preview
    const pv = p.preview;
    if (p.showPreview && pv && pv.rings.length) {
      const piece = new Path2D();
      for (const r of pv.rings) {
        piece.moveTo(r[0][0], r[0][1]);
        for (let i = 1; i < r.length; i++) piece.lineTo(r[i][0], r[i][1]);
        piece.closePath();
      }
      const outside = new Path2D();
      outside.rect(-d.W, -d.H, d.W * 3, d.H * 3);
      outside.addPath(piece);
      g.save();
      g.beginPath();
      g.rect(0, 0, d.W, d.H);
      g.clip();
      // the offcut: drained of colour and pushed back, so the piece reads clearly even on pale photos
      g.globalCompositeOperation = 'saturation';
      g.globalAlpha = 0.85;
      g.fillStyle = '#808080';
      g.fill(outside, 'evenodd');
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
      g.fillStyle = 'rgba(10, 30, 20, 0.6)';
      g.fill(outside, 'evenodd');
      g.restore();
      // a white / paper-coloured margin: the photo shows only where it is selected
      if (p.marginColor && marginCv.current) {
        g.save();
        g.clip(piece, 'evenodd');
        g.imageSmoothingEnabled = true;
        g.drawImage(marginCv.current, 0, 0, d.W, d.H);
        g.restore();
      }
      // where the cut runs past the edge of the photo the piece is bare (unprinted) paper
      const [bx0, by0, bx1, by1] = pv.bounds;
      if (bx0 < 0 || by0 < 0 || bx1 > d.W || by1 > d.H) {
        g.save();
        const offPhoto = new Path2D();
        offPhoto.rect(bx0 - 10, by0 - 10, bx1 - bx0 + 20, by1 - by0 + 20);
        offPhoto.rect(0, 0, d.W, d.H);
        g.clip(offPhoto, 'evenodd');
        g.fillStyle = p.marginColor ?? p.paperColor ?? '#f6f3ea';
        g.fill(piece, 'evenodd');
        g.restore();
      }
      // flaps (back of the paper showing)
      if (pv.flaps.length) {
        const fp = new Path2D();
        for (const r of pv.flaps) {
          fp.moveTo(r[0][0], r[0][1]);
          for (let i = 1; i < r.length; i++) fp.lineTo(r[i][0], r[i][1]);
          fp.closePath();
        }
        g.fillStyle = 'rgba(250,246,235,0.75)';
        g.fill(fp, 'evenodd');
      }
      // the cut edge: white paper core with the piece lifting a little off the mat
      g.lineJoin = 'round';
      g.save();
      const dpr = size.current.dpr;
      g.shadowColor = 'rgba(0,0,0,0.65)';
      g.shadowBlur = 5 * dpr;
      g.shadowOffsetX = 1.2 * dpr;
      g.shadowOffsetY = 2.2 * dpr;
      g.strokeStyle = 'rgba(20,20,20,0.45)';
      g.lineWidth = 2.6 * px;
      g.stroke(piece);
      g.restore();
      g.strokeStyle = '#fffbe9';
      g.lineWidth = 1.5 * px;
      g.stroke(piece);
      // knife slits / overcuts: dark hairline cuts with a lit lip
      g.lineCap = 'round';
      for (const s of pv.slits) {
        if (s.points.length < 2) continue;
        const sp = new Path2D();
        sp.moveTo(s.points[0][0], s.points[0][1]);
        for (let i = 1; i < s.points.length; i++) sp.lineTo(s.points[i][0], s.points[i][1]);
        g.strokeStyle = 'rgba(255,251,233,0.85)';
        g.lineWidth = Math.max(2.4 * px, s.width + 1.2 * px);
        g.stroke(sp);
        g.strokeStyle = '#141414';
        g.lineWidth = Math.max(1.1 * px, s.width);
        g.stroke(sp);
      }
      if (pv.creases.length) {
        // score / fold lines
        g.setLineDash([4 * px, 3 * px]);
        g.strokeStyle = 'rgba(255,255,255,0.9)';
        g.lineWidth = 1.2 * px;
        for (const c of pv.creases) {
          g.beginPath();
          g.moveTo(c.a[0], c.a[1]);
          g.lineTo(c.b[0], c.b[1]);
          g.stroke();
        }
        g.setLineDash([]);
      }
    }

    // the items kept so far: a muted dashed outline and their number, so it is clear what is already taken
    d.items.forEach((it, i) => {
      const mk = itemMark(it, d.W, d.H);
      if (!mk) return;
      // the photo shows through, a little muted: kept, not taken away
      g.save();
      g.clip(mk.path);
      g.globalAlpha = 0.7;
      g.drawImage(display.current ?? d.bitmap, 0, 0, d.W, d.H);
      g.restore();
      g.lineWidth = 2 * px;
      g.setLineDash([6 * px, 4 * px]);
      g.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      g.stroke(mk.path);
      g.setLineDash([]);
      const r = 11 * px;
      g.beginPath();
      g.arc(mk.x, mk.y, r, 0, Math.PI * 2);
      g.fillStyle = 'rgba(40, 40, 40, 0.85)';
      g.fill();
      g.fillStyle = '#fff';
      g.font = `bold ${13 * px}px sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(d.numberOf(i)), mk.x, mk.y + 0.5 * px);
    });

    // what a click under the mouse would select: a light dashed outline over a dark one (seen on light and dark photos)
    if (p.hoverMask) {
      const hm = p.hoverMask;
      const mk = itemMark(hm.data, hm.width, hm.height);
      if (mk) {
        g.save();
        g.scale(d.W / hm.width, d.H / hm.height);
        const lw = (1.5 * px * hm.width) / d.W;
        g.lineWidth = lw * 2;
        g.strokeStyle = 'rgba(0, 0, 0, 0.45)';
        g.stroke(mk.path);
        g.lineWidth = lw;
        g.setLineDash([5 * lw, 4 * lw]);
        g.strokeStyle = 'rgba(255, 255, 255, 0.95)';
        g.stroke(mk.path);
        g.setLineDash([]);
        g.restore();
      }
    }

    // marching ants
    if (p.showAnts && antsPath.current && nonEmpty.current) {
      g.lineWidth = 1.25 * px;
      g.setLineDash([]);
      g.strokeStyle = '#000';
      g.stroke(antsPath.current);
      g.setLineDash([4 * px, 4 * px]);
      g.lineDashOffset = -antsPhase.current * px;
      g.strokeStyle = '#fff';
      g.stroke(antsPath.current);
      g.setLineDash([]);
    }

    // AI prompts
    const s = d.session;
    if (s?.box) {
      const [x0, y0, x1, y1] = s.box;
      g.lineWidth = 2 * px;
      g.strokeStyle = 'rgba(0,0,0,0.6)';
      g.strokeRect(x0, y0, x1 - x0, y1 - y0);
      g.setLineDash([6 * px, 4 * px]);
      g.strokeStyle = '#7dffb0';
      g.strokeRect(x0, y0, x1 - x0, y1 - y0);
      g.setLineDash([]);
    }
    const dr = drag.current;
    if (dr?.kind === 'ai' && dr.box && hover.current) {
      const [hx, hy] = hover.current;
      g.lineWidth = 2 * px;
      g.setLineDash([6 * px, 4 * px]);
      g.strokeStyle = '#fff';
      g.strokeRect(Math.min(dr.wx, hx), Math.min(dr.wy, hy), Math.abs(hx - dr.wx), Math.abs(hy - dr.wy));
      g.setLineDash([]);
    }
    if (s) {
      for (const pt of s.points) drawPin(g, pt.x, pt.y, pt.label, px);
    }
    if (p.aiBusy && s && (s.points.length || s.box)) {
      const last = s.points[s.points.length - 1] ?? { x: (s.box![0] + s.box![2]) / 2, y: (s.box![1] + s.box![3]) / 2 };
      const a = (t / 160) % (Math.PI * 2);
      g.strokeStyle = '#fff';
      g.lineWidth = 2.5 * px;
      g.beginPath();
      g.arc(last.x, last.y, 15 * px, a, a + Math.PI * 1.3);
      g.stroke();
    }

    // lasso in progress
    if (dr?.kind === 'lasso' && dr.pts.length > 1) {
      g.lineWidth = 1.5 * px;
      g.strokeStyle = '#000';
      g.beginPath();
      g.moveTo(dr.pts[0][0], dr.pts[0][1]);
      for (const q of dr.pts) g.lineTo(q[0], q[1]);
      g.stroke();
      g.setLineDash([5 * px, 4 * px]);
      g.strokeStyle = dr.mods.alt ? '#ff8080' : '#fff';
      g.stroke();
      g.setLineDash([2 * px, 4 * px]);
      g.beginPath();
      const lp = dr.pts[dr.pts.length - 1];
      g.moveTo(lp[0], lp[1]);
      g.lineTo(dr.pts[0][0], dr.pts[0][1]);
      g.stroke();
      g.setLineDash([]);
    }

    if (mark.current) drawMark(g, mark.current[0], mark.current[1], px);

    // brush cursor
    if ((p.tool === 'brush' || p.tool === 'eraser') && hover.current && !spaceDown.current) {
      const [hx, hy] = hover.current;
      g.lineWidth = 1.5 * px;
      g.strokeStyle = 'rgba(0,0,0,0.7)';
      g.beginPath();
      g.arc(hx, hy, p.brushRadius, 0, Math.PI * 2);
      g.stroke();
      g.lineWidth = 0.8 * px;
      g.strokeStyle = p.tool === 'eraser' ? '#ffb3b3' : '#fff';
      g.stroke();
    }
    g.restore();
  };

  // --- input ------------------------------------------------------------------------
  const toWork = (e: { clientX: number; clientY: number }): Pt => {
    const r = cvRef.current!.getBoundingClientRect();
    const v = view.current;
    return [(e.clientX - r.left - v.ox) / v.zoom, (e.clientY - r.top - v.oy) / v.zoom];
  };
  const local = (e: { clientX: number; clientY: number }): Pt => {
    const r = cvRef.current!.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const modsOf = (e: { shiftKey: boolean; altKey: boolean; ctrlKey: boolean; metaKey: boolean }): Mods => ({ shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey });

  useEffect(() => {
    const el = cvRef.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const [sx, sy] = local(e);
      if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) zoomAt(wheelZoomFactor(wheelPixels(e).dy, e.ctrlKey), sx, sy);
      else {
        autoFit.current = false;
        view.current.ox -= e.deltaX;
        needs.current = true;
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    const kd = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isTyping(e.target)) {
        if (!spaceDown.current) {
          spaceDown.current = true;
          setCursor('grab');
        }
        e.preventDefault();
      }
      // an arrow key on a button, or on nothing: to the photo. What has a use for it keeps it (a slider, a row of choices, a list, a field)
      if (!e.altKey && !e.ctrlKey && !e.metaKey && !drag.current && !e.defaultPrevented && e.target !== el && moveMark([0, 0], e.key, false, 1, 9, 9) && reaches(e.target, el)) {
        el.focus({ preventScroll: true });
        startMark.current();
        e.preventDefault();
        e.stopImmediatePropagation();
      }
      if (e.key === 'Escape' && drag.current && drag.current.kind === 'lasso') {
        drag.current = null;
        needs.current = true;
        e.stopImmediatePropagation();
        e.preventDefault();
      }
    };
    const ku = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceDown.current = false;
        setCursor(cursorFor(propsRef.current.tool));
      }
    };
    window.addEventListener('keydown', kd, true);
    window.addEventListener('keyup', ku, true);
    return () => {
      el.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', kd, true);
      window.removeEventListener('keyup', ku, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => setCursor(cursorFor(props.tool)), [props.tool]);

  const onPointerDown = (e: React.PointerEvent) => {
    const p = propsRef.current;
    const d = p.doc;
    if (drag.current) return;
    if (mark.current) setMark(null);
    (e.target as Element).setPointerCapture(e.pointerId);
    const [sx, sy] = local(e);
    const [wx, wy] = toWork(e);
    hover.current = [wx, wy];
    const mods = modsOf(e);
    if (e.button === 1 || spaceDown.current || p.tool === 'pan') {
      drag.current = { kind: 'pan', sx, sy, ox: view.current.ox, oy: view.current.oy };
      setCursor('grabbing');
      return;
    }
    if (p.tool === 'ai') {
      drag.current = { kind: 'ai', sx, sy, wx, wy, box: false, label: e.button === 2 || e.altKey ? 0 : 1, mods };
      return;
    }
    if (e.button === 2) return;
    if (p.tool === 'brush' || p.tool === 'eraser') {
      const add = (p.tool === 'brush') !== e.altKey;
      d.checkpoint(add ? 'Brush' : 'Erase');
      d.session = null;
      const r = paintLine(d.mask, wx, wy, wx, wy, p.brushRadius, add);
      drag.current = { kind: 'paint', add, last: [wx, wy], rect: r };
      if (r) d.changed(r);
      return;
    }
    if (p.tool === 'lasso') {
      drag.current = { kind: 'lasso', pts: [[wx, wy]], mods };
      return;
    }
    if (p.tool === 'wand') {
      drag.current = { kind: 'wand', sx, sy };
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const p = propsRef.current;
    const [wx, wy] = toWork(e);
    hover.current = [wx, wy];
    needs.current = true;
    const dr = drag.current;
    if (!dr) {
      if (p.tool === 'ai' && e.buttons === 0) p.onHover?.(inside(p.doc, wx, wy) ? { x: wx, y: wy } : null);
      return;
    }
    if (dr.kind === 'pan') {
      const [sx, sy] = local(e);
      autoFit.current = false;
      view.current.ox = dr.ox + sx - dr.sx;
      view.current.oy = dr.oy + sy - dr.sy;
      return;
    }
    if (dr.kind === 'ai') {
      const [sx, sy] = local(e);
      if (!dr.box && Math.hypot(sx - dr.sx, sy - dr.sy) > 6) dr.box = true;
      return;
    }
    if (dr.kind === 'paint') {
      const events = typeof e.nativeEvent.getCoalescedEvents === 'function' ? e.nativeEvent.getCoalescedEvents() : [];
      const pts: Pt[] = events.length ? events.map((ev) => toWork(ev)) : [[wx, wy]];
      let rect: Rect | null = null;
      for (const q of pts) {
        rect = unionRect(rect, paintLine(p.doc.mask, dr.last[0], dr.last[1], q[0], q[1], p.brushRadius, dr.add));
        dr.last = q;
      }
      if (rect) {
        dr.rect = unionRect(dr.rect, rect);
        p.doc.changed(rect);
      }
      return;
    }
    if (dr.kind === 'lasso') {
      const last = dr.pts[dr.pts.length - 1];
      if (Math.hypot(wx - last[0], wy - last[1]) * view.current.zoom > 2) dr.pts.push([wx, wy]);
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const p = propsRef.current;
    const dr = drag.current;
    drag.current = null;
    needs.current = true;
    if (!dr) return;
    const [wx, wy] = toWork(e);
    if (dr.kind === 'pan') {
      setCursor(spaceDown.current ? 'grab' : cursorFor(p.tool));
      return;
    }
    if (dr.kind === 'ai') {
      if (dr.box) {
        const x0 = clamp(Math.min(dr.wx, wx), 0, p.doc.W), x1 = clamp(Math.max(dr.wx, wx), 0, p.doc.W);
        const y0 = clamp(Math.min(dr.wy, wy), 0, p.doc.H), y1 = clamp(Math.max(dr.wy, wy), 0, p.doc.H);
        if (x1 - x0 > 2 && y1 - y0 > 2) p.onAiBox([x0, y0, x1, y1], dr.mods);
      } else if (inside(p.doc, dr.wx, dr.wy)) {
        p.onAiPoint({ x: dr.wx, y: dr.wy, label: dr.label }, dr.mods);
      }
      return;
    }
    if (dr.kind === 'paint') {
      if (!dr.rect) p.doc.dropCheckpoint();
      scheduleContours(0);
      p.onStroke();
      return;
    }
    if (dr.kind === 'lasso') {
      if (dr.pts.length >= 3) p.onLasso(dr.pts, { ...dr.mods, alt: dr.mods.alt || e.altKey, shift: dr.mods.shift || e.shiftKey });
      return;
    }
    if (dr.kind === 'wand') {
      if (inside(p.doc, wx, wy)) p.onWand(wx, wy, modsOf(e));
    }
  };

  // --- pointing with the keyboard: a mark that the arrow keys move, and Enter does there what a click would
  const setMark = (at: Pt | null) => {
    if (!mark.current !== !at) {
      setMarked(!!at);
      propsRef.current.onKeys?.(!!at);
    }
    mark.current = at;
    needs.current = true;
    clearTimeout(sayTimer.current || undefined);
    const p = propsRef.current;
    if (p.tool === 'ai') p.onHover?.(at && { x: at[0], y: at[1] });
    if (p.tool === 'brush' || p.tool === 'eraser') hover.current = at;
    if (!at) return setSaid('');
    // (the mat moves along where the mark would come under a panel or off the sheet)
    const v = view.current, ins = p.insets ?? { left: 0, right: 0, top: 0, bottom: 0 };
    const dx = bringIn(v.ox + at[0] * v.zoom, size.current.w, ins.left, ins.right), dy = bringIn(v.oy + at[1] * v.zoom, size.current.h, ins.top, ins.bottom);
    if (dx || dy) {
      autoFit.current = false;
      view.current = { ...v, ox: v.ox + dx, oy: v.oy + dy };
    }
    sayPlace();
  };
  useEffect(() => () => clearTimeout(sayTimer.current || undefined), []);
  // (another photo: its middle again)
  useEffect(() => { if (mark.current) setMark([doc.W / 2, doc.H / 2]); }, [doc]); // eslint-disable-line react-hooks/exhaustive-deps
  const pressAt = ([x, y]: Pt, mods: Mods) => {
    const p = propsRef.current;
    if (p.tool === 'ai') p.onAiPoint({ x, y, label: mods.alt ? 0 : 1 }, mods);
    else if (p.tool === 'wand') p.onWand(x, y, mods);
    else if (p.tool === 'brush' || p.tool === 'eraser') {
      const add = (p.tool === 'brush') !== mods.alt;
      p.doc.checkpoint(add ? 'Brush' : 'Erase');
      p.doc.session = null;
      const r = paintLine(p.doc.mask, x, y, x, y, p.brushRadius, add);
      if (r) p.doc.changed(r);
      else p.doc.dropCheckpoint();
      scheduleContours(0);
      p.onStroke();
    }
  };
  const startMark = useRef(() => {});
  startMark.current = () => setMark(mark.current ?? (hover.current && inside(doc, ...hover.current) ? hover.current : [doc.W / 2, doc.H / 2]));
  const onKeyDown = (e: React.KeyboardEvent) => {
    const { doc: d } = propsRef.current, at = mark.current ?? hover.current ?? [d.W / 2, d.H / 2];
    if (e.key === 'Enter') {
      if (drag.current) return;
      if (mark.current) pressAt(mark.current, modsOf(e));
      else setMark(at);
    } else {
      // (Alt and an arrow is the browser's way back; Ctrl is left alone)
      const to = e.altKey || e.ctrlKey || e.metaKey ? null : moveMark(at, e.key, e.shiftKey, view.current.zoom, d.W, d.H);
      if (!to) return;
      setMark(to);
    }
    e.preventDefault();
    e.stopPropagation();
  };

  const hoverPx = useMemo(() => (props.hoverMask ? props.hoverMask.data.reduce((n, v) => n + (v > 127 ? 1 : 0), 0) : null), [props.hoverMask]);
  const onLeave = () => {
    hover.current = null;
    needs.current = true;
    propsRef.current.onHover?.(null);
  };

  return (
    // data-hover-px: how much the hover outline holds, in its own px (for headless tests; React's props are not the DOM's)
    <div className="cm-mat" ref={wrapRef} data-hover-px={hoverPx ?? undefined}>
      <canvas ref={bgRef} className="cm-mat-bg" />
      <canvas
        ref={cvRef}
        className="cm-mat-canvas"
        style={{ cursor: cursorVar(props.aiBusy && props.tool === 'ai' ? 'progress' : cursor), outline: marked ? '2px dashed var(--ui-focus)' : 'none', outlineOffset: -5 }}
        // (no stop of its own for Tab: the arrow keys come here from any button of the mat)
        tabIndex={-1}
        role="application"
        aria-label="The photo. Arrow keys move a mark over it, with Shift in leaps. Enter does what a click there would do"
        onKeyDown={onKeyDown}
        onBlur={() => setMark(null)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={onLeave}
        onContextMenu={(e) => e.preventDefault()}
        data-testid="mat-canvas"
      />
      <span className="lv-sr-only cm-mark-said" role="status">
        {said}
      </span>
    </div>
  );
});

/** Is an arrow key pressed there free for the photo? */
function reaches(t: EventTarget | null, photo: HTMLElement): boolean {
  if (!(t instanceof HTMLElement)) return false;
  const sheet = photo.closest('[role="dialog"]');
  return (t === document.body || !!sheet?.contains(t)) && !t.closest('input, textarea, select, [contenteditable="true"], [role="radio"], [role="combobox"], [role="listbox"], [role="slider"], [role="tab"]');
}

function cursorFor(tool: MatTool): string {
  switch (tool) {
    case 'pan':
      return 'grab';
    case 'brush':
    case 'eraser':
      return 'none';
    case 'lasso':
      return 'crosshair';
    case 'wand':
      return 'cell';
    default:
      return 'crosshair';
  }
}

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const s = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
  const n = parseInt(s, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function clamp(v: number, a: number, b: number) {
  return v < a ? a : v > b ? b : v;
}

function inside(d: MatDoc, x: number, y: number) {
  return x >= 0 && y >= 0 && x < d.W && y < d.H;
}

/** Outline and number place of a kept item (made once per item: items never change once kept). */
const itemMarks = new WeakMap<Uint8Array, { path: Path2D; x: number; y: number } | null>();
function itemMark(data: Uint8Array, W: number, H: number): { path: Path2D; x: number; y: number } | null {
  let mk = itemMarks.get(data);
  if (mk !== undefined) return mk;
  const rings = traceContours({ width: W, height: H, data }, 0.5);
  const box = maskBBox({ width: W, height: H, data });
  if (!rings.length || !box) mk = null;
  else {
    const path = new Path2D();
    for (const r of rings) {
      path.moveTo(r[0][0], r[0][1]);
      for (let i = 1; i < r.length; i++) path.lineTo(r[i][0], r[i][1]);
      path.closePath();
    }
    mk = { path, x: box.x0, y: box.y0 };
  }
  itemMarks.set(data, mk);
  return mk;
}

/** The mark of the arrow keys: a ring with four short hands, white on dark, so that it shows on any photo. Its middle is open: one sees what it points at. */
function drawMark(g: CanvasRenderingContext2D, x: number, y: number, px: number) {
  g.save();
  g.lineCap = 'round';
  for (const [wide, colour] of [[5, 'rgba(20, 20, 20, 0.85)'], [2, '#fff']] as const) {
    g.lineWidth = wide * px;
    g.strokeStyle = colour;
    g.beginPath();
    g.arc(x, y, 9 * px, 0, Math.PI * 2);
    for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      g.moveTo(x + 12 * u * px, y + 12 * v * px);
      g.lineTo(x + 19 * u * px, y + 19 * v * px);
    }
    g.stroke();
  }
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(x, y, 1.6 * px, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function drawPin(g: CanvasRenderingContext2D, x: number, y: number, label: 0 | 1, px: number) {
  const r = 8 * px;
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.5)';
  g.shadowBlur = 4;
  g.shadowOffsetY = 1.5;
  g.fillStyle = label ? '#2fbf5b' : '#e0392b';
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  g.restore();
  g.lineWidth = 1.6 * px;
  g.strokeStyle = '#fff';
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 2 * px;
  g.beginPath();
  g.moveTo(x - r * 0.5, y);
  g.lineTo(x + r * 0.5, y);
  if (label) {
    g.moveTo(x, y - r * 0.5);
    g.lineTo(x, y + r * 0.5);
  }
  g.stroke();
}
