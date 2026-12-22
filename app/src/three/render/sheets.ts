/** Scene3D -> three.js objects: one mesh per sheet (front, back, wall materials) and its shadow caster, kept while nothing changes. */
import * as THREE from 'three';
import type { Scene3D, Sheet3D, Solid3D } from '../scene3d';
import { disposePaperTextures, type PaperPbr } from '../material';
import { paperMaterialsForSheet } from '../material/fromSheet';
import type { Decal3D } from './decals';
import { hash01 } from '../../render/util';
import { litBy } from './litMaterial';
import type { LightUniforms } from './lighting';

interface Look {
  materials: THREE.MeshPhysicalMaterial[];
  caster: THREE.ShaderMaterial | null;
  /** Share of the light the whole sheet lets through (tissue, vellum, thin print paper). */
  open?: number;
  dispose(): void;
}

interface Entry {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material[]>;
  shadow: THREE.Mesh<THREE.BufferGeometry, THREE.Material> | null;
  meshVersion: string;
  key: string;
  look: Look;
  bytes: number;
}

function geometryOf(s: Sheet3D): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const m = s.mesh;
  g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
  g.setAttribute('aPaperMm', new THREE.BufferAttribute(m.paperMm, 2));
  g.setAttribute('aEdgeMm', new THREE.BufferAttribute(m.edgeMm, 1));
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  m.groups.forEach((q, i) => g.addGroup(q.start, q.count, i));
  return g;
}

/**
 * Casts the shadow of a sheet. A painted film lets light through where it is thin: so many texels of the map stay open there. They
 * change from pass to pass, so the average is a shadow of the film's density.
 */
function casterFor(pass: { value: number }, film: THREE.Texture | null): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    colorWrite: false,
    defines: film ? { GD_FILM: '' } : {},
    uniforms: { gdPass: pass, gdFilm: { value: film } },
    vertexShader: 'varying vec2 vUvT; void main() { vUvT = uv; gl_Position = projectionMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUvT; uniform float gdPass; uniform sampler2D gdFilm;
void main() {
#ifdef GD_FILM
  float t = 1.0 - texture2D(gdFilm, vUvT).a;
  // (golden-ratio steps: after any number of passes each texel was open for its share of them)
  float n = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))) + 0.61803399 * gdPass);
  if (n < t) discard;
