/** Scene3D -> three.js objects: one mesh per sheet (front, back, wall materials) and its shadow caster, kept while nothing changes. */
import * as THREE from 'three';
import type { Scene3D, Sheet3D } from '../scene3d';
import { disposePaperTextures, type PaperPbr } from '../material';
import { paperMaterialsForSheet } from '../material/fromSheet';
import type { Decal3D } from './decals';
import { litBy } from './litMaterial';
import type { LightUniforms } from './lighting';

interface Look {
  materials: THREE.MeshPhysicalMaterial[];
  caster: THREE.ShaderMaterial | null;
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
 * Casts the shadow of a sheet that lets the share T of the light through (or what its film leaves): so many texels of the map stay
 * open. They change from pass to pass, so the average is a shadow of density 1 - T.
 */
function casterFor(pass: { value: number }, T: number, film: THREE.Texture | null): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    colorWrite: false,
    defines: { ...(T > 0 || film ? { GD_THIN: '' } : {}), ...(film ? { GD_FILM: '' } : {}) },
    uniforms: { gdPass: pass, gdT: { value: T }, gdFilm: { value: film } },
    vertexShader: 'varying vec2 vUvT; void main() { vUvT = uv; gl_Position = projectionMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vUvT; uniform float gdPass; uniform float gdT; uniform sampler2D gdFilm;
void main() {
#ifdef GD_THIN
  float t = gdT;
  #ifdef GD_FILM
  t = 1.0 - texture2D(gdFilm, vUvT).a;
  #endif
  float n = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy) + 5.588238 * gdPass, vec2(0.06711056, 0.00583715))));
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
    caster: s.castsShadow ? casterFor(pass, 0, t) : null,
    dispose: () => [m, none].forEach((o) => o.dispose()),
  };
}

function paperLook(s: Sheet3D, pass: { value: number }): Look {
  const p = paperMaterialsForSheet(s, { envDiffuse: false });
  const T = (p.front.userData.paperPbr as PaperPbr).transmittance;
  return { materials: [p.front, p.back, p.wall], caster: casterFor(pass, T >= 0.03 ? T : 0, null), dispose: () => p.dispose() };
}

export class SheetSet {
  readonly group = new THREE.Group();
  /** The shadow casters, a scene of their own. */
  readonly casters = new THREE.Scene();
  /** Pass number, for the open texels of thin sheets. */
  readonly pass = { value: 0 };
  private entries = new Map<string, Entry>();

  constructor(private u: LightUniforms) {
    this.casters.matrixWorldAutoUpdate = false;
  }

  /** Returns true when something changed. */
  sync(s: Scene3D, films: Map<string, Decal3D>): boolean {
    let changed = false;
    const seen = new Set<string>();
    s.sheets.forEach((sheet, order) => {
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
    for (const [id, e] of this.entries)
      if (!seen.has(id)) {
        this.drop(id, e);
        changed = true;
      }
    return changed;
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
