/** Scene3D -> three.js objects: one mesh per sheet (front, back, wall materials) and its shadow caster, kept while nothing changes. */
import * as THREE from 'three';
import type { Scene3D, Sheet3D } from '../scene3d';
import { disposePaperTextures, type PaperPbr } from '../material';
import { paperMaterialsForSheet } from '../material/fromSheet';
import type { Decal3D } from './decals';
import { litBy } from './litMaterial';
import { casterFor, FILM_AT, glowFor, sharpUniforms, type FaceColour, type Look } from './look';
import { inkMaterial, inkTextures, type InkTextures } from './inks';
import { park, solidGeometry, solidLook } from './solidLook';
import type { LightUniforms } from './lighting';
import { flawless, sheetNature } from '../../sheet/nature';
import type { Shape } from './held';
import { quickGeometry, quickPlan, type QuickPlan } from './pomQuick';
import type { Project } from '../../model/types';

interface Entry {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material[]>;
  shadow: THREE.Mesh<THREE.BufferGeometry, THREE.Material> | null;
  /** In the map of what glows from behind; papers only. */
  glow?: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  meshVersion: string;
  key: string;
  look: Look;
  bytes: number;
  /** The geometry as built, while a copy that the hand holds is drawn instead (held.ts); and that copy. */
  home?: THREE.BufferGeometry;
  away?: THREE.BufferGeometry;
  /** Part of a pom-pom that stands on the card (not a handle's): it has a lighter copy while things move (pomQuick.ts). */
  pom?: { part: 'inside' | 'fur' | 'film'; tinsel: boolean };
  /** That copy, made when first asked for: per geometry it is made from (as built, or where a hand has it), and the one it stands in for. */
  quick?: { plan: QuickPlan | null; made: { src: THREE.BufferGeometry; version: number; g: THREE.BufferGeometry }[]; was?: THREE.BufferGeometry };
}

/** Meshes the hand holds, by sheet or solid id, and a name for where they are (held.ts). */
export interface Held {
  key: string;
  shapes: Map<string, Shape>;
}

function geometryOf(s: Sheet3D): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const m = s.mesh;
  g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
  g.setAttribute('aPaperMm', new THREE.BufferAttribute(m.paperMm, 2));
  g.setAttribute('aEdgeMm', new THREE.BufferAttribute(m.edgeMm, 1));
  if (m.inkXY) g.setAttribute('aInkXY', new THREE.BufferAttribute(m.inkXY, 2));
  if (m.nearFire) g.setAttribute('aNearFire', new THREE.BufferAttribute(m.nearFire, 1));
  if (m.onLeaf) g.setAttribute('aLeaf', new THREE.BufferAttribute(m.onLeaf, 4));
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  m.groups.forEach((q, i) => g.addGroup(q.start, q.count, i));
  return g;
}

/** Tape, glue or glitter: the painted film, lit. Its colour is stored premultiplied, so it is added to what shows through. */
function filmLook(s: Sheet3D, film: Decal3D, pass: { value: number }): Look {
  const t = new THREE.ExternalTexture(film.tex);
  const part = film.sharp && new THREE.ExternalTexture(film.sharp.tex);
  const sharp = sharpUniforms(t, part && { ...film.sharp!, tex: part });
  const m = new THREE.MeshPhysicalMaterial({
    map: t, transparent: true, depthWrite: false, roughness: 0.55, specularIntensity: 0,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    // (films in the same place lie at the same height: the later one wins)
    polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -4,
  });
  // a clear sticker is vinyl: the room and the lamps shine on it, bare film and ink alike
  if (s.piece?.look.paper.clearFilm) {
    m.clearcoat = Math.min(1, 0.35 + s.material.gloss);
    m.clearcoatRoughness = 0.45 - 0.35 * s.material.gloss;
  }
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, sharp);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_pars_fragment>', `#include <map_pars_fragment>\n${FILM_AT}`)
      .replace('#include <map_fragment>', 'diffuseColor *= gdFilmAt(texture2D(map, vMapUv), vMapUv);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', `if (diffuseColor.a < 0.002) discard;${m.clearcoat ? '\ndiffuseColor.rgb = max(diffuseColor.rgb - 0.04 * diffuseColor.a, 0.0); // (its flat picture has the sheen of the standard renderer in it)' : ''}`).replace('#include <premultiplied_alpha_fragment>', '');
  };
  m.customProgramCacheKey = () => `gluesday-film-3-${m.clearcoat > 0}`;
  const none = new THREE.MeshPhysicalMaterial({ visible: false });
  return {
    materials: [m, none, none],
    caster: s.castsShadow ? casterFor(pass, t, undefined, sharp) : null,
    dispose: () => [m, none].forEach((o) => o.dispose()),
  };
}

