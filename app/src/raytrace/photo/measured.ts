/**
 * A photo in a light and from a place that were MEASURED, instead of the made-up room and camera (RND-233): the room round a real table as the
 * light source, the lamp over it as a thing of its size at its height, and the camera where a real one stood. For comparing our pictures with
 * photos of real cards, by scripts and tests only: nothing in the program sets it, and no card keeps it.
 */
import type { RtCamera, RtLight, RtScene } from '../scene';

export interface Measured {
  /** The real camera. Its `lens` says where it was sharp. */
  camera: RtCamera;
  /** The room without the lamps that are given by themselves: radiance, hemi-octahedral in card axes, 4 floats a texel (light.ts Sky). */
  sky: { size: number; data: Float32Array<ArrayBuffer> };
  lamps: RtLight[];
  /** What the radiance is multiplied with: 1 / what a white sheet shows. */
  exposure: number;
  /** Changes what has been laid before it is traced: how the real card bends and its handle stands, which the program does not know. */
  scene?: (rt: RtScene) => void;
  /** The picture as the light made it, before anything a camera does: linear rgb, row 0 = the top. */
  linear?: (rgb: Float32Array, width: number, height: number) => void;
}
