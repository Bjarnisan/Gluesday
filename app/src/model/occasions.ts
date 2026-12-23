/**
 * Occasion recipes and paper-cut motifs (research: docs/research/OCCASIONS.md). Data only.
 * Colours marked "measured" are median pixel values from real photos of paper stacks; photos have their own light and
 * white balance, so treat them as close, not exact. Motif outlines are in a 100 x 100 box, y down.
 */

import { PAPER } from './paperColours';

/** Paper stock colours. Measured from real photos unless the comment says "app value". */
export const STOCK = {
  red: PAPER.red, darkred: '#762222', maroon: '#4c1c28', rust: '#ac3e27',
  orange: '#d3551d', salmon: '#fb9068', amber: '#f8c243', yellow: '#fadf53',
  leaf: '#2d6a2c', mint: '#46b091', pink: '#df8f92', blush: '#f1cec8',
  lavender: '#8075ba', purple: '#614c83', violet: '#2f1e55',
  paleblue: '#abc8d3', sky: '#3784b3', blue: '#34578d', navy: '#292f56',
  white: '#f7f3ea' /* app value */, cream: '#f4efe2' /* app value */,
  kraft: '#b48958' /* app value */, brown: '#7a4b2b' /* app value */, black: PAPER.black /* app value */,
} as const;
export type Stock = keyof typeof STOCK;

/** Card colour and the letter colours that read on it (contrast checked, see the research doc). */
export interface ColourSet { card: Stock; letters: Stock[] }

export type CardLayout = 'cut-out' | 'framed' | 'words' | 'side-by-side' | 'several';

export interface Occasion {
  id: string;
  name: string;
  /** 4 to 6 decoration / card paper colours. */
  colours: Stock[];
  sets: [ColourSet, ColourSet, ColourSet];
  /** Ids in MOTIFS, or shape kinds the app already has, written 'app:<kind>'. In order of importance. */
  motifs: string[];
  cardPaper: 'cardstock' | 'kraft' | 'watercolor' | 'construction';
  /** Paper of the decorations from Weekend crafter up (children: construction). */
  piecePaper: 'cardstock' | 'construction' | 'tissue';
  /** Accent paper from Weekend crafter up; children get none. */
  accent: 'glitter' | 'foil' | null;
  /** Decorations are cut from dyed paper ('none'); the photo is printed ('inkjet' or 'photo' by its paper). */
  print: 'none';
  /** Optional mood light (scene preset id). The first version keeps the style's own even daylight. */
  moodLight: 'daylight-window' | 'kitchen-table' | 'candlelight' | 'cosy-fireside' | 'christmas-evening';
  layout: CardLayout;
  layoutIdea: string;
  en: [string, string, string];
  nb: [string, string, string];
}

const set = (card: Stock, ...letters: Stock[]): ColourSet => ({ card, letters });
const base = { cardPaper: 'cardstock', piecePaper: 'cardstock', accent: null, print: 'none', moodLight: 'daylight-window' } as const;

