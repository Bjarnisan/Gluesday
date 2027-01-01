/**
 * The pictures of an envelope and of the card in it, made in the app: the envelope is real Gluesday paper, tape and
 * handwriting (rendered like a card, at the card's skill), the card is the same picture "Send to someone" makes. Everything
 * leaves here as a fresh picture of pixels only: no project data, no names of files, no camera data.
 */
import { cardSizeMm, defaultOptions, planExport, type ExportPlan } from '../export/choices';
import { makeFile } from '../export/run';
import { straightEdge } from '../crumple/record';
import { shoot } from '../export/shot';
import { createProject, createTapeLayer, createTextLayer, DEFAULT_LIGHTING } from '../model/factory';
import { groupIndex } from '../model/groups';
import { pageProject } from '../model/pages';
import { styleDefaultOf } from '../model/pieceDefaults';
import type { Layer, PaperTypeId, Project, TapeKind } from '../model/types';
import type { MarkTool } from '../build/marks/types';
import { newWriting } from '../fonts/handwriting/hands';
import { hashSeed, mulberry32 } from '../util/random';
import { envelopeSize, flapHalf, type EnvelopeConfig } from './config';
import type { PagePicture } from './page';

export const NAME_MAX = 90;
const LINE_MAX = 30;

/** What the sender typed, as at most three short lines of ordinary characters. */
export function nameLines(name: string): string[] {
  return name
    .slice(0, NAME_MAX)
    .split('\n')
    .map((l) => [...l.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ').trim()].slice(0, LINE_MAX).join(''))
    .filter(Boolean)
    .slice(0, 3);
}

export const cardSkill = (p: Project): number => p.pieceDefaults?.skill ?? styleDefaultOf(p.styleId, 'skill');

export interface EnvelopePaper {
  paper: PaperTypeId;
  color: string;
  inside: string;
  ink: string;
  pen: MarkTool;
  /** A printed tissue lining inside. */
  lined: boolean;
}

/** What a maker of this skill makes an envelope from (the material follows the skill, like the card's own). */
export function envelopePaper(skill: number): EnvelopePaper {
  if (skill < 0.13) return { paper: 'construction', color: '#e9b44c', inside: '#efc36a', ink: '#2f3aa6', pen: 'crayon', lined: false };
  if (skill < 0.38) return { paper: 'construction', color: '#a9c9da', inside: '#c3dae6', ink: '#1f2f6b', pen: 'crayon', lined: false };
  if (skill < 0.63) return { paper: 'kraft', color: '#b79468', inside: '#cbb08a', ink: '#1d2026', pen: 'felt', lined: false };
  if (skill < 0.88) return { paper: 'cardstock', color: '#e8dfca', inside: '#efe8d8', ink: '#2a2140', pen: 'felt', lined: true };
  return { paper: 'cardstock', color: '#f0eadc', inside: '#f2ede0', ink: '#231d38', pen: 'felt', lined: true };
}

/** A sheet of the envelope as a card of its own, so that the app's own paper, tape and pens make it. */
export function sheetProject(wMm: number, hMm: number, skill: number, color: string, paper: PaperTypeId): Project {
  const p = createProject({ styleId: 'cutglue', sizeMm: { w: wMm, h: hMm }, dpi: Math.round((1200 * 25.4) / wMm) });
  p.id = 'p_envelope';
  p.background = { paper: { type: paper, tint: null, printMode: 'none', halftoneLpi: 150, wrinkle: 0, aging: 0 }, color, imageAssetId: null, edge: 'clean', surface: 'none' };
  p.finish = { mode: 'clean', vignette: 0, grain: 0, showSurface: false, paperTexture: 1, handling: (1 - skill) * 0.4 };
  p.lighting = structuredClone({ ...DEFAULT_LIGHTING, elevationDeg: 55 });
  p.pieceDefaults = { skill };
  return p;
}

/** Tape where this maker would put far too much of it: x, y (share of the sheet), angle, length (share of the width). */
const FRONT_TAPE: readonly [number, number, number, number, TapeKind][] = [
  [0.02, 0.06, 0.75, 0.22, 'clear'], [0.99, 0.05, -0.7, 0.24, 'masking'], [0.02, 0.95, -0.6, 0.2, 'masking'], [0.98, 0.94, 0.72, 0.24, 'clear'],
  [0.5, 0.01, 0.03, 0.3, 'clear'], [0.01, 0.5, 1.5, 0.24, 'clear'], [0.99, 0.58, 1.66, 0.22, 'masking'], [0.3, 0.99, 0.08, 0.26, 'clear'], [0.7, 0.98, -0.2, 0.3, 'clear'],
];
const BACK_TAPE: readonly [number, number, number, number, TapeKind][] = [
  [0.05, 0.92, -0.7, 0.24, 'masking'], [0.96, 0.9, 0.65, 0.26, 'clear'], [0.5, 0.99, 0.05, 0.3, 'masking'], [0.02, 0.55, 1.45, 0.22, 'clear'],
];

function taped(p: Project, skill: number, rows: typeof FRONT_TAPE): Layer[] {
  const n = skill < 0.13 ? rows.length : skill < 0.38 ? 2 : 0;
  const { widthPx: w, heightPx: h, dpi } = p.canvas;
  const wMm = (w / dpi) * 25.4;
  const r = mulberry32(17);
  return rows.slice(0, n).map(([x, y, a, len, kind], i) => {
    const t = createTapeLayer(p, x * w, y * h, a + (r() - 0.5) * 0.15);
    return { ...t, id: `t${i}`, seed: 100 + i, tape: kind, lengthMm: len * wMm, widthMm: wMm * 0.095, color: kind === 'masking' ? '#e6d3a0' : '#f2ead0', laid: { v: 2, skill } };
  });
}

/**
 * The addressed side: the name written by hand (or nothing), and far too much tape where the maker is very young. `card`: whose hand it is,
 * the one the card is written in. (An envelope is made anew each time and keeps only its pictures, so one already sent stays as it was.)
 */
export function frontProject(wMm: number, hMm: number, skill: number, name: string, card: Pick<Project, 'id' | 'layers'>): Project {
  const look = envelopePaper(skill);
  const p = sheetProject(wMm, hMm, skill, look.color, look.paper);
  const lines = nameLines(name);
  if (lines.length) {
    const t = createTextLayer(p, lines.join('\n'));
    const longest = Math.max(...lines.map((l) => [...l].length));
    const size = Math.max(3, Math.min(hMm * (skill < 0.13 ? 0.11 : 0.075), (wMm * 0.62) / (longest * 0.78), (hMm * 0.42) / (lines.length * 1.6)));
    p.layers.push({
      ...t, id: 'name', seed: 41, written: { v: 1, tool: look.pen, ...newWriting(card) }, sizeMm: size, colorMode: 'single', palette: [look.ink], align: 'center', lineSpacing: 1.7,
      look: { ...t.look, cut: { ...t.look.cut, skill } },
      transform: { x: p.canvas.widthPx * 0.45, y: p.canvas.heightPx * 0.6, rotation: skill >= 1 ? 0 : -0.07 * (1 - skill), scale: 1, flipX: false },
    });
  }
  p.layers.push(...taped(p, skill, FRONT_TAPE));
  return p;
}

const sheetPicture = async (p: Project) => createImageBitmap(await shoot(p, 1, false));

function canvas(w: number, h: number): [OffscreenCanvas, OffscreenCanvasRenderingContext2D] {
  const c = new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  return [c, c.getContext('2d')!];
}

async function dataUrl(c: OffscreenCanvas, quality: number, type = 'image/jpeg'): Promise<string> {
  const blob = await c.convertToBlob({ type, quality });
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type};base64,${btoa(s)}`;
}

/** A pressed fold line, in shares of the sheet: a dark side and a light side. */
function crease(g: OffscreenCanvasRenderingContext2D, pts: [number, number][]): void {
  const { width: w, height: h } = g.canvas;
  const k = w / 1200;
  for (const [off, col, lw] of [[2.2, 'rgba(60,40,20,.3)', 3], [-2.2, 'rgba(255,250,235,.45)', 3], [8, 'rgba(60,40,20,.08)', 11]] as const) {
    g.strokeStyle = col;
    g.lineWidth = lw * k;
    g.beginPath();
    for (const [x, y] of pts) g.lineTo(x * w + off * k * 0.5, y * h + off * k);
    g.stroke();
  }
}

/** The stamp (a piece of the card, perforated) and a rubber postmark over its corner. */
function stampAndMark(g: OffscreenCanvasRenderingContext2D, card: ImageBitmap, skill: number): void {
  const { width: W, height: H } = g.canvas;
  const big = skill < 0.13;
  const w = W * (big ? 0.22 : 0.15), h = w * 1.18;
  const [c, s] = canvas(w, h);
  s.fillStyle = '#f4efe2';
  s.fillRect(0, 0, c.width, c.height);
  const m = w * 0.09;
  const k = Math.max((w - 2 * m) / card.width, (h - 2 * m) / card.height);
  s.drawImage(card, (card.width - (w - 2 * m) / k) / 2, (card.height - (h - 2 * m) / k) / 2, (w - 2 * m) / k, (h - 2 * m) / k, m, m, w - 2 * m, h - 2 * m);
  s.globalCompositeOperation = 'destination-out';
  const teeth = (len: number) => Math.round(len / (w * 0.11));
  for (let i = 0; i <= teeth(w); i++) for (const y of [0, c.height]) (s.beginPath(), s.arc((i * c.width) / teeth(w), y, w * 0.035, 0, 7), s.fill());
  for (let j = 0; j <= teeth(h); j++) for (const x of [0, c.width]) (s.beginPath(), s.arc(x, (j * c.height) / teeth(h), w * 0.035, 0, 7), s.fill());
  const sx = W * 0.95 - w / 2, sy = H * 0.07 + h / 2;
  g.save();
  g.translate(sx, sy);
  g.rotate(skill >= 1 ? 0 : big ? 0.27 : -0.09 * (1 - skill));
  g.shadowColor = 'rgba(40,25,10,.4)';
  g.shadowBlur = W * 0.005;
  g.shadowOffsetY = W * 0.003;
  g.drawImage(c, -c.width / 2, -c.height / 2);
  g.restore();
  const R = W * 0.075;
  g.save();
  g.globalCompositeOperation = 'multiply';
  g.globalAlpha = 0.62;
  g.translate(sx - w * 0.62, sy + h * 0.18);
  g.rotate(skill >= 1 ? 0 : -0.16);
  g.strokeStyle = g.fillStyle = '#2c2a33';
  g.lineWidth = W * 0.003;
  for (const r of [R, R * 0.66]) (g.beginPath(), g.arc(0, 0, r, 0, 7), g.stroke());
  g.font = `bold ${Math.round(R * 0.22)}px Georgia, serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const ring = 'GLUESDAY POST \u00b7 GLUESDAY POST \u00b7 ';
  [...ring].forEach((ch, i) => {
    g.save();
    g.rotate((i / ring.length) * Math.PI * 2);
    g.fillText(ch, 0, -R * 0.83);
    g.restore();
  });
  for (let n = -2; n <= 2; n++) {
    g.beginPath();
    for (let i = 0; i <= 24; i++) g.lineTo(R * 1.05 + (i / 24) * R * 1.7, n * R * 0.24 + Math.sin(i * 0.9) * R * 0.08);
    g.stroke();
  }
  g.restore();
}

/** A printed tissue lining with gold stars. */
function lining(g: OffscreenCanvasRenderingContext2D): void {
  const { width: w, height: h } = g.canvas;
  const m = w * 0.022, k = w / 1200;
  g.fillStyle = 'rgba(126,31,43,.94)';
  g.fillRect(m, m, w - 2 * m, h - 2 * m);
  g.fillStyle = '#d9ad55';
  for (let j = 0, y = m + 44 * k; y < h - m - 10 * k; y += 66 * k, j++) {
    for (let x = m + (j % 2 ? 44 : 88) * k; x < w - m - 20 * k; x += 88 * k) {
      g.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2, rad = (i % 2 ? 4 : i % 4 ? 10 : 18) * k;
        g.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
      }
      g.fill();
    }
  }
}