function paperLook(s: Sheet3D, pass: { value: number }, card: Project | null): Look {
  // (a card made since Project.burnedAs shows in 3D paper that it was crumpled or is old, as in the other views)
  const own = s.kind === 'card' && card?.burnedAs ? { wrinkle: 0.65 * card.background.paper.wrinkle, aging: card.background.paper.aging } : {};
  const p = paperMaterialsForSheet(s, { envDiffuse: false, ...own, texture: card?.finish.paperTexture,natureOf: card ? (paper, colour) => sheetNature(card, paper, colour) : undefined });
  for (const m of [p.front, p.back]) m.defines = { ...m.defines, GD_GAIN: '1.05' };
  return { materials: [p.front, p.back, p.wall], caster: casterFor(pass, null, p.front.userData.paperUniforms as FaceColour), through: throughOf(p.front), dispose: () => p.dispose() };
}

/** Light through an unprinted sheet: the same line as in the material's shader (glsl.ts pTrans). */
export function throughOf(front: THREE.Material): THREE.Color | undefined {
  const p = front.userData.paperPbr as PaperPbr;
  if (p.transmittance < 0.03) return undefined;
  const c = (front.userData.paperUniforms.pSheetCol.value as THREE.Color).toArray();
  return new THREE.Color().fromArray(c.map((v) => p.transmittance * Math.min(1, Math.max(0, v / 0.9)) ** p.dyePower));
}

/**
 * The card's draw goes to the graphics card on its own. On an Adreno (Windows on ARM, Direct3D 11 under ANGLE) that other programs use
 * at the same time, the piece drawn right after the card in the same batch now and then wrote a wrong alpha (0 or +-65504 in blocks; its
 * colour right, although the shader writes 1.0): the picture showed that piece in black, white and its own colour, like bricks
 * (docs/research/stray-texture). A flush here cured it there in every try; it costs some per cent of a 3D paper picture.
 */
export const afterCard = (r: THREE.WebGLRenderer): void => r.getContext().flush();

/**
 * Whether every triangle of [start, start + count) of an index faces away from a camera that looks straight down (counter-clockwise
 * from above is facing it: three.js's front). Such a part, drawn one-sided, gives no pixel in a picture from above. Nearly edge-on
 * counts as facing up.
 */
export function facesDown(pos: ArrayLike<number>, index: ArrayLike<number>, start: number, count: number): boolean {
  for (let t = start; t + 2 < start + count; t += 3) {
    const a = 3 * index[t], b = 3 * index[t + 1], c = 3 * index[t + 2];
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1];
    // (all but edge-on: the chip rounds the corners in 32 bits, to about 1e-7 of how far they are from 0, and must not find it facing up)
    const far = 1 + Math.max(Math.abs(pos[a]), Math.abs(pos[a + 1]), Math.abs(pos[b]), Math.abs(pos[b + 1]), Math.abs(pos[c]), Math.abs(pos[c + 1]));
    if (!(ux * vy - uy * vx < -1e-5 * far * (Math.abs(ux) + Math.abs(uy) + Math.abs(vx) + Math.abs(vy)))) return false;
  }
  return true;
}

