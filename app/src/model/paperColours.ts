/**
 * Colours of dyed craft paper, in one place (research: docs/research/REAL_COLOURS.md). Real dyed paper is darker and
 * less saturated than a screen colour: reds sit at L* 39-47 and hue 24-36, leaning to crimson, never to brown; deeper is preferred to
 * greyer. Green, blue and purple stop near C* 45-50,
 * black paper is L* 16-20. Yellows and oranges are nearly screen-bright. These are the defaults and the suggestions
 * only: a colour a person picks, or one stored in a saved card, is never changed. The limits are checked by
 * model/__tests__/paperColours.test.ts.
 */
type PaperColour = 'red' | 'brightRed' | 'matisseRed' | 'tissueRed' | 'tissuePink' | 'brightGreen' | 'tissueGreen' | 'darkGreen' | 'lime' | 'brightBlue' | 'ultramarine' | 'scrapBlue' | 'brightYellow' | 'marigold' | 'hotPink' | 'pink' | 'violet' | 'black' | 'black1' | 'black2' | 'black3';

export const PAPER: Readonly<Record<PaperColour, string>> = {
  /** The Christmas red. */
  red: '#b42529',
  brightRed: '#c32f30',
  /** A warmer red for painted (gouache) paper. */
  matisseRed: '#ca3d32',
  tissueRed: '#c6313f',
  /** The red-pink of undyed-core tissue paper. */
  tissuePink: '#dd4961',
  brightGreen: '#1d8852',
  tissueGreen: '#277f48',
  /** Dark green card, dark enough that red and light pieces show on it. */
  darkGreen: '#0f5c36',
  lime: '#7eb857',
  brightBlue: '#396fc2',
  ultramarine: '#26428f',
  scrapBlue: '#2858a2',
  brightYellow: '#fdd027',
  marigold: '#feae1f',
  hotPink: '#e55996',
  pink: '#f671a3',
  violet: '#72509a',
  black: '#2b2a2a',
  /** Three near-blacks: black lettering cut from different sheets. */
  black1: '#2a2726',
  black2: '#302b29',
  black3: '#362f2c',
};
