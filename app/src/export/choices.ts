/**
 * "What is it for?": the six choices of the Export dialog, the settings each one starts with, and the plan of the file
 * that comes out (pixel size, physical size, the throw-away copy of the card that is rendered). Pure: no DOM, no GL.
 * The card itself is never changed: `plan.project` is a copy, and nothing here reaches the store.
 */
import { blankCard, isWhiteCard } from './bare';
import { throughHoles } from './through';
import { cutOut, straightEdge } from '../crumple/record';
import { candleOf, needsCandle } from '../model/candle';
import { captureFor, resolveCapture, withCapture } from '../model/capture';
import { tableSwitch, type ExportFinish } from '../model/captureLayout';
import type { OrbitShot } from '../engine/renderModes';
import { cardOutline } from '../cut/cardOutline';
import { bounds } from '../geometry/polygon';
import { asCut, asStraight, beyondCard, boxPx, withLeaf } from '../model/cardShapes';
import type { Project } from '../model/types';
import { CANVAS_PRESETS, MM_PER_INCH, mmToPx, pxToMm } from '../model/units';
import { exportSize, renderedCapture } from '../render/capture/caps';
import { flatPage, isReached } from '../model/overPage';
import { pageProject, SHEET, type PageId } from '../model/pages';
import { BLEED_MM, foldLayout, SHEETS, type Face, type SheetId } from './fold';
import { envelopeText, paperPlan, type PaperPlan } from './paperPlan';

export type ExportChoice = 'send' | 'post' | 'home' | 'photo' | 'shop' | 'picture';
export type ExportFormat = 'png' | 'jpeg' | 'pdf';
export type PostShape = '4:5' | '1:1' | '3:4' | '9:16';
export type PhotoPaper = '10x15' | '13x18';
/** Which pages of a card that opens go into a picture. */
export type Pages = 'front' | 'spread' | 'all';
/** How a printed card is made: one flat piece, folded once, or (home) cut out and glued like the original. */
export type Make = 'flat' | 'folded' | 'kit';

export interface ExportOptions {
  format: ExportFormat;
  /** JPEG quality, also of the picture inside a PDF. */
  quality: number;
  /** The table and the card's shadow around it (never for printing). */
  table: boolean;
  /** 'card' = the card's own camera (grain, darker corners, film, scanner...), 'plain' = none of it. */
  look: 'card' | 'plain';
  /** 2 = twice the pixels (not for posting and photo prints, whose pixel size is fixed). */
  detail: 1 | 2;
  /** Send only: shrink to a size that suits messages, or keep every pixel. */
  small: boolean;
  shape: PostShape;
  paper: PhotoPaper;
  /** A card with pages, sent or saved as pictures. */
  pages: Pages;
  /** Home and print shop. */
  make: Make;
  /** The paper in the home printer. */
  sheet: SheetId;
  /** Folded cards: words printed inside; empty = blank inside. */
  message: string;
  /** Folded, coloured card: leave the empty pages white instead of printing the card's colour on them. */
  saveInk: boolean;
  /** Print shop. */
  bleed: boolean;
  marks: boolean;
  /** A picture of the card tilted as it is on screen (3D view); absent or null = from straight above. Never for printing. */
  tilted?: OrbitShot | null;
}

export const CHOICES: readonly { id: ExportChoice; title: string; about: string }[] = [
  { id: 'send', title: 'Send to someone', about: 'A picture or a short film' },
  { id: 'post', title: 'Post online', about: 'On social media' },
  { id: 'home', title: 'Print at home', about: 'On your own printer' },
  { id: 'photo', title: 'Photo shop', about: 'As a photo print' },
  { id: 'shop', title: 'Print shop', about: 'A file for a printer' },
  { id: 'picture', title: 'Just the picture', about: 'As it looks on screen' },
];

export const isPrint = (c: ExportChoice): boolean => c === 'home' || c === 'photo' || c === 'shop';

