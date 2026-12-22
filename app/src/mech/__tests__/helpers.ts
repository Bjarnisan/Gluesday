import { createProject, createShapeLayer } from '../../model/factory';
import type { Layer, MechKind, Project, Vec2 } from '../../model/types';
import { apply, layerToCard } from '../frames';
import { circlePts, makeMechanism, type Box, type MakeArgs } from '../make';
import { boxOfRings, resolveMechanisms, type Geo } from '../resolve';

/** Where the pieces are, without cutting them: the drawn outline, or a plain box. */
export function geoFor(p: Pick<Project, 'layers' | 'canvas'>): Geo {
  const k = p.canvas.dpi / 25.4;
  return {
    rings(id) {
      const l = p.layers.find((q) => q.id === id);
      if (!l) return null;
      const local = outline(l, k);
      const m = layerToCard(l);
      return local ? [[local.map((v) => apply(m, v))]] : null;
    },
  };
}

function outline(l: Layer, k: number): Vec2[] | null {
  if (l.kind === 'shape') {
    if (l.shape === 'polygon' && l.points) return l.points;
    return box(l.width / 2, l.height / 2);
  }
  if (l.kind === 'tape') return box((l.lengthMm * k) / 2, (l.widthMm * k) / 2);
  if (l.kind === 'craft') return l.path ? l.path.flatMap(([x, y], i, a): Vec2[] => (i ? [] : [[x - 3, y], [x + 3, y], [a[a.length - 1][0] + 3, a[a.length - 1][1]], [a[a.length - 1][0] - 3, a[a.length - 1][1]]])) : circlePts(0, 0, (l.sizeMm * k) / 2, 12);
  return null;
}
const box = (w: number, h: number): Vec2[] => [[-w, -h], [w, -h], [w, h], [-w, h]];

/** An empty card. */
export function card(): Project {
  const p = createProject();
  return { ...p, layers: [], groups: undefined } as Project;
}

/** A plain piece, sizes in mm. */
export function piece(p: Project, name: string, x: number, y: number, w: number, h: number): Layer {
  const k = p.canvas.dpi / 25.4;
  const l = createShapeLayer(p, 'rect', '#336699');
  l.name = name;
  l.width = w * k;
  l.height = h * k;
  l.transform = { x: x * k, y: y * k, rotation: 0, scale: 1, flipX: false };
  l.elevationMm = 0;
  return l;
}

export function boxOf(p: Project, id: string): Box | null {
  return boxOfRings(geoFor(p).rings(id));
}

export function put(p: Project, kind: MechKind, a: Partial<MakeArgs> = {}): Project {
  const made = makeMechanism(p, { kind, pick: [], boxOf: (id) => boxOf(p, id), color: (n) => ['#b3202a', '#2f6b3c', '#24457a', '#e0a526', '#ffffff', '#883388'][n % 6], skill: 1, ...a });
  if (!made.ok) throw new Error(made.reason);
  return { ...p, layers: made.layers, groups: made.groups };
}

export const read = (p: Project) => resolveMechanisms(p, geoFor(p));