/** The groups of a geometry that face down (facesDown), kept while its positions are the same. */
const downOf = new WeakMap<THREE.BufferGeometry, { version: number; parts: number[] }>();
function downParts(g: THREE.BufferGeometry): number[] {
  const p = g.attributes.position as THREE.BufferAttribute, ix = g.index, had = downOf.get(g);
  if (had && had.version === p.version) return had.parts;
  const parts = ix ? g.groups.flatMap((q, i) => (facesDown(p.array, ix.array, q.start, q.count) ? [i] : [])) : [];
  downOf.set(g, { version: p.version, parts });
  return parts;
}

/** Drawn instead of a part that gives no pixel (SheetSet.hideDown). */
const skipped = new THREE.MeshBasicMaterial({ visible: false });

export class SheetSet {
  readonly group = new THREE.Group();
  /** The shadow casters, a scene of their own. */
  readonly casters = new THREE.Scene();
  /** The papers again, with what each lets through. */
  private readonly glows = new THREE.Scene();
  private readonly blocks: THREE.ShaderMaterial;
  /** What the painted films look like, for what is drawn from their coverage. */
  filmKey = '';
  private readonly pass = { value: 0 };
  /** All in one flat stack (Scene3D.flatGlow). */
  private flat = true;
  private entries = new Map<string, Entry>();
  private inks = new Map<string, { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material[]>; material: THREE.Material; version: string; key: string }>();
  /** By piece version: writing across several sheets is one picture. */
  private inkTex = new Map<string, InkTextures>();
  private readonly nothing = new THREE.MeshBasicMaterial({ visible: false });

  constructor(private u: LightUniforms) {
    this.blocks = glowFor(new THREE.Color(0, 0, 0), u.gdLeaves);
    this.casters.matrixWorldAutoUpdate = this.glows.matrixWorldAutoUpdate = false;
  }

  /** Where the hand had what it held in the last picture: held.ts. */
  private heldAs = '';

  private put(e: Entry, g: THREE.BufferGeometry): void {
    for (const o of [e.mesh, e.shadow, e.glow]) if (o) o.geometry = g;
  }

  /** Draws the meshes named in `held` where the hand has them: copies, the built ones stay as they are. */
  private hold(held: Held): void {
    for (const [id, shape] of held.shapes) {
      const e = this.entries.get(id);
      if (!e) continue;
      const home = e.mesh.geometry;
      if (!e.away) {
        e.away = home.clone();
        // (ink on it reads where its points were)
        if (!home.hasAttribute('aInkXY')) {
          const p = home.getAttribute('position').array as Float32Array;
          e.away.setAttribute('aInkXY', new THREE.BufferAttribute(Float32Array.from({ length: (2 * p.length) / 3 }, (_, i) => p[3 * (i >> 1) + (i & 1)]), 2));
        }
      }
      for (const [name, made] of [['position', shape.position], ['normal', shape.normal]] as const) {
        const a = e.away.getAttribute(name) as THREE.BufferAttribute;
        (a.array as Float32Array).set(made);
        a.needsUpdate = true;
      }
      e.home = home;
      this.put(e, e.away);
    }
  }

  /** What each sheet is painted with, by id: a key that changes with its look (its film, or its paper). */
  looks(): Map<string, string> {
    return new Map([...this.entries].map(([id, e]) => [id, e.key]));
  }