#endif
  gl_FragColor = vec4(1.0);
}`,
  });
}

/** Tape, glue or glitter: the painted film, lit. Its colour is stored premultiplied, so it is added to what shows through. */
function filmLook(s: Sheet3D, film: Decal3D, pass: { value: number }): Look {
  const t = new THREE.ExternalTexture(film.tex);
  const m = new THREE.MeshPhysicalMaterial({
    map: t, transparent: true, depthWrite: false, roughness: 0.55, specularIntensity: 0,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    // (films in the same place lie at the same height: the later one wins)
    polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -4,
  });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', 'if (diffuseColor.a < 0.002) discard;').replace('#include <premultiplied_alpha_fragment>', '');
  };
  m.customProgramCacheKey = () => 'gluesday-film-1';
  const none = new THREE.MeshPhysicalMaterial({ visible: false });
  return {
    materials: [m, none, none],
    caster: s.castsShadow ? casterFor(pass, t) : null,
    dispose: () => [m, none].forEach((o) => o.dispose()),
  };
}

function paperLook(s: Sheet3D, pass: { value: number }): Look {
  const p = paperMaterialsForSheet(s, { envDiffuse: false });
  const T = (p.front.userData.paperPbr as PaperPbr).transmittance;
  return { materials: [p.front, p.back, p.wall], caster: casterFor(pass, null), open: T >= 0.03 ? T : 0, dispose: () => p.dispose() };
}

function solidLook(s: Solid3D, pass: { value: number }): Look {
  const m = new THREE.MeshPhysicalMaterial({ color: new THREE.Color().setRGB(...s.color, THREE.LinearSRGBColorSpace), roughness: s.roughness, ior: s.ior });
  return { materials: [m], caster: casterFor(pass, null), dispose: () => m.dispose() };
}

function solidGeometry(s: Solid3D): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(s.mesh.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(s.mesh.normal, 3));
  g.setIndex(new THREE.BufferAttribute(s.mesh.index, 1));
  g.addGroup(0, s.mesh.index.length, 0);
  return g;
}

/** Golden-ratio steps from a start of the sheet's own: any run of passes has its share of open ones, and two sheets differ. */
export function openIn(pass: number, T: number, id: string): boolean {
  const v = hash01(id, 'open') + pass * 0.6180339887498949;
  return v - Math.floor(v) < T;
}

export class SheetSet {
  readonly group = new THREE.Group();
  /** The shadow casters, a scene of their own. */
  readonly casters = new THREE.Scene();
  private readonly pass = { value: 0 };
  private entries = new Map<string, Entry>();

  constructor(private u: LightUniforms) {
    this.casters.matrixWorldAutoUpdate = false;
  }

  /** Returns true when something changed. */
  sync(scene: Scene3D, films: Map<string, Decal3D>): boolean {
    let changed = false;
    const seen = new Set<string>();
    scene.sheets.forEach((sheet, order) => {
      const film = films.get(sheet.id);
      if (sheet.material.decal && !film) return;
      seen.add(sheet.id);
      const key = film ? film.key : sheet.materialVersion;
      let e = this.entries.get(sheet.id);
      if (!e || e.key !== key || e.meshVersion !== sheet.meshVersion) {
        changed = true;
        const geometry = e && e.meshVersion === sheet.meshVersion ? e.mesh.geometry : geometryOf(sheet);
        const look = e && e.key === key ? e.look : film ? filmLook(sheet, film, this.pass) : paperLook(sheet, this.pass);
        if (e) {
          this.group.remove(e.mesh);
          if (e.shadow) this.casters.remove(e.shadow);
          if (e.mesh.geometry !== geometry) e.mesh.geometry.dispose();
          if (e.look !== look) this.freeLook(e.look);
        }
        const mesh: Entry['mesh'] = new THREE.Mesh(geometry, look.materials.map((m) => litBy(m, this.u)));
        const shadow = look.caster ? new THREE.Mesh(geometry, look.caster) : null;
        for (const o of [mesh, shadow]) {
          if (!o) continue;
          o.frustumCulled = false;
          o.matrixAutoUpdate = false;
        }
        mesh.userData.film = !!film;
        this.group.add(mesh);
        if (shadow) this.casters.add(shadow);
        e = { mesh, shadow, look, key, meshVersion: sheet.meshVersion, bytes: (sheet.material.albedo?.data.byteLength ?? 0) * 1.33 };
        this.entries.set(sheet.id, e);
      }
      e.mesh.renderOrder = order;
    });
    for (const s of scene.solids) {
      seen.add(s.id);
      const old = this.entries.get(s.id);
      if (old?.meshVersion === s.meshVersion) continue;
      changed = true;
      if (old) this.drop(s.id, old);
      const geometry = solidGeometry(s), look = solidLook(s, this.pass);
      const mesh: Entry['mesh'] = new THREE.Mesh(geometry, look.materials.map((m) => litBy(m, this.u)));
      const shadow = new THREE.Mesh(geometry, look.caster!);
      for (const o of [mesh, shadow]) {
        o.frustumCulled = false;
        o.matrixAutoUpdate = false;
      }
      this.group.add(mesh);
      this.casters.add(shadow);
      this.entries.set(s.id, { mesh, shadow, look, key: '', meshVersion: s.meshVersion, bytes: 0 });
    }
    for (const [id, e] of this.entries)
      if (!seen.has(id)) {
        this.drop(id, e);
        changed = true;
      }
    return changed;
  }

  /**
   * Before the shadow maps of pass `n`: a sheet that lets the share T through casts no shadow in that share of the passes. The mean is
   * an even shadow of density 1 - T, without any pattern.
   */
  startPass(n: number): void {
    this.pass.value = n;
    for (const [id, e] of this.entries) if (e.shadow && e.look.open) e.shadow.visible = !openIn(n, e.look.open, id);
  }

  /** Films take no part in the height picture. */
  showFilms(on: boolean): void {
    for (const e of this.entries.values()) if (e.mesh.userData.film) e.mesh.visible = on;
  }

  get bytes(): number {
    let n = 0;
    for (const e of this.entries.values()) {
      n += e.bytes + (e.mesh.geometry.index?.array.byteLength ?? 0);
      for (const a of Object.values(e.mesh.geometry.attributes)) n += (a as THREE.BufferAttribute).array.byteLength;
    }
    return n;
  }

  private freeLook(l: Look): void {
    l.dispose();
    l.caster?.dispose();
  }

  private drop(id: string, e: Entry): void {
    this.group.remove(e.mesh);
    if (e.shadow) this.casters.remove(e.shadow);
    e.mesh.geometry.dispose();
    this.freeLook(e.look);
    this.entries.delete(id);
  }

  dispose(): void {
    for (const [id, e] of [...this.entries]) this.drop(id, e);
    disposePaperTextures();
  }
}
