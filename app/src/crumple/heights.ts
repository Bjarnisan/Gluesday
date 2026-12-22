/** The creased card as a height over the table, for the modes that draw real sheets (three/scene3d). Reads what is baked; never bakes. */
import type { ID, Layer, Project } from '../model/types';
import { creaseMap } from './maps';
import { creaseView } from './record';

export interface CreaseHeights {
  /** Changes whenever the heights do. */
  key: string;
  /** mm over the table; x = card mm from the left, y = card mm from the top. */
  at(x: number, y: number): number;
  /** The piece was on the card when it was crumpled, and is still there: its paper follows every crease. */
  creased(l: Layer): boolean;
}

/** Null without creases, and while they are being read (a frame follows as soon as they are, maps.ts). */
export function creaseHeights(p: Pick<Project, 'crease' | 'canvas' | 'opening'>): CreaseHeights | null {
  const c = p.crease;
  if (!c) return null;
  const maps = c.sheets.map((id: ID) => creaseMap(id));
  if (!maps.length || maps.some((m) => m === undefined)) return null;
  const { fx, fy, up } = creaseView(c, p.opening?.open, p.opening?.fold);
  const W = (p.canvas.widthPx * 25.4) / p.canvas.dpi, H = (p.canvas.heightPx * 25.4) / p.canvas.dpi;
  const layers = maps.flatMap((m, i) => (m ? [{ m, k: 0.65 ** (maps.length - 1 - i) * c.relief }] : []));
  const h = (x: number, y: number): number => {
    const u = fx ? 1 - x / W : x / W, v = fy ? 1 - y / H : y / H;
    let z = 0;
    for (const { m, k } of layers) {
      const a = Math.min(m.width - 1.001, Math.max(0, u * m.width - 0.5)), b = Math.min(m.height - 1.001, Math.max(0, v * m.height - 0.5));
      const i = Math.floor(a), j = Math.floor(b), s = a - i, t = b - j;
      const o = (j * m.width + i) * 4 + 2, r = m.width * 4;
      z += k * ((m.data[o] * (1 - s) + m.data[o + 4] * s) * (1 - t) + (m.data[o + r] * (1 - s) + m.data[o + r + 4] * s) * t);
    }
    return z;
  };
  let top = 0;
  if (up < 0) for (let y = 0; y <= H; y += 2) for (let x = 0; x <= W; x += 2) top = Math.max(top, h(x, y));
  return {
    key: [c.sheets.join(), c.relief, fx, fy, up].join('|'),
    at: up > 0 ? h : (x, y) => Math.max(0, top - h(x, y)),
    creased: (l) => {
      const t = c.at[l.id], q = l.transform;
      return !!t && t.x === q.x && t.y === q.y && t.rotation === q.rotation && t.scale === q.scale;
    },
  };
}
