/**
 * Flat Canvas2D debug page for the lettering geometry (independent of cut tools and the GPU
 * renderer): http://localhost:5173/fontdebug.html?text=MERRY%20XMAS&size=90&outlines=1
 *   fonts=a,b  text=...  size=<cap px>  outlines=1  backing=none|chip|outline  colors=#..,#..
 *   mode=fonts (default) | glyphs (every skeleton glyph) | shapes
 *   capmm=<physical cap height, default 14>  style=<project style>  tool=<cut tool> skill=<0..1>
 *   cut=1 (run the cut tool)  lseed=<layer seed>
 * Sets window.__harnessDone when finished (scripts/shot.mjs compatible).
 */
import '../fonts/loadFonts';
import { cutPiece } from '../cut';
import type { CutResult, PieceSource } from '../build/types';
import type { CutToolId } from '../model/types';
import { FONTS } from '../fonts/registry';
import { drawPiecesFlat, pieceRings, previewLayer, previewPieces } from '../fonts/preview';
import { boundsOf } from '../fonts/geom';
import { SKELETON_CHARS } from '../fonts/skeleton';
import { shapeSources } from '../build/shapes';
import type { ShapeKind, ShapeLayer } from '../model/types';
import type { SourceContext } from '../build/types';

declare global {
  interface Window {
    __harnessDone?: boolean;
    __harnessError?: string;
  }
}

const q = new URLSearchParams(location.search);
const stage = document.getElementById('stage')!;

function row(label: string): HTMLDivElement {
  const r = document.createElement('div');
  r.className = 'row';
  const l = document.createElement('div');
  l.className = 'label';
  l.textContent = label;
  r.appendChild(l);
  stage.appendChild(r);
  return r;
}

/**
 * cut=1: runs the real cut tool (cut/index.ts) on every piece and draws what is left of the
 * paper, plus slits in dark red: shows tool artefacts (seams, pills, closed counters) without the
 * GPU renderer.
 */
function applyCut(pieces: PieceSource[], pxPerMm: number): PieceSource[] {
  return pieces.map((p) => {
    const r = cutPiece(p, pxPerMm);
    return { ...p, outline: r.rings, marginMm: 0, slits: r.slits } as PieceSource & { slits: CutResult['slits'] };
  });
}

function drawSlits(g: CanvasRenderingContext2D, pieces: PieceSource[]) {
  g.save();
  g.strokeStyle = 'rgba(120,0,0,0.9)';
  for (const p of pieces) {
    for (const s of (p as PieceSource & { slits?: CutResult['slits'] }).slits ?? []) {
      g.lineWidth = Math.max(1, s.widthPx);
      g.beginPath();
      s.points.forEach(([x, y], i) => (i ? g.lineTo(x + p.originX, y + p.originY) : g.moveTo(x + p.originX, y + p.originY)));
      g.stroke();
    }
  }
  g.restore();
}

async function renderText(fontId: string, text: string, cap: number, outlines: boolean, backing: string | null, colors: string[] | undefined) {
  const layer = previewLayer(fontId, text, colors, (backing as never) ?? 'font');
  if (q.get('jitter')) layer.jitter = parseFloat(q.get('jitter')!);
  if (q.get('mode2') === 'random') layer.colorMode = 'palette-random';
  if (q.get('lseed')) layer.seed = parseInt(q.get('lseed')!, 10);
  // physical cap height (mm): the fonts switch construction by size in mm (punch dots, tears...)
  if (q.get('capmm')) layer.sizeMm = parseFloat(q.get('capmm')!);
  if (q.get('tool') || q.get('skill'))
    layer.look = { cut: { ...(q.get('tool') ? { tool: q.get('tool') as CutToolId } : {}), ...(q.get('skill') ? { skill: parseFloat(q.get('skill')!) } : {}) } };
  const t0 = performance.now();
  let { pieces, pxPerMm } = await previewPieces(layer, cap, q.get('style') ?? undefined);
  const ms = performance.now() - t0;
  if (q.get('cut') === '1') pieces = applyCut(pieces, pxPerMm);
  const rings = pieces.flatMap(pieceRings);
  const b = boundsOf(rings);
  const pad = cap * 0.25;
  const c = document.createElement('canvas');
  c.width = Math.ceil(b.x1 - b.x0 + pad * 2);
  c.height = Math.ceil(b.y1 - b.y0 + pad * 2);
  const g = c.getContext('2d')!;
  g.translate(pad - b.x0, pad - b.y0);
  drawPiecesFlat(g, pieces, pxPerMm, { outlines, scale: cap / 60 });
  if (q.get('cut') === '1') drawSlits(g, pieces);
  return { canvas: c, info: `${pieces.length} pcs, ${ms.toFixed(0)} ms` };
}

