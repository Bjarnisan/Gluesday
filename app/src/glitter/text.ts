/**
 * Every word the glitter tool shows a person, in one plain file (docs/GLITTER.md 1.7). No brand names, no inner words:
 * the tests scan this file and the glitter UI sources for the words the code uses inside (see __tests__/text.test.ts).
 *
 * Rules kept here: plain friendly words, short sentences, a full stop on every hint, and every undo step has one plain
 * label ("Pour glitter", "Blow", "Remove glitter").
 */

export type GlitterStep = 'glue' | 'pour' | 'blow';
export const GLITTER_STEP_IDS: readonly GlitterStep[] = ['glue', 'pour', 'blow'];

/** The one undo label of each user action (the "Undid: ..." status line repeats it). */
export const GLITTER_UNDO = {
  pour: 'Pour glitter',
  blow: 'Blow',
  remove: 'Remove glitter',
} as const;

export const GLITTER_TEXT = {
  title: 'Glitter',
  /** The accessible name of the three steps. */
  stepsLabel: 'Steps',
  steps: {
    glue: { label: 'Glue', hint: 'Paint glue where you want glitter. Drag on the card.' },
    pour: { label: 'Pour', hint: 'Drag along the glue to pour glitter. Hold still to pour more.' },
    blow: { label: 'Blow', hint: 'Blow the loose glitter off towards the top of the card.' },
  } satisfies Record<GlitterStep, { label: string; hint: string }>,
  /** Spoken after a step's name. */
  stepDone: 'done',
  stepTodo: 'not done yet',
  colour: 'Colour',
  colourHint: 'The colour of the glitter you pour next',
  size: 'Flake size',
  sizes: {
    fine: { label: 'Fine', hint: 'Tiny flakes, like sparkly dust' },
    medium: { label: 'Medium', hint: 'Small flakes you can just make out' },
    chunky: { label: 'Chunky', hint: 'Big flakes you can see one by one' },
  },
  amount: 'Amount',
  amountHint: 'How much glitter comes out. More glitter covers the glue better and leaves more to blow off.',
  stream: 'Stream width',
  streamHint: 'How wide the stream of glitter is when you pour',
  coverAll: 'Cover all glue',
  coverAllHint: 'Pour glitter over all the glue on the card',
  strength: 'Blow strength',
  strengths: {
    gentle: { label: 'Gentle', hint: 'A soft puff. More loose glitter stays behind.' },
    normal: { label: 'Normal', hint: 'A good steady blow' },
    hard: { label: 'Hard', hint: 'A big blow. It clears more of the loose glitter.' },
  },
  /** The direction pad of the Blow step (owner answer glitter-blow-direction: eight directions). */
  dir: 'Blow direction',
  dirHint: 'Which way the glitter is blown. Use the arrow keys to move round the pad.',
  /** Index = BLOW_DIRS (degrees / 45): the button's arrow, its plain name, and where the glitter goes. */
  dirs: [
    { arrow: '↑', label: 'Up', where: 'towards the top of the card' },
    { arrow: '↗', label: 'Up right', where: 'towards the top right corner' },
    { arrow: '→', label: 'Right', where: 'towards the right of the card' },
    { arrow: '↘', label: 'Down right', where: 'towards the bottom right corner' },
    { arrow: '↓', label: 'Down', where: 'towards the bottom of the card' },
    { arrow: '↙', label: 'Down left', where: 'towards the bottom left corner' },
    { arrow: '←', label: 'Left', where: 'towards the left of the card' },
    { arrow: '↖', label: 'Up left', where: 'towards the top left corner' },
  ],
  /** Daycare never blows towards you: a downward pick is blown sideways (a hint on the pad and the status line). */
  daycareSideways: 'At Daycare the blow cannot go down the card. It blew sideways.',
  daycareDirHint: 'At Daycare a blow never goes down the card. It goes sideways instead.',
  blow: 'Blow',
  blowHint: 'Blow the loose glitter off towards the top of the card (B)',
  blowAgain: 'Blow again',
  blowAgainHint: 'Blow the loose glitter once more',
  brush: 'Brush size',
  brushHint: 'Size of the glue brush',
  glueNote: 'Painted with white glue. Each new smear is its own glue layer.',

  // status line
  busyPour: 'Pouring...',
  busyBlow: 'Blowing...',
  /** Beside the pointer while holding still: the Amount the pour will have. */
  pouringMore: (amount: number): string => `More glitter: ${amount.toFixed(1)}`,
  busyWait:'Wait a moment. The glitter is still moving.',
  poured: 'Glitter poured. Press Blow (B) to blow the loose glitter off.',
  blown: 'Blown. The loose glitter went off the top of the card.',
  nothingLoose: 'Nothing loose to blow.',
  noGlue: 'There is no glue to cover. Paint some glue first.',
  noGlitter: 'There is no glitter on the card yet. Pour some first.',
  /** Glitter is on the card but its layer is hidden or locked (a blow works on layers that can change). */
  glitterAside: 'The glitter is hidden or locked. Show it or unlock it, then blow.',
  changedPour: 'The card changed, so that pour was cancelled.',
  changedBlow: 'The card changed, so that blow was cancelled.',
  removed: 'Glitter removed.',
  failed: 'Something went wrong, so the card was not changed.',
  blowStepHint: 'Press Blow (or B) to blow the glitter. Click Glue or Pour to go back.',

  // Properties of a glitter layer
  props: {
    title: 'Glitter',
    nextColour: 'Colour for the next pour',
    pourMore: 'Pour more',
    pourMoreHint: 'Pour more glitter on the card (J)',
    remove: 'Remove glitter',
    removeHint: 'Take this glitter off the card. Undo brings it back.',
    empty: 'Nothing poured yet. Paint some glue, then pour.',
    stuck: (n: string) => `${n} stuck on glue`,
    loose: (n: string) => `${n} loose on the card`,
    caught: (n: string) => `${n} caught at the edges of pieces`,
    gone: (n: string) => `${n} blown off`,
  },

  // right-click menu of a glitter layer
  menu: {
    pourMore: 'Pour more glitter',
    blow: 'Blow the glitter',
  },
} as const;