  /** Returns true when something changed. */
  sync(scene: Scene3D, films: Map<string, Decal3D>, card: Project | null = null, held: Held | null = null): boolean {
    const kind = card ? `${card.id} ${flawless(card)}` : '';
    let changed = this.flat !== (scene.flatGlow !== false) || this.heldAs !== (held?.key ?? '');
    this.heldAs = held?.key ?? '';
    for (const e of this.entries.values()) if (e.home) {
      this.put(e, e.home);
      e.home = undefined;
    }
    this.flat = scene.flatGlow !== false;
    this.filmKey = [...films.values()].map((f) => f.key).join();
    const seen = new Set<string>();
    scene.sheets.forEach((sheet, order) => {
      const film = films.get(sheet.id);
      if (sheet.material.decal && !film) return;
      seen.add(sheet.id);
      const key = film ? film.key : `${sheet.materialVersion} ${kind} ${card?.finish.paperTexture ?? 1}`;
      let e = this.entries.get(sheet.id);
      if (!e || e.key !== key || e.meshVersion !== sheet.meshVersion) {
        changed = true;
        const geometry = e && e.meshVersion === sheet.meshVersion ? e.mesh.geometry : geometryOf(sheet);
        const look = e && e.key === key ? e.look : film ? filmLook(sheet, film, this.pass) : paperLook(sheet, this.pass, card);
        if (e) {
          this.group.remove(e.mesh);
          if (e.shadow) this.casters.remove(e.shadow);
          this.dropGlow(e);
          if (e.mesh.geometry !== geometry) e.mesh.geometry.dispose();
          e.away?.dispose();
          if (e.look !== look) this.freeLook(e.look);
        }
        const mesh: Entry['mesh'] = new THREE.Mesh(geometry, look.materials.map((m) => litBy(m, this.u)));
        const shadow = look.caster ? new THREE.Mesh(geometry, look.caster) : null;
        const glow = film ? undefined : new THREE.Mesh(geometry, look.through ? glowFor(look.through, this.u.gdLeaves) : this.blocks);
        for (const o of [mesh, shadow, glow]) {
          if (!o) continue;
          o.frustumCulled = false;
          o.matrixAutoUpdate = false;
        }
        // (a camera of layer k + 1 sees leaf k only: ring.ts, lighting.ts)
        const leaf = sheet.mesh.onLeaf?.[2] ?? 0;
        for (const o of [shadow, glow]) if (o && leaf) o.layers.enable(leaf);
        mesh.userData.film = !!film;
        if (sheet.kind === 'card') mesh.onAfterRender = afterCard;
        this.group.add(mesh);
        if (shadow) this.casters.add(shadow);
        if (glow) this.glows.add(glow);
        e = { mesh, shadow, glow, look, key, meshVersion: sheet.meshVersion, bytes: (sheet.material.albedo?.data.byteLength ?? 0) * 1.33 };
        this.entries.set(sheet.id, e);
      }
      e.mesh.renderOrder = order;
      // (light goes through a thin sheet: less of an edge shadow)
      (e.shadow?.material as THREE.ShaderMaterial | undefined)?.uniforms.gdTop.value.set(order + 1, 1 - sheet.material.translucency * (sheet.kind === 'tape' ? 0 : 1));
    });
    for (const s of scene.solids) {
      seen.add(s.id);
      const old = this.entries.get(s.id);
      const order = (s.above ?? scene.sheets.length) - 0.5;
      if (old) old.mesh.renderOrder = order;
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
      mesh.renderOrder = order;
      // (fibres take no part in the height picture, as the films)
      if (s.skin?.part === 'fuzz') mesh.userData.film = true;
      this.group.add(mesh);
      this.casters.add(shadow);
      this.entries.set(s.id, { mesh, shadow, look, key: '', meshVersion: s.meshVersion, bytes: 0, ...(s.pom && !s.stem ? { pom: { part: s.pom.part, tinsel: s.pom.tinsel } } : {}) });
    }
    for (const [id, e] of this.entries)
      if (!seen.has(id)) {
        this.drop(id, e);
        changed = true;
      }
    // (a copy that is no longer held goes)
    for (const [id, e] of this.entries) if (e.away && !held?.shapes.has(id)) {
      e.away.dispose();
      e.away = undefined;
    }
    if (held) this.hold(held);
    return this.syncInks(scene) || changed;
  }

