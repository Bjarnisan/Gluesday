/** The one maker of a card: every hand-made slip on it leans the way this person's hand does (model/skillTasks.ts makerTraits). */
import { hashSeed } from '../util/random';
import { makerTraits, type MakerTraits } from './skillTasks';
import type { Project } from './types';

export const makerOf = (project: Pick<Project, 'styleId' | 'canvas'>): MakerTraits => makerTraits(hashSeed(project.styleId, project.canvas.widthPx));