export const OCCASIONS: Occasion[] = [
  { ...base, id: 'christmas', name: 'Christmas', colours: ['red', 'leaf', 'amber', 'cream', 'paleblue'],
    sets: [set('leaf', 'cream', 'yellow'), set('red', 'cream', 'yellow'), set('cream', 'red', 'leaf')],
    motifs: ['app:tree', 'app:star', 'app:snowflake', 'app:ornament', 'heart', 'present'], accent: 'glitter', moodLight: 'christmas-evening',
    layout: 'words', layoutIdea: 'One tree standing low in the middle, star above it, greeting across the top.',
    en: ['Merry Christmas', 'Happy Christmas', 'Season’s greetings'], nb: ['God jul', 'God jul og godt nytt år', 'Julehilsen'] },
  { ...base, id: 'birthday', name: 'Birthday', colours: ['red', 'amber', 'sky', 'mint', 'pink'],
    sets: [set('cream', 'red', 'blue', 'leaf'), set('paleblue', 'maroon', 'navy'), set('yellow', 'darkred', 'navy')],
    motifs: ['balloon', 'cake', 'present', 'app:star', 'heart', 'sun'], accent: 'glitter',
    layout: 'words', layoutIdea: 'Greeting on top; three balloons in three colours, overlapping a little, one tilted; cake at the bottom as the other choice.',
    en: ['Happy birthday', 'Hooray for you', 'Have a lovely day'], nb: ['Gratulerer med dagen', 'Hipp hurra', 'Ha en fin dag'] },
  { ...base, id: 'new-baby', name: 'New baby', colours: ['paleblue', 'blush', 'yellow', 'mint', 'cream'],
    sets: [set('paleblue', 'navy', 'maroon'), set('blush', 'navy', 'darkred'), set('cream', 'blue', 'leaf')],
    motifs: ['crescent', 'cloud', 'app:star', 'rabbit', 'heart', 'bird'],
    layout: 'words', layoutIdea: 'Crescent top left, two clouds, a few stars, rabbit sitting on the lower cloud.',
    en: ['Hello little one', 'Welcome to the world', 'Congratulations'], nb: ['Velkommen til verden', 'Gratulerer med den lille', 'Hei, lille venn'] },
  { ...base, id: 'easter', name: 'Easter', colours: ['yellow', 'amber', 'mint', 'sky', 'white'],
    sets: [set('yellow', 'leaf', 'navy'), set('mint', 'maroon', 'navy'), set('paleblue', 'navy', 'maroon')],
    motifs: ['egg', 'rabbit', 'bird', 'flower', 'leaf', 'sun'],
    layout: 'words', layoutIdea: 'Grass strip with three eggs, bird or rabbit beside them, sun in a corner.',
    en: ['Happy Easter', 'Have a sunny Easter', 'Happy spring'], nb: ['God påske', 'Riktig god påske', 'God vår'] },
  { ...base, id: 'halloween', name: 'Halloween', colours: ['orange', 'black', 'violet', 'purple', 'amber'],
    sets: [set('violet', 'amber', 'cream'), set('orange', 'black'), set('black', 'amber', 'salmon')],
    motifs: ['pumpkin', 'bat', 'crescent', 'house', 'app:star', 'cloud'], piecePaper: 'construction', moodLight: 'candlelight',
    layout: 'words', layoutIdea: 'Big pumpkin low in the middle, two bats and a crescent above, greeting at the top.',
    en: ['Happy Halloween', 'Boo', 'Trick or treat'], nb: ['God halloween', 'Bø', 'Knask eller knep'] },
  { ...base, id: 'valentine', name: 'Valentine’s Day', colours: ['red', 'darkred', 'pink', 'blush', 'white'],
    sets: [set('blush', 'darkred', 'maroon'), set('red', 'white', 'blush'), set('cream', 'red', 'maroon')],
    motifs: ['heart', 'flower', 'bird', 'leaf', 'present'], accent: 'foil',
    layout: 'words', layoutIdea: 'One large heart with a smaller heart layered inside it; greeting under.',
    en: ['Be mine', 'With love', 'You make me happy'], nb: ['Glad i deg', 'Med kjærlighet', 'Bare du'] },
  { ...base, id: 'thank-you', name: 'Thank you', colours: ['salmon', 'leaf', 'amber', 'cream', 'maroon'],
    sets: [set('kraft', 'black', 'maroon'), set('blush', 'darkred', 'leaf'), set('leaf', 'cream', 'yellow')],
    motifs: ['flower', 'leaf', 'heart', 'bird', 'sun'], cardPaper: 'kraft',
    layout: 'words', layoutIdea: 'Three flowers on strip stems with two leaves; greeting above.',
    en: ['Thank you', 'Thanks so much', 'You are so kind'], nb: ['Tusen takk', 'Takk for hjelpen', 'Takk for sist'] },
  { ...base, id: 'get-well', name: 'Get well', colours: ['yellow', 'orange', 'mint', 'sky', 'white'],
    sets: [set('yellow', 'maroon', 'leaf'), set('paleblue', 'maroon', 'navy'), set('blush', 'darkred', 'navy')],
    motifs: ['sun', 'cloud', 'flower', 'leaf', 'bird'],
    layout: 'words', layoutIdea: 'Sun coming out from behind a cloud in one corner, one flower low.',
    en: ['Get well soon', 'Feel better soon', 'Thinking of you'], nb: ['God bedring', 'Bli fort frisk', 'Tenker på deg'] },
  { ...base, id: 'graduation', name: 'Graduation', colours: ['navy', 'amber', 'white', 'red', 'black'],
    sets: [set('navy', 'amber', 'cream'), set('cream', 'navy', 'maroon'), set('maroon', 'cream', 'amber')],
    motifs: ['mortarboard', 'app:star', 'balloon', 'sun', 'leaf'], accent: 'foil',
    layout: 'words', layoutIdea: 'Cap tilted at the top, stars round it, greeting below.',
    en: ['Well done', 'Congratulations', 'You did it'], nb: ['Gratulerer', 'Godt jobbet', 'Du klarte det'] },
  { ...base, id: 'wedding', name: 'Wedding', colours: ['cream', 'blush', 'leaf', 'amber', 'paleblue'],
    sets: [set('cream', 'leaf', 'blue'), set('blush', 'maroon', 'leaf'), set('leaf', 'cream', 'yellow')],
    motifs: ['heart', 'leaf', 'flower', 'bird', 'app:bell'], cardPaper: 'watercolor', accent: 'foil',
    layout: 'words', layoutIdea: 'Two birds facing each other (one mirrored) under one heart; leaf sprays in two corners.',
    en: ['Just married', 'Congratulations', 'To the happy couple'], nb: ['Til brudeparet', 'Gratulerer med bryllupet', 'Lykke til'] },
  { ...base, id: 'new-home', name: 'New home', colours: ['sky', 'rust', 'mint', 'amber', 'cream'],
    sets: [set('paleblue', 'navy', 'maroon'), set('cream', 'rust', 'blue'), set('navy', 'cream', 'amber')],
    motifs: ['house', 'sun', 'cloud', 'flower', 'bird', 'heart'],
    layout: 'words', layoutIdea: 'House on a ground strip, sun and cloud above, a flower by the door.',
    en: ['Happy new home', 'Home sweet home', 'Enjoy your new place'], nb: ['Gratulerer med nytt hjem', 'Hjem, kjære hjem', 'God innflytting'] },
  { ...base, id: 'eid', name: 'Eid', colours: ['leaf', 'navy', 'violet', 'amber', 'cream'],
    sets: [set('navy', 'amber', 'cream'), set('leaf', 'cream', 'yellow'), set('cream', 'leaf', 'violet')],
    motifs: ['crescent', 'lantern', 'app:star', 'flower', 'leaf'], accent: 'foil', moodLight: 'kitchen-table',
    layout: 'words', layoutIdea: 'Crescent with one star, two or three lanterns hung on thin strips from the top edge.',
    en: ['Eid Mubarak', 'Happy Eid', 'Blessed Eid to you'], nb: ['Eid mubarak', 'God eid', 'Velsignet eid'] },
  { ...base, id: 'diwali', name: 'Diwali', colours: ['orange', 'amber', 'darkred', 'purple', 'leaf'],
    sets: [set('violet', 'amber', 'cream'), set('darkred', 'yellow', 'cream'), set('cream', 'darkred', 'purple')],
    motifs: ['diya', 'flower', 'leaf', 'sun', 'app:star'], accent: 'foil', moodLight: 'candlelight',
    layout: 'words', layoutIdea: 'Row of three or five lamps low; above them a flower in rings of two or three colours; greeting on top.',
    en: ['Happy Diwali', 'A bright Diwali to you', 'Wishing you light and joy'], nb: ['God diwali', 'Happy Diwali', 'Lys og glede til deg'] },
  { ...base, id: 'hanukkah', name: 'Hanukkah', colours: ['navy', 'blue', 'paleblue', 'white', 'amber'],
    sets: [set('navy', 'white', 'amber'), set('cream', 'navy', 'blue'), set('blue', 'white', 'yellow')],
    motifs: ['hanukkiah', 'dreidel', 'present', 'app:circle', 'app:star'], accent: 'foil', moodLight: 'candlelight',
    layout: 'words', layoutIdea: 'One wide hanukkiah low in the middle, greeting above, two dreidels or coins beside.',
    en: ['Happy Hanukkah', 'Happy Chanukah', 'A bright Hanukkah to you'], nb: ['God hanukka', 'Glad hanukka', 'Lys og glede til hanukka'] },
  { ...base, id: 'lunar-new-year', name: 'Lunar New Year', colours: ['red', 'darkred', 'amber', 'yellow', 'pink'],
    sets: [set('red', 'amber', 'yellow'), set('darkred', 'amber', 'cream'), set('red', 'cream', 'yellow')],
    motifs: ['lantern', 'flower', 'cloud', 'leaf', 'sun'], accent: 'foil',
    layout: 'words', layoutIdea: 'Two lanterns hanging from the top, blossoms (five petals) on a brown branch, greeting in the middle.',
    en: ['Happy Lunar New Year', 'Happy New Year', 'Good fortune to you'], nb: ['Godt nytt år', 'Godt månenyttår', 'Lykke og hell i det nye året'] },
  { ...base, id: 'summer', name: 'Summer greeting', colours: ['sky', 'yellow', 'orange', 'mint', 'white'],
    sets: [set('paleblue', 'navy', 'maroon'), set('yellow', 'navy', 'darkred'), set('blue', 'white', 'yellow')],
    motifs: ['boat', 'sun', 'cloud', 'bird', 'flower', 'house'],
    layout: 'words', layoutIdea: 'Sea as a wavy blue strip with a boat on it, sun top corner, greeting in the sky.',
    en: ['Hello summer', 'Greetings from here', 'Have a lovely summer'], nb: ['God sommer', 'Sommerhilsen', 'Ha en fin sommer'] },
];