/** The envelope's addressed side, finished (also the preview in the dialog). */
export async function frontPicture(project: Project, name: string, card: ImageBitmap): Promise<OffscreenCanvas> {
  const skill = cardSkill(project);
  const size = envelopeSize(...cardSizeMm(project.canvas));
  const bmp = await sheetPicture(frontProject(size.w * size.mmPerUnit, size.h * size.mmPerUnit, skill, name, project));
  const [c, g] = canvas(bmp.width, bmp.height);
  g.drawImage(bmp, 0, 0);
  bmp.close();
  if (skill < 0.13) {
    // the folded sheet shows where its own other side was folded round
    crease(g, [[-0.02, 0.85], [0.43, 0.92], [1.02, 0.8]]);
    crease(g, [[0.08, -0.02], [0.05, 1.02]]);
  } else {
    crease(g, [[0, 0.97], [1, 0.97]]);
    crease(g, [[0, 0.022], [1, 0.022]]);
  }
  stampAndMark(g, card, skill);
  return c;
}

/** Longest side of the card's pictures, and their JPEG quality: smaller steps when the file would be too big. */
export const PICTURE_STEPS: readonly [number, number][] = [[1500, 0.86], [1250, 0.82], [1000, 0.78]];

/** A crumpled card is see-through beyond its wavy edge (not its two inside pages: they are joined), one with a shape beside it. */
const planOf = (p: Project, pages: 'front' | 'spread'): ExportPlan => planExport(p, 'send', { ...defaultOptions('send', p), format: p.background.shape || (p.crease && pages === 'front') ? 'png' : 'jpeg', table: false, pages });