  private syncInks(scene: Scene3D): boolean {
    let changed = false;
    const seen = new Set<string>();
    scene.inks.forEach((q, i) => {
      const host = this.entries.get(q.sheet);
      if (!host) return;
      seen.add(q.id);
      const { version } = q.piece;
      const moved = host.mesh.geometry.hasAttribute('aInkXY');
      const key = [version, ...q.toUv, q.opacity, ...q.under, moved].join('|');
      let e = this.inks.get(q.id);
      if (e?.key !== key) {
        changed = true;
        if (e) this.dropInk(q.id, e);
        let t = this.inkTex.get(version);
        if (!t) this.inkTex.set(version, (t = inkTextures(q.piece)));
        const { material, lit } = inkMaterial(q, t, moved);
        if (lit) litBy(material as THREE.MeshPhysicalMaterial, this.u);
        const mesh = new THREE.Mesh(host.mesh.geometry, [material, this.nothing, this.nothing]);
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        // (no part in the height picture, as the films)
        mesh.userData.film = true;
        this.group.add(mesh);
        this.inks.set(q.id, (e = { mesh, material, version, key }));
      }
      if (e.mesh.geometry !== host.mesh.geometry) {
        e.mesh.geometry = host.mesh.geometry;
        changed = true;
      }
      // after its sheet and before the next one; later strokes over earlier ones
      e.mesh.renderOrder = q.above - 0.4 + (0.3 * i) / scene.inks.length;
    });
    for (const [id, e] of this.inks)
      if (!seen.has(id)) {
        this.dropInk(id, e);
        changed = true;
      }
    const used = new Set([...this.inks.values()].map((e) => e.version));
    for (const [v, t] of this.inkTex)
      if (!used.has(v)) {
        t.ink.dispose();
        t.map.dispose();
        this.inkTex.delete(v);
      }
    return changed;
  }

  private dropInk(id: string, e: { mesh: THREE.Object3D; material: THREE.Material }): void {
    this.group.remove(e.mesh);
    e.material.dispose();
    this.inks.delete(id);
  }

  /** The sheets alone, writing their height and place in the stack (ring.ts). */
  asTops = (draw: (s: THREE.Scene) => void): void => {
    const code = this.u.gdLeaves.value > 0 ? -2 : -1;
    const all = [...this.entries.values()].filter((e) => e.shadow);
    const pass = this.pass.value;
    const set = (on: boolean) => {
      for (const { shadow } of all) {
        const m = shadow!.material as THREE.ShaderMaterial;
        if (m.uniforms.gdTop) {
          m.colorWrite = on;
          m.side = on ? THREE.DoubleSide : THREE.BackSide;
        } else shadow!.visible = !on;
      }
      this.pass.value = on ? code : pass;
    };
    set(true);
    draw(this.casters);
    set(false);
  };

  /**
   * A picture from straight above (the top-down passes, never the shadow maps: those draw the casters): the parts that face down and
   * are drawn one-sided give no pixel there, but cost their vertices and a call each, so they are left out (on: true) and put back
   * (on: false). Only where the mesh is not turned over or tilted by its matrix.
   */
  hideDown(on: boolean): void {
    if (!on) {
      for (const [mesh, i, m] of this.hidden) mesh.material[i] = m;
      this.hidden = [];
      return;
    }
    for (const e of this.entries.values()) {
      const { mesh } = e;
      mesh.updateWorldMatrix(true, false);
      const w = mesh.matrixWorld.elements;
      // (seen along z the matrix may only move, scale and turn the mesh in its plane: no tilt into xy, no mirror)
      if (!Array.isArray(mesh.material) || w[8] !== 0 || w[9] !== 0 || !(w[0] * w[5] - w[4] * w[1] > 0)) continue;
      for (const i of downParts(mesh.geometry)) {
        const g = mesh.geometry.groups[i], m = mesh.material[g.materialIndex ?? i];
        if (m && m.visible && m.side === THREE.FrontSide) (this.hidden.push([mesh, g.materialIndex ?? i, m]), (mesh.material[g.materialIndex ?? i] = skipped));
      }
    }
  }
  private hidden: [THREE.Mesh<THREE.BufferGeometry, THREE.Material[]>, number, THREE.Material][] = [];

  /** Whether a pom-pom stands on the card (quickPoms has something to do). */
  get hasPoms(): boolean {
    for (const e of this.entries.values()) if (e.pom) return true;
    return false;
  }