/** The formats that make sense for a choice, the default first. */
export function formatsFor(c: ExportChoice, make: Make = 'flat'): ExportFormat[] {
  // a folded card is pages with marks on them
  if ((make === 'folded' && (c === 'home' || c === 'shop')) || (make === 'kit' && c === 'home')) return ['pdf'];
  if (c === 'home' || c === 'shop') return ['pdf', 'png', 'jpeg'];
  if (c === 'picture') return ['png', 'jpeg', 'pdf'];
  return ['jpeg', 'png'];
}

export const POST_SHAPES: Record<PostShape, { w: number; h: number; label: string }> = {
  '4:5': { w: 1080, h: 1350, label: 'Upright' },
  '1:1': { w: 1080, h: 1080, label: 'Square' },
  '3:4': { w: 1080, h: 1440, label: 'Taller' },
  '9:16': { w: 1080, h: 1920, label: 'Story' },
};

/** Photo print paper (short x long side, mm), the name the shop uses, and the pixels at 300 dpi. */
export const PHOTO_PAPERS: Record<PhotoPaper, { name: string; shortMm: number; longMm: number }> = {
  '10x15': { name: '10 × 15 cm', shortMm: 101.6, longMm: 152.4 },
  '13x18': { name: '13 × 18 cm', shortMm: 127, longMm: 177.8 },
};

export const PHOTO_DPI = 300;
/** White border kept around the card on a photo print: more than the 3 mm a lab may trim off an edge. */
export const PHOTO_BORDER_MM = 4;
export const PHOTO_TRIM_MM = 3;
/** Long side of a picture meant for messages, px. */
export const SEND_LONG_PX = 2048;
const MAX_SCALE = 4;

/** The card's size in mm: the preset's own numbers when the canvas is one, so that A6 is 105 mm and not 104.99. */
export function cardSizeMm(canvas: Project['canvas']): [number, number] {
  const p = CANVAS_PRESETS.find((c) => c.id === canvas.presetId);
  if (p && Math.round(mmToPx(p.widthMm, canvas.dpi)) === canvas.widthPx && Math.round(mmToPx(p.heightMm, canvas.dpi)) === canvas.heightPx) return [p.widthMm, p.heightMm];
  return [pxToMm(canvas.widthPx, canvas.dpi), pxToMm(canvas.heightPx, canvas.dpi)];
}

/** "127 × 178 mm (5.0 × 7.0 in)". */
export function sizeText(wMm: number, hMm: number): string {
  return `${Math.round(wMm)} × ${Math.round(hMm)} mm (${(wMm / MM_PER_INCH).toFixed(1)} × ${(hMm / MM_PER_INCH).toFixed(1)} in)`;
}

/** US Letter where that is what printers hold, else A4. */
export function defaultSheet(language = typeof navigator === 'undefined' ? '' : navigator.language): SheetId {
  return /^(en|es)-(US|CA|MX)$/i.test(language) || /^fr-CA$/i.test(language) ? 'letter' : 'a4';
}

export function defaultOptions(choice: ExportChoice, project: Project): ExportOptions {
  const [w, h] = cardSizeMm(project.canvas);
  const print = isPrint(choice);
  // a card with pages is printed as the folded card it is
  const make: Make = project.opening && (choice === 'home' || choice === 'shop') ? 'folded' : 'flat';
  return {
    format: formatsFor(choice, make)[0],
    quality: print ? 0.95 : choice === 'send' ? 0.9 : 0.92,
    table: choice === 'send' || choice === 'post' ? true : choice === 'picture' ? tableSwitch(project.finish) : false,
    look: print ? 'plain' : 'card',
    detail: 1,
    small: true,
    shape: h > w ? '4:5' : '1:1',
    paper: Math.max(w, h) <= PHOTO_PAPERS['10x15'].longMm + 0.5 ? '10x15' : '13x18',
    pages: 'front',
    make,
    sheet: defaultSheet(),
    message: '',
    saveInk: false,
    bleed: true,
    marks: true,
  };
}

