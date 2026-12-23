/**
 * From the trigger to the glue that leaves the nozzle, and the nozzle as a thing that is in the way.
 *
 * The trigger is not the flow. The lever pushes the cold stick, the stick pushes the melt, and the melt chamber is a little
 * springy (soft stick end, trapped air): the pressure follows the trigger with a short delay and falls off slowly, so glue
 * keeps coming after the finger has let go. One state (the pressure, 0..1) and two time constants. [E] The values are
 * estimates: the rise from how fast a bead starts in use, the fall from how long a craft gun drools on after release.
 * The agent who models the gun itself will know better; this is the simplest thing that is not "trigger = flow".
 */
import type { HandSample } from '../bench';

export interface GunParams {
  /** Flow at full trigger (mm3/s). [P] a 60 W full-size craft gun is sold with 0.35 oz/min = 10 g/min = 174 mm3/s. */
  qFull: number;
  /** Time constants (s) of the pressure rising towards the trigger and falling after it. [E] */
  tauUp: number;
  tauDown: number;
  /** Radius of the hole (mm) and of the flat face around it. [E] measured off pictures of craft gun nozzles. */
  orifice: number;
  face: number;
  /** Slope of the cone outside the face (rise per mm outwards). */
  cone: number;
}

export const DEFAULT_GUN: GunParams = { qFull: 174, tauUp: 0.1, tauDown: 0.45, orifice: 0.9, face: 1.6, cone: 1.2 };

export class Gun {
  pressure = 0;
  constructor(readonly g: GunParams = DEFAULT_GUN) {}
  /** Advance by dt with the trigger held at `trigger`; returns the flow (mm3/s) during the step. */
  step(trigger: number, dt: number): number {
    const tau = trigger > this.pressure ? this.g.tauUp : this.g.tauDown;
    // (exact for a trigger that is constant over the step)
    this.pressure = trigger + (this.pressure - trigger) * Math.exp(-dt / tau);
    return this.g.qFull * this.pressure;
  }
}

/**
 * Height of the nozzle's underside above the sheet at (x, y) for a hand sample: a flat face around the hole, tilted with the
 * tool, and a cone outside it. `z` of the sample is the gap under the LOWEST point of the face; the hole is at (s.x, s.y).
 */
export function nozzleCeiling(g: GunParams, s: HandSample, x: number, y: number): number {
  const dx = x - s.x, dy = y - s.y;
  const r = Math.hypot(dx, dy);
  if (r > g.face + 2.5) return 1e30;
  const along = dx * Math.cos(s.lean) + dy * Math.sin(s.lean);
  const plane = s.z + Math.tan(s.tilt) * (g.face - along);
  return r <= g.face ? plane : plane + (r - g.face) * g.cone;
}

/** Height of the hole above the sheet. */
export function orificeHeight(g: GunParams, s: HandSample): number {
  return s.z + Math.tan(s.tilt) * g.face;
}
