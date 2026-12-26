/**
 * Handling & wear: per-piece uniforms for the slight imperfections drawn by PIECE_FS
 * (shaders/imperfections.ts). Pure and deterministic (hashes of piece / layer ids). OWNER: renderer agent.
 *
 * The amount is `project.finish.handling` (0..1). The Renderer reads `handling ?? 0`: projects saved
 * before the setting existed render pristine, exactly as before; new projects get the factory default.
 */
import type { LayerKind, PaperParams, PaperType, PrintModeId } from '../model/types';
import { getPaperImperf } from '../model/papers';
import { beyondHumanScale, ladderToResearch } from '../model/skill';
import { taskSkill } from '../model/skillTasks';
import type { Program } from './glkit';
import { clamp, hash01 } from './util';

/** The factory default of Finish.handling (model/factory.ts DEFAULT_FINISH); not a render fallback. */
export const DEFAULT_HANDLING = 0.35;

type V4 = [number, number, number, number];
export interface ImperfUniforms {
  handling: number;
  imp: V4;
  imp2: V4;
  imp3: V4;
  bow: V4;
  bend: V4;
  wear: V4;
  dyeMul: [number, number, number];
}
export const IMPERF_OFF: ImperfUniforms = {
  handling: 0,
  imp: [0, 0, 0, 0],
  imp2: [0, 0, 0, 0],
  imp3: [0.2, 0, 0.5, 0],
  bow: [0, 0, 0, 0],
  bend: [1, 0, 0, 0],
  wear: [1, 0, 2, 0],
  dyeMul: [1, 1, 1],
};

export interface ImperfInput {
  handling: number; // project.finish.handling ?? 0
  paper: PaperType;
  paperParams: PaperParams; // look.paper: type + tint key the dye lot, evenness how much sheets and spots differ
  skill: number; // look.cut.skill: a LADDER value (model/skill.ts), converted to the research index below
  maker?: number; // the ladder value of whose hands touched it, when that is not `skill` (the card: its edge is always cut well)
  glueAmount: number; // look.glue.amount; 0 for none / foam pads / tape corners (held at points)
  print: Exclude<PrintModeId, 'auto'>; // resolved print mode
  kind: LayerKind | 'card';
  sheetKey: string; // pieces cut from one sheet share a dye lot: the layer id (card: project id)
  pieceKey: string; // `${piece.seed}:${piece.key}`
  sizeMm: [number, number]; // outline bbox in mm (piece texture minus the pad)
  scan: boolean; // flatbed: the lid presses the work flat
  light?: number; // how much of a piece's bend shows in the light (Evenness, sheetDraw.ts bendLight), default all
}

/** How often a hand of this ladder value leaves a print, against Daycare (1): the sticky fingers of the `tidy.hands` task. */
export function printRate(ladder: number): number {
  const rate = (s: number) => taskSkill(s, 'tidy.hands').faults.fingerprint.rate;
  return rate(ladder) / rate(0);
}

