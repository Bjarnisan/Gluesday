/**
 * The pop-up card drawn on a 2D canvas, from the very parts that are printed. An orthographic eye in front of and above
 * the card: every part is flat, so each is one affine picture and no 3D renderer is needed (it works in every mode).
 */
import { point, type Layer, type Solution, type V3 } from './solver';

export interface UnitArt {
  /** The piece as printed, clear outside its outline. */
  img: CanvasImageSource & { width: number; height: number };
  /** The same silhouette in one flat colour, for shadows and backs. */
  dark: CanvasImageSource & { width: number; height: number };
}

export interface PopupArt {
  /** The card's face without the standing pieces. */
  wall: CanvasImageSource & { width: number; height: number };
  /** The plain card. */
  floor: CanvasImageSource & { width: number; height: number };
  units: Map<string, UnitArt>;
}

export interface View {
  /** 0 = shut, PI / 2 = open as built. */
  theta: number;
  yaw?: number;
  pitch?: number;
  /** A very young maker's slip: this piece was glued to the wrong page and hangs upside down. Only ever on screen. */
  wrong?: string | null;
}

const PITCH = 0.48;
const YAW = -0.28;

export function projector(yaw: number, pitch: number): (p: V3) => [number, number] {
  const c = Math.cos(yaw), s = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  return ([x, y, z]) => [x * c - y * s, -((x * s + y * c) * sp + z * cp)];
}

/** Draws into a canvas `width` x `height`; returns nothing, clears first. */
export function drawPopup(g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, width: number, height: number, s: Solution, art: PopupArt, view: View): void {
  const { W, D } = s;
  const { theta } = view;
  const pitch = view.pitch ?? PITCH;
  const proj = projector(view.yaw ?? YAW, pitch);
  // framed on the card from shut to open, so that it does not jump while it opens
  const corners = [0, Math.PI / 2].flatMap((th) => [0, W].flatMap((x) => [proj(point(th, x, D, 0)), proj(point(th, x, 0, D)), proj(point(th, x, 0, 0))]));
  const xs = corners.map((p) => p[0]), ys = corners.map((p) => p[1]);
  const k = 0.94 * Math.min(width / (Math.max(...xs) - Math.min(...xs)), height / (Math.max(...ys) - Math.min(...ys)));
  const ox = width / 2 - (k * (Math.max(...xs) + Math.min(...xs))) / 2;
  const oy = height / 2 - (k * (Math.max(...ys) + Math.min(...ys))) / 2;
  const at = (x: number, p: number, q: number): [number, number] => {
    const [u, v] = proj(point(theta, x, p, q));
    return [ox + k * u, oy + k * v];
  };
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, width, height);

  const path = (pts: [number, number][]) => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
  };
  /** A picture laid on a flat part: its top left, top right and bottom left corners in the world. */
  const lay = (img: CanvasImageSource & { width: number; height: number }, tl: [number, number], tr: [number, number], bl: [number, number]) => {
    g.setTransform((tr[0] - tl[0]) / img.width, (tr[1] - tl[1]) / img.width, (bl[0] - tl[0]) / img.height, (bl[1] - tl[1]) / img.height, tl[0], tl[1]);
    g.drawImage(img, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);
  };
  const card = (pts: [number, number][], fill: string | null) => {
    path(pts);
    if (fill) {
      g.fillStyle = fill;
      g.fill();
    }
    g.strokeStyle = 'rgba(40,30,20,0.45)';
    g.lineWidth = 1;
    g.stroke();
  };

  const faceSeen = theta > pitch + 1e-3;
  const wallPts = (): [number, number][] => [at(0, 0, D), at(W, 0, D), at(W, 0, 0), at(0, 0, 0)];
  const floorPts: [number, number][] = [at(0, 0, 0), at(W, 0, 0), at(W, D, 0), at(0, D, 0)];
  if (faceSeen) {
    lay(art.wall, at(0, 0, D), at(W, 0, D), at(0, 0, 0));
    card(wallPts(), null);
  }
  lay(art.floor, at(0, 0, 0), at(W, 0, 0), at(0, D, 0));
  card(floorPts, 'rgba(60,45,20,0.10)');

  const slipped = (l: Layer) => l.piece.id === view.wrong;
  // flat shadows on the floor: the lamp is high, in front and to the left
  g.save();
  path(floorPts);
  g.clip();
  g.globalAlpha = 0.2 * Math.sin(theta);
  for (const l of s.layers) {
    const u = art.units.get(l.piece.id);
    if (!u || slipped(l)) continue;
    const { cx, w, h } = l.piece;
    const shade = (x: number, q: number) => at(x + 0.2 * q, l.a - 0.55 * q, 0);
    lay(u.dark, shade(cx - w / 2, h), shade(cx + w / 2, h), shade(cx - w / 2, 0));
  }
  g.restore();

  for (const l of s.layers) {
    const u = art.units.get(l.piece.id);
    if (!u) continue;
    const { cx, w, h } = l.piece;
    if (slipped(l)) {
      // upside down on the wall page, its foot near the top
      const top = Math.min(D - 4, 0.45 * D + h);
      lay(u.img, at(cx + w / 2, 1, top - h), at(cx - w / 2, 1, top - h), at(cx + w / 2, 1, top));
      continue;
    }
    if (l.post) card([at(cx + l.post.x0, l.a - 0.3, l.post.v1), at(cx + l.post.x1, l.a - 0.3, l.post.v1), at(cx + l.post.x1, l.a - 0.3, 0), at(cx + l.post.x0, l.a - 0.3, 0)], '#e9e5dc');
    for (const t of l.struts) card([at(t.x0, t.pBack, t.b), at(t.x1, t.pBack, t.b), at(t.x1, l.a, t.b), at(t.x0, l.a, t.b)], '#f4f1ea');
    lay(theta > pitch ? u.img : u.dark, at(cx - w / 2, l.a, h), at(cx + w / 2, l.a, h), at(cx - w / 2, l.a, 0));
  }

  if (!faceSeen) card(wallPts(), '#e4ded2');
}