/** "about 12,000" for a flake count: grains are never counted exactly in words. */
export function approxCount(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return 'none';
  if (n < 100) return 'a few';
  const step = n < 1000 ? 10 : n < 10000 ? 100 : n < 100000 ? 1000 : 10000;
  const r = Math.round(n / step) * step;
  return `about ${r.toLocaleString('en-US')} grains`;
}

const dirText = (dirDeg: number) => GLITTER_TEXT.dirs[(((Math.round(dirDeg / 45) % 8) + 8) % 8)];
/** "Blow the loose glitter off towards the top of the card." for the top direction, the same sentence for the others. */
export const blowStepHintFor = (dirDeg: number): string => `Blow the loose glitter off ${dirText(dirDeg).where}.`;
/** The status line after a blow. The top direction keeps its original line. */
export const blownTo = (dirDeg: number): string => (dirText(dirDeg) === GLITTER_TEXT.dirs[0] ? GLITTER_TEXT.blown : `Blown. The loose glitter went off ${dirText(dirDeg).where.replace(/^towards /, '')}.`);

/** The hint under the steps: the step's own sentence, or the busy line while a pour or a blow runs. */
export function stepHint(step: GlitterStep, busy: 'pour' | 'blow' | null, dirDeg = 0): string {
  if (busy === 'pour') return GLITTER_TEXT.busyPour;
  if (busy === 'blow') return GLITTER_TEXT.busyBlow;
  if (step === 'blow') return blowStepHintFor(dirDeg);
  return GLITTER_TEXT.steps[step].hint;
}
