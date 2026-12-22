/** EXPERIMENT (drawing becomes paper): what the harness can show. `?scene=drawingPaper&d=cat&skill=0.9`. */
import { engine } from '../engine/Engine';
import { saveProjectZip } from './save';
import { photograph } from './sampleDrawings';
import { vectorize, type Drawing } from './vectorize';
import { toProject } from './toProject';

/** Read a photo at a long side of 1200 px. */
export function read(photo: HTMLCanvasElement): { drawing: Drawing; small: HTMLCanvasElement } {
  const k = 1200 / Math.max(photo.width, photo.height);
  const small = document.createElement('canvas');
  small.width = Math.round(photo.width * k);
  small.height = Math.round(photo.height * k);
  const g = small.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(photo, 0, 0, small.width, small.height);
  return { drawing: vectorize(g.getImageData(0, 0, small.width, small.height).data, small.width, small.height), small };
}

declare global {
  interface Window {
    __drawing?: Record<string, unknown>;
  }
}

export async function drawingScene(params: URLSearchParams) {
  const name = params.get('d') ?? 'house';
  const skill = parseFloat(params.get('skill') ?? '0.75');
  const photo = photograph(name);
  const t0 = performance.now();
  const { drawing } = read(photo);
  const readMs = Math.round(performance.now() - t0);
  const { project, placed } = toProject(drawing, skill, name);
  window.__drawing = {
    readMs,
    photo: photo.toDataURL('image/png'),
    items: placed.map((p) => `${p.layer.name}${p.item.scribble ? ' (scribble)' : ''} w=${p.item.width.toFixed(0)}`),
  };
  if (params.get('zip') === '1') window.__drawing.zip = await saveProjectZip(project);
  engine.setProject(project);
  return project;
}

export { filmScene } from './film';
