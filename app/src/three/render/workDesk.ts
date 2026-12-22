/**
 * The work mat on its table in the tilted view: the mat of the straight-down view (render/deskSheet.ts paints it, light and all) on a body of
 * 3 mm, the table round it going over into the quiet dark. What the light of the 3D picture adds is only the shadow of what stands on it.
 */
import * as THREE from 'three';
import { matMesh, paintDesk, type DeskRect } from '../../render/deskSheet';
import type { GLKit } from '../../render/glkit';
import { DESK_POST_DEFAULT, type DeskLight } from '../../render/shaders/desk';
import type { WorkSurface } from '../../render/workSurface';
import { litBy } from './litMaterial';
import type { LightUniforms } from './lighting';

/** The table goes over into the dark round it, mm from the middle of the card, once the view is tilted. */
export const FADE_MM = [420, 900] as const;
export const ROUND_IT = [0.045, 0.04, 0.035] as const;
/** Share of that at a tilt (degrees): straight down there is no far end of the table. */
export const fadeAt = (tiltDeg: number): number => {
  const k = Math.min(1, Math.max(0, tiltDeg / 25));
  return k * k * (3 - 2 * k);
};

const linear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

const TO_LINEAR_VS = `#version 300 es
layout(location=0) in vec2 a_unit;
void main() { gl_Position = vec4(a_unit * 2.0 - 1.0, 0.0, 1.0); }`;
/** (the target is an sRGB picture: the graphics card encodes what is written) */
const TO_LINEAR_FS = `#version 300 es
precision highp float;
uniform sampler2D u_pic;
out vec4 o;
void main() {
  vec3 c = texelFetch(u_pic, ivec2(gl_FragCoord.xy), 0).rgb;
  o = vec4(mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)), 1.0);
}`;

/** One painted part: 0 the mat, 1 the table near it, 2 the rest of the table. */
interface Part { mesh: THREE.Mesh; map: { value: THREE.Texture | null }; tex: WebGLTexture | null }

export class WorkDesk {
  readonly group = new THREE.Group();
  /** Memory of the painted pictures. */
  bytes = 0;
  private parts: Part[];
  private key = '';
  private fade = { value: new THREE.Vector3() };
  private vignette = { value: new THREE.Vector3(1, 1, 0) };

