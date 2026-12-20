/**
 * Prompt building blocks for the local AI generator: quick-pick ideas and style modifiers.
 * Phrased for Stable-Diffusion-family models (comma separated tags). OWNER: AI frontend agent.
 */

import { MORE_IDEAS, type IdeaTheme } from './ideaList';

export interface QuickPick {
  id: string;
  label: string;
  emoji: string;
  /** Subject phrase inserted into the prompt. */
  subject: string;
  /** Where the idea belongs (the Generate window picks its dozen by season and card style: ./ideas.ts). */
  themes: IdeaTheme[];
  /** Card styles (model/styles.ts ids) the idea leans to; absent = no leaning. */
  styles?: string[];
}

/** The 33 Christmas ideas as they were written; themes and style leanings are added below. */
const CHRISTMAS_BASE: Omit<QuickPick, 'themes' | 'styles'>[] = [
  { id: 'ornament', label: 'Ornament', emoji: '🔴', subject: 'a shiny red glass christmas bauble ornament with a gold cap and ribbon loop' },
  { id: 'santa-hat', label: 'Santa hat', emoji: '🎅', subject: 'a red velvet santa hat with white fluffy fur trim and pompom' },
  { id: 'santa', label: 'Santa Claus', emoji: '🎅', subject: 'jolly santa claus with a white beard, red suit and a sack of presents, full body' },
  { id: 'reindeer', label: 'Reindeer', emoji: '🦌', subject: 'a cute reindeer with big antlers and a red nose, full body, standing' },
  { id: 'gingerbread', label: 'Gingerbread man', emoji: '🍪', subject: 'a gingerbread man cookie with white icing details and candy buttons' },
  { id: 'gingerbread-house', label: 'Gingerbread house', emoji: '🏠', subject: 'a gingerbread house decorated with icing snow, gumdrops and candy canes' },
  { id: 'snowman', label: 'Snowman', emoji: '⛄', subject: 'a happy snowman with a carrot nose, top hat, scarf and stick arms' },
  { id: 'gift', label: 'Wrapped gift', emoji: '🎁', subject: 'a wrapped christmas present box with a big satin bow and patterned paper' },
  { id: 'holly', label: 'Holly', emoji: '🌿', subject: 'a sprig of holly with glossy green leaves and red berries' },
  { id: 'candy-cane', label: 'Candy cane', emoji: '🍬', subject: 'a red and white striped candy cane' },
  { id: 'star', label: 'Star', emoji: '⭐', subject: 'a golden christmas tree topper star, glittering' },
  { id: 'wreath', label: 'Wreath', emoji: '💚', subject: 'a christmas wreath of fir branches with pine cones, berries and a red bow' },
  { id: 'stocking', label: 'Stocking', emoji: '🧦', subject: 'a red knitted christmas stocking with white cuff, filled with toys' },
  { id: 'sleigh', label: 'Sleigh', emoji: '🛷', subject: "santa's red wooden sleigh with gold trim, loaded with presents" },
  { id: 'tree', label: 'Christmas tree', emoji: '🎄', subject: 'a decorated christmas tree with baubles, lights and a star on top' },
  { id: 'snowflake', label: 'Snowflake', emoji: '❄️', subject: 'an intricate six-pointed snowflake crystal' },
  { id: 'candle', label: 'Candle', emoji: '🕯️', subject: 'a lit red christmas candle with a warm flame and a sprig of holly' },
  { id: 'bells', label: 'Bells', emoji: '🔔', subject: 'two golden jingle bells tied with a red ribbon bow' },
  { id: 'mittens', label: 'Mittens', emoji: '🧤', subject: 'a pair of knitted wool mittens with a nordic snowflake pattern' },
  { id: 'nutcracker', label: 'Nutcracker', emoji: '💂', subject: 'a wooden nutcracker soldier toy in a red uniform, full body' },
  { id: 'polar-bear', label: 'Polar bear', emoji: '🐻‍❄️', subject: 'a cuddly polar bear wearing a red scarf, full body' },
  { id: 'penguin', label: 'Penguin', emoji: '🐧', subject: 'a cute penguin wearing a knitted bobble hat, full body' },
  { id: 'angel', label: 'Angel', emoji: '👼', subject: 'a christmas angel with golden wings and a halo, full figure' },
  { id: 'robin', label: 'Robin', emoji: '🐦', subject: 'a plump european robin bird with a red breast, perched' },
  { id: 'mistletoe', label: 'Mistletoe', emoji: '🌱', subject: 'a bunch of mistletoe with white berries tied with a red ribbon' },
  { id: 'poinsettia', label: 'Poinsettia', emoji: '🌺', subject: 'a red poinsettia flower with green leaves' },
  { id: 'elf', label: 'Elf', emoji: '🧝', subject: "a cheerful christmas elf in green with a pointy hat and curly shoes, full body" },
  { id: 'cocoa', label: 'Hot cocoa', emoji: '☕', subject: 'a mug of hot cocoa with whipped cream and marshmallows' },
  { id: 'pinecone', label: 'Pine cone', emoji: '🌰', subject: 'a pine cone dusted with snow' },
  { id: 'teddy', label: 'Teddy bear', emoji: '🧸', subject: 'a vintage teddy bear with a red bow tie' },
  { id: 'train', label: 'Toy train', emoji: '🚂', subject: 'a wooden toy steam train painted red and green' },
  { id: 'rocking-horse', label: 'Rocking horse', emoji: '🐴', subject: 'a painted wooden rocking horse toy' },
  { id: 'fox', label: 'Fox', emoji: '🦊', subject: 'a red fox sitting in the snow, full body' },
  { id: 'village', label: 'Snowy village', emoji: '🏘️', subject: 'a cosy snowy village with lit windows and a church at night' },
];

