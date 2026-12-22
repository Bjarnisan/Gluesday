/**
 * The 9 procedural rooms around the card (render data, not the model: names, descriptions and
 * hasFairy live in model/sceneData.ts ENVIRONMENTS). OWNER: ENVIRONMENT. Baked by render/environment.ts.
 *
 * Authoring conventions (design appendix E section 4):
 *  - az: degrees relative to the main light (0 = the key's side). Rooms are authored with the key at
 *    AUTHOR_KEY_AZ (120); the room yaw (rig.envRotationDeg, null = follow the key) turns the whole room.
 *  - el: elevation, degrees; sizes are FULL widths in degrees (disc r = radius).
 *  - Radiance: a colour temperature (k) or an sRGB tint, times a luminance L in env units
 *    (lit white paper on the table = 1). Room surfaces 0.03-0.75, lamp shades 2.5-7, windows 6-18,
 *    bulbs and flames 25-45 over tiny solid angles.
 *  - The rooms are seen from a camera straight above the card: flat glossy paper only reflects within
 *    ~20 deg of straight up (ceiling, an overhead light 12-16 deg off vertical = an edge streak, the
 *    photographer). Windows, lamps, the tree and flames show in tilted facets: foil crinkles, glitter.
 *  - `link`: the element stands for a rig light. The first rig light (main light first) whose kind is
 *    in the list takes it: the element is drawn at that light's direction, its radiance scaled by the
 *    light's emission relative to `linkEmit` and tinted by its colour relative to `linkK`. Linked
 *    elements are never in the ambient SH (the rig light already lights the card). An element no rig
 *    light takes is left out (no lamp of that kind = no such emitter). Every other rig light is
 *    painted as a disc (a rect for window / fire kinds).
 *  - `dots` (fairy lights) follow the first 'fairy' rig light's azimuth when the rig has one.
 */
import type { EnvironmentId, LightKind } from '../model/types';

/** Radiance in env units (lit white paper = 1): colour temperature or sRGB tint, times luminance. */
export interface Rad {
  k?: number;
  tint?: string;
  L: number;
}

interface ElBase {
  /** Degrees relative to the main light (rooms are authored with the key at AUTHOR_KEY_AZ). */
  az: number;
  el: number;
  /** Rig light kinds this element can stand for (see the file header). */
  link?: LightKind[];
}
export type EnvElement =
  | (ElBase & { kind: 'rect'; w: number; h: number; top: Rad; bottom: Rad; round?: number; bars?: [cols: number, rows: number, widthDeg: number] })
  | (ElBase & { kind: 'disc'; r: number; aspect?: number; core: Rad; halo?: number; haloR?: number })
  | (ElBase & { kind: 'band'; width: number; core: Rad; halo?: number; haloW?: number });

/** Fairy-light string: a tree (triangle with a dark fir backing) or a garland (a thin band). */
export interface EnvDots {
  shape: 'tree' | 'garland';
  az: number;
  el: number;
  /** Full width / height, degrees. */
  w: number;
  h: number;
  /** Bulb grid cell, degrees (one bulb per cell at most). */
  cell: number;
  /** Bulb radius, degrees. */
  bulb: number;
  /** Bulb luminance, env units (x rig.fairyLights). */
  L: number;
  /** Fraction of cells with a bulb (x rig.fairyLights, max 1). */
  density: number;
  backing?: Rad;
  /** Soft glow of the branches around each bulb. */
  glow?: number;
  seed: number;
}

export interface EnvironmentDef {
  id: Exclude<EnvironmentId, 'plain'>;
  room: { ceiling: Rad; wallHi: Rad; wallLo: Rad; bounce: number; clutter: number };
  elements: EnvElement[];
  dots?: EnvDots;
  /** Photographer silhouette strength in reflections (photo finish + rig.photographer). */
  photographer: number;
  /** Spill of each rig lamp onto the walls around it (x its emission; default 0.45; flagged studio less). */
  lampGlow?: number;
  /** Luminance of the linked light's RigGpu.emit at the room's own preset: the linked element's authored radiance is for this. */
  linkEmit: number;
  /** Colour temperature the linked element was authored for (its colour follows the light's colour relative to this). */
  linkK: number;
}

/** The room yaw is measured from here: rooms are authored with the main light at this azimuth (= sceneData AUTHOR_KEY_AZ). */
export const ENV_AUTHOR_KEY_AZ = 120;

