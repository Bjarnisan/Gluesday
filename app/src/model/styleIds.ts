/**
 * Style ids, the default style and each style's maker skill. No imports: every model file may read it without an
 * import cycle (captureStyles, styles, defaultsSkill, factory, project/zip, the demo card, the New card dialog).
 */

export type StyleId =
  | 'cutglue'
  | 'diorama'
  | 'cartoon'
  | 'kindergarten'
  | 'zine'
  | 'scrapbook'
  | 'victorian'
  | 'rustic'
  | 'matisse'
  | 'silhouette'
  | 'tissue';

/** Every style id, in the order of the style list (Cut & Glue first: the New card dialog preselects it). */
export const STYLE_IDS: readonly StyleId[] = [
  'cutglue', 'diorama', 'cartoon', 'kindergarten', 'zine', 'scrapbook', 'victorian', 'rustic', 'matisse', 'silhouette', 'tissue',
];

/**
 * The style the app picks for the user: createProject, the demo card, the New card dialog, and the fallback for an
 * unknown style id (getStyle, legacyStyleFinish, styleCapture, project/zip.ts). The basic Gluesday activity:
 * pictures printed on plain paper, cut out with scissors and glued flat onto a card.
 */
export const DEFAULT_STYLE_ID: StyleId = 'cutglue';

/**
 * Each style's maker skill on the ladder (model/skill.ts: Daycare 0, Kindergarten .25, Weekend crafter .5, Master
 * paper artist .75, God-like 1). ONE table: model/styles.ts look.cut.skill, defaultsSkill (model/defaultsSkill.ts)
 * and, later, the maker mixer's STYLE_MAKER masters read it. Do not restate these numbers elsewhere.
 * The values keep each style's cut look of the research-indexed era (ladderToResearch(value) = the old number),
 * except kindergarten, which is the named Kindergarten level on purpose (made by an age-5 child).
 */
export const STYLE_SKILL: Readonly<Record<StyleId, number>> = {
  cutglue: 0.5,
  kindergarten: 0.25,
  zine: 0.4,
  rustic: 0.425,
  cartoon: 0.475,
  tissue: 0.475,
  scrapbook: 0.55,
  diorama: 0.63,
  matisse: 0.65,
  silhouette: 0.72,
  victorian: 0.75,
};

/** True for a known style id. */
export function isStyleId(id: string): id is StyleId {
  return (STYLE_IDS as readonly string[]).includes(id);
}
