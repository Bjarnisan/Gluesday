/**
 * Debug page of the paper material (materialdebug.html). Sheets of its own, no scene3d. Driven by shoot.mjs:
 * window.__shots[name]() draws one picture on the page and returns what it measured.
 */
import {
  ACESFilmicToneMapping, BufferAttribute, BufferGeometry, CanvasTexture, Color, DirectionalLight, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, NoToneMapping, OrthographicCamera, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, SRGBColorSpace,
  Vector3, WebGLRenderer,
} from 'three';
import type { Camera, Texture } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { PAPER_TYPES, getPaperType } from '../../../model/papers';
import type { PaperTypeId } from '../../../model/types';
import { createPaperMaterials, type PaperMaterialOptions } from '../index';

const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
const pm = new PMREMGenerator(renderer);
const room = pm.fromScene(new RoomEnvironment(), 0.02).texture;
const whiteScene = new Scene();
whiteScene.background = new Color(1, 1, 1);
const white = pm.fromScene(whiteScene).texture;

type Bend = (x: number, y: number) => [number, number, number];
const flat: Bend = (x, y) => [x, y, 0];
/** Rolls the sheet up around the y axis from x0 on. */
const curl = (x0: number, r: number): Bend => (x, y) => {
  if (x <= x0) return [x, y, 0];
  const a = (x - x0) / r;
  return [x0 + Math.sin(a) * r, y, r - Math.cos(a) * r];
};
const fold = (x0: number, deg: number, soft = 0.8): Bend => {
  const A = (deg * Math.PI) / 180;
  const L = soft * A;
  return (x, y) => {
    if (x <= x0) return [x, y, 0];
    const s = x - x0;
    const a = Math.min(s, L) / soft;
    const px = Math.sin(a) * soft, pz = (1 - Math.cos(a)) * soft;
    const rest = Math.max(0, s - L);
    return [x0 + px + rest * Math.cos(A), y, pz + rest * Math.sin(A)];
  };
};

/** A w x h mm sheet centred on 0, front facing +z, groups front / back / wall. */
function sheet(w: number, h: number, t: number, bend: Bend, angle = 0): BufferGeometry {
  const nx = 160, ny = 12;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], mm: number[] = [], idx: number[] = [];
  const g = new BufferGeometry();
  const e = 0.01;
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const at = (x: number, y: number) => {
    const p = new Vector3(...bend(x, y));
    const n = new Vector3(...bend(x + e, y)).sub(new Vector3(...bend(x - e, y))).cross(new Vector3(...bend(x, y + e)).sub(new Vector3(...bend(x, y - e)))).normalize();
    return { p, n };
  };
  for (const side of [0, 1]) {
    const base = pos.length / 3;
    const start = idx.length;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const x = (i / nx - 0.5) * w, y = (j / ny - 0.5) * h;
      const { p, n } = at(x, y);
      const o = side ? 0 : t;
      pos.push(p.x + n.x * o, p.y + n.y * o, p.z + n.z * o);
      const s = side ? -1 : 1;
      nor.push(n.x * s, n.y * s, n.z * s);
      uv.push(i / nx, 1 - j / ny);
      mm.push(x * ca + y * sa, -x * sa + y * ca);
      if (i < nx && j < ny) {
        const a = base + j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
        if (side) idx.push(a, d, b, a, c, d); else idx.push(a, b, d, a, d, c);
      }
    }
    g.addGroup(start, idx.length - start, side);
  }
  const start = idx.length;
  const rim: [number, number, number, number][] = [];
  for (let i = 0; i < nx; i++) rim.push([(i / nx - 0.5) * w, -h / 2, 0, -1]);
  for (let j = 0; j < ny; j++) rim.push([w / 2, (j / ny - 0.5) * h, 1, 0]);
  for (let i = nx; i > 0; i--) rim.push([(i / nx - 0.5) * w, h / 2, 0, 1]);
  for (let j = ny; j > 0; j--) rim.push([-w / 2, (j / ny - 0.5) * h, -1, 0]);
  let len = 0;
  for (let k = 0; k < rim.length; k++) {
    const A = rim[k], B = rim[(k + 1) % rim.length];
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    const base = pos.length / 3;
    for (const [q, l] of [[A, len], [B, len + L]] as const) {
      const { p, n } = at(q[0], q[1]);
      const tx = new Vector3(...bend(q[0] + e, q[1])).sub(new Vector3(...bend(q[0] - e, q[1]))).normalize();
      const wn = tx.multiplyScalar(A[2]).add(new Vector3(0, A[3], 0));
      for (const o of [t, 0]) {
        pos.push(p.x + n.x * o, p.y + n.y * o, p.z + n.z * o);
        nor.push(wn.x, wn.y, wn.z);
        uv.push(q[0] / w + 0.5, 0.5 - q[1] / h);
        mm.push(l, t - o);
      }
    }
    idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
    len += L;
  }
  g.addGroup(start, idx.length - start, 2);
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('aPaperMm', new BufferAttribute(new Float32Array(mm), 2));
  g.setIndex(idx);
  return g;
}