/** Which card styles each Christmas idea leans to (ids of model/styles.ts). */
const CHRISTMAS_STYLES: Record<string, string[]> = {
  victorian: ['angel', 'robin', 'holly', 'bells', 'poinsettia', 'wreath', 'candle', 'mistletoe', 'village', 'stocking'],
  kindergarten: ['gingerbread', 'snowman', 'penguin', 'teddy', 'polar-bear', 'santa-hat', 'candy-cane', 'gift'],
  rustic: ['pinecone', 'fox', 'mittens', 'cocoa', 'reindeer', 'holly'],
  silhouette: ['tree', 'reindeer', 'snowflake', 'sleigh', 'village', 'star', 'angel'],
  diorama: ['village', 'gingerbread-house', 'tree', 'sleigh', 'snowman', 'train'],
  scrapbook: ['teddy', 'train', 'rocking-horse', 'nutcracker', 'stocking', 'bells'],
  zine: ['nutcracker', 'santa', 'star'],
  cartoon: ['santa', 'reindeer', 'snowman', 'elf', 'gingerbread'],
  matisse: ['star', 'holly', 'poinsettia', 'bells'],
  tissue: ['poinsettia', 'snowflake', 'wreath', 'gift'],
};

/** Christmas ideas that also suit the rest of the winter. */
const ALSO_WINTER = new Set(['snowflake', 'polar-bear', 'penguin', 'fox', 'mittens', 'cocoa', 'snowman', 'pinecone', 'village', 'robin']);

const CHRISTMAS_PICKS: QuickPick[] = CHRISTMAS_BASE.map((p) => ({
  ...p,
  themes: ALSO_WINTER.has(p.id) ? ['christmas', 'winter'] : ['christmas'],
  styles: Object.entries(CHRISTMAS_STYLES).filter(([, ids]) => ids.includes(p.id)).map(([style]) => style),
}));

/** Every idea there is (Christmas first, as ever); the Generate window shows a dozen of them (ideasFor in ./ideas.ts). */
export const QUICK_PICKS: QuickPick[] = [...CHRISTMAS_PICKS, ...MORE_IDEAS];
export interface StyleMod {
  id: string;
  label: string;
  phrase: string;
  /**
   * Phrase used instead when the picture is made to be cut out. Words like "christmas card",
   * "die-cut paper scrap" or "on textured paper" make the generator paint a whole card: a round
   * vignette or backing disc behind the subject, which then gets cut out with it
   * (prompt lab, backend/tests/prompt_lab.py).
   */
  cutoutPhrase?: string;
  /** Extra negative terms for this style. */
  negative?: string;
}

