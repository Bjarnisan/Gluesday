/**
 * Flat light (captureLighting().replaceWith 'flat', the 90s computer art look): even ambient, no lamp, no shadow. The retro
 * mode is not in SHIPPED_FEATURES yet, so the capture a project asks for is used as it is (renderedCapture mocked).
 */
import { describe, expect, it, vi } from 'vitest';
import { captureFor, resolveCapture, withCapture } from '../../model/capture';
import { createProject } from '../../model/factory';
import { SCENE_PRESETS, presetLighting } from '../../model/scene';
import { CAPTURE_MODES } from '../../model/types';
import type { CaptureMode, Lighting, Project } from '../../model/types';
import { captureLightRole, computeLight, lightNorm, lightRoleKey } from '../light';

vi.mock('../capture/caps', async (orig) => ({
  ...(await orig<typeof import('../capture/caps')>()),
  renderedCapture: (p: Pick<Project, 'finish'>) => resolveCapture(p.finish),
}));

function project(lighting: Lighting, mode: CaptureMode, light: 'flat' | 'mine' = 'flat'): Project {
  const p = createProject({ styleId: 'cutglue' });
  p.id = 'p_flat';
  p.lighting = structuredClone(lighting);
  p.finish = withCapture(p.finish, captureFor(mode, { retro: { light } }));
  return p;
}
const classic: Lighting = { azimuthDeg: 200, elevationDeg: 20, intensity: 1.1, ambient: 0.25, warmth: 1, softness: 0.3 };

describe('flat light', () => {
  const cases: [string, Lighting][] = [['classic', classic], ...SCENE_PRESETS.map((s): [string, Lighting] => [s.id, presetLighting(s.id)])];
  for (const [name, lighting] of cases) {
    it(`${name}: a white card keeps its colour, the same in every direction and place, with nothing to shadow`, () => {
      const li = computeLight(project(lighting, 'retro'));
      const r = li.rig!;
      expect(r.n).toBe(1);
      for (let c = 0; c < 3; c++) {
        expect(r.sh[c]).toBeCloseTo(1, 5);
        expect(r.col[c]).toBe(0); // no lamp: no falloff, highlight, lip or cast shadow can come of it
        expect(r.shadow.tint[c]).toBe(0);
      }
      for (let i = 3; i < 27; i++) expect(Math.abs(r.sh[i])).toBe(0);
      expect(r.occ[3]).toBe(0);
      expect(r.flatRange).toBeCloseTo(0, 9);
      expect(r.lampFalloff).toBe(0);
      expect([r.roomWin, r.envOn, r.shadow.n]).toEqual([0, 0, 1]);
      expect(lightNorm(li)).toBeCloseTo(1, 5);
      expect([...r.pos, ...r.col, ...r.fall, ...r.shape, ...li.color].every(Number.isFinite)).toBe(true);
    });
  }

  it('only the computer art look asks for it, and "My lights" turns it off', () => {
    for (const mode of CAPTURE_MODES) {
      const role = captureLightRole(resolveCapture(project(classic, mode).finish));
      expect(role.flat, mode).toBe(mode === 'retro' ? true : undefined);
      expect(lightRoleKey(role).startsWith('flat')).toBe(mode === 'retro');
    }
    expect(captureLightRole(resolveCapture(project(classic, 'retro', 'mine').finish)).flat).toBeUndefined();
  });
});