  constructor(private kit: GLKit, u: LightUniforms) {
    this.group.matrixAutoUpdate = false;
    this.group.visible = false;
    this.parts = [0, 1, 2].map((): Part => {
      const map = { value: null as THREE.Texture | null };
      const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.8 });
      m.defines = { ...m.defines, GD_SHARE: '' };
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, { gdSheet: map, gdFade: this.fade, gdVignette: this.vignette });
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aSheet; attribute vec4 aPlain; varying vec2 gdSheetAt; varying vec4 gdPlain; varying vec2 gdMm;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\ngdSheetAt = aSheet; gdPlain = aPlain; gdMm = position.xy;');
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec2 gdSheetAt; varying vec4 gdPlain; varying vec2 gdMm; uniform sampler2D gdSheet; uniform vec3 gdFade; uniform vec3 gdVignette;')
          .replace('#include <color_fragment>', 'diffuseColor.rgb = gdPlain.a > 0.5 ? gdPlain.rgb : texture2D(gdSheet, gdSheetAt).rgb;')
          .replace('#include <opaque_fragment>', `outgoingLight = diffuseColor.rgb * gdSeen / max(gdTotal, vec3(1e-4));
// (the darker corners of the straight-down view, shaders/desk.ts)
outgoingLight *= 1.0 - gdVignette.z * smoothstep(0.4, 1.5, length(gl_FragCoord.xy / gdVignette.xy * 2.0 - 1.0));
outgoingLight = mix(outgoingLight, vec3(${ROUND_IT.join(', ')}), gdFade.z * smoothstep(${FADE_MM.map((v) => v.toFixed(1)).join(', ')}, length(gdMm - gdFade.xy)));
#include <opaque_fragment>`);
      };
      m.customProgramCacheKey = () => 'gluesday-work-desk';
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), litBy(m, u));
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return { mesh, map, tex: null };
    });
  }

  /** `at`: where the mat's (0, 0) is in the world. `size`: of the picture, px. */
  show(o: { spec: WorkSurface; light: DeskLight; at: readonly [number, number]; tiltDeg: number; size: readonly [number, number] } | null): void {
    this.group.visible = !!o;
    if (!o) return;
    const { spec, light, at } = o;
    this.group.matrix.makeTranslation(at[0], at[1], 0);
    this.group.updateMatrixWorld(true);
    const { card } = spec;
    this.fade.value.set(card.x + card.w / 2, -card.y - card.h / 2, fadeAt(o.tiltDeg));
    this.vignette.value.set(o.size[0], o.size[1], DESK_POST_DEFAULT.vignette);
    const key = JSON.stringify([spec, light]);
    if (key === this.key) return;
    this.key = key;
    this.paint(spec, light);
  }

  private paint(spec: WorkSurface, light: DeskLight): void {
    const { mat: m, card } = spec, { gl } = this.kit, most = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number);
    const cx = card.x + card.w / 2, cy = card.y + card.h / 2;
    const far = FADE_MM[1] + 40, near = 150;
    const rects: DeskRect[] = [[m.x - 0.5, m.y - 0.5, m.w + 1, m.h + 1], [m.x - near, m.y - near, m.w + 2 * near, m.h + 2 * near], [cx - far, cy - far, 2 * far, 2 * far]];
    this.bytes = 0;
    this.parts.forEach((p, i) => {
      const r = rects[i], side = [most, 0.75 * most, 0.5 * most][i], k = side / Math.max(r[2], r[3]), w = Math.round(r[2] * k), h = Math.round(r[3] * k);
      if (p.tex) gl.deleteTexture(p.tex);
      p.tex = this.sheet(spec, light, r, w, h);
      p.map.value?.dispose();
      p.map.value = new THREE.ExternalTexture(p.tex);
      this.bytes += (4 * w * h * 4) / 3;
      p.mesh.geometry.dispose();
      p.mesh.geometry = i ? plane(r, -m.thick - (i === 2 ? 0.03 : 0)) : body(spec, light, r);
    });
  }

  /** A picture that is read as linear light, with its smaller copies: a line far away is thin and pale, never jagged. */
  private sheet(spec: WorkSurface, light: DeskLight, r: DeskRect, w: number, h: number): WebGLTexture {
    const { kit } = this, { gl } = kit;
    const raw = paintDesk(kit, spec, light, r, w, h);
    const out = kit.target(w, h, [{ internalFormat: gl.SRGB8_ALPHA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }]);
    out.bind();
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    kit.program('three-desk-sheet', TO_LINEAR_VS, TO_LINEAR_FS).use().tex('u_pic', raw.textures[0]);
    kit.drawQuad();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(out.fbo);
    raw.dispose();
    const tex = out.textures[0];
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
    if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(16, gl.getParameter(sharp.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number));
    gl.bindTexture(gl.TEXTURE_2D, null);
    return tex;
  }

  dispose(): void {
    for (const p of this.parts) {
      if (p.tex) this.kit.gl.deleteTexture(p.tex);
      p.map.value?.dispose();
      p.mesh.geometry.dispose();
      (p.mesh.material as THREE.Material).dispose();
    }
  }
}

function geometry(position: Float32Array, sheet: Float32Array, plain: Float32Array, index: Uint32Array): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  // (its own light is painted: for shadows every face looks up)
  g.setAttribute('normal', new THREE.BufferAttribute(position.map((_v, i) => (i % 3 === 2 ? 1 : 0)), 3));
  g.setAttribute('aSheet', new THREE.BufferAttribute(sheet, 2));
  g.setAttribute('aPlain', new THREE.BufferAttribute(plain, 4));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

function plane([x, y, w, h]: DeskRect, z: number): THREE.BufferGeometry {
  return geometry(Float32Array.of(x, -y, z, x + w, -y, z, x, -y - h, z, x + w, -y - h, z), Float32Array.of(0, 1, 1, 1, 0, 0, 1, 0), new Float32Array(16), Uint32Array.of(0, 2, 1, 1, 2, 3));
}

/** The wall has no picture: the colour of the rubber in the light that falls on that side, darker towards the table. */
export function wallColour(spec: WorkSurface, light: DeskLight, nx: number, ny: number, foot: boolean): [number, number, number] {
  const lit = Math.max(0, nx * light.dir[0] + ny * light.dir[1]);
  return [0, 1, 2].map((k) => linear(spec.mat.colour[k]) * (0.6 * light.amb[k] + light.col[k] * lit) * (foot ? 0.55 : 1)) as [number, number, number];
}

function body(spec: WorkSurface, light: DeskLight, [x, y, w, h]: DeskRect): THREE.BufferGeometry {
  const { positions: p, normals, indices, wall } = matMesh(spec), n = wall.length;
  const position = new Float32Array(3 * n), sheet = new Float32Array(2 * n), plain = new Float32Array(4 * n);
  for (let i = 0; i < n; i++) {
    position.set([p[3 * i], -p[3 * i + 1], p[3 * i + 2]], 3 * i);
    sheet.set([(p[3 * i] - x) / w, 1 - (p[3 * i + 1] - y) / h], 2 * i);
    if (wall[i]) plain.set([...wallColour(spec, light, normals[3 * i], normals[3 * i + 1], wall[i] === 2), 1], 4 * i);
  }
  return geometry(position, sheet, plain, indices);
}
