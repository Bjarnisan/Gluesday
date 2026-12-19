/**
 * The Edge fibres strip card (docs/EDGE_FIBRES.md section 11.2, tests/fibres): a straight-edged piece for every tool on printer
 * paper, every paper that matters under torn and scissors, the five skill levels of scissors, a rotated, a mirrored, a shrunk and a
 * stretched piece. Plain colours, no print, no wrinkle, no aging, the Edge shadow off: the only thing that varies across an edge is
 * the hair field. Pure (model/factory only), so the harness scene (scenes/fibres.ts) and the gate scripts (a page evaluate in the
 * app, which needs window.__engine for the zoom machinery) build the SAME card. Layout in millimetres (card 224 x 128, 300 dpi):
 * 7 columns x 4 rows, 32 mm between centres, so the longest hair (2.7 mm) never reaches the next piece.
 */
import { createProject, createShapeLayer } from '../model/factory';
import { captureFinish, captureFor } from '../model/capture';
import { isScenePresetId, presetLighting } from '../model/scene';
import type { CutToolId, Layer, PaperTypeId, Project } from '../model/types';

export const FIBRES_DPI = 300;
export const fibresMm = (v: number) => Math.round((v * FIBRES_DPI) / 25.4);

export interface FibrePiece {
  /** Stable key (also the layer name). */
  key: string;
  tool: CutToolId;
  paper: PaperTypeId;
  /** The maker's skill, the ladder 0..1 (0 Daycare, 0.25 Kindergarten, 0.5 Weekend crafter, 0.75 Master, 1 God-like). */
  skill: number;
  /** Centre and size on the card, mm. */
  cx: number;
  cy: number;
  w: number;
  h: number;
  /** Layer rotation (degrees clockwise), mirror, uniform scale and stretch (Transform.aspect). */
  rotDeg?: number;
  flipX?: boolean;
  scale?: number;
  aspect?: number;
}

export const FIBRES_CARD_MM = { w: 224, h: 128 } as const;
const COL = (c: number) => 16 + 32 * c;
const ROW = (r: number) => 16 + 32 * r;
const P = (key: string, tool: CutToolId, paper: PaperTypeId, skill: number, c: number, r: number, extra: Partial<FibrePiece> = {}): FibrePiece =>
  ({ key, tool, paper, skill, cx: COL(c), cy: ROW(r), w: 16, h: 26, ...extra });

export const FIBRE_PIECES: readonly FibrePiece[] = [
  P('torn-printer', 'torn', 'printer', 0.75, 0, 0),
  P('torn-newspaper', 'torn', 'newspaper', 0.75, 1, 0),
  P('torn-watercolor', 'torn', 'watercolor', 0.75, 2, 0),
  P('torn-kraft', 'torn', 'kraft', 0.75, 3, 0),
  P('torn-cardstock', 'torn', 'cardstock', 0.75, 4, 0),
  P('torn-construction', 'torn', 'construction', 0.75, 5, 0),
  P('torn-glossy-photo', 'torn', 'glossy-photo', 0.75, 6, 0),
  P('scissors-printer', 'scissors', 'printer', 0.75, 0, 1),
  P('scissors-cardstock', 'scissors', 'cardstock', 0.75, 1, 1),
  P('scissors-glossy-photo', 'scissors', 'glossy-photo', 0.75, 2, 1),
  P('scissors-construction', 'scissors', 'construction', 0.75, 3, 1),
  P('scissors-newspaper', 'scissors', 'newspaper', 0.75, 4, 1),
  P('scissors-kraft', 'scissors', 'kraft', 0.75, 5, 1),
  P('scissors-printer-daycare', 'scissors', 'printer', 0, 6, 1),
  P('scissors-printer-kindergarten', 'scissors', 'printer', 0.25, 0, 2),
  P('scissors-printer-weekend', 'scissors', 'printer', 0.5, 1, 2),
  P('scissors-printer-godlike', 'scissors', 'printer', 1, 2, 2),
  P('knife-printer', 'knife', 'printer', 0.75, 3, 2),
  P('pinking-printer', 'pinking', 'printer', 0.75, 4, 2),
  P('deckle-printer', 'deckle', 'printer', 0.75, 5, 2),
  P('burned-printer', 'burned', 'printer', 0.75, 6, 2),
  P('laser-printer', 'laser', 'printer', 0.75, 0, 3),
  P('folded-printer', 'folded', 'printer', 0.75, 1, 3),
  P('scissors-printer-r45', 'scissors', 'printer', 0.75, 2, 3, { rotDeg: 45 }),
  P('torn-printer-r45', 'torn', 'printer', 0.75, 3, 3, { rotDeg: 45 }),
  P('scissors-printer-r37-mirror', 'scissors', 'printer', 0.75, 4, 3, { rotDeg: 37, flipX: true }),
  P('torn-printer-s087', 'torn', 'printer', 0.75, 5, 3, { scale: 0.87 }),
  P('torn-printer-aspect2', 'torn', 'printer', 0.75, 6, 3, { aspect: 2, w: 8 }),
];