async function main() {
  const mode = q.get('mode') ?? 'fonts';
  const cap = parseFloat(q.get('size') ?? '70');
  const outlines = q.get('outlines') === '1';
  const backing = q.get('backing');
  const colors = q.get('colors')?.split(',').map((s) => (s.startsWith('#') ? s : '#' + s));
  document.body.style.background = q.get('bg') ? '#' + q.get('bg') : '#3b4a3f';
  if (mode === 'glyphs') {
    const fonts = (q.get('fonts') ?? 'snip-block').split(',');
    const chars = q.get('text') ?? SKELETON_CHARS.join('') + 'åäöüé';
    for (const f of fonts) {
      for (let i = 0; i < chars.length; i += 16) {
        const r = row(i ? '' : f);
        const { canvas } = await renderText(f, [...chars].slice(i, i + 16).join(' '), cap, outlines, backing, colors);
        r.appendChild(canvas);
      }
    }
  } else if (mode === 'shapes') {
    const all: ShapeKind[] = ['rect', 'circle', 'star', 'heart', 'tree', 'snowflake', 'ornament', 'stocking', 'bell', 'candy-cane', 'gift', 'moon', 'polygon'];
    const base = q.get('kinds') ? (q.get('kinds')!.split(',') as ShapeKind[]) : all;
    const reps = parseInt(q.get('reps') ?? '1', 10);
    const kinds = base.flatMap((k) => Array.from({ length: reps }, () => k));
    const pxmm = 300 / 25.4;
    const size = q.get('mm') ? parseFloat(q.get('mm')!) * pxmm : cap * 3;
    const r0 = row('shapes');
    for (const [i, k] of kinds.entries()) {
      const layer: ShapeLayer = {
        id: 's' + i,
        kind: 'shape',
        name: k,
        visible: true,
        locked: false,
        transform: { x: 0, y: 0, rotation: 0, scale: 1, flipX: false },
        elevationMm: 0,
        opacity: 1,
        look: {},
        seed: parseInt(q.get('seed') ?? '0', 10) + i * 101,
        shape: k,
        width: size,
        height: k === 'candy-cane' || k === 'stocking' || k === 'tree' ? size * 1.3 : size,
        fill: { kind: 'color', color: q.get('fill') ? '#' + q.get('fill') : ['#c1121f', '#2a9d3c', '#e8b23a', '#3a86ff', '#f4f1ea'][i % 5] },
        points:
          k === 'polygon'
            ? Array.from({ length: 9 }, (_, j) => {
                const a = (j / 9) * Math.PI * 2;
                const rr = size * (0.3 + 0.18 * ((j * 7) % 3));
                return [Math.cos(a) * rr, Math.sin(a) * rr] as [number, number];
              })
            : undefined,
      };
      const ctx = {
        project: {} as SourceContext['project'],
        style: undefined as unknown as SourceContext['style'],
        pxPerMm: pxmm,
        buildScale: 1,
        look: {
          cut: { tool: (q.get('tool') ?? 'scissors') as CutToolId, skill: parseFloat(q.get('skill') ?? '0.7'), marginMm: 0, marginFill: 'paper', fillHoles: false, roughness: 0.2, seed: 7 },
          paper: { type: 'construction', tint: null, printMode: 'none', halftoneLpi: 85, wrinkle: 0, aging: 0 },
          glue: { type: 'glue-stick', amount: 0.5, mess: 0, lift: 0 },
        },
      } as SourceContext;
      let pieces = await shapeSources(layer, ctx);
      if (q.get('cut') === '1') pieces = applyCut(pieces, pxmm);
      const rings = pieces.flatMap(pieceRings);
      const b = boundsOf(rings);
      const c = document.createElement('canvas');
      const pad = 16;
      c.width = Math.ceil(b.x1 - b.x0 + pad * 2);
      c.height = Math.ceil(b.y1 - b.y0 + pad * 2);
      const g = c.getContext('2d')!;
      g.translate(pad - b.x0, pad - b.y0);
      drawPiecesFlat(g, pieces, ctx.pxPerMm, { outlines, scale: 1 });
      if (q.get('cut') === '1') drawSlits(g, pieces);
      const fig = document.createElement('div');
      fig.style.cssText = 'display:flex;flex-direction:column;align-items:center';
      fig.appendChild(c);
      const cap2 = document.createElement('div');
      cap2.textContent = `${k} (${pieces.length})`;
      fig.appendChild(cap2);
      r0.appendChild(fig);
      r0.style.flexWrap = 'wrap';
    }
  } else {
    const fonts = (q.get('fonts') ?? FONTS.map((f) => f.id).join(',')).split(',');
    const texts = (q.get('text') ?? 'MERRY XMAS 2026!|Ho Ho Ho').split('|');
    for (const f of fonts) {
      const r = row(f);
      for (const t of texts) {
        const { canvas, info } = await renderText(f, t.replace(/\\n/g, '\n'), cap, outlines, backing, colors);
        canvas.title = info;
        r.appendChild(canvas);
        const s = document.createElement('div');
        s.textContent = info;
        s.style.fontSize = '10px';
        r.appendChild(s);
      }
    }
  }
  window.__harnessDone = true;
}

main().catch((e) => {
  const msg = e instanceof Error ? `${e.message}\n${e.stack}` : String(e);
  stage.insertAdjacentHTML('beforeend', `<pre style="color:#f88">${msg}</pre>`);
  window.__harnessError = msg;
  window.__harnessDone = true;
});
