/**
 * EXPERIMENT (paper mechanisms): the pieces are built once by the app's builder, then drawn every frame by the app's
 * renderer with a matrix and a height of their own. What is not paper (split pins, the string, the finger) is painted on
 * a 2D canvas above it.
 */
import { LayerBuilder, isPieceLayer } from '../build/builder';
import type { BuiltLayer } from '../build/types';
import { layerMatrix } from '../engine/Engine';
import { createGluePass } from '../glue/gluePass';
import { getStyle } from '../model/styles';
import type { RenderInput, RenderLayer } from '../render/contracts';
import { GLKit, mat3Mul, mat3Rotate, mat3Scale, mat3Translate, type Mat3 } from '../render/glkit';
import { Renderer } from '../render/Renderer';
import { ELF_CENTRE, Mechanism, PINS, type Pose } from './physics';
import { buildScene, H, K, W, type CardScene } from './scene';

const PIVOTS: Record<string, [number, number]> = { santa: [455, 370], tab: [455, 735], wheel: [178, 590], door: [400, 678], elf: ELF_CENTRE };

const about = (pivot: [number, number], p: { dx: number; dy: number; rot: number; sx: number }): Mat3 => {
  const [x, y] = [pivot[0] * K, pivot[1] * K];
  let m = mat3Translate(x + p.dx * K, y + p.dy * K);
  m = mat3Mul(m, mat3Rotate(p.rot));
  m = mat3Mul(m, mat3Scale(p.sx, 1));
  return mat3Mul(m, mat3Translate(-x, -y));
};

/** The group's motion (canvas px) and its extra height. Limbs ride on their figure and turn about their own pin. */
export function groupMotion(mech: Mechanism, group: string): { m: Mat3; dz: number } {
  if (group === 'still') return { m: mat3Translate(0, 0), dz: 0 };
  const pin = PINS.find((p) => p.group === group && group !== 'wheel');
  const pose: Pose = mech.pose(group);
  if (!pin) return { m: about(PIVOTS[group], pose), dz: pose.dz };
  const parent = group === 'santaArm' ? 'santa' : 'elf';
  const base = mech.pose(parent);
  const own = { dx: pose.dx - base.dx, dy: pose.dy - base.dy, rot: pose.rot - base.rot, sx: 1 };
  return { m: mat3Mul(about(PIVOTS[parent], base), about(pin.at, own)), dz: pose.dz };
}

const at = (m: Mat3, x: number, y: number): [number, number] => [
  (m[0] * x * K + m[3] * y * K + m[6]) / K,
  (m[1] * x * K + m[4] * y * K + m[7]) / K,
];

export class Stage {
  readonly scene: CardScene;
  private readonly builder = new LayerBuilder();
  private built = new Map<string, BuiltLayer>();

  private constructor(readonly skill: number, private readonly renderer: Renderer) {
    this.scene = buildScene(skill);
  }

  static renderer(canvas: HTMLCanvasElement): Renderer {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 is not available');
    const kit = new GLKit(gl);
    return new Renderer(kit, createGluePass(kit));
  }

  static async make(skill: number, renderer: Renderer): Promise<Stage> {
    const s = new Stage(skill, renderer);
    await renderer.warmUp();
    for (const { layer } of s.scene.parts) {
      if (!isPieceLayer(layer)) continue;
      await s.builder.ensure(s.scene.project, layer);
      const b = s.builder.latest(layer.id);
      if (b) s.built.set(layer.id, b);
    }
    return s;
  }

  input(mech: Mechanism): RenderInput {
    const layers: RenderLayer[] = [];
    const motions = new Map<string, { m: Mat3; dz: number }>();
    for (const part of this.scene.parts) {
      let g = motions.get(part.group);
      if (!g) motions.set(part.group, (g = groupMotion(mech, part.group)));
      const built = isPieceLayer(part.layer) ? this.built.get(part.layer.id) ?? null : null;
      if (isPieceLayer(part.layer) && !built) continue;
      layers.push({ layer: part.layer, built, baseHeightMm: part.z + g.dz, elevationMm: 0.05, layerMatrix: mat3Mul(g.m, layerMatrix(part.layer, built)) });
    }
    const project = this.scene.project;
    return { project, style: getStyle(project.styleId), layers, backgroundImage: null };
  }

  /** The finished picture at 1260 x 960 into `g` (film and stills). */
  photograph(mech: Mechanism, g: CanvasRenderingContext2D, finger: [number, number] | null, label: string): void {
    const px = this.renderer.renderToPixels(this.input(mech), 1 / K);
    const img = new ImageData(new Uint8ClampedArray(px.data.buffer as ArrayBuffer, 0, px.data.length), px.width, px.height);
    g.putImageData(img, 0, 0);
    this.overlay(mech, g, finger, label);
  }

  /** The live view. */
  show(mech: Mechanism, g: CanvasRenderingContext2D, finger: [number, number] | null): void {
    const input = this.input(mech);
    const result = this.renderer.render(input, 1 / K);
    this.renderer.present(result, { zoom: 1 / K, panX: 0, panY: 0, viewportW: W, viewportH: H, dpr: 1 }, input);
    g.clearRect(0, 0, W, H);
    this.overlay(mech, g, finger, '');
  }

