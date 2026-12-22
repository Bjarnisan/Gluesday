/**
 * The occasions of the quick card (docs/MINIMAL_VERSION.md). Colours, motifs and greetings come from model/occasions.ts;
 * this file adds the five occasions that file does not have and says which tiles there are, what the big shape
 * is, and which layout a level starts with. DATA ONLY.
 */
import { OCCASIONS, type ColourSet, type Occasion, type Stock } from '../model/occasions';
import type { LevelId } from '../model/compositionRecipes';

const set = (card: Stock, ...letters: Stock[]): ColourSet => ({ card, letters });
const base = { cardPaper: 'cardstock', piecePaper: 'cardstock', accent: null, print: 'none', moodLight: 'daylight-window', layout: 'words', layoutIdea: '' } as const;

const EXTRA: Occasion[] = [
  { ...base, id: 'invitation', name: 'Invitation', colours: ['amber', 'salmon', 'cream', 'sky', 'red'], accent: 'glitter',
    sets: [set('navy', 'cream', 'amber'), set('cream', 'navy', 'darkred'), set('purple', 'cream')],
    motifs: ['balloon', 'app:star', 'app:circle', 'cake'],
    en: ['You are invited', 'Come to our party', 'Save the date'], nb: ['Du er invitert', 'Velkommen til fest', 'Hold av datoen'] },
  { ...base, id: 'congratulations', name: 'Congratulations', colours: ['amber', 'salmon', 'cream', 'mint', 'red'], accent: 'foil',
    sets: [set('maroon', 'amber', 'cream'), set('cream', 'red', 'leaf', 'blue'), set('navy', 'amber', 'cream')],
    motifs: ['rosette', 'app:star', 'balloon', 'app:circle'],
    en: ['Congratulations', 'Well done', 'Hooray for you'], nb: ['Gratulerer', 'Godt jobbet', 'Hipp hurra'] },
  // also used when someone has died: no sparkle, no balloons, no stars, at any level
  { ...base, id: 'thinking-of-you', name: 'Thinking of you', colours: ['lavender', 'leaf', 'paleblue', 'cream', 'blush'], cardPaper: 'watercolor',
    sets: [set('cream', 'blue'), set('paleblue', 'navy'), set('blue', 'cream')],
    motifs: ['flower', 'leaf', 'bird'],
    en: ['Thinking of you', 'With warm thoughts', 'Here for you'], nb: ['Tenker på deg', 'Varme tanker', 'Her for deg'] },
  { ...base, id: 'just-because', name: 'Just because', colours: ['blue', 'red', 'yellow', 'mint', 'pink'],
    sets: [set('cream', 'blue', 'red'), set('blush', 'navy', 'darkred'), set('blue', 'cream', 'yellow')],
    motifs: ['heart', 'sun', 'leaf', 'bird', 'flower'],
    en: ['Hello you', 'Just because', 'Have a lovely day'], nb: ['Hei du', 'Bare fordi', 'Ha en fin dag'] },
  // red, white and blue, with birch leaves; never a red card: the flag must show
  { ...base, id: 'may-17', name: '17 May', colours: ['navy', 'white', 'red', 'paleblue', 'leaf'],
    sets: [set('white', 'red', 'navy'), set('paleblue', 'navy', 'darkred'), set('navy', 'white')],
    motifs: ['ribbon-rosette', 'flag', 'leaf'],
    en: ['Happy 17 May', 'Happy Constitution Day', 'Hurrah for Norway'], nb: ['Gratulerer med dagen', 'Hurra for 17. mai', 'God 17. mai'] },
];

export interface QuickTheme {
  occasion: Occasion;
  /** The big shape of a card without a photo; 'Another one' goes through them. */
  heroes: string[];
  /** The small shapes, in order. */
  small: string[];
  /** Colour of the strip of ground under a standing thing. */
  ground: Stock;
  /** Which of the three colour sets the first card has. */
  set?: 0 | 1 | 2;
  /** The layout each level starts with (ids of RECIPES). */
  first: Record<LevelId, string>;
}

const first = (daycare: string, kindergarten: string, weekend: string, master: string, god: string): Record<LevelId, string> => ({ daycare, kindergarten, weekend, master, god });

const occasion = (id: string): Occasion => {
  const o = [...EXTRA, ...OCCASIONS].find((x) => x.id === id);
  if (!o) throw new Error(`no occasion ${id}`);
  return o;
};

