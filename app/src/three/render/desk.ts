/**
 * What lies on the desk beside the card (desk/top.ts), in the tilted view: the painted picture of all that is flat, on the table, and the
 * crumpled paper as bodies, lit like the card and hidden by it. Their contact shadows are painted: the shadow maps are for the card
 * (lighting.ts), and would lose their sharpness if they had to reach over the whole desk.
 */
import * as THREE from 'three';
import { besideMat, deskHeight, matLines, pressed, roomUnder, type DeskTop, type V3 } from '../../desk/top';
import type { WorkSurface } from '../../render/workSurface';
import type { LightUniforms } from './lighting';
import { litBy } from './litMaterial';

/** Over the table, mm: the picture, and the shadows on it. */
const FLAT_Z = 0.03;
const FOOT_Z = 0.04;

/** What is on the table now, and how to take it off. */
interface Laid { key: string; meshes: THREE.Mesh[]; drop: (() => void)[] }

export class DeskThings {
  readonly group = new THREE.Group();
  /** The desk with what lies beside the mat put on the table. */
  private lying: { key: string; desk: DeskTop } | null = null;
  private flat: Laid | null = null;
  private bodies: Laid | null = null;
  /** What roomUnder said last, and of what. */
  private room: { over: unknown[]; room: number[] } | null = null;
  /** Kept: a card that opens lays its desk anew in every frame, and the last material of a kind takes its program along. */
  private foot: THREE.Material | null = null;
  private paper = new Map<string, THREE.Material>();

  constructor(private u: LightUniforms) {
    this.group.matrixAutoUpdate = false;
  }

  /**
   * `at`: where the desk's (0, 0) is in the world. `lamp`: direction to the key light (world). `card`: the sheets of a folded card, which
   * can come down on what lies there. `mat`: what lies beside it is lower. Null: nothing there.
   */
  show(desk: DeskTop | null, at: readonly [number, number] = [0, 0], lamp: readonly [number, number, number] = [0, 0, 1], card?: Parameters<typeof roomUnder>[1], mat?: WorkSurface | null): void {
    if (!desk) return this.clear();
    const key = [desk.version, ...at, mat && [mat.mat.x, mat.mat.y, mat.mat.w, mat.mat.h]].join('|');
    if (this.lying?.key !== key) this.lying = { key, desk: besideMat(desk, mat) };
    desk = this.lying.desk;
    if (this.flat?.key !== key) this.flat = this.lay(this.flat, key, (add, drop) => layFlat(this.lying!.desk, at, mat, this.u, add, drop));
    // (the same card over the same things: a picture of it at rest, and while it waits for another card, asks again and again)
    const over = card && desk.feet.length ? [key, ...card.map((m) => m.position)] : null, had = this.room;
    if (over && !(had && had.over.length === over.length && over.every((v, i) => v === had.over[i]))) this.room = { over, room: roomUnder(desk.feet, card!, at).map((k) => Math.round(200 * k) / 200) };
    const room = over ? this.room!.room : [];
    const own = [key, ...lamp.map((v) => v.toFixed(4)), ...room].join('|');
    if (this.bodies?.key !== own) this.bodies = this.lay(this.bodies, own, (add) => layBodies(room.length ? pressed(this.lying!.desk, room) : this.lying!.desk, at, lamp, (this.foot ??= footMaterial()), (c) => this.paperOf(c), add));
  }

  private paperOf(color: V3): THREE.Material {
    const key = color.join();
    let m = this.paper.get(key);
    if (!m) {
      const paper = new THREE.MeshPhysicalMaterial({ color: new THREE.Color().setRGB(...color, THREE.LinearSRGBColorSpace), roughness: 0.75, specularIntensity: 0.4 });
      paper.defines = { ...paper.defines, GD_EVEN: '' };
      this.paper.set(key, (m = litBy(paper, this.u)));
    }
    return m;
  }

  private lay(old: Laid | null, key: string, build: (add: Add, drop: (() => void)[]) => void): Laid {
    this.take(old);
    const drop: (() => void)[] = [], meshes: THREE.Mesh[] = [];
    build((g, m, order) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.renderOrder = order;
      this.group.add(mesh);
      meshes.push(mesh);
      drop.push(() => g.dispose());
    }, drop);
    return { key, meshes, drop };
  }

  private take(old: Laid | null): void {
    old?.meshes.forEach((m) => this.group.remove(m));
    old?.drop.forEach((f) => f());
  }

  private clear(): void {
    this.take(this.flat);
    this.take(this.bodies);
    this.flat = this.bodies = this.room = null;
  }

  dispose(): void {
    this.clear();
    this.foot?.dispose();
    this.paper.forEach((m) => m.dispose());
    this.paper.clear();
  }
}