/** What the card's camera adds to a picture, in words; null when it adds nothing. */
export function cameraLookName(project: Project): string | null {
  const c = renderedCapture(project);
  if (c.mode === 'clean') return c.clean.grain > 0 || c.clean.vignette > 0 ? 'grain and darker corners' : null;
  const names: Record<string, string> = { camera: 'digital camera', phone: 'phone camera', film: 'film', scanner: 'scanner', vhs: 'video tape', crt: 'old screen', retro: 'old computer', render: 'studio picture', antique: 'old photograph' };
  return names[c.mode] ?? 'camera';
}

/** The throw-away copy of the card that is rendered for a choice; the card itself when nothing differs. */
export function exportProject(project: Project, choice: ExportChoice, o: ExportOptions): Project {
  // (what sticks out of a folded card is cut off with it)
  if (isPrint(choice) && choice !== 'photo' && o.make === 'folded') project = asCut(project);
  // a torn or fancy edge: straight on paper (it is torn by hand) and in a file that cannot be see-through without the table
  if (isPrint(choice) ? choice !== 'photo' : !o.table && (o.format !== 'png' || choice === 'post')) project = asStraight(project);
  // a crumpled card: straight on paper; as a picture without its table see-through beyond the wavy edge, when the file can be that
  // (else render/edgeWarp.ts: wavy on the table, straight without)
  if (project.crease && !project.crease.edge) {
    if (isPrint(choice)) project = straightEdge(project);
    else if (!o.table && o.format === 'png' && choice !== 'post') project = cutOut(project);
  }
  let finish: ExportFinish = project.finish;
  let lighting = project.lighting;
  if (o.table !== tableSwitch(finish)) finish = { ...finish, showSurface: o.table };
  if (o.look === 'plain') {
    finish = withCapture(finish, captureFor('clean', { clean: { vignette: 0, grain: 0 }, seed: resolveCapture(finish).seed }));
    // for paper in the hand the light is even and white: the real room brings its own
    if (isPrint(choice)) {
      const rig = lighting.rig;
      lighting = { ...lighting, warmth: 0, ...(rig ? { rig: { ...rig, grade: 0, exposureEv: 0, unevenness: 0, autoWhiteBalance: true, photographer: false } } : {}) };
    }
  } else if (!o.table) {
    // "no table" also means no scanner lid under the card
    const c = resolveCapture(finish);
    if (c.mode === 'scanner' && c.scanner.showBed) finish = withCapture(finish, { ...c, scanner: { ...c.scanner, showBed: false } });
  }
  if (choice === 'post' && o.table) {
    const s = POST_SHAPES[o.shape];
    finish = { ...finish, exportAspect: s.w / s.h };
  } else if (o.tilted && o.table) {
    // a tilted card fills a frame of the window's shape better than one of its own
    finish = { ...finish, exportAspect: Math.min(1.5, Math.max(0.75, o.tilted.aspect)) };
  }
  // printed for real paper: windows are white with a line to cut along, and no candle burns (a photo print is a picture of the card)
  const candle = isPrint(choice) && choice !== 'photo' && needsCandle(project) ? { ...candleOf(project), on: false, print: true as const } : project.candle;
  return finish === project.finish && lighting === project.lighting && candle === project.candle ? project : { ...project, finish, lighting, ...(candle ? { candle } : {}) };
}

export interface ExportPlan {
  choice: ExportChoice;
  options: ExportOptions;
  project: Project;
  /** Scale the card is rendered at. */
  renderScale: number;
  /** Size of the file's picture, px. */
  width: number;
  height: number;
  /** Where the rendered picture goes in the file's picture, when that is not all of it (white around). */
  place: { x: number; y: number; w: number; h: number } | null;
  /** DPI written into the file: with it the card prints at its true size. */
  dpi: number;
  /** Physical size of the file (PDF page). */
  widthMm: number;
  heightMm: number;
  /** Photo prints: the card on the paper, and what part of its true size that is (1 = true size). */
  card: { widthMm: number; heightMm: number; of: number } | null;
  /** Folded cards and print-shop files: what goes where on the page(s). */
  paper: PaperPlan | null;
  /** A flat print of a card with a shape, or with pieces that stick out: `padMm` of paper around it; `runMm`: so far its colours run on
   *  past the edge; `line`: with a line to cut along. `sizeMm`: what is cut out. (outlineDraw.ts) */
  outline: { padMm: number; runMm: number; line: boolean; sizeMm: [number, number] } | null;
  /** Home: a cut-out kit (export/kitDraw.ts); `width`/`height` and the mm are then the paper's. */
  kit: { sheet: SheetId; cardMm: [number, number] } | null;
  /** A folded print of a card with pages: the copies rendered for its back and inside. */
  faces: Partial<Record<Exclude<Face, 'front'>, Project>> | null;
  /** The card opened: its two inside pages, joined at the fold. */
  spread: { pages: [Project, Project]; side: boolean } | null;
  /** A zip with a picture of every page: the whole card, set up for the choice. */
  zip: Project | null;
  /** The tilted view the picture is taken from. */
  tilted?: OrbitShot | null;
}

