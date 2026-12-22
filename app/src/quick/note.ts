/** Draws the printed note of a quick card (noteText.ts) and stores it as a picture, before the card is shown. */
import courierPrime from '@fontsource/courier-prime/files/courier-prime-latin-700-normal.woff?url';
import { hasAsset, registerAsset } from '../assets/assetStore';
import type { QuickProject } from './composeCard';
import { LETTER_W, LINE_H } from './noteText';

const FACE = 'Gluesday note';
let face: Promise<void> | null = null;
/** Without the face the computer's own typewriter letters are used. */
const loadFace = (): Promise<void> =>
  (face ??= new FontFace(FACE, `url(${courierPrime})`).load().then(
    (f) => void document.fonts.add(f),
    () => void (face = null),
  ));

export async function ensureNote(project: QuickProject): Promise<void> {
  const note = project.quick.note, meta = note && project.assets[note.asset];
  if (!note || !meta || hasAsset(note.asset)) return;
  await loadFace();
  const c = new OffscreenCanvas(meta.width, meta.height), g = c.getContext('2d')!;
  const px = meta.width / note.w;
  g.fillStyle = '#fdfcf8';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#1d1c1a';
  g.font = `${note.size * px}px "${FACE}", "Courier New", monospace`;
  g.textBaseline = 'middle';
  note.lines.forEach((line, i) => {
    // a letter the face lacks may be wider: the line is then drawn narrower, never cut
    g.fillText(line, note.pad * px, (note.pad + (i + 0.5) * note.size * LINE_H) * px, ([...line].length + 0.2) * note.size * LETTER_W * px);
  });
  registerAsset(meta, await c.convertToBlob({ type: 'image/png' }));
}
