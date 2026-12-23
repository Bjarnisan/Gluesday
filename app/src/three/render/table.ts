/**
 * What the card lies on: the app's own procedural surfaces (render/shaders/surface.ts) on a real plane at z = 0, lit like the paper. The cutting
 * mat is no pattern: straight down it is a picture painted for the very pixels of the frame (render/deskSheet.ts), tilted a body (workDesk.ts).
 */
import * as THREE from 'three';
import { COLOR, NOISE, VORONOI } from '../../render/shaders/common';
import { SURFACES } from '../../render/shaders/surface';
import type { TablePlacement } from '../../render/tablePlace';
import { litBy } from './litMaterial';
import type { LightUniforms } from './lighting';
import { FADE_MM, ROUND_IT } from './workDesk';

export const SURFACE_KIND: Record<string, number> = { none: 0, wood: 1, 'cutting-mat': 2, linen: 3, 'kraft-desk': 4, felt: 5, 'dark-wood': 6, 'grey-paper': 7 };

export class Table {
  readonly mesh: THREE.Mesh;
  private kind = { value: 1 };
  /** How much of the far end goes over into the dark (workDesk.ts). */
  private fade = { value: 0 };
  private noise = { value: null as THREE.Texture | null };
  private mat = { value: null as THREE.Texture | null };
  /** How the card lies on it (render/tablePlace.ts), and the card's middle (mm, y down). */
  private turn = { value: new THREE.Vector4(1, 0, 0, 0) };
  private mid = { value: new THREE.Vector2() };

  constructor(u: LightUniforms) {
    const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.8 });
    m.onBeforeCompile = (s) => {
      s.uniforms.u_noise = this.noise;
      s.uniforms.gdKind = this.kind;
      s.uniforms.gdMatPic = this.mat;
      s.uniforms.gdTurn = this.turn;
      s.uniforms.gdMid = this.mid;
      s.uniforms.gdFade = this.fade;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 gdMm;').replace('#include <begin_vertex>', '#include <begin_vertex>\ngdMm = vec2(position.x, -position.y);');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec2 gdMm;\nuniform int gdKind;\nuniform sampler2D gdMatPic;\nuniform vec4 gdTurn;\nuniform vec2 gdMid;\nuniform float gdFade;\n${COLOR}\n${NOISE}\n${VORONOI}\n${SURFACES}\nfloat gdGloss = 0.0;\nfloat gdRough = 0.8;\nvec2 gdGrad = vec2(0.0);`)
        .replace('#include <color_fragment>', 'float gdPix = max(length(dFdx(gdMm)), length(dFdy(gdMm)));\nmat2 gdT = mat2(gdTurn.x, gdTurn.y, -gdTurn.y, gdTurn.x);\nif (gdKind == 2) { diffuseColor.rgb = toLin(texelFetch(gdMatPic, ivec2(gl_FragCoord.xy), 0).rgb); gdRough = 0.7; }\nelse surface(gdKind, gdT * (gdMm - gdMid) + gdMid + gdTurn.zw, gdPix, diffuseColor.rgb, gdGrad, gdGloss, gdRough);\ngdGrad = gdGrad * gdT;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gdRough, 0.1, 1.0);')
        .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(-gdGrad.x, gdGrad.y, 1.0, 0.0)).xyz);')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.specularColor *= gdGloss;\nmaterial.specularColorBlended *= gdGloss;\nmaterial.specularF90 *= gdGloss;')
        .replace('#include <opaque_fragment>', `outgoingLight = mix(outgoingLight, vec3(${ROUND_IT.join(', ')}), gdFade * smoothstep(${FADE_MM.map((v) => v.toFixed(1)).join(', ')}, length(gdMm - gdMid)));\n#include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => 'gluesday-table-4';
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), litBy(m, u));
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
  }

  /** `reach`: mm of table around the card. `mat`: the picture of the cutting mat, for that surface. */
  set(o: { surface: string; mat?: THREE.Texture | null; noise: THREE.Texture; widthMm: number; heightMm: number; reach: number; fade: number; turn: TablePlacement['turn'] } | null): void {
    this.mesh.visible = !!o;
    if (!o) return;
    this.kind.value = SURFACE_KIND[o.surface] ?? 1;
    this.noise.value = o.noise;
    this.mat.value = o.mat ?? null;
    this.fade.value = o.fade;
    this.turn.value.set(...o.turn);
    this.mid.value.set(o.widthMm / 2, o.heightMm / 2);
    const p = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const x0 = -o.reach, x1 = o.widthMm + o.reach, y0 = -o.heightMm - o.reach, y1 = o.reach;
    [[x0, y1], [x1, y1], [x0, y0], [x1, y0]].forEach(([x, y], i) => p.setXYZ(i, x, y, 0));
    p.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
