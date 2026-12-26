/** "In an envelope they tear open": the whole file, made when the button is pressed. Loaded only then. */
import { asCut, asStraight } from '../model/cardShapes';
import type { Project } from '../model/types';
import { cardPictures, encodePictures, envelopeConfig, PICTURE_STEPS } from './art';
import { buildPage, ENVELOPE_FILE } from './page';
import { packHands } from '../hands/packed';

/** The size the file should stay under. */
export const SIZE_GOAL = 3e6;

export async function makeEnvelope(project: Project, name: string): Promise<{ blob: Blob; file: string }> {
  // (what would stick out of the card is cut off: it has to go into the envelope)
  project = asStraight(asCut(project));
  const player = await import('virtual:envelope-player');
  const pages = await cardPictures(project);
  try {
    const config = { ...(await envelopeConfig(project, name, pages[0].bmp)), hands: await packHands(project, 'pinch') };
    let html = '';
    for (const step of PICTURE_STEPS) {
      html = buildPage(config, await encodePictures(pages, step, !!project.crease, !!project.background.shape), player);
      if (html.length < SIZE_GOAL) break;
    }
    return { blob: new Blob([html], { type: 'text/html' }), file: ENVELOPE_FILE };
  } finally {
    pages.forEach((p) => p.bmp.close());
  }
}
