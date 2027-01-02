/** What a sheet that was something else before has printed on it (drawn by build/usedSheet.ts; PaperParams.used). Only gift wrap has such prints: every other paper is as it comes. */
import type { PaperTypeId } from './types';

export const USED_PRINTS = ['plain', 'words', 'christmas', 'stars', 'stripes'] as const;
export type UsedPrint = (typeof USED_PRINTS)[number];
export const USED_NAMES: Record<UsedPrint, string> = { words: 'Glad words', christmas: 'Christmas greeting', stars: 'Stars', stripes: 'Stripes', plain: 'Plain, no print' };
/** What a new shape cut from gift wrap has by itself: words for any day, not for one feast. */
export const USUAL_PRINT: UsedPrint = 'words';
/** ... and how crumpled it is (Wrinkles): it was round something else, and was pulled off. */
export const USED_WRINKLE = 0.16;
export const hasUsedPrint = (paper: PaperTypeId): boolean => paper === 'wrapping';
