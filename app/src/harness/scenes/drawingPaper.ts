/** EXPERIMENT (drawing becomes paper): harness hooks only; the code is in src/drawing. */
import type { SceneFn } from '../main';
import { drawingScene, filmScene } from '../../drawing/scenes';

export const scenes: Record<string, SceneFn> = { drawingPaper: drawingScene, drawingFilm: filmScene };