function paperMesh(geo: BufferGeometry, o: PaperMaterialOptions): Mesh {
  const m = createPaperMaterials(o);
  const mesh = new Mesh(geo, [m.front, m.back, m.wall]);
  if (m.shadow) mesh.customDepthMaterial = m.shadow;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** A print: baubles, a gradient and black text on the paper colour. */
function print(paperHex: string, w = 1000, h = 800): Texture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d')!;
  x.fillStyle = paperHex; x.fillRect(0, 0, w, h);
  x.fillStyle = '#b3202c'; x.beginPath(); x.arc(w * 0.24, h * 0.34, h * 0.2, 0, 7); x.fill();
  x.fillStyle = '#1f6b3a'; x.beginPath(); x.moveTo(w * 0.5, h * 0.55); x.lineTo(w * 0.62, h * 0.12); x.lineTo(w * 0.74, h * 0.55); x.fill();
  const g = x.createLinearGradient(w * 0.08, 0, w * 0.92, 0);
  g.addColorStop(0, '#0b2a5b'); g.addColorStop(0.5, '#6f9fd0'); g.addColorStop(1, '#f3e7a0');
  x.fillStyle = g; x.fillRect(w * 0.08, h * 0.66, w * 0.84, h * 0.13);
  x.fillStyle = '#151515'; x.font = `bold ${h * 0.12}px Georgia`; x.fillText('Merry Christmas', w * 0.08, h * 0.94);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace; t.flipY = false;
  t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 8;
  return t;
}

function sun(scene: Scene, dir: [number, number, number], power: number, area = 45, shadows = true): void {
  const l = new DirectionalLight(0xffffff, power * Math.PI);
  l.position.set(...dir).normalize().multiplyScalar(300);
  l.castShadow = shadows;
  l.shadow.mapSize.set(2048, 2048);
  Object.assign(l.shadow.camera, { left: -area, right: area, top: area, bottom: -area, near: 50, far: 600 });
  l.shadow.normalBias = 0.05; l.shadow.bias = -0.0002; l.shadow.radius = 3;
  scene.add(l);
}

const out = document.createElement('canvas');
document.body.append(out);
const cx = out.getContext('2d', { willReadFrequently: true })!;
function page(w: number, h: number): void { out.width = w; out.height = h; cx.fillStyle = '#444'; cx.fillRect(0, 0, w, h); }

function put(scene: Scene, cam: Camera, x: number, y: number, w: number, h: number, label: string): void {
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  renderer.render(scene, cam);
  cx.drawImage(renderer.domElement, x, y);
  caption(x, y, label);
  scene.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); for (const m of [o.material].flat()) m.dispose(); } });
}
function caption(x: number, y: number, label: string): void {
  cx.font = '13px sans-serif'; cx.fillStyle = 'rgba(0,0,0,.6)'; cx.fillRect(x, y, cx.measureText(label).width + 10, 18);
  cx.fillStyle = '#fff'; cx.fillText(label, x + 5, y + 13);
}
async function ref(file: string, x: number, y: number, w: number, h: number, crop = 1, label = 'real photo'): Promise<void> {
  const im = new Image();
  im.src = `/ref/${file}`;
  await im.decode();
  const k = Math.min(im.width / w, im.height / h) * crop;
  cx.drawImage(im, (im.width - w * k) / 2, (im.height - h * k) / 2, w * k, h * k, x, y, w, h);
  caption(x, y, label);
}

