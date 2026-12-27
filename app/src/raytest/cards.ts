/**
 * The three cards of the speed test (RayTest.tsx), as the ray tracer gets them: a white card, the example card and one with glue, glitter,
 * tape and wool all over. They are made by the program itself, lying there for the live view, and the first two on its table for a photo.
 */
import { createOffscreenEngine } from '../engine/offscreen';
import type { Project } from '../model/types';
import type { Need } from '../raytrace/photo/needs';
import type { Quality } from '../raytrace/quality';
import type { RtScene } from '../raytrace/scene';
import { RayTracer, type TraceOptions } from '../raytrace/tracer';

export interface TestCard {
  name: string;
  project: Project;
  /** Its glue takes minutes to run for a photo: only in the live view. */
  slow?: true;
}
/** What a tracer was given for one of them. */
export interface Given {
  scene: RtScene;
  opts: Partial<TraceOptions>;
  needs: ReadonlySet<Need>;
}

export async function testCards(): Promise<TestCard[]> {
  const [{ birthdayExample }, { everyKind }] = await Promise.all([import('../ui/panels/birthdayExample'), import('../harness/scenes/everyKind')]);
  const example = birthdayExample(), white = structuredClone(example);
  white.layers = [];
  white.background = { ...white.background, color: '#ffffff', imageAssetId: null };
  return [{ name: 'White card', project: white }, { name: 'Example card', project: example }, { name: 'Card with glue and glitter', project: await everyKind(), slow: true }];
}

/** Has the program draw the card its usual way, and keeps what its tracer was given. */
export async function givenFor(project: Project, quality: Quality): Promise<Given> {
  const given: Given[] = [];
  RayTracer.watch = (scene, opts, needs) => void given.push({ scene, opts, needs });
  try {
    if (quality === 'photo') {
      const [{ openStudio }, { ANGLES }] = await Promise.all([import('../raytrace/photo/session'), import('../raytrace/photo/camera')]);
      const studio = await openStudio(project);
      try {
        await studio.take(ANGLES[0], { width: 120, height: 160, samples: 1, take: { n: 0, words: [] } });
      } finally {
        studio.close();
      }
    } else {
      const off = createOffscreenEngine();
      try {
        off.engine.shapes = true;
        await off.engine.setRenderMode('raytrace');
        off.engine.setProject(project);
        await off.engine.exportPng(0.1, 'preview', project);
        const { mode, error } = off.engine.getModeStatus();
        if (mode !== 'raytrace') throw new Error(error ?? 'Ray tracing could not start here.');
      } finally {
        off.dispose();
      }
    }
  } finally {
    RayTracer.watch = null;
  }
  const last = given.at(-1);
  if (!last) throw new Error('Ray tracing could not start here.');
  return last;
}