/** The finished pictures of the card's pages: the front, and (unless `frontOnly`) the inside and back of a card that opens. */
export async function cardPictures(project: Project, frontOnly = false): Promise<{ id: PagePicture['id']; bmp: ImageBitmap }[]> {
  const plans: [PagePicture['id'], ExportPlan][] = [['front', planOf(project, 'front')]];
  if (project.opening && !frontOnly) plans.push(['inside', planOf(project, 'spread')], ['back', planOf(pageProject(project, 'back'), 'front')]);
  const out: { id: PagePicture['id']; bmp: ImageBitmap }[] = [];
  for (const [id, plan] of plans) out.push({ id, bmp: await createImageBitmap((await makeFile(plan, 'card')).blob) });
  return out;
}

export async function encodePictures(pages: { id: PagePicture['id']; bmp: ImageBitmap }[], [long, quality]: readonly [number, number], wavy = false, shaped = false): Promise<PagePicture[]> {
  const out: PagePicture[] = [];
  for (const { id, bmp } of pages) {
    // (the inside is two pages side by side: it may be wider)
    const k = Math.min(1, (id === 'inside' ? long * 1.25 : long) / Math.max(bmp.width, bmp.height));
    const [c, g] = canvas(bmp.width * k, bmp.height * k);
    g.imageSmoothingQuality = 'high';
    g.drawImage(bmp, 0, 0, c.width, c.height);
    out.push({ id, src: await dataUrl(c, quality, shaped || (wavy && id !== 'inside') ? 'image/webp' : undefined) });
  }
  return out;
}