/** Can this picture be taken of the tilted card? (Not what is printed, nor several pages.) */
export const canTilt = (project: Project, choice: ExportChoice, o: Pick<ExportOptions, 'pages'>): boolean => !isPrint(choice) && (!project.opening || o.pages === 'front');

/** Is there anything of its own on a page of a card that opens? (A page never used is not stored.) */
function used(card: Project, page: PageId): boolean {
  const o = card.opening!;
  if (isReached(card, page)) return true;
  if (page !== o.open) return !!o.parked[page];
  const front = o.parked.front?.face.color ?? card.background.color;
  return card.layers.length > 0 || !!card.background.imageAssetId || card.background.color !== front;
}

const OTHER_FACES: [Exclude<Face, 'front'>, PageId][] = [
  ['back', 'back'],
  ['insideLeft', 'inside-left'],
  ['insideRight', 'inside-right'],
];

/** The plan for a choice. A card that opens gives its front, unless other pages are asked for or it is printed folded. */
export function planExport(project: Project, choice: ExportChoice, options: ExportOptions): ExportPlan {
  const opening = project.opening;
  const folded = (choice === 'home' || choice === 'shop') && options.make === 'folded';
  if (options.tilted && !canTilt(project, choice, options)) options = { ...options, tilted: null };
  const { tilted } = options;
  if (!opening) {
    if (!folded) return { ...planOne(project, choice, options), tilted };
    // (a card with a shape has to know its fold: it is held together there)
    const { background: bg } = project, fold = bg.shape && foldLayout(...cardSizeMm(project.canvas), choice === 'home' ? options.sheet : null).fold;
    return planFolded(fold ? { ...project, background: { ...bg, shape: withLeaf(bg.shape!, { fold, page: 'front' }) } } : project, choice, options, fold);
  }
  // (a kit has every piece once: the page it was put on)
  const front = throughHoles((options.make === 'kit' ? pageProject : flatPage)(project, 'front'), project, 'front');
  const pictures = choice === 'send' || choice === 'post' || choice === 'picture';
  if (pictures && options.pages === 'all' && choice !== 'post') return { ...planOne(front, choice, options), zip: exportProject(project, choice, choice === 'send' ? { ...options, format: 'jpeg' } : options) };
  if (pictures && options.pages !== 'front') return planSpread(project, choice, options);
  if (!folded) return { ...planOne(front, choice, options), tilted };
  const own = OTHER_FACES.filter(([, page]) => used(project, page));
  return planFolded(front, choice, options, opening.fold, own.map(([face, page]) => [face, throughHoles(flatPage(project, page), project, page)]));
}