  /** Where the string's bead hangs (design px). */
  bead(mech: Mechanism): [number, number] {
    const sway = mech.pose('elf').rot;
    return [905 - sway * 190, 792 + mech.pulled.string * 82];
  }

  private overlay(mech: Mechanism, g: CanvasRenderingContext2D, finger: [number, number] | null, label: string): void {
    const L = 1 - this.skill;
    // the string
    const from = at(groupMotion(mech, 'elf').m, 905, 548);
    const [bx, by] = this.bead(mech);
    const slack = L * 34 * Math.max(0, 1 - mech.pulled.string * 2.5) + 2;
    const cord = (ox: number, oy: number, style: string, width: number): void => {
      g.strokeStyle = style;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(from[0] + ox * 0.3, from[1] + oy * 0.3);
      g.quadraticCurveTo((from[0] + bx) / 2 + slack + ox, (from[1] + by) / 2 + oy, bx + ox, by + oy);
      g.stroke();
    };
    g.lineCap = 'round';
    cord(7, 10, 'rgba(10,8,20,0.28)', 3.4);
    cord(0, 0, '#cdbb93', 3.6);
    g.setLineDash([2.5, 3.5]);
    cord(-0.6, -0.4, '#8d7750', 1.5);
    g.setLineDash([]);
    this.ball(g, bx, by + 12, 17, ['#ff9a86', '#c22f2c', '#5a0d10'], 0.34);
    g.fillStyle = 'rgba(40,5,5,0.7)';
    g.beginPath();
    g.ellipse(bx, by - 2, 4, 2.5, 0, 0, Math.PI * 2);
    g.fill();

    // the split pins
    PINS.forEach((pin, i) => {
      const off: [number, number] = [L * [3, -4, -2, 5, 2, 0][i], L * [2, 3, -3, 1, -2, 0][i]];
      const [x, y] = at(groupMotion(mech, pin.group).m, pin.at[0] + off[0], pin.at[1] + off[1]);
      const small = pin.group === 'santaArm';
      const r = small ? 7.5 : pin.group === 'wheel' ? 0 : 11.5;
      // Santa's pin is out of sight while he is still down in the chimney
      if (!r || (small && y > 268)) return;
      if (L > 0.5 && i % 3 === 1) {
        // one leg of the pin was bent out to the side instead of behind
        g.strokeStyle = '#a87d2c';
        g.lineWidth = 4.5;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + 19, y + 9);
        g.stroke();
      }
      // the lamp is up and to the left: the glint stays there while the pin turns under it
      this.ball(g, x, y, r, ['#fff6c9', '#d5a53f', '#70500f'], 0.45);
    });

    if (finger) {
      // never a drawn hand: the soft shadow one casts, and the pressing tip
      g.save();
      g.translate(finger[0] + 4, finger[1] + 8);
      g.rotate(-0.62);
      g.filter = 'blur(9px)';
      g.fillStyle = 'rgba(12,6,2,0.46)';
      g.beginPath();
      g.roundRect(-21, -8, 44, 150, 22);
      g.roundRect(20, 62, 40, 100, 20);
      g.ellipse(30, 172, 66, 82, -0.2, 0, Math.PI * 2);
      g.roundRect(-18, 205, 100, 600, 50);
      g.fill('nonzero');
      g.filter = 'blur(1.2px)';
      const skin = g.createRadialGradient(-5, 2, 2, 0, 10, 30);
      skin.addColorStop(0, 'rgba(255,226,200,0.82)');
      skin.addColorStop(1, 'rgba(214,150,118,0.62)');
      g.fillStyle = skin;
      g.beginPath();
      g.ellipse(0, 9, 17, 23, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    if (label) {
      g.save();
      g.translate(W - 122, H - 62);
      g.rotate(this.skill > 0.5 ? -0.02 : -0.07);
      g.shadowColor = 'rgba(10,6,0,0.4)';
      g.shadowBlur = 5;
      g.shadowOffsetX = 3;
      g.shadowOffsetY = 4;
      g.fillStyle = '#f2ecdc';
      g.fillRect(-88, -27, 176, 54);
      g.shadowColor = 'transparent';
      g.fillStyle = '#2a2320';
      g.font = '34px "Segoe Print", cursive';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(label, 0, 1);
      g.restore();
    }
  }

  /** A small domed thing with its shadow: brass pin head or painted bead. */
  private ball(g: CanvasRenderingContext2D, x: number, y: number, r: number, c: [string, string, string], shade: number): void {
    g.fillStyle = `rgba(10,6,0,${shade * 0.35})`;
    g.beginPath();
    g.arc(x + r * 0.45, y + r * 0.6, r * 1.08, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = `rgba(10,6,0,${shade * 0.6})`;
    g.beginPath();
    g.arc(x + r * 0.2, y + r * 0.28, r * 1.02, 0, Math.PI * 2);
    g.fill();
    const grad = g.createRadialGradient(x - r * 0.38, y - r * 0.42, r * 0.05, x, y, r);
    grad.addColorStop(0, c[0]);
    grad.addColorStop(0.45, c[1]);
    grad.addColorStop(1, c[2]);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath();
    g.ellipse(x - r * 0.38, y - r * 0.42, r * 0.2, r * 0.13, -0.7, 0, Math.PI * 2);
    g.fill();
  }
}