type Add = (g: THREE.BufferGeometry, m: THREE.Material, order: number) => void;

/** (seen through, so drawn after the card, which is nearer: before all other films) */
function layFlat(desk: DeskTop, at: readonly [number, number], mat: WorkSurface | null | undefined, u: LightUniforms, add: Add, drop: (() => void)[]): void {
  if (!desk.flat) return;
  const { rect: [x0, y0, x1, y1], width, height, data } = desk.flat;
  const map = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.anisotropy = 8;
  map.needsUpdate = true;
  drop.push(() => map.dispose());
  const g = new THREE.BufferGeometry();
  const xs = [x0, ...matLines(mat, 'x', x0, x1), x1], ys = [y0, ...matLines(mat, 'y', y0, y1), y1], position: number[] = [], uv: number[] = [], index: number[] = [];
  for (let j = 0; j + 1 < ys.length; j++) for (let i = 0; i + 1 < xs.length; i++) {
    const n = position.length / 3, z = FLAT_Z + deskHeight(mat, (xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2);
    for (const y of [ys[j], ys[j + 1]]) for (const x of [xs[i], xs[i + 1]]) {
      position.push(x + at[0], at[1] - y, z);
      uv.push((x - x0) / (x1 - x0), (y - y0) / (y1 - y0));
    }
    index.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_v, i) => (i % 3 === 2 ? 1 : 0)), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  const m = new THREE.MeshPhysicalMaterial({
    map, transparent: true, depthWrite: false, roughness: 0.8, specularIntensity: 0,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  m.defines = { ...m.defines, GD_EVEN: '' };
  add(g, litBy(m, u), -3);
  drop.push(() => m.dispose());
}

function layBodies(desk: Pick<DeskTop, 'bodies' | 'feet'>, at: readonly [number, number], lamp: readonly [number, number, number], foot: THREE.Material, paper: (color: V3) => THREE.Material, add: Add): void {
  if (desk.feet.length) add(footGeometry(desk.feet, at, lamp), foot, -2);
  for (const b of desk.bodies) {
    const g = new THREE.BufferGeometry();
    const turn = (a: Float32Array, dx: number, dy: number): Float32Array => a.map((v, i) => (i % 3 === 0 ? v + dx : i % 3 === 1 ? dy - v : v));
    g.setAttribute('position', new THREE.BufferAttribute(turn(b.position, at[0], at[1]), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(turn(b.normal, 0, 0), 3));
    // (y turns round, and with it the way round of every triangle)
    g.setIndex(new THREE.BufferAttribute(b.index.map((_v, i) => b.index[i % 3 === 1 ? i + 1 : i % 3 === 2 ? i - 1 : i]), 1));
    add(g, paper(b.color), -4);
  }
}

/** One patch per body, from under it to where its shadow ends. */
function footGeometry(feet: DeskTop['feet'], at: readonly [number, number], [lx, ly, lz]: readonly [number, number, number]): THREE.BufferGeometry {
  const position: number[] = [], foot: number[] = [], index: number[] = [];
  const flat = Math.hypot(lx, ly) || 1, reach = Math.min(1.6, flat / Math.max(0.2, lz));
  const dx = -lx / flat, dy = -ly / flat;
  feet.forEach((f, i) => {
    const x = f.x + at[0], y = at[1] - f.y, long = (0.6 * f.h * reach) / f.r;
    // in radii, along the shadow and across it
    for (const [a, b] of [[-1.6, -1.6], [long + 1.6, -1.6], [-1.6, 1.6], [long + 1.6, 1.6]]) {
      position.push(x + f.r * (a * dx - b * dy), y + f.r * (a * dy + b * dx), FOOT_Z + (f.z ?? 0));
      foot.push(a, b, long);
    }
    index.push(4 * i, 4 * i + 1, 4 * i + 2, 4 * i + 2, 4 * i + 1, 4 * i + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('aFoot', new THREE.Float32BufferAttribute(foot, 3));
  g.setIndex(index);
  return g;
}

function footMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: 'attribute vec3 aFoot; varying vec3 vFoot; void main() { vFoot = aFoot; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vFoot;
void main() {
  // dark and sharp under the body, softer towards the end of the shadow
  float along = clamp(vFoot.x / max(vFoot.z, 0.01), 0.0, 1.0);
  float d = length(vec2(vFoot.x - clamp(vFoot.x, 0.0, vFoot.z), vFoot.y));
  float soft = mix(0.22, 0.6, along);
  float thrown = 0.55 * (1.0 - smoothstep(0.92 - soft, 0.92 + soft, d)) * mix(1.0, 0.75, along);
  float touch = 0.45 * (1.0 - smoothstep(0.35, 1.15, length(vFoot.xy)));
  gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0 - (1.0 - thrown) * (1.0 - touch));
}`,
  });
}
