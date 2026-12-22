/** The paper-cut motifs as shape rings: flattens the outlines of model/occasions.ts MOTIFS (M L C Q Z, 100 x 100 box). */
import { MOTIFS } from '../model/occasions';
import type { MotifKind, ShapeKind, Vec2 } from '../model/types';

/** 'heart' has an outline in MOTIFS too; the app's own heart shape is kept for it. */
export function isMotifKind(kind: ShapeKind): kind is MotifKind {
  return kind !== 'heart' && kind in MOTIFS;
}

const SEGMENTS = 24;

/** One ring per sub-path (a second sub-path is a hole), in unit space: centre 0, 100 box units = 1, y down. */
export function motifRings(kind: MotifKind): Vec2[][] {
  const tok = MOTIFS[kind].d.match(/[MLCQZ]|-?[\d.]+/g) ?? [];
  const rings: Vec2[][] = [];
  let ring: Vec2[] = [];
  let cmd = '';
  let i = 0;
  const point = (): Vec2 => [Number(tok[i++]) / 100 - 0.5, Number(tok[i++]) / 100 - 0.5];
  while (i < tok.length) {
    if (/[MLCQZ]/.test(tok[i])) cmd = tok[i++];
    if (cmd === 'Z') {
      rings.push(ring);
      ring = [];
      cmd = '';
    } else if (cmd === 'M' || cmd === 'L') {
      ring.push(point());
      cmd = 'L';
    } else {
      const ctrl: Vec2[] = [ring[ring.length - 1], point(), point()];
      if (cmd === 'C') ctrl.push(point());
      for (let s = 1; s <= SEGMENTS; s++) {
        // de Casteljau
        let q = ctrl;
        const t = s / SEGMENTS;
        while (q.length > 1) q = q.slice(1).map((b, j): Vec2 => [q[j][0] + (b[0] - q[j][0]) * t, q[j][1] + (b[1] - q[j][1]) * t]);
        ring.push(q[0]);
      }
    }
  }
  return rings;
}