export interface Motif {
  /** M L C Q Z, 100 x 100 box. One closed path; a second sub-path is a hole (star-hole). */
  d: string;
  /** Smallest size (mm, the 100-unit box) at which every neck and opening is at least 2 mm. */
  minSizeMm: number;
}

export const MOTIFS: Record<string, Motif> = {
  balloon: { minSizeMm: 20, d: 'M50 3 C72 3 87 19 87 40 C87 59 72 75 57 80 L63 94 L37 94 L43 80 C28 75 13 59 13 40 C13 19 28 3 50 3 Z' },
  cake: { minSizeMm: 20, d: 'M9 95 L9 53 Q9 46 17 46 L41 46 L41 29 L44 29 C36 22 41 13 50 3 C59 13 64 22 56 29 L59 29 L59 46 L83 46 Q91 46 91 53 L91 95 Z' },
  heart: { minSizeMm: 20, d: 'M50 91 C30 77 6 59 6 34 C6 19 17 10 29 10 C39 10 46 16 50 25 C54 16 61 10 71 10 C83 10 94 19 94 34 C94 59 70 77 50 91 Z' },
  flower: { minSizeMm: 20, d: 'M63.5 31.4 C76 -5 24 -5 36.5 31.4 C6 8 -10 57 28.1 57.1 C-3 79 39 110 50 73 C61 110 103 79 71.9 57.1 C110 57 94 8 63.5 31.4 Z' },
  leaf: { minSizeMm: 20, d: 'M62 3 C80 22 86 46 74 64 C67 74 57 78 48 77 C45 83 41 90 34 97 L25 91 C32 85 36 79 37 73 C22 64 18 48 28 33 C36 20 50 14 62 3 Z' },
  egg: { minSizeMm: 20, d: 'M50 4 C70 4 85 36 85 60 C85 82 70 96 50 96 C30 96 15 82 15 60 C15 36 30 4 50 4 Z' },
  rabbit: { minSizeMm: 20, d: 'M29 52 C22 38 21 5 33 5 C44 5 46 30 43 43 C47 41 53 41 57 43 C54 30 56 5 67 5 C79 5 78 38 71 52 C79 58 83 66 81 74 C77 89 65 96 50 96 C35 96 23 89 19 74 C17 66 21 58 29 52 Z' },
  pumpkin: { minSizeMm: 20, d: 'M43 25 L41 8 L56 5 L58 25 C66 19 78 21 85 30 C93 38 96 48 96 58 C96 71 90 82 82 87 C75 92 66 91 60 88 C54 95 46 95 40 88 C34 91 25 92 18 87 C10 82 4 71 4 58 C4 48 7 38 15 30 C22 21 34 19 43 25 Z' },
  bat: { minSizeMm: 30, d: 'M50 32 L61 20 L62 37 C65 39 68 39 70 37 C76 27 86 21 98 19 C94 33 93 52 96 70 C88 62 79 62 74 69 C70 62 63 62 60 69 C57 77 53 82 50 86 C47 82 43 77 40 69 C37 62 30 62 26 69 C21 62 12 62 4 70 C7 52 6 33 2 19 C14 21 24 27 30 37 C32 39 35 39 38 37 L39 20 Z' },
  sun: { minSizeMm: 25, d: 'M42.8 18.8 L48.7 1 L51.3 1 L57.2 18.8 L60.4 19.7 L64 21.2 L67 22.9 L83.7 14.5 L85.5 16.3 L77.1 33 L78.8 36 L80.3 39.6 L81.2 42.8 L99 48.7 L99 51.3 L81.2 57.2 L80.3 60.4 L78.8 64 L77.1 67 L85.5 83.7 L83.7 85.5 L67 77.1 L64 78.8 L60.4 80.3 L57.2 81.2 L51.3 99 L48.7 99 L42.8 81.2 L39.6 80.3 L36 78.8 L33 77.1 L16.3 85.5 L14.5 83.7 L22.9 67 L21.2 64 L19.7 60.4 L18.8 57.2 L1 51.3 L1 48.7 L18.8 42.8 L19.7 39.6 L21.2 36 L22.9 33 L14.5 16.3 L16.3 14.5 L33 22.9 L36 21.2 L39.6 19.7 Z' },
  cloud: { minSizeMm: 20, d: 'M20 80 C8 80 2 72 2 63 C2 53 12 46 23 50 C20 32 40 20 52 34 C62 22 82 30 77 49 C89 44 98 53 98 64 C98 74 90 80 80 80 Z' },
  house: { minSizeMm: 20, d: 'M50 5 L66 18.9 L66 8 L81 8 L81 32 L97 46 L85 46 L85 95 L61 95 L61 65 L39 65 L39 95 L15 95 L15 46 L3 46 Z' },
  bird: { minSizeMm: 25, d: 'M97 39 L80 33 C76 21 63 17 54 23 C47 28 47 37 43 43 C32 43 19 37 3 28 C7 45 13 57 23 66 C32 76 46 82 60 81 C76 79 87 66 82 46 Z' },
  boat: { minSizeMm: 25, d: 'M3 66 L40 66 L40 5 L53 5 L91 56 L53 56 L53 66 L97 66 L81 93 L19 93 Z' },
  'star-hole': { minSizeMm: 25, d: 'M50 4 L62.3 37 L97.6 38.5 L70 60.5 L79.4 94.5 L50 75 L20.6 94.5 L30 60.5 L2.4 38.5 L37.7 37 Z M50 42 C56 42 61 47 61 53 C61 59 56 64 50 64 C44 64 39 59 39 53 C39 47 44 42 50 42 Z' },
  crescent: { minSizeMm: 20, d: 'M63 4 C34 5 11 26 11 52 C11 78 33 97 58 97 C73 97 86 91 94 80 C65 85 40 71 40 46 C40 27 48 13 63 4 Z' },
  lantern: { minSizeMm: 25, d: 'M50 2 L56 13 C68 17 78 24 82 35 L72 35 L81 66 L69 83 L77 98 L23 98 L31 83 L19 66 L28 35 L18 35 C22 24 32 17 44 13 Z' },
  present: { minSizeMm: 25, d: 'M16 95 L16 54 L8 54 L8 36 L40 36 C18 34 5 4 28 4 C40 5 46 17 50 30 C54 17 60 5 72 4 C95 4 82 34 60 36 L92 36 L92 54 L84 54 L84 95 Z' },
  diya: { minSizeMm: 25, d: 'M50 4 C61 18 66 31 56 42 L56 52 L92 52 C95 52 97 54 96 57 C90 74 76 85 62 87 L68 97 L32 97 L38 87 C24 85 10 74 4 57 C3 54 5 52 8 52 L44 52 L44 42 C34 31 39 18 50 4 Z' },
  mortarboard: { minSizeMm: 25, d: 'M50 14 L97 35 L89 39 L89 66 L95 84 L71 84 L77 66 L77 44 L65 49 L65 72 C55 81 35 81 25 72 L25 47 L3 35 Z' },
  dreidel: { minSizeMm: 20, d: 'M43 3 L57 3 L57 21 L79 21 L79 64 L50 97 L21 64 L21 21 L43 21 Z' },
  // nine lights: eight level with each other, the helper (shamash) taller in the middle. A large piece only.
  hanukkiah: { minSizeMm: 60, d: 'M3 36 L6 28 L9 36 L9 60 L13 60 L13 36 L16 28 L19 36 L19 60 L23 60 L23 36 L26 28 L29 36 L29 60 L33 60 L33 36 L36 28 L39 36 L39 60 L46 60 L46 24 L50 14 L54 24 L54 60 L61 60 L61 36 L64 28 L67 36 L67 60 L71 60 L71 36 L74 28 L77 36 L77 60 L81 60 L81 36 L84 28 L87 36 L87 60 L91 60 L91 36 L94 28 L97 36 L97 70 L55 70 L55 82 L70 82 L70 90 L30 90 L30 82 L45 82 L45 70 L3 70 Z' },
};
