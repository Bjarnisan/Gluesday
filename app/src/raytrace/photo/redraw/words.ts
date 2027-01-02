/** What the picture generator is told about the scene: the light and the table that were chosen, and what is written on the card. */
import { groupIndex } from '../../../model/groups';
import type { LightKind, Project, SurfaceKind } from '../../../model/types';

const LIGHT: Record<LightKind, string> = {
  window: 'soft daylight from a window',
  softbox: 'soft, even light',
  sun: 'direct sunlight with crisp shadows',
  lamp: 'the warm light of a lamp in the evening, the rest of the room dim',
  candle: 'warm, dim candlelight in a dark room',
  fairy: 'the warm glow of small string lights in a dim room',
  fire: 'warm, flickering firelight in a dark room',
};

const FLASH = 'the small flash of a phone beside the lens: bright near the camera and darker further away, with narrow, sharp shadows';

const TABLE: Record<SurfaceKind, string> = {
  none: 'a table',
  wood: 'a wooden table',
  'cutting-mat': 'a green cutting mat',
  linen: 'a linen tablecloth',
  'kraft-desk': 'a desk covered in brown kraft paper',
  felt: 'a sheet of felt',
  'dark-wood': 'a dark wooden table',
  'grey-paper': 'a sheet of grey paper',
};

/** As much of the writing as the generator is told. */
const WRITING = 300;

/** `cardOnly`: the picture has no table round the card. `flash`: taken with the flash of a phone. */
export function wordsFor(p: Project, cardOnly = false, flash = false): string {
  const index = groupIndex(p);
  const writing = p.layers.flatMap((l) => (l.kind === 'text' && index.visible(l) && l.text.trim() ? [`"${l.text.replace(/["\s]+/g, ' ').trim()}"`] : [])).join(', ');
  const where = cardOnly ? 'The picture shows the card and nothing else' : `The card ${p.opening ? 'is' : 'lies'} on ${TABLE[p.background.surface] ?? TABLE.none}`;
  const said = `${where}, lit by ${flash ? FLASH : LIGHT[p.lighting.rig?.key.kind ?? 'window']}. Keep the colour of that light.`;
  return writing ? `${said} The writing on the card says exactly ${writing.length > WRITING ? `${writing.slice(0, WRITING)}…` : writing}.` : said;
}