/** A folded card: its front, the pages it has, and on a coloured card the card's colour on the empty ones. */
function planFolded(front: Project, choice: ExportChoice, options: ExportOptions, fold?: 'side' | 'top', own: [Exclude<Face, 'front'>, Project][] = []): ExportPlan {
  const coloured = !options.saveInk && !isWhiteCard(front.background.color);
  const empty = coloured ? OTHER_FACES.map(([face]) => face).filter((face) => !own.some(([f]) => f === face)) : [];
  const plan = planOne(front, choice, options, { fold, pages: own.map(([face]) => face), empty });
  const { shape } = front.background, blank = blankCard(front);
  const page = (face: Exclude<Face, 'front'>): Project => (shape ? { ...blank, background: { ...blank.background, shape: withLeaf(shape, { fold: fold!, page: OTHER_FACES.find(([f]) => f === face)![1] }) } } : blank);
  const copies: [Exclude<Face, 'front'>, Project][] = [...own, ...empty.map((face): [Exclude<Face, 'front'>, Project] => [face, page(face)])];
  return { ...plan, faces: copies.length ? Object.fromEntries(copies.map(([face, p]) => [face, exportProject(p, choice, options)])) : null };
}

/** The two inside pages, flat, as one picture. */
function planSpread(whole: Project, choice: ExportChoice, options: ExportOptions): ExportPlan {
  const side = whole.opening!.fold === 'side';
  const flat: ExportOptions = { ...options, table: false, look: 'plain' };
  const pages = SHEET[whole.opening!.fold].inside.map((page) => exportProject(flatPage(straightEdge(asStraight(whole)), page), choice, flat)) as [Project, Project];
  const base = exportSize(pages[0], 1);
  const [cardW, cardH] = cardSizeMm(pages[0].canvas);
  const w = side ? 2 * base.w : base.w;
  const h = side ? base.h : 2 * base.h;
  const post = choice === 'post' ? POST_SHAPES[options.shape] : null;
  const renderScale = post ? Math.min(MAX_SCALE, post.w / w, post.h / h) : choice === 'send' && options.small ? Math.min(1, SEND_LONG_PX / Math.max(w, h)) : options.detail;
  const size = exportSize(pages[0], renderScale);
  const sw = side ? 2 * size.w : size.w;
  const sh = side ? size.h : 2 * size.h;
  const widthMm = side ? 2 * cardW : cardW;
  const heightMm = side ? cardH : 2 * cardH;
  return {
    ...planOne(pages[0], choice, flat),
    options,
    renderScale,
    width: post?.w ?? sw,
    height: post?.h ?? sh,
    place: post ? { x: Math.round((post.w - sw) / 2), y: Math.round((post.h - sh) / 2), w: sw, h: sh } : null,
    widthMm,
    heightMm,
    dpi: (sw / widthMm) * MM_PER_INCH,
    spread: { pages, side },
  };
}

/** How large the card is that is cut out: its shape and what sticks out of it, mm. */
export function cutSizeMm(p: Project): [number, number] {
  const o = p.background.shape ? cardOutline(p) : null, mm = p.canvas.dpi / MM_PER_INCH;
  const b = o && bounds(o.rings), box = beyondCard(p)?.px || b ? boxPx(p, b ? [b.minX, b.minY, b.maxX, b.maxY] : undefined) : null;
  return box ? [(box[2] - box[0]) / mm, (box[3] - box[1]) / mm] : cardSizeMm(p.canvas);
}