/** The tiles, in their fixed order (the one that fits the date is moved first by tilesFor). */
export const QUICK_THEMES: readonly QuickTheme[] = [
  { occasion: occasion('christmas'), heroes: ['app:tree', 'app:ornament', 'present'], small: ['app:star', 'app:snowflake', 'app:snowflake', 'heart', 'app:star'], ground: 'white', set: 2,
    first: first('hero-over-words', 'row-of-three', 'words-over-hero', 'corner-cluster', 'thirds') },
  { occasion: occasion('birthday'), heroes: ['cake', 'balloon', 'present'], small: ['balloon', 'balloon', 'app:star', 'balloon', 'app:star'], ground: 'leaf',
    first: first('hero-over-words', 'words-over-hero', 'words-over-hero', 'thirds', 'framed') },
  { occasion: occasion('thank-you'), heroes: ['flower', 'heart', 'bird'], small: ['leaf', 'flower', 'leaf', 'flower', 'heart'], ground: 'leaf', set: 1,
    first: first('row-of-three', 'triangle-scatter', 'hero-over-words', 'side-strip', 'wreath') },
  { occasion: occasion('invitation'), heroes: ['balloon', 'cake'], small: ['app:star', 'app:circle', 'app:circle', 'app:star', 'app:circle'], ground: 'salmon',
    first: first('words-over-hero', 'triangle-scatter', 'row-of-three', 'corner-cluster', 'wreath') },
  { occasion: occasion('new-baby'), heroes: ['rabbit', 'crescent', 'bird'], small: ['app:star', 'cloud', 'heart', 'app:star', 'cloud'], ground: 'mint',
    first: first('hero-over-words', 'words-over-hero', 'hero-over-words', 'framed', 'corner-cluster') },
  { occasion: occasion('wedding'), heroes: ['heart', 'bird', 'app:bell'], small: ['leaf', 'flower', 'leaf', 'heart', 'leaf'], ground: 'leaf',
    first: first('hero-over-words', 'row-of-three', 'framed', 'thirds', 'wreath') },
  { occasion: occasion('get-well'), heroes: ['sun', 'flower'], small: ['cloud', 'flower', 'flower', 'leaf', 'cloud'], ground: 'mint', set: 1,
    first: first('triangle-scatter', 'words-over-hero', 'triangle-scatter', 'framed', 'thirds') },
  { occasion: occasion('congratulations'), heroes: ['rosette', 'app:star', 'balloon'], small: ['app:star', 'app:circle', 'app:star', 'app:circle', 'app:star'], ground: 'mint',
    first: first('hero-over-words', 'row-of-three', 'hero-over-words', 'corner-cluster', 'framed') },
  { occasion: occasion('thinking-of-you'), heroes: ['flower', 'bird'], small: ['leaf', 'leaf', 'flower', 'leaf'], ground: 'leaf',
    first: first('hero-over-words', 'triangle-scatter', 'framed', 'thirds', 'side-strip') },
  { occasion: occasion('just-because'), heroes: ['heart', 'sun', 'bird'], small: ['leaf', 'flower', 'sun', 'leaf', 'app:circle'], ground: 'mint',
    first: first('row-of-three', 'triangle-scatter', 'side-strip', 'triangle-scatter', 'corner-cluster') },
  { occasion: occasion('may-17'), heroes: ['ribbon-rosette', 'flag'], small: ['flag', 'leaf', 'flag', 'leaf', 'flag'], ground: 'leaf',
    first: first('hero-over-words', 'words-over-hero', 'hero-over-words', 'thirds', 'wreath') },
];

export type GreetingLang = 'en' | 'nb';

export const themeById = (id: string): QuickTheme => QUICK_THEMES.find((t) => t.occasion.id === id) ?? QUICK_THEMES[1];
export const greetingOf = (id: string, lang: GreetingLang): string => themeById(id).occasion[lang][0];

/** Used when the first greeting would be too small on a card (one long word in one line). */
export const SHORT_GREETING: Partial<Record<string, Record<GreetingLang, string>>> = { congratulations: { en: 'Congrats', nb: 'Godt jobbet' } };

/** At Daycare a long greeting cannot even be guessed on this card (the letters stay as clumsy as they are). */
export const DAYCARE_GREETING: Partial<Record<string, Record<GreetingLang, string>>> = { 'new-baby': { en: 'Hello baby', nb: 'Hei baby' } };

/** The tiles with the one that fits the date first: Christmas from 15 November to 24 December, 17 May from 15 April, else Birthday. */
export function tilesFor(date: Date): { themes: QuickTheme[]; soon: string | null } {
  const md = (date.getMonth() + 1) * 100 + date.getDate();
  const soon = md >= 1115 && md <= 1224 ? 'christmas' : md >= 415 && md <= 517 ? 'may-17' : null;
  const lead = soon ?? 'birthday';
  return { themes: [themeById(lead), ...QUICK_THEMES.filter((t) => t.occasion.id !== lead)], soon };
}