const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function imperfections(i: ImperfInput): ImperfUniforms {
  const h = clamp(i.handling, 0, 1);
  if (!(h > 0.001)) return IMPERF_OFF;
  const P = getPaperImperf(i.paper.id);
  // research index (0 Daycare hand .. 1 expert): the amounts and the trace threshold below are calibrated on it. Pencil
  // traces (k < .5) therefore show below ladder .375 (between Kindergarten and Weekend crafter) and never at the
  // Cut & Glue default (Weekend crafter .5 = research .75)
  const k = ladderToResearch(i.skill);
  const kid = 1 - k;
  // hand-made marks (pencil traces, handling bends) x beyondHumanScale: exactly 1 up to Master paper
  // artist (output unchanged), 0 at God-like (a hand that makes no mistakes leaves no marks). Dust, scratches, dents,
  // bow and dye lot are the paper's and the room's, not the hand's, so they stay.
  const human = beyondHumanScale(i.skill);
  const card = i.kind === 'card';
  const dyed = i.print === 'none' || i.print === 'silhouette' || i.print === 'posterize';
  const r = (s: string) => hash01(i.pieceKey, 'imp', s);

  // amounts 0..1. Dust grows faster than linearly with handling: a handled card (0.35) has only a few
  // specks (~1 per 1000 mm^2 on the card, critic paper-G), a well-loved one (1) collects many
  const dust = Math.pow(h, 1.8) * P.dust * 0.8;
  const scratch = h * P.scratch;
  const finger = h * P.finger * (card ? 0.5 : 1) * printRate(i.maker ?? i.skill);
  const dent = Math.min(1, 2.5 * h * P.dent);
  // rubbed patches come with real wear: none to see on a handled card (0.35: under 1 % luminance on a
  // dark dyed card; they read as brown foxing spots under warm light, critic L11), nor on a kindergarten
  // card (0.8: real sugar paper is one even colour there, not grey patches), clear on a well-loved card (1)
  const scuff = dyed ? h ** 6 * P.scuff * (0.5 + 0.5 * kid) : 0;
  const edgeWear = dyed ? 0 : 0.6 * h * P.edge;
  // cheap paper drinks ink unevenly and its sheets do not match (model/materials.ts evenness; 1 = as designed)
  const uneven = 1 - clamp(i.paperParams.evenness ?? 1, 0, 1);
  const inkMottle = dyed || i.print === 'photo' ? 0 : 0.12 * h * (1 + 3 * uneven);

  // traced template line: kids, plain-paper shapes and letters (a marker only for the youngest)
  let trace = 0,
    traceW = 0.18,
    marker = 0;
  // (a piece from drawV 5 has the line in its print, where the template was: cut/templateLine.ts)
  if (human > 0 && !card && dyed && !i.paperParams.template && (i.kind === 'shape' || i.kind === 'text') && k < 0.5 && r('tr') < (1 - k / 0.5) * 0.7 * Math.min(1, 1.5 * h)) {
    trace = 1;
    marker = k < 0.2 && h > 0.6 && r('mk') < 0.2 ? 1 : 0;
    traceW = marker ? 0.3 + 0.15 * r('tw') : 0.15 + 0.08 * r('tw');
  }
  const wander = 2.5 + 2 * kid;
  const bias = 0.45 + 0.1 * r('tb');

  // whole-piece bow: sagitta over the long side L; edge slope 4s/L clamped to 0.035
  const L = Math.max(i.sizeMm[0], i.sizeMm[1], 5);
  const l = L / 2;
  const held = 1.2 - 0.5 * clamp(i.glueAmount, 0, 1);
  const shown = card ? 1 : clamp(i.light ?? 1, 0, 1);
  // (a glued piece keeps a bend that goes with its size: a letter next to none, a big tree a little. Being lightly handled hardly helps it)
  const big = smooth(8, 30, L);
  const sag = card ? h * P.bow * 0.6 : (0.3 + 0.7 * big) * Math.sqrt(h) * P.bow * (1.2 + 1.2 * smooth(30, 80, L)) * clamp(L / 60, 0.3, 2) * held;
  let kap = Math.min((2 * sag) / (l * l), (card ? 0.035 : 0.004 + 0.031 * big) / l) * (i.scan ? 0.3 : 1) * shown;
  if (r('bs') < 0.2) kap = -kap; // 20 % domed instead of edges-up
  const ba = r('ba') * Math.PI,
    c = Math.cos(ba),
    s = Math.sin(ba);
  const k2 = r('bk') * 0.6 - 0.2; // second curvature: -0.2..0.4 of the first
  const bow: V4 = [kap * (c * c + k2 * s * s), kap * (1 - k2) * c * s, kap * (s * s + k2 * c * c), 0];

  // soft handling bend (thin paper, kids, pieces > 25 mm)
  let bend: V4 = [1, 0, 0, 0];
  let bendW = 2;
  if (!card && !i.scan && L > 25 && r('bp') < h * (0.15 + 0.6 * kid) * (1 - 0.7 * i.paper.stiffness) * human) {
    const a = r('bn') * Math.PI * 2;
    bend = [Math.cos(a), Math.sin(a), (r('bd') - 0.5) * 0.6 * l, (0.012 + 0.018 * r('bm')) * (r('bv') < 0.5 ? 1 : -1)];
    bendW = 1.5 + 2.5 * r('bw');
  } else if (!card && !i.scan && human > 0) {
    // it went down from one side to the other, so one half lies a little differently from the other: a wide, very shallow turn
    const a = r('bn') * Math.PI * 2;
    bend = [Math.cos(a), Math.sin(a), (r('bd') - 0.5) * 0.7 * l, smooth(14, 55, L) * (0.05 + 0.04 * r('bm')) * human * Math.min(1, h / 0.25) * (r('bv') < 0.5 ? 1 : -1)];
    bendW = 4 + 4 * r('bw');
  }
  bend[3] *= shown;

  // dye lot: one per sheet (layer + paper + tint), plus +-0.5 % across the sheet; the card is the reference
  let dyeMul: [number, number, number] = [1, 1, 1];
  if (!card) {
    const lot = Math.min(1, h / 0.35);
    const sig = (dyed ? 0.02 : 0.01) * lot * (1 + uneven);
    const q = (t: string) => {
      const f = (x: string) => hash01(i.sheetKey, i.paperParams.type, String(i.paperParams.tint ?? ''), 'lot', t, x);
      return (f('a') + f('b') + f('c') - 1.5) * 2; // ~N(0, 1), |q| <= 3
    };
    const lum = 1 + sig * q('L') + 0.005 * lot * (2 * r('pl') - 1);
    const tilt = 0.5 * sig * q('C');
    dyeMul = [lum * (1 + tilt), lum, lum * (1 - tilt)];
  }
  const wa = r('wr') * Math.PI * 2;
  return {
    handling: h,
    imp: [dust, scratch, finger, dent],
    imp2: [scuff, edgeWear, inkMottle, trace],
    imp3: [traceW, wander, bias, marker],
    bow,
    bend,
    wear: [Math.cos(wa), Math.sin(wa), bendW, Math.floor(r('fs') * 997)],
    dyeMul,
  };
}

