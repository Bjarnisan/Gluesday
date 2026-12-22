/**
 * The child's arm, made of paper by the app itself as the paper cat is (cat/sprites.ts): construction paper cut with safety
 * scissors, a skin-coloured hand in three poses and a purple jumper sleeve with yellow stripes. Loaded on the first visit.
 */
import { DPI, makeSprites, type Sprites } from '../cat/sprites';
import type { PartDef } from '../cat/shapes';
import { rdp } from '../geometry';
import { handRings, SLEEVE, type HandPose } from './handShape';
import { FAVOURITE } from './mind';

const PX = DPI / 25.4;
/** The hand is drawn a little smaller than its outline says (a small child). */
export const HAND_SIZE = 0.8;

const inPx = (pts: [number, number][]): [number, number][] => pts.map(([x, y]) => [x * PX * HAND_SIZE, y * PX * HAND_SIZE]);

export function handParts(): PartDef[] {
  const poses: HandPose[] = ['open', 'pinch', 'point'];
  return [
    // (long straight snips: the outline is simplified before the scissors have their go at it)
    ...poses.map((id): PartDef => ({ id, color: '#e9b58c', pts: inPx(rdp(handRings(id), 0.7) as [number, number][]), cut: 'small' })),
    { id: 'sleeve', color: FAVOURITE, pts: inPx(SLEEVE.ring), cut: 'hand' },
    ...SLEEVE.stripes.map((s, i): PartDef => ({ id: `stripe${i}`, color: '#f3c63d', pts: inPx(s), cut: 'hand' })),
  ];
}

let made: Promise<Sprites> | null = null;

export function handSprites(): Promise<Sprites> {
  if (!made) {
    made = makeSprites(handParts(), 0.15, undefined, () => true);
    made.catch(() => (made = null));
  }
  return made;
}

/**
 * The arm with its grip point at (x, y), the arm running off towards `angle` (0 = straight down). `mm`: screen px per mm of
 * the card. `lift` 0..1: how high over the card, for the shadow.
 */
export function drawArm(g: CanvasRenderingContext2D, sprites: Sprites, pose: HandPose, x: number, y: number, angle: number, mm: number, lift: number, dpr: number): void {
  const k = mm / PX;
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.scale(k, k);
  g.shadowColor = `rgba(45, 28, 12, ${0.4 - lift * 0.12})`;
  g.shadowBlur = (0.8 + lift * 2) * mm * dpr;
  g.shadowOffsetX = (0.8 + lift * 4) * mm * dpr;
  g.shadowOffsetY = (1.2 + lift * 5) * mm * dpr;
  const grip = pose === 'open' ? 14 * PX : 0;
  const lay = (id: string): void => {
    const s = sprites.get(id);
    if (s) g.drawImage(s.img, -s.ax, -s.ay - grip);
  };
  lay(pose);
  lay('sleeve');
  g.shadowColor = 'transparent';
  SLEEVE.stripes.forEach((_, i) => lay(`stripe${i}`));
  g.restore();
}
