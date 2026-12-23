/**
 * The plain bodies that stand round a photo, out of the picture. None is ever seen sharp: they shade, throw their colour back, and show in what
 * mirrors. Canvas mm, y down, z up. Pure.
 */
import type { RtMaterial, V3 } from '../../scene';
import { unit, type Body } from '../things/mesh';

export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** A box round `at`; x, y, z: half its sides, as vectors square to each other. */
export function box(b: Body, at: V3, x: V3, y: V3, z: V3, look: RtMaterial): void {
  for (const [n, p, q] of [[x, y, z], [y, z, x], [z, x, y]]) for (const s of [-1, 1]) {
    b.grid(1, 1, (u, v) => ({ p: add(add(add(at, n, s), p, 2 * u - 1), q, 2 * v - 1), n: unit(mul(n, s)) }), () => look);
  }
}

/** An egg round `at`; x, y, z: half its axes, as vectors square to each other. */
export function egg(b: Body, at: V3, x: V3, y: V3, z: V3, look: RtMaterial, nu = 14, nv = 8): void {
  b.grid(nu, nv, (u, v) => {
    const a = u * 2 * Math.PI, e = (v - 0.5) * Math.PI, c = [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)];
    return { p: add(add(add(at, x, c[0]), y, c[1]), z, c[2]), n: unit(add(add(mul(x, c[0] / dot(x, x)), y, c[1] / dot(y, y)), z, c[2] / dot(z, z))) };
  }, () => look);
}

/** A limb from p to q, r mm thick there and s mm here, round at both ends. */
export function limb(b: Body, p: V3, q: V3, r: number, s: number, look: RtMaterial, nu = 12): void {
  const way = add(q, p, -1), d = unit(way), x = unit(cross(d, Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), y = cross(d, x);
  b.grid(nu, 1, (u, v) => {
    const a = u * 2 * Math.PI, n = add(mul(x, Math.cos(a)), y, Math.sin(a));
    return { p: add(add(p, way, v), n, r + (s - r) * v), n };
  }, () => look);
  egg(b, p, mul(x, r), mul(y, r), mul(d, r), look, nu, 6);
  egg(b, q, mul(x, s), mul(y, s), mul(d, s), look, nu, 6);
}