function planOne(project: Project, choice: ExportChoice, options: ExportOptions, leaves: { fold?: 'side' | 'top'; pages?: Exclude<Face, 'front'>[]; empty?: Exclude<Face, 'front'>[] } = {}): ExportPlan {
  const p = exportProject(project, choice, options);
  const base = exportSize(p, 1);
  const [cardW, cardH] = cardSizeMm(p.canvas);
  const cardDpi = p.canvas.dpi;
  const done = (renderScale: number, over: Partial<ExportPlan> = {}): ExportPlan => {
    const size = exportSize(p, renderScale);
    // true size: the preset's mm for the flat card, else from the pixels
    const flat = base.w === p.canvas.widthPx && base.h === p.canvas.heightPx;
    const widthMm = flat ? cardW : pxToMm(base.w, cardDpi);
    const heightMm = flat ? cardH : pxToMm(base.h, cardDpi);
    const width = over.width ?? size.w;
    const height = over.height ?? size.h;
    return { choice, options, project: p, renderScale, width, height, place: null, dpi: (width / widthMm) * MM_PER_INCH, widthMm, heightMm, card: null, paper: null, outline: null, kit: null, faces: null, spread: null, zip: null, ...over };
  };

  if (choice === 'photo') {
    const paper = PHOTO_PAPERS[options.paper];
    const landscape = base.w > base.h;
    const widthMm = landscape ? paper.longMm : paper.shortMm;
    const heightMm = landscape ? paper.shortMm : paper.longMm;
    const width = Math.round(mmToPx(widthMm, PHOTO_DPI));
    const height = Math.round(mmToPx(heightMm, PHOTO_DPI));
    const border = Math.round(mmToPx(PHOTO_BORDER_MM, PHOTO_DPI));
    // never larger than its true size, never cropped
    const scale = Math.min((width - 2 * border) / base.w, (height - 2 * border) / base.h, PHOTO_DPI / cardDpi);
    const size = exportSize(p, scale);
    const of = scale / (PHOTO_DPI / cardDpi);
    return done(scale, {
      width, height, widthMm, heightMm, dpi: PHOTO_DPI,
      place: { x: Math.round((width - size.w) / 2), y: Math.round((height - size.h) / 2), w: size.w, h: size.h },
      card: { widthMm: pxToMm(base.w, cardDpi) * of, heightMm: pxToMm(base.h, cardDpi) * of, of },
    });
  }

  if (choice === 'home' && options.make === 'kit') {
    const s = SHEETS[options.sheet];
    return done(1, { width: Math.round(mmToPx(s.shortMm, PHOTO_DPI)), height: Math.round(mmToPx(s.longMm, PHOTO_DPI)), widthMm: s.shortMm, heightMm: s.longMm, dpi: PHOTO_DPI, kit: { sheet: options.sheet, cardMm: [cardW, cardH] } });
  }

  const folded = (choice === 'home' || choice === 'shop') && options.make === 'folded';
  const room = beyondCard(project);
  if (!folded && (choice === 'home' || choice === 'shop') && room && !room.edge) {
    // (the page is what is cut out and a little round it; how large to a hair is known when it is drawn)
    const pad = BLEED_MM, sizeMm = cutSizeMm(p), k = (cardDpi * options.detail) / MM_PER_INCH, home = choice === 'home';
    const [widthMm, heightMm] = sizeMm.map((v) => v + 2 * pad);
    return done(options.detail, {
      width: Math.round(widthMm * k), height: Math.round(heightMm * k), dpi: cardDpi * options.detail, widthMm, heightMm,
      outline: { padMm: pad, runMm: home || options.bleed ? pad : 0, line: home || options.marks, sizeMm },
    });
  }
  if (folded || (choice === 'shop' && (options.bleed || options.marks))) {
    const cut = folded && p.background.shape ? cardOutline(p) : null, outline = cut ? { outline: cut.rings.map((r) => r.map(([x, y]): [number, number] => [x / cut.pxPerMm, y / cut.pxPerMm])) } : {};
    const paper = paperPlan(cardW, cardH, { folded, sheet: choice === 'home' ? options.sheet : null, bleed: options.bleed, marks: options.marks, message: options.message, ...leaves, ...outline });
    // the front at 300 dpi (or 600) at the size it is printed, which is smaller when the card had to shrink to fit
    const renderScale = Math.min(MAX_SCALE, mmToPx(paper.front.w, PHOTO_DPI * options.detail) / base.w);
    const size = exportSize(p, renderScale);
    const dpi = (size.w / paper.front.w) * MM_PER_INCH;
    // a PDF holds the pages; a picture file (print shop, flat) holds the front and its bleed only
    const b = paper.bleedMm;
    const pdf = options.format === 'pdf';
    const extra = pdf ? 0 : 2 * Math.round((size.w / paper.front.w) * b);
    const file = pdf ? { widthMm: paper.pageW, heightMm: paper.pageH } : { widthMm: paper.front.w + 2 * b, heightMm: paper.front.h + 2 * b };
    return done(renderScale, { width: size.w + extra, height: size.h + extra, dpi, ...file, paper });
  }

  if (choice === 'post') {
    const s = POST_SHAPES[options.shape];
    const scale = Math.min(MAX_SCALE, s.w / base.w, s.h / base.h);
    const size = exportSize(p, scale);
    // within 1 % of the asked shape the picture is the frame; otherwise (no table, a print with its own border) white around
    const same = Math.abs(size.w / size.h / (s.w / s.h) - 1) < 0.01;
    const fit = Math.min(s.w / size.w, s.h / size.h);
    const w = Math.round(size.w * fit);
    const h = Math.round(size.h * fit);
    return done(scale, { width: s.w, height: s.h, place: same ? null : { x: Math.round((s.w - w) / 2), y: Math.round((s.h - h) / 2), w, h } });
  }

  if (choice === 'send' && options.small) return done(Math.min(1, SEND_LONG_PX / Math.max(base.w, base.h)));
  return done(options.detail);
}

