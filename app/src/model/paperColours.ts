/**
 * Colours of dyed craft paper, in one place (research: docs/research/REAL_COLOURS.md). Real dyed paper is darker and
 * less saturated than a screen colour, except red: red paper is among the strongest there is (measured school paper C* 77),
 * so reds are L* 40-47, hue 24-31, C* 70-75, never brown; deeper is preferred to greyer. Green, blue and purple stop
 * near C* 45-50 and black paper is L* 16-20. Yellows and oranges are nearly screen-bright. These are the defaults and the suggestions
 * only: a colour a person picks, or one stored in a saved card, is never changed. The limits are checked by
 * model/__tests__/paperColours.test.ts.
 */
type PaperColour = 'red' | 'brightRed' | 'matisseRed' | 'tissueRed' | 'tissuePink' | 'brightGreen' | 'tissueGreen' | 'lime' | 'brightBlue' | 'ultramarine' | 'scrapBlue' | 'brightYellow' | 'marigold' | 'hotPink' | 'pink' | 'violet' | 'black' | 'black1' | 'black2' | 'black3';

export const PAPER: Readonly<Record<PaperColour, string>> = {
  /** The Christmas red. */
  red: '#bd0b2b',
  brightRed: '#cd1732',
  /** A warmer red for painted (gouache) paper. */
  matisseRed: '#d02931',
  tissueRed: '#d12641',
  /** The red-pink of undyed-core tissue paper. */
  tissuePink: '#dd4961',
  brightGreen: '#34925a',
  tissueGreen: '#277f48',
  lime: '#89c749',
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
