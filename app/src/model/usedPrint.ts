/**
 * What a sheet that was something else before has printed on it (PaperParams.used): gift wrap its words, stars or stripes (drawn by build/usedSheet.ts), a
 * newspaper or a magazine its page (build/printedPage.ts). Every other paper is as it comes.
 */
import type { PaperTypeId } from './types';

export const USED_PRINTS = ['plain', 'words', 'christmas', 'stars', 'stripes', 'page'] as const;
export type UsedPrint = (typeof USED_PRINTS)[number];
export const USED_NAMES: Record<UsedPrint, string> = { words: 'Glad words', christmas: 'Christmas greeting', stars: 'Stars', stripes: 'Stripes', page: 'Columns, headlines, a picture', plain: 'Plain, no print' };
/** ... and how crumpled gift wrap is (Wrinkles): it was round something else, and was pulled off. */
export const USED_WRINKLE = 0.16;
const WRAP: readonly UsedPrint[] = USED_PRINTS.filter((p) => p !== 'page'), PAGE: readonly UsedPrint[] = ['plain', 'page'], NONE: readonly UsedPrint[] = [];
/** A page out of a newspaper or a magazine. */
export const isPage = (paper: PaperTypeId): boolean => paper === 'newspaper' || paper === 'magazine';
/** What may be printed on a piece of this paper, plain first; none: this paper is as it comes. (Lettering cut from a page could not be read.) */
export const printsOf = (paper: PaperTypeId, kind: string = 'shape'): readonly UsedPrint[] => (paper === 'wrapping' ? WRAP : isPage(paper) && kind === 'shape' ? PAGE : NONE);
/** What a new shape has by itself: of gift wrap words for any day, not for one feast (ShapeLayer.usedV); of a page what was on it (ShapeLayer.pageV). */
export const usualPrint = (paper: PaperTypeId, marks: { usedV?: 1; pageV?: 1 }): UsedPrint | undefined => (paper === 'wrapping' ? marks.usedV && 'words' : isPage(paper) ? marks.pageV && 'page' : undefined);
