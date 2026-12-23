/** White card that stands, by day: over many shots its white stays inside the owner's limits, on every page that is seen, from the front and from inside. */
import { describe, expect, it } from 'vitest';
import { hash01 } from '../../../render/util';
import { createProject } from '../../../model/factory';
import { foldCard, PAGE_IDS, pageProject, type PageId } from '../../../model/pages';
import { presetLighting } from '../../../model/scene';
import { computeLight } from '../../../render/light';
import type { Scene3D } from '../../../three/scene3d';
import { bookFrom } from '../../../ui/pages/card3d/folded';
import { luminance, type V3 } from '../../scene';
import { stand, type FoldedCard, type Pages } from '../../shape/standing';
import { aim, ANGLES, anglesOf } from '../camera';
import { casual, lightOf, whiteOf } from '../casual';
import { INTO, keptWarmth, placeLamps, turned, turnOf, whiteAt, type Placed } from '../light';
import { addSecond } from '../places/second';
import { evened, inLight, onPages, strayed, whiteOnPages } from '../standingWhite';

/** The colour of the room beyond what it is taken for: as under a snowy sky (measured in the room picture). */
const sky: V3 = [0.87, 1.01, 1.08];
const shot = { pose: 'standing', angle: 1.2 } as const;
/** As RayRenderer.takePhoto does it, without the picture. */
function* shots(lightId: string, angleId: string, n: number): Generator<{ pages: V3[]; again: () => V3[]; lamps: Placed; warm: V3; table: V3; white: [number, number] }> {
  for (let i = 0; i < n; i++) {
    const id = `card ${i % 12}`, take = Math.floor(i / 12), made = createProject({ styleId: 'cutglue' });
    made.id = id;
    made.lighting = presetLighting(lightId);
    const project = foldCard(made, 'side'), of = Object.fromEntries(PAGE_IDS.map((p) => [p, pageProject(project, p)])) as Record<PageId, typeof project>;
    const scenes = Object.fromEntries(PAGE_IDS.map((p) => [p, { sheets: [], solids: [] }])) as unknown as Pages<Scene3D>;
    const card = { book: { ...bookFrom(of, 'side', scenes, null), fine: true }, scenes, inputs: {} as FoldedCard['inputs'] }, { W, H, t } = card.book;
    const rig = computeLight(made, { cardThickMm: 0.3 }).rig!, light = lightOf(id, take, Math.hypot(W, H), true), p = placeLamps(rig, [W / 2, H / 2, t], light), key = p.key!.dir;
    const at = stand(project, card, shot, Math.atan2(key[1], key[0])), beside = [(at.w - W) / 2, (at.h - H) / 2];
    for (const l of p.lamps) l.center = [l.center[0] + beside[0], l.center[1] + beside[1], l.center[2]];
    const asked = anglesOf({ ...shot, fold: 'side' }).find((a) => a.id === angleId)!, angle = casual(asked, id, take, { w: at.w, h: at.h, aspect: 0.75, lightX: key[0], standing: true });
    turned(p, [at.w / 2, at.h / 2, 0], turnOf(made.lighting.azimuthDeg) + (light.turn ?? 0) * (asked.lit ? INTO : 1) - ((asked.lit ?? 0) * Math.PI) / 180);
    const warm = keptWarmth(rig);
    for (const l of p.lamps) l.radiance = l.radiance.map((x, c) => x * warm[c]) as V3;
    addSecond(p, { w: at.w, h: at.h, mid: at.face, stands: true }, warm, (k) => hash01(id, 'light', take, k), take, p.hard);
    const eye = aim(angle, at.w, at.h, at.face[2], 0.75, key[0], { points: at.points, face: at.face, wide: W, yaw: at.yaw }).eye, mid: V3 = [at.w / 2, at.h / 2, at.face[2]];
    const again = (): V3[] => onPages(p, mid, warm, at.seen, [W, H], eye, () => sky);
    yield { pages: again(), again, lamps: p, warm, table: whiteAt(p, mid, warm), white: angle.white as [number, number] };
  }
}

describe('white card that lies', () => {
  it('white in every shot, few at the limit, and most as they were', () => {
    const far: number[] = [];
    let as = 0;
    for (let i = 0; i < 400; i++) {
      const missed = whiteOf(casual(ANGLES[0], `card ${i % 80}`, i % 5, { w: 127, h: 178, aspect: 0.75 }), 0), { away, white } = whiteOnPages([[0.98, 1, 1.02]], missed, [1, 1, 1]);
      expect(away).toEqual([1, 1, 1]);
      far.push(strayed(white, [[0.98, 1, 1.02]]));
      if (white === missed) as++;
    }
    expect(Math.max(...far)).toBeLessThan(1);
    expect(far.filter((x) => x > 0.9).length).toBeLessThan(0.1 * far.length);
    expect(as).toBeGreaterThan(280);
  });
});

describe('white card that stands', () => {
  for (const light of ['daylight-window', 'snowy-day', 'studio']) for (const angle of ['table', 'inside']) it(`${light}, ${angle}: white in every shot, and few at the limit`, () => {
    const far: number[] = [], by = (l: V3[], c: V3): V3[] => l.map((q) => q.map((x, i) => x / c[i]) as V3);
    let before = 0;
    for (const s of shots(light, angle, 96)) {
      expect(s.pages.length).toBeGreaterThan(0);
      const missed = whiteOf({ white: s.white }, 0), lit = inLight(s.pages), to = whiteOnPages(s.pages, missed), { away, white } = to;
      expect(luminance(away)).toBeCloseTo(1, 6);
      if (strayed(missed, by(lit, s.table)) > 1) before++;
      evened(s.lamps, to, s.warm.map((x, i) => x * sky[i]) as V3);
      far.push(strayed(white, by(inLight(s.again()), away)));
    }
    if (light === 'snowy-day') expect(before).toBeGreaterThan(48); // (set by the light on the table, white card was blue)
    expect(Math.max(...far)).toBeLessThan(1);
    expect(far.filter((x) => x > 0.9).length).toBeLessThan(0.1 * far.length);
  });
});