/** Dominant micro-scratch direction of the wear bake (shaders/imperfections.ts WEAR_BAKE_FS), rad. */
export const WEAR_SWIPE_RAD = 0.35;

/**
 * How brightly the micro-scratches catch the key light (0.225..0.775): a groove scatters the lamp
 * sideways into the camera when it runs across the light direction, and most scratches follow one
 * swipe. Uniform for a draw, so computed here instead of per pixel. rotV: the piece's texel -> canvas
 * rotation (u_pieceRotV, column-major mat2), lightDir: the key light direction (u_L).
 */
export function scratchGlint(u: ImperfUniforms, rotV: ArrayLike<number>, lightDir: ArrayLike<number>): number {
  // swipe in piece texel axes: the wear texture is sampled with R(+a) * pmm, so its swipe is R(-a) * S
  const c = u.wear[0], s = u.wear[1];
  const sx = Math.cos(WEAR_SWIPE_RAD), sy = Math.sin(WEAR_SWIPE_RAD);
  const tx = c * sx + s * sy, ty = -s * sx + c * sy;
  const wx = rotV[0] * tx + rotV[2] * ty, wy = rotV[1] * tx + rotV[3] * ty;
  const lx = lightDir[0] + 1e-5, ly = lightDir[1] + 1e-5;
  const ll = Math.hypot(lx, ly) || 1;
  const sl = (wx * lx + wy * ly) / ll;
  return 0.225 + 0.55 * (1 - sl * sl);
}

/** glint: scratchGlint for this draw (ignored with handling 0). */
export function setImperfections(p: Program, u: ImperfUniforms, glint = 0): void {
  p.f('u_handling', u.handling)
    .f('u_imp', ...u.imp)
    .f('u_imp2', ...u.imp2)
    .f('u_imp3', ...u.imp3)
    .f('u_bow', u.bow[0], u.bow[1], u.bow[2], glint)
    .f('u_bend', ...u.bend)
    .f('u_wear', ...u.wear)
    .f('u_dyeMul', ...u.dyeMul);
}
