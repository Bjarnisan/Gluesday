/**
 * Felt in a photo (WGSL, parts marked ?pile): a mat of fibres has no surface. Over it stands a thin haze of loose ones, so some of the light is turned
 * there, before it reaches the mat: paler, for it meets less dye; every way, for they stand every way, so the light side runs softly into the shaded
 * one; and the more of them the flatter one looks along it, which gives felt its pale rim. Its cut side is the same mat as its face.
 */

import { FELT_LAW } from '../../three/material/feltTile';

/** How many of the loose fibres are in the way of someone who looks straight down: optical depth. ESTIMATE by eye, beside references/39-felt. */
const PILE = 0.14;
/** How far their faces are turned from that of the mat, and how much less dye they have: exponent of its colour. */
const PILE_TURNED = 0.95, PILE_PALE = 0.78;
/** How uneven the mat is, per standard deviation of its tile: more and less dye, and plain light and dark. */
const UNEVEN = 0.13;
/** On the cut side: so many times more loose fibres, and the share of it, round shoulder and all, that has the light of the face. By eye: a real side is a fifth to a quarter darker. */
const SIDE_LOOSE = 3, SIDE_LIT = 0.7;

/** The rule of `shared_` below, for a test: the share of a place that is lit as the flat face is, by how far it looks up (`nz`). `side`: it belongs to a rim or a cut side. */
export function asFlat(nz: number, side: boolean): number {
  const t = Math.min(1, Math.max(0, (1 - nz - 0.06) / 0.34));
  return side ? SIDE_LIT * t * t * (3 - 2 * t) : 0;
}

export const PILE_WGSL = /* wgsl */ `/*?pile*/
/** Where on the flat mat a point of its cut side is: as if the side were folded up. */
var<private> pileSide: vec2f;
/** The colour of a mat at a point: its wisps, its thin and its dense places. */
fn matted(m: Mat, c: vec3f, mm: vec2f, px: f32) -> vec3f {
  let W = weaveOf(m); if (!W.own) { return c; }
  let q = ownPlace(m, mm); let h = pH(pTap(q, W.mm, W.tooth, 0.6 * px).a) * W.a + pH(pTap(W.turn * q, W.mm * W.size, W.tooth, 0.6 * px).a) * W.b;
  let k = ${UNEVEN} * clamp(h, -3.0, 3.0); let Y = clamp(dot(c, vec3f(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
  return pow(max(c, vec3f(1e-4)), vec3f(1.0 - ${FELT_LAW.deeper} * k)) * exp((${FELT_LAW.least} + ${FELT_LAW.more} * (1.0 - Y)) * k);
}
/** Is the light turned by a loose fibre before it gets to the mat? */
fn inPile(cosine: f32) -> bool { return walkRand() < 1.0 - exp(-${PILE} / max(cosine, 0.07)); }
fn pileColour(c: vec3f) -> vec3f { return pow(max(c, vec3f(1e-4)), vec3f(${PILE_PALE})); }
/** The way such a fibre faces. */
fn pileFaces(n: vec3f, ng: vec3f) -> vec3f {
  let z = 2.0 * walkRand() - 1.0; let a = 2.0 * PI * walkRand(); let v = normalize(n + ${PILE_TURNED} * vec3f(sqrt(max(0.0, 1.0 - z * z)) * vec2f(cos(a), sin(a)), z));
  return normalize(v + ng * max(0.0, 0.05 - dot(v, ng)));
}
/*!*/`;

/** In BODY_STEP, before the light goes into the sheet. */
export const PILE_STEP = /* wgsl */ `/*?pile*/      var loose = false; pileSide = vec2f(0.0);
      if (paint.x < 0.0 && skinHit == 0u && matter[ix].kind == 1.0 && matter[ix].felt.w > 1.5 && (P.flags & F_WHITE) == 0u) {
        // (but the face of a sheet that is bent, felt.w 3, is no side: lit as a flat one where it is steepest, the shaded flank of a ridge had a pale band with a dark line to each side)
        let cut_ = matter[ix].felt.w < 2.5;
        let side = select(0.0, smoothstep(0.45, 0.8, 1.0 - abs(nOut.z)), cut_); pileSide = -nOut.xy * p.z * side;
        // (light that falls on the face near the rim wanders out through the side: some of it is lit as the face is, whatever way it looks)
        let shared_ = cut_ && over.on == 0u && wo.z > 0.02 && walkRand() < ${SIDE_LIT} * smoothstep(0.06, 0.4, 1.0 - min(abs(nOut.z), abs(ng.z)));
        if (shared_) { ng = vec3f(0.0, 0.0, 1.0); up = p - 0.25 * nOut + ng * (1.1 * m.thickness + 0.1); down = up; s.ng = ng; }
        // (and it is looser still)
        if (shared_ || (over.on == 0u && inPile(dot(wo, nOut) / (1.0 + ${SIDE_LOOSE} * side)))) {
          loose = true;
          let pxMm = select(P.view.z, 2.0 * length(P.camRight) * h.t, P.tilted > 0.5) / f32(P.size.x);
          let c = pileColour(dyeAt(m, matter[ix], uv, p.xy, pxMm, Fibre(vec2f(0.0), 0.0, 0.0)).base);
          s.n = pileFaces(select(nOut, ng, shared_), ng); s.nd = s.n; s.R = c; s.T = vec3f(0.0); s.F0 = vec3f(0.0); s.m = 0.0; s.k = 0.0; s.pS = 0.0; s.pT = 0.0; s.w = 0.0; s.wc = 0.0;
          if (b == 0u) { sA += vec4f(thr / fair * (c - col), 0.0); }
        }
      }
/*!*/`;