/** Mean sRGB and SD (luma) of a rectangle of the page. */
function stat(x: number, y: number, w: number, h: number) {
  const d = cx.getImageData(x, y, w, h).data;
  let r = 0, g = 0, b = 0, l = 0, l2 = 0;
  const n = w * h;
  for (let i = 0; i < d.length; i += 4) {
    r += d[i]; g += d[i + 1]; b += d[i + 2];
    const v = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    l += v; l2 += v * v;
  }
  return { rgb: [r / n, g / n, b / n].map((v) => +v.toFixed(1)), sd: +Math.sqrt(Math.max(0, l2 / n - (l / n) ** 2)).toFixed(2), luma: +(l / n).toFixed(1) };
}

const PRINTED: PaperTypeId[] = ['cardstock', 'printer', 'glossy-photo', 'matte-photo', 'magazine', 'newspaper', 'kraft', 'watercolor', 'wrapping', 'vellum', 'parchment'];
const table = (scene: Scene, hex = '#7b5a3c'): void => {
  const m = new Mesh(new PlaneGeometry(400, 400), new MeshStandardMaterial({ color: hex, roughness: 0.6 }));
  m.receiveShadow = true;
  scene.add(m);
};

function still(id: PaperTypeId): Scene {
  const s = new Scene();
  const p = getPaperType(id);
  table(s);
  s.environment = room; s.environmentIntensity = 0.3;
  sun(s, [-0.55, 0.45, 0.7], 0.6);
  const base = paperMesh(sheet(62, 48, p.thicknessMm, flat), { paper: p, seed: 1, albedo: PRINTED.includes(id) ? print('#ffffff') : null });
  base.position.set(-2, 0, 0.02);
  const c = paperMesh(sheet(34, 13, p.thicknessMm, curl(-6, 13), 0.5), { paper: p, seed: 2, backLight: 0.5 });
  c.position.set(10, -13, p.thicknessMm + 0.06); c.rotation.z = 0.35;
  const f = paperMesh(sheet(26, 12, p.thicknessMm, fold(0, 62), 1.2), { paper: p, seed: 3, backLight: 0.5 });
  f.position.set(12, 14, p.thicknessMm + 0.06); f.rotation.z = -0.25;
  s.add(base, c, f);
  return s;
}