export async function envelopeConfig(project: Project, name: string, card: ImageBitmap): Promise<EnvelopeConfig> {
  const skill = cardSkill(project);
  const look = envelopePaper(skill);
  const { mmPerUnit: u, ...size } = envelopeSize(...cardSizeMm(project.canvas));
  const front = await frontPicture(project, name, card);
  const plain = sheetProject(size.w * u, size.h * u, skill, look.color, look.paper);
  const backTape = taped(plain, skill, BACK_TAPE);
  const [paper, back, inside] = [await sheetPicture(plain), backTape.length ? await sheetPicture({ ...plain, layers: backTape }) : null, await sheetPicture(sheetProject(size.w * u, size.h * u, skill, look.inside, 'cardstock'))];
  const copy = (src: ImageBitmap, h = src.height) => {
    const [c, g] = canvas(src.width, h);
    g.drawImage(src, 0, 0);
    return [c, g] as const;
  };
  const flapH = (paper.height * size.flap) / size.h;

  const [outer, og] = copy(back ?? paper);
  // the flaps that are glued down
  crease(og, [[0, 0], [0.45, 0.56], [0, 1]]);
  crease(og, [[1, 0], [0.55, 0.56], [1, 1]]);
  crease(og, [[0.005, 1], [0.5, 0.46], [0.995, 1]]);

  const [flapOut, fo] = copy(paper, flapH);
  for (const side of [-1, 1]) {
    const edge: [number, number][] = [];
    for (let d = 0; d <= size.flap; d += 1) edge.push([0.5 + (side * (flapHalf(d, size.w, size.flap) - 0.4)) / size.w, d / size.flap]);
    crease(fo, edge);
  }
  const [inner, ig] = copy(inside);
  if (look.lined) lining(ig);
  const [flapIn, fi] = copy(inside, flapH);
  if (look.lined) lining(fi);
  [paper, back, inside].forEach((b) => b?.close());

  const seen = groupIndex(project);
  return {
    v: 1,
    skill,
    seed: hashSeed(7, project.id) % 10000,
    ...size,
    glitter: project.layers.some((l) => l.kind === 'glitter' && seen.visible(l)),
    paper: look.color,
    tex: { front: await dataUrl(front, 0.84), outer: await dataUrl(outer, 0.8), inner: await dataUrl(inner, 0.8), flapOut: await dataUrl(flapOut, 0.8), flapIn: await dataUrl(flapIn, 0.8) },
  };
}