  /**
   * On: pom-poms are drawn from their lighter copies (pomQuick.ts), in colour, in the height picture and in the shadow maps, until it is
   * called with off, which puts back what was drawn before, the very same geometry. Only round passes on screen while things move.
   */
  quickPoms(on: boolean): void {
    for (const e of this.entries.values()) {
      if (!e.pom || !e.shadow) continue;
      if (!on) {
        if (e.quick?.was) (e.mesh.geometry = e.shadow.geometry = e.quick.was), (e.quick.was = undefined);
        continue;
      }
      if (e.quick?.was) continue;
      const full = e.mesh.geometry, pos = full.getAttribute('position') as THREE.BufferAttribute;
      const q = (e.quick ??= { plan: quickPlan(e.pom.part, e.pom.tinsel, full.index!.array as Uint32Array, pos.array as Float32Array), made: [] });
      if (!q.plan) continue;
      // (copies of geometries no longer drawn go: one as built and one where the hand has it are kept)
      q.made = q.made.filter((m) => [full, e.home, e.away].includes(m.src) || (m.g.dispose(), false));
      let m = q.made.find((x) => x.src === full);
      if (!m) q.made.push((m = { src: full, version: -1, g: new THREE.BufferGeometry() }));
      if (m.version !== pos.version) (quickGeometry(q.plan, full, m.g), (m.version = pos.version));
      q.was = full;
      e.mesh.geometry = e.shadow.geometry = m.g;
    }
  }

  /** Before the shadow maps of pass `n`. */
  startPass(n: number): void {
    this.pass.value = n;
  }

  /** The sheets with what they let through, for the glow map; null when nothing here lets light through. */
  get glowing(): THREE.Scene | null {
    if (!this.flat) return null;
    for (const e of this.entries.values()) if (e.look.through) return this.glows;
    return null;
  }

  private dropGlow(e: Entry): void {
    if (!e.glow) return;
    this.glows.remove(e.glow);
    if (e.glow.material !== this.blocks) e.glow.material.dispose();
  }

  /**
   * The slanted cut of the card itself. Where the picture ends at the card's edge it would be a thin dark frame: there the card's colour
   * goes on to the border instead.
   */
  showCardEdge(on: boolean): void {
    const wall = this.entries.get('card')?.mesh.material[2];
    if (wall) wall.visible = on;
  }

  /** Films take no part in the height picture. */
  showFilms(on: boolean): void {
    for (const e of this.entries.values()) if (e.mesh.userData.film) e.mesh.visible = on;
    for (const e of this.inks.values()) e.mesh.visible = on;
  }

  get bytes(): number {
    let n = 0;
    for (const t of this.inkTex.values()) n += 2 * 1.33 * t.ink.image.data!.byteLength;
    for (const e of this.entries.values()) {
      n += e.bytes + (e.mesh.geometry.index?.array.byteLength ?? 0);
      for (const a of Object.values(e.mesh.geometry.attributes)) n += (a as THREE.BufferAttribute).array.byteLength;
    }
    return n;
  }

  private freeLook(l: Look): void {
    l.dispose();
    // (kept a while as the looks are: glue that settles or is dragged has a new caster in each frame, compiled again if freed)
    if (l.caster) park(l.caster);
  }

  private drop(id: string, e: Entry): void {
    this.group.remove(e.mesh);
    if (e.shadow) this.casters.remove(e.shadow);
    this.dropGlow(e);
    e.mesh.geometry.dispose();
    e.away?.dispose();
    e.home?.dispose();
    if (e.quick?.was) e.quick.was.dispose();
    for (const m of e.quick?.made ?? []) m.g.dispose();
    this.freeLook(e.look);
    this.entries.delete(id);
  }

  dispose(): void {
    for (const [id, e] of [...this.inks]) this.dropInk(id, e);
    for (const t of this.inkTex.values()) [t.ink, t.map].forEach((q) => q.dispose());
    this.inkTex.clear();
    this.nothing.dispose();
    for (const [id, e] of [...this.entries]) this.drop(id, e);
    this.blocks.dispose();
    disposePaperTextures();
  }
}