const shots: Record<string, () => Promise<unknown>> = {
  /** All 16 papers: printed sheet, curled strip, folded strip, oblique camera. */
  async papers() {
    const w = 460, h = 340;
    page(w * 4, h * 4);
    renderer.toneMapping = NoToneMapping;
    PAPER_TYPES.forEach((p, i) => {
      const cam = new PerspectiveCamera(24, w / h, 10, 1000);
      cam.up.set(0, 0, 1); cam.position.set(8, -118, 118); cam.lookAt(1, -1, 3);
      put(still(p.id), cam, (i % 4) * w, Math.floor(i / 4) * h, w, h, p.name);
    });
    return null;
  },
  /** 14 mm wide macro of every paper in raking light. */
  async macro() {
    const w = 360, h = 270;
    page(w * 4, h * 4);
    const res: Record<string, unknown> = {};
    PAPER_TYPES.forEach((p, i) => {
      const s = new Scene();
      s.environment = room; s.environmentIntensity = 0.3;
      sun(s, [-0.9, 0.3, 0.34], 1.5, 20, false);
      s.add(paperMesh(sheet(40, 40, p.thicknessMm, flat, 0.3), { paper: p, seed: 5 }));
      const cam = new OrthographicCamera(-7, 7, 7 * h / w, -7 * h / w, 1, 100);
      cam.position.z = 50;
      const x = (i % 4) * w, y = Math.floor(i / 4) * h;
      put(s, cam, x, y, w, h, p.name);
      res[p.id] = stat(x + 20, y + 30, w - 40, h - 50);
    });
    return res;
  },
  /** Uniform white surroundings: every matte sheet must show its own colour. */
  async furnace() {
    const w = 100;
    page(w * 16, w);
    const res: Record<string, unknown> = {};
    PAPER_TYPES.forEach((p, i) => {
      const s = new Scene();
      s.environment = white;
      s.add(paperMesh(sheet(90, 90, p.thicknessMm, flat), { paper: p, seed: 7 }));
      const cam = new OrthographicCamera(-40, 40, 40, -40, 1, 100);
      cam.position.z = 50;
      put(s, cam, i * w, 0, w, w, '');
      res[p.id] = { want: new Color(p.baseColor).getHexString().match(/../g)!.map((v) => parseInt(v, 16)), ...stat(i * w + 10, 24, 80, 70) };
    });
    return res;
  },
  /** The same spot at five zoom levels: mean colour and gloss must not drift. */
  async zoom() {
    const ids: PaperTypeId[] = ['construction', 'watercolor', 'glossy-photo', 'foil', 'glitter', 'kraft'];
    const w = 250;
    page(w * 5, w * ids.length);
    const res: Record<string, unknown> = {};
    ids.forEach((id, j) => {
      const row: unknown[] = [];
      [0.012, 0.04, 0.12, 0.3, 0.8].forEach((mmpx, i) => {
        const p = getPaperType(id);
        const s = new Scene();
        s.environment = room; s.environmentIntensity = 0.3;
        sun(s, [-0.5, 0.5, 0.6], 0.45, 120);
        s.add(paperMesh(sheet(210, 210, p.thicknessMm, flat, 0.4), { paper: p, seed: 9 }));
        const r = (mmpx * w) / 2;
        const cam = new OrthographicCamera(-r, r, r, -r, 1, 100);
        cam.position.z = 50;
        put(s, cam, i * w, j * w, w, w, `${id} ${mmpx} mm/px`);
        row.push(stat(i * w + 5, j * w + 25, w - 10, w - 30));
      });
      res[id] = row;
    });
    return res;
  },
  /** Light through the sheet: held up against a lamp, and tissue / vellum over a print. */
  async light() {
    const ids: PaperTypeId[] = ['printer', 'newspaper', 'parchment', 'tissue', 'vellum', 'cardstock'];
    const w = 330, h = 260;
    page(w * 6, h * 2);
    ids.forEach((id, i) => {
      const p = getPaperType(id);
      let s = new Scene();
      s.environment = room; s.environmentIntensity = 0.25;
      sun(s, [0.2, 0.3, -1], 1.6);
      const back = id === 'newspaper' || id === 'printer' ? print('#ffffff') : null;
      const m = paperMesh(sheet(60, 46, p.thicknessMm, flat), { paper: p, seed: 4, backLight: 1, backAlbedo: back });
      s.add(m);
      const block = new Mesh(new PlaneGeometry(14, 60), new MeshStandardMaterial({ color: '#222' }));
      block.position.set(16, 0, -6); block.rotation.y = Math.PI; block.castShadow = true;
      s.add(block);
      const cam = new OrthographicCamera(-33, 33, 26, -26, 1, 200);
      cam.position.z = 90;
      put(s, cam, i * w, 0, w, h, `${p.name}, lamp behind`);
      s = new Scene();
      s.environment = room; s.environmentIntensity = 0.3;
      sun(s, [-0.5, 0.5, 0.7], 0.6);
      table(s);
      const under = paperMesh(sheet(60, 46, 0.3, flat), { paper: getPaperType('cardstock'), seed: 1, albedo: print('#ffffff') });
      const over = paperMesh(sheet(40, 34, p.thicknessMm, flat, 0.3), { paper: p, seed: 6 });
      over.position.set(6, 2, 0.36); over.rotation.z = 0.12;
      s.add(under, over);
      const cam2 = cam.clone();
      put(s, cam2, i * w, h, w, h, `${p.name} over a print`);
    });
    return null;
  },
  /** Cut edges and backs, close: a stack of offset sheets. */
  async edges() {
    const ids: PaperTypeId[] = ['cardstock', 'construction', 'printer', 'cardboard', 'kraft', 'foil', 'watercolor', 'glossy-photo'];
    const w = 440, h = 300;
    page(w * 4, h * 2);
    ids.forEach((id, i) => {
      const p = getPaperType(id);
      const s = new Scene();
      s.environment = room; s.environmentIntensity = 0.3;
      sun(s, [-0.6, -0.4, 0.7], 0.6, 14);
      table(s, '#8a8580');
      for (let k = 0; k < 4; k++) {
        const m = paperMesh(sheet(20, 16, p.thicknessMm, k === 3 ? curl(-1, 7) : flat, 0.2), { paper: p, seed: k });
        m.position.set(k * 1.1, 6 + k * 0.9, 0.01 + k * (p.thicknessMm + 0.03));
        m.rotation.z = 0.35 - k * 0.09;
        s.add(m);
      }
      const cam = new PerspectiveCamera(16, w / h, 10, 300);
      cam.up.set(0, 0, 1); cam.position.set(0, -46, 34); cam.lookAt(1, 0, 0.8);
      put(s, cam, (i % 4) * w, Math.floor(i / 4) * h, w, h, `${p.name} ${p.thicknessMm} mm`);
    });
    return null;
  },
  /** Beside real photos: same framing width where the photo's scale is known. */
  async compare() {
    const w = 400, h = 290;
    const rows: [PaperTypeId, string, string, number, number, [number, number, number], number?][] = [
      // paper, sheet colour, photo, crop, field mm, lamp, env
      ['kraft', '#e5cea4', '14-paper-macro-textures/kraft__kraft-strip-flat__commons.jpg', 1, 60, [-0.2, 0.3, 1]],
      ['printer', '#e4e3ee', '14-paper-macro-textures/raking-light__coin-emboss-white-paper__flickr.jpg', 0.3, 11, [-0.95, 0.1, 0.25], 0.15],
      ['watercolor', '#fbf9ea', '14-paper-macro-textures/watercolour-paper__directional-tooth-scan__flickr.jpg', 0.45, 45, [-0.7, 0, 0.7], 0.5],
      ['construction', '#2f7a48', '08-paper-types/construction-paper__kids-cutout-collage-flowers__flickr.jpg', 0.4, 110, [-0.4, 0.5, 1]],
      ['foil', '#c9ccd2', '08-paper-types/metallic-foil__crinkled-flattened-foil__commons.jpg', 0.8, 60, [-0.4, 0.6, 1]],
      ['newspaper', '#a6a6a8', '14-paper-macro-textures/newsprint__grey-newsprint-fibre-macro__flickr.jpg', 0.5, 14, [-0.4, 0.5, 1]],
      ['cardboard', '#c59a6f', '14-paper-macro-textures/cardboard__kraft-liner-surface__flickr.jpg', 0.8, 60, [-0.3, 0.5, 1]],
      ['tissue', '#dfe0ea', '08-paper-types/tissue-paper__translucent-sheets-overlap__commons.jpg', 0.45, 120, [-0.6, 0.4, 0.6]],
    ];
    page(w * 4, h * 4);
    const res: Record<string, unknown> = {};
    for (let i = 0; i < rows.length; i++) {
      const [id, hex, file, crop, mm, dir, env] = rows[i];
      const x = (i % 2) * 2 * w, y = Math.floor(i / 2) * h;
      const s = new Scene();
      s.environment = room; s.environmentIntensity = 0.6 * (env ?? 0.5);
      const len = Math.hypot(...dir);
      sun(s, dir, (0.62 * (1 - (env ?? 0.5) * 0.7)) / (dir[2] / len), 90, id === 'tissue');
      if (id === 'tissue') table(s, '#c9a94a');
      const p = getPaperType(id);
      const m = paperMesh(sheet(150, 150, p.thicknessMm, flat, 0.1), { paper: p, seed: 12, sheetColor: hex, backLight: 0 });
      if (id === 'tissue') m.position.set(-55, 0, 0.05);
      s.add(m);
      const cam = new OrthographicCamera(-mm / 2, mm / 2, (mm / 2) * (h / w), (-mm / 2) * (h / w), 1, 200);
      cam.position.z = 90;
      put(s, cam, x, y, w, h, `render: ${p.name}, ${mm} mm wide`);
      await ref(file, x + w, y, w, h, crop);
      res[id] = { render: stat(x + 60, y + 60, 120, 160), photo: stat(x + w + 60, y + 60, 120, 160) };
    }
    return res;
  },
};
void ACESFilmicToneMapping; void MeshBasicMaterial;
(window as unknown as { __shots: typeof shots }).__shots = shots;
const q = new URLSearchParams(location.search).get('shot');
if (q && shots[q]) void shots[q]();