const ROOMS: Record<Exclude<EnvironmentId, 'plain' | 'warm-evening'>, EnvironmentDef> = {
  studio: {
    id: 'studio',
    // dark grey studio (black ceiling and flags: crinkled foil facets go near black, measured P5 <= .15);
    // key softbox; white fill card opposite; overhead strip box (the glossy edge streak)
    room: { ceiling: { k: 5600, L: 0.035 }, wallHi: { k: 5600, L: 0.06 }, wallLo: { k: 5600, L: 0.05 }, bounce: 0.15, clutter: 0 },
    elements: [
      { kind: 'rect', link: ['softbox', 'lamp', 'sun', 'window'], az: 0, el: 50, w: 44, h: 32, round: 0.12, top: { k: 5600, L: 6 }, bottom: { k: 5600, L: 5 } },
      { kind: 'rect', az: 180, el: 35, w: 34, h: 46, top: { k: 5600, L: 1.1 }, bottom: { k: 5600, L: 0.9 } },
      // overhead strip box, across the view near one edge (not over the zenith: a streak, not a wash)
      { kind: 'rect', az: 30, el: 78, w: 34, h: 8, round: 0.1, top: { k: 5600, L: 2.4 }, bottom: { k: 5600, L: 2.4 } },
    ],
    photographer: 0.5,
    lampGlow: 0.15,
    linkEmit: 0.72,
    linkK: 5000,
  },
  'daylight-window': {
    id: 'daylight-window',
    // white room, wood furniture; the window (2x3 panes, sky above, brighter low); unlit pendant shade
    room: { ceiling: { k: 6200, L: 0.75 }, wallHi: { k: 5800, L: 0.55 }, wallLo: { tint: '#a8825c', L: 0.22 }, bounce: 0.3, clutter: 0.45 },
    elements: [
      { kind: 'rect', link: ['window', 'sun', 'softbox'], az: 0, el: 30, w: 56, h: 46, bars: [2, 3, 1.4], top: { k: 7500, L: 12 }, bottom: { k: 6000, L: 8 } },
      { kind: 'disc', az: 150, el: 74, r: 6, aspect: 0.7, core: { k: 6000, L: 0.7 } },
    ],
    photographer: 1,
    linkEmit: 0.89,
    linkK: 6000,
  },
  'christmas-evening': {
    id: 'christmas-evening',
    // warm room; table-lamp shade = the key; standard lamp; pendant (the glossy edge streak); a dusk
    // window (~12 % of the ambient: cool key shadows); the fireplace low; the tree with its lights
    room: { ceiling: { k: 2700, L: 0.18 }, wallHi: { k: 2800, L: 0.28 }, wallLo: { k: 2600, L: 0.16 }, bounce: 0.4, clutter: 0.6 },
    elements: [
      { kind: 'disc', link: ['lamp', 'softbox'], az: 0, el: 50, r: 9, aspect: 0.8, core: { k: 2700, L: 7 }, halo: 0.12, haloR: 18 },
      { kind: 'disc', az: -110, el: 30, r: 6, aspect: 1.3, core: { k: 2500, L: 4.5 }, halo: 0.1, haloR: 15 },
      { kind: 'disc', az: 35, el: 76, r: 6, aspect: 0.6, core: { k: 2700, L: 3 }, halo: 0.15, haloR: 12 },
      { kind: 'rect', az: 180, el: 24, w: 40, h: 40, bars: [2, 2, 1.6], top: { k: 11000, L: 0.95 }, bottom: { k: 8500, L: 0.67 } },
      { kind: 'disc', az: -160, el: 7, r: 12, aspect: 0.45, core: { k: 1900, L: 4 }, halo: 0.12, haloR: 20 },
    ],
    dots: { shape: 'tree', az: 120, el: 20, w: 28, h: 32, cell: 1.8, bulb: 0.25, L: 45, density: 0.6, backing: { tint: '#1f3b27', L: 0.05 }, glow: 0.0025, seed: 11 },
    photographer: 1,
    linkEmit: 0.87,
    linkK: 2800,
  },
  fireside: {
    id: 'fireside',
    // dim warm room; the fire opening = the key (bright low, glowing up); side lamp; near-black night
    // window; a mantel garland of warm bulbs
    room: { ceiling: { k: 2100, L: 0.06 }, wallHi: { k: 2100, L: 0.13 }, wallLo: { k: 2000, L: 0.09 }, bounce: 0.55, clutter: 0.5 },
    elements: [
      { kind: 'rect', link: ['fire', 'candle', 'lamp'], az: 0, el: 18, w: 30, h: 14, round: 0.35, top: { k: 1700, L: 3 }, bottom: { k: 1900, L: 9 } },
      { kind: 'disc', az: 140, el: 40, r: 6, aspect: 1.2, core: { k: 2400, L: 2.5 }, halo: 0.2, haloR: 15 },
      { kind: 'rect', az: 180, el: 25, w: 34, h: 36, bars: [2, 2, 1.6], top: { k: 9000, L: 0.01 }, bottom: { k: 9000, L: 0.006 } }, // night: a near-black pane (critic light-L7)
    ],
    dots: { shape: 'garland', az: 0, el: 30, w: 44, h: 3, cell: 1.6, bulb: 0.22, L: 35, density: 0.8, glow: 0, seed: 5 },
    photographer: 0.8,
    linkEmit: 1.27,
    linkK: 1900,
  },
  'kitchen-morning': {
    id: 'kitchen-morning',
    // white tiles and wood; the window (3x2 panes, low sun: warm and bright at the bottom); a small
    // second window; a flush ceiling light (off)
    room: { ceiling: { k: 6200, L: 0.6 }, wallHi: { k: 5800, L: 0.55 }, wallLo: { tint: '#c9a27a', L: 0.28 }, bounce: 0.3, clutter: 0.5 },
    elements: [
      { kind: 'rect', link: ['window', 'sun'], az: 0, el: 30, w: 60, h: 40, bars: [3, 2, 1.0], top: { k: 9000, L: 10 }, bottom: { k: 5200, L: 14 } },
      { kind: 'rect', az: 100, el: 30, w: 20, h: 26, bars: [1, 2, 1.0], top: { k: 8000, L: 6 }, bottom: { k: 7000, L: 5 } },
      { kind: 'disc', az: 200, el: 78, r: 8, core: { k: 6000, L: 0.9 } },
    ],
    photographer: 1,
    linkEmit: 0.22,
    linkK: 6500,
  },
  'snowy-daylight': {
    id: 'snowy-daylight',
    // bright cool room; a big window (3x3 panes, cool sky above, bright snow below); a second window
    room: { ceiling: { k: 7500, L: 0.75 }, wallHi: { k: 7000, L: 0.55 }, wallLo: { k: 6200, L: 0.32 }, bounce: 0.3, clutter: 0.35 },
    elements: [
      { kind: 'rect', link: ['window', 'sun', 'softbox'], az: 0, el: 28, w: 70, h: 46, bars: [3, 3, 1.2], top: { k: 9500, L: 10 }, bottom: { k: 7000, L: 18 } },
      { kind: 'rect', az: -90, el: 25, w: 30, h: 36, bars: [2, 2, 1.2], top: { k: 9000, L: 8 }, bottom: { k: 7000, L: 12 } },
    ],
    photographer: 1,
    linkEmit: 0.88,
    linkK: 7500,
  },
  candles: {
    id: 'candles',
    // near-black room; the nearest flame = the key; three more flames; a black window; a warm garland
    room: { ceiling: { k: 1900, L: 0.025 }, wallHi: { k: 1900, L: 0.05 }, wallLo: { k: 1850, L: 0.045 }, bounce: 0.6, clutter: 0.3 },
    elements: [
      { kind: 'disc', link: ['candle', 'fire', 'lamp'], az: 0, el: 25, r: 0.9, aspect: 2.2, core: { k: 1850, L: 40 }, halo: 0.06, haloR: 10 },
      { kind: 'disc', az: 14, el: 20, r: 0.7, aspect: 2.2, core: { k: 1850, L: 35 }, halo: 0.05, haloR: 8 },
      { kind: 'disc', az: -12, el: 22, r: 0.7, aspect: 2.2, core: { k: 1850, L: 35 }, halo: 0.05, haloR: 8 },
      { kind: 'disc', az: 160, el: 14, r: 0.5, aspect: 2.2, core: { k: 1850, L: 30 }, halo: 0.04, haloR: 6 },
      { kind: 'rect', az: 90, el: 25, w: 34, h: 40, bars: [2, 2, 1.6], top: { k: 9000, L: 0.007 }, bottom: { k: 9000, L: 0.005 } }, // black night pane (critic light-L7)
    ],
    dots: { shape: 'garland', az: -100, el: 35, w: 50, h: 6, cell: 1.6, bulb: 0.2, L: 25, density: 0.7, glow: 0, seed: 23 },
    photographer: 0.4,
    linkEmit: 1.11,
    linkK: 1900,
  },
  scanner: {
    id: 'scanner',
    // a flatbed: dark carriage, the lamp tube (a band along canvas x through the lamp direction), a
    // reflector band on the other side; no room, no photographer
    room: { ceiling: { k: 6500, L: 0.03 }, wallHi: { k: 6500, L: 0.04 }, wallLo: { k: 6500, L: 0.07 }, bounce: 0, clutter: 0 },
    elements: [
      { kind: 'band', link: ['lamp', 'softbox', 'window', 'sun', 'candle', 'fire'], az: 0, el: 58, width: 5, core: { k: 6000, L: 8 }, halo: 0.1, haloW: 10 },
      { kind: 'band', az: 180, el: 58, width: 6, core: { k: 6000, L: 1.2 }, halo: 0.05, haloW: 10 },
    ],
    photographer: 0,
    linkEmit: 0.68,
    linkK: 6600,
  },
};

// the living room of "christmas-evening" without its tree: walls, lamps and window are the same, so the light on the card is too
const { dots: _tree, ...livingRoom } = ROOMS['christmas-evening'];

export const ENVIRONMENT_DEFS: Record<Exclude<EnvironmentId, 'plain'>, EnvironmentDef> = {
  ...ROOMS,
  'warm-evening': { ...livingRoom, id: 'warm-evening' },
};

/** The room definition of an environment id, or null for 'plain' / unknown ids (no bake). */
export function environmentDef(id: string): EnvironmentDef | null {
  return (ENVIRONMENT_DEFS as Record<string, EnvironmentDef>)[id] ?? null;
}