export const FORMAT_NAME: Record<ExportFormat, string> = { png: 'PNG', jpeg: 'JPEG', pdf: 'PDF' };
export const FORMAT_EXT: Record<ExportFormat, string> = { png: 'png', jpeg: 'jpg', pdf: 'pdf' };

/** What the person gets, in plain words (shown under the preview). */
export function describePlan(project: Project, plan: ExportPlan): string {
  const { choice, options: o } = plan;
  const out: string[] = [];
  const left = o.look === 'plain' ? cameraLookName(project) : null;
  const table = plan.tilted ? `The card tilted as on screen, on ${o.table ? 'its table' : 'the work mat'}.` : o.table ? 'The card on its table, with its shadow.' : plan.project.crease?.edge === 'cut' ? 'The card alone, see-through beyond its wavy edge.' : 'The card alone, flat to its edges.';
  if (plan.zip) {
    out.push('A zip file with a picture of each of the four pages and one of the card opened.');
  } else if (plan.spread) {
    out.push(`The card opened: its two inside pages together, ${plan.spread.side ? 'side by side' : 'one above the other'}.`);
  } else if (choice === 'photo') {
    const c = plan.card!;
    out.push(`A photo print of ${PHOTO_PAPERS[o.paper].name}. The whole card is on it, ${sizeText(c.widthMm, c.heightMm)}${c.of < 0.995 ? `, ${Math.round(c.of * 100)}% of its real size` : ''}, with a white border.`);
    out.push('Ask the shop not to enlarge or fill. The dashed line shows how much they may trim.');
  } else if (plan.kit) {
    out.push(`A cut-out kit on ${SHEETS[plan.kit.sheet].name}: every piece printed once in colour, at its real size, with a thin line to cut along.`);
    out.push('The first page shows where each numbered piece goes. Glue them on in number order. In the print window choose “Actual size”.');
  } else if ((choice === 'home' || choice === 'shop') && plan.paper?.layout) {
    const { layout, front, message } = plan.paper;
    const small = layout.scale < 0.995 ? `, ${Math.round(layout.scale * 100)}% of the card’s size so that it fits` : '', { shape } = plan.paper;
    const [w, h] = shape ? cutSizeMm(plan.project).map((v) => v * layout.scale) : [front.w, front.h];
    out.push(`A folded card${shape ? ' in its shape' : ''}, ${sizeText(w, h)} when closed${small}.`);
    if (choice === 'home') {
      const two = !!message || plan.paper.others.some((f) => f.page === 1);
      if (plan.paper.others.some((f) => !f.blank)) out.push('The back and inside are the card’s own pages.');
      if (plan.paper.others.some((f) => f.blank)) out.push('The empty pages are printed in the card’s colour.');
      out.push(two ? `Two pages for one sheet of ${SHEETS[o.sheet].name}: print on both sides and choose “flip on ${layout.flip} edge”.` : `One sheet of ${SHEETS[o.sheet].name}, blank inside.`);
      out.push(shape ? 'In the print window choose “Actual size”. Fold at the dashed marks first. Then cut along the thin line through both halves, but not along the fold.' : 'In the print window choose “Actual size”. Cut at the corner marks, then fold at the dashed marks.');
    } else if (shape) {
      out.push(`${message || plan.paper.others.some((f) => f.page === 1) ? 'Outside and inside pages' : 'The outside, blank inside'}${o.bleed ? `, with ${BLEED_MM} mm extra around it (“bleed”)` : ''}. ${o.marks ? 'The pink line shows where it is cut; it is called “CutContour”, as cutting machines expect, and is not printed. ' : ''}Tell the shop it is folded.`);
    } else {
      out.push(`${message || plan.paper.others.some((f) => f.page === 1) ? 'Outside and inside pages' : 'The outside, blank inside'}${o.bleed ? `, with ${BLEED_MM} mm extra around it (“bleed”)` : ''}${o.marks ? ' and cutting and fold marks' : ''}. Tell the shop it is folded.`);
    }
    out.push(envelopeText(w, h));
  } else if (plan.outline) {
    const [w, h] = plan.outline.sizeMm;
    out.push(`A ${FORMAT_NAME[o.format]} of the card in its shape, ${sizeText(w, h)}.`);
    if (choice === 'home') out.push('In the print window choose “Actual size”, not “Fit to page”. Then cut along the thin line: the colours run on a little past it.');
    else {
      if (o.bleed) out.push(`Its colours run ${BLEED_MM} mm past the edge (“bleed”).`);
      out.push(o.marks && o.format === 'pdf' ? 'The pink line shows where it is cut; it is called “CutContour”, as cutting machines expect, and is not printed.' : 'There is no line to cut along in it: a PDF with cutting lines has one.');
    }
    out.push(envelopeText(w, h));
  } else if (choice === 'home') {
    out.push(`A ${FORMAT_NAME[o.format]} of exactly ${sizeText(plan.widthMm, plan.heightMm)}. ${table}`);
    out.push('In the print window choose “Actual size”, not “Fit to page”. Then cut along the edge of the card.');
    out.push(envelopeText(plan.widthMm, plan.heightMm));
  } else if (choice === 'shop') {
    const [w, h] = cardSizeMm(plan.project.canvas);
    const marks = o.marks && o.format === 'pdf';
    out.push(`A ${FORMAT_NAME[o.format]} for a card of exactly ${sizeText(w, h)}. ${table}`);
    if (o.bleed) out.push(`It runs ${BLEED_MM} mm past the edges (“bleed”)${marks ? ' and has cutting marks' : ''}, as print shops ask.`);
    else out.push(marks ? 'It has cutting marks but no “bleed”.' : 'It has no “bleed” and no cutting marks. Ask the shop if they need them.');
    out.push(envelopeText(w, h));
  } else if (choice === 'post') {
    out.push(`A picture for a post, ${plan.width} × ${plan.height} dots. ${table}${plan.tilted ? '' : ' Nothing of the card is cut off.'}`);
  } else {
    out.push(`${table}`);
    if (choice === 'send' || !plan.tilted) out.push(choice === 'send' ? 'A picture that is small enough to send.' : `Printed at 100% it is ${sizeText(plan.widthMm, plan.heightMm)}.`);
  }
  if (project.opening && !plan.zip && !plan.spread && !plan.paper?.layout) out.push('Only the front of the card is in it.');
  if (left && isPrint(choice)) out.push(`Left out for printing: the card’s ${left} look.`);
  return out.join(' ');
}

/** What the hidden settings are set to, in one line. */
export function exportRecap(plan: ExportPlan): string {
  const o = plan.options;
  if (plan.zip) return `ZIP with 5 ${plan.choice === 'send' ? 'JPEG' : 'PNG'} pictures`;
  if (plan.kit) return `PDF, ${SHEETS[plan.kit.sheet].name} sheets, ${PHOTO_DPI} dpi, picture quality ${Math.round(o.quality * 100)}%`;
  const q =o.format === 'png' ? '' : `, ${o.format === 'pdf' ? 'picture' : 'JPEG'} quality ${Math.round(o.quality * 100)}%`;
  return `${FORMAT_NAME[o.format]}, ${plan.width} × ${plan.height} px, ${Math.round(plan.dpi)} dpi${q}`;
}