export interface FibresStripOptions {
  /** Style whose defaults the card starts from (default cutglue: the owner's default look). */
  style?: string;
  /** Scene preset id for lights, room and mood (default: the style's own scene). */
  preset?: string;
  /** Finish.edgeFibres override (the harness parameter efib); undefined keeps the style's value. */
  efib?: number;
  /** Finish.edgeOcclusion (the Edge shadow); default 0 so the ring does not enter the hair measurements. */
  eao?: number;
  /** Card colour: default a dark grey (hairs read brightest on a dark ground, as in the REAL photographs). */
  bg?: string;
  /** The card's paper (default cardstock). */
  cardPaper?: PaperTypeId;
  /** Paper look: quiet keeps the render still around the edges (texture 0, no handling marks). Default true. */
  quiet?: boolean;
  /** Only these piece keys (default all). */
  only?: readonly string[];
  /** Fixed ids and seeds (a stable project for the gates). */
  fixedIds?: boolean;
}

/** Piece key -> layer id, for the scripts (fixed ids). */
export const fibreLayerId = (key: string) => `fibres_${key}`;

export function buildFibresStrip(o: FibresStripOptions = {}): Project {
  const p = createProject({ styleId: o.style ?? 'cutglue' });
  p.name = 'Edge fibres strip';
  p.id = 'fibres_strip';
  p.canvas = { widthPx: fibresMm(FIBRES_CARD_MM.w), heightPx: fibresMm(FIBRES_CARD_MM.h), dpi: FIBRES_DPI, presetId: 'custom' };
  p.background = { ...p.background, color: o.bg ?? '#2a2a2a', paper: { ...p.background.paper, type: o.cardPaper ?? 'cardstock', tint: null } };
  if (o.preset) {
    if (isScenePresetId(o.preset)) p.lighting = presetLighting(o.preset);
    else console.warn(`fibres: unknown preset "${o.preset}" ignored`);
  }
  const quiet = o.quiet !== false;
  p.finish = captureFinish(captureFor('clean', { clean: { vignette: 0, grain: 0 } }), false, {
    paperTexture: quiet ? 0 : (p.finish.paperTexture ?? 1),
    handling: quiet ? 0 : (p.finish.handling ?? 0),
    edgeOcclusion: typeof o.eao === 'number' && Number.isFinite(o.eao) ? o.eao : 0,
    edgeFibres: typeof o.efib === 'number' && Number.isFinite(o.efib) ? o.efib : p.finish.edgeFibres,
  });
  if (quiet && p.lighting.rig) p.lighting = { ...p.lighting, rig: { ...p.lighting.rig, unevenness: 0 } };
  const layers: Layer[] = [];
  let seed = 0;
  for (const piece of FIBRE_PIECES) {
    if (o.only && !o.only.includes(piece.key)) continue;
    const l = createShapeLayer(p, 'rect', '#f2f2f2');
    l.name = piece.key;
    l.width = fibresMm(piece.w);
    l.height = fibresMm(piece.h);
    l.transform = {
      ...l.transform,
      x: fibresMm(piece.cx),
      y: fibresMm(piece.cy),
      rotation: ((piece.rotDeg ?? 0) * Math.PI) / 180,
      scale: piece.scale ?? 1,
      flipX: piece.flipX ?? false,
      ...(piece.aspect ? { aspect: piece.aspect } : {}),
    };
    l.look = {
      cut: { ...l.look.cut, tool: piece.tool, skill: piece.skill, marginMm: 0, roughness: 0 },
      paper: { ...l.look.paper, type: piece.paper, printMode: 'auto', wrinkle: 0, aging: 0 },
      glue: { ...l.look.glue, type: 'glue-stick', amount: 0.6, mess: 0, lift: 0 },
    };
    if (o.fixedIds !== false) {
      l.id = fibreLayerId(piece.key);
      l.seed = seed++;
    }
    layers.push(l);
  }
  p.layers = layers;
  return p;
}