export const STYLE_MODS: StyleMod[] = [
  { id: 'none', label: 'No style', phrase: '' },
  {
    id: 'vintage',
    label: 'Vintage illustration',
    phrase: 'vintage 1950s greeting card illustration, gouache painting, muted warm colours, slightly faded print',
  },
  {
    id: 'victorian',
    label: 'Victorian scrap',
    // (tried "victorian chromolithograph illustration" for cut-outs: more round backdrops, not fewer)
    phrase: 'victorian chromolithograph scrap, embossed die-cut paper scrap, 1890s, rich reds and gold, glossy print',
  },
  { id: 'photo', label: 'Photo', phrase: 'studio product photograph, soft window light, sharp focus, high detail, realistic' , negative: 'illustration, drawing, painting, cartoon' },
  {
    id: 'watercolour',
    label: 'Watercolour',
    phrase: 'watercolour painting on textured paper, loose wet brushstrokes, soft bleeding edges',
    cutoutPhrase: 'watercolour illustration, loose wet brushstrokes, soft bleeding edges',
  },
  { id: 'cartoon', label: 'Cartoon', phrase: 'flat cartoon illustration, bold black outlines, simple shapes, bright flat colours' },
  { id: 'crayon', label: 'Crayon drawing', phrase: "child's wax crayon drawing, naive and wobbly, scribbled colouring, on white paper" },
  { id: 'linocut', label: 'Linocut', phrase: 'linocut print, bold carved lines, two colour ink, rough block print texture' },
  { id: 'retro50s', label: 'Retro 50s', phrase: 'retro 1950s mid-century modern illustration, atomic age, limited palette, screen print' },
  { id: 'papercraft', label: 'Paper craft', phrase: 'layered paper craft, cut paper shapes, construction paper' },
  { id: 'felt', label: 'Felt & wool', phrase: 'handmade felt and wool ornament, visible stitching, soft fibres' },
  { id: 'gold-foil', label: 'Gold foil', phrase: 'gold foil and deep red card, elegant, metallic shine' },
];

export const BASE_NEGATIVE = 'text, letters, words, watermark, signature, logo, frame, border, blurry, lowres, jpeg artifacts, deformed, disfigured, extra limbs';
export const CUTOUT_PHRASE = 'single object, isolated on a plain white background, centered, the whole object in frame, nothing cut off';
export const CUTOUT_NEGATIVE = 'busy background, scenery, cropped, cut off, multiple objects, cast shadow';

export interface BuiltPrompt {
  /** The whole prompt (what older helpers use; the helper's cut-out template is added to it). */
  prompt: string;
  negative: string;
  /**
   * The parts, so a newer helper can put its "isolated on white" phrase right after the subject
   * (inside the first 77-token CLIP window that SDXL also pools) instead of after the style.
   */
  subject: string;
  style: string;
  extra: string;
}

/**
 * @param backendAddsCutoutTemplate the backend adds its own "isolated on plain white" template when
 * `cutout: true` (the contract says it should); then we don't repeat it.
 */
export function buildPrompt(subject: string, styleId: string, cutout: boolean, extraNegative = '', backendAddsCutoutTemplate = true): BuiltPrompt {
  const style = STYLE_MODS.find((s) => s.id === styleId) ?? STYLE_MODS[0];
  const phrase = cutout && style.cutoutPhrase ? style.cutoutPhrase : style.phrase;
  const subj = subject.trim();
  // Gluesday is not Christmas-only: the prompt is what the user asked for, nothing seasonal added
  const parts = [subj, phrase, cutout && !backendAddsCutoutTemplate ? CUTOUT_PHRASE : ''].filter(Boolean);
  const neg = [BASE_NEGATIVE, cutout ? CUTOUT_NEGATIVE : '', style.negative ?? '', extraNegative.trim()].filter(Boolean);
  return { prompt: parts.join(', '), negative: neg.join(', '), subject: subj, style: phrase, extra: '' };
}

export type Aspect = 'square' | 'tall' | 'wide';

/** SDXL / FLUX-friendly ~1 MP sizes (both local generators are trained around 1024²). */
export function sizeFor(aspect: Aspect, _quality: 'fast' | 'quality'): { width: number; height: number } {
  switch (aspect) {
    case 'tall':
      return { width: 832, height: 1216 };
    case 'wide':
      return { width: 1216, height: 832 };
    default:
      return { width: 1024, height: 1024 };
  }
}

/** Short asset name for a generated picture. */
export function nameFor(subject: string, pick?: QuickPick | null): string {
  if (pick) return `${pick.label} (AI)`;
  const words = subject.replace(/[^\p{L}\p{N}\s'-]/gu, ' ').trim().split(/\s+/).filter((w) => !/^(a|an|the|of|with|and)$/i.test(w));
  const s = words.slice(0, 4).join(' ');
  return (s ? s[0].toUpperCase() + s.slice(1) : 'AI picture') + ' (AI)';
}
