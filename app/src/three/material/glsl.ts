/**
 * GLSL of the 3D paper material, and where it is spliced into three.js' MeshPhysicalMaterial (r188).
 *
 * WHY onBeforeCompile AND NOT A NODE MATERIAL: the app's canvas is WebGL2, and node materials need WebGPURenderer (whose WebGL
 * fallback compiles larger programs). Patching the stock shader keeps three's own area lights, shadow maps and environment map,
 * and only the diffuse law and the surface inputs are ours. The price is a fixed three version: every splice
 * checks its anchor and throws with a clear message when three changed (patchShader; unit test in __tests__).
 *
 * Defines: P_WALL, P_CHAR (a side fire made, needs P_EDGE), P_FIRE (the faces near fire, aNearFire), P_ALBEDO, P_SPLIT (its alpha is a glossy coat), P_INK, P_COPY (photocopy toner), P_SCREEN, P_THIN, P_SEE, P_CRUMPLE, P_WAVE, P_FLAKES, P_BACKINK, P_FIELDS, P_RAW, P_LIP, P_TRACE, P_BURNED, P_DYED, P_TORN, P_WEAR, P_EDGE
 * (needs aEdgeMm), P_NO_ENV_DIFFUSE.
 */
import { FOLDS_AT_GLSL, FOLD_MARKS_GLSL } from '../../sheet/folds';
import { ShaderChunk } from 'three';
import { FOIL_PATCH_GLSL, FOIL_PATCH_MM } from './noise';
import { FLOC_GLSL } from '../../sheet/flocs';
import { FELT_LAW, FELT_PALE, FELT_PILE } from './feltTile';
import { BITS_GLSL, OWN_TAPS_GLSL } from './paperTiles';
import { CRUMPLE_CELLS, FACET_CELLS, FIBRE_TILE_MM, FORM_CELLS, TOOTH_CELLS } from './textures';
import { MOMENT_RANGE, SLOPE_RANGE } from './noise';
import { CHAR_FACE_MM, CHAR_SIDE } from './charSide';

const f = (v: number): string => (Number.isInteger(v) ? `${v}.0` : String(v));

const VERT_PARS = /* glsl */ `
attribute vec2 aPaperMm;
varying vec2 vPaperMm;
varying vec2 vSheetUv;
#ifdef P_EDGE
attribute float aEdgeMm;
varying float vEdgeMm;
#endif
#ifdef P_FIRE
attribute float aNearFire;
varying float vNearFire;
#endif
#ifdef P_THIN
uniform float pThickMm;
// A thin sheet lit from behind must not shadow itself: look the shadow up on the side of the sheet the light comes from.
// Row 3 of a shadow matrix grows away from the lamp.
vec3 pShadowShift(mat4 m, vec3 n, float bias) {
  vec3 away = vec3(m[0][2], m[1][2], m[2][2]);
  return dot(n, away) > 0.0 ? -n * (abs(bias) + 2.0 * pThickMm) : n * bias;
}
#endif
`;

const VERT_MAIN = /* glsl */ `
vPaperMm = aPaperMm;
vSheetUv = uv;
#ifdef P_EDGE
vEdgeMm = aEdgeMm;
#endif
#ifdef P_FIRE
vNearFire = aNearFire;
#endif
`;

const FRAG_PARS = /* glsl */ `
varying vec2 vPaperMm;
varying vec2 vSheetUv;
uniform sampler2D pFibreTex, pToothTex, pFormTex;
uniform vec4 pOffset;      // seed offsets in tiles
uniform vec4 pFibre;       // tile mm, slope, diffuse share, colour CV
uniform vec4 pTooth;       // tile mm, slope, diffuse share, cavity
uniform vec4 pForm;        // tile mm, tone of the felt (paperTiles.ts feltTone), blotch CV, gloss mottle
uniform vec4 pFloc;        // clouds (sheet/flocs.ts): tile mm, light, dye, which way round
uniform vec2 pFlocAt;      // where they start, mm
uniform vec4 pInclude;     // light fibres, dark flecks, grazing, specular comp
uniform vec3 pFleckTint;
uniform vec4 pCoat;        // sigma um, peel slope, peel tile mm, show-through
uniform vec2 pShade;       // shade of this piece (x), undyed specks
uniform vec3 pSheetCol;    // colour of the unprinted sheet (linear)
#ifdef P_ALBEDO
uniform sampler2D pAlbedo;
uniform vec4 pAlbedoUv;    // offset, repeat
#endif
#if defined( P_INK ) || defined( P_SCREEN )
uniform vec4 pInk;         // absorption, floor, screen cell mm, dot gain
#endif
#ifdef P_BACKINK
uniform sampler2D pBackAlbedo;
#endif
#ifdef P_THIN
uniform vec4 pThin;        // T, dye power, T formation CV, ambient light from behind 0..1
#endif
#ifdef P_SEE
uniform vec2 pSee;         // light left on what lies below, blur mm
uniform sampler2D pBehind;
uniform float pBehindSrgb;
#endif
#ifdef P_CRUMPLE
uniform sampler2D pCrumpleTex;
uniform vec2 pCrumple;     // tile mm, slope
#endif
#ifdef P_FOIL
${FOIL_PATCH_GLSL}
#endif
#ifdef P_FOLDS
uniform sampler2D pFoldTex;
uniform vec4 pFoldAt;      // sheet/folds.ts foldsAt
uniform vec3 pFoldAmt;     // slope, finer folds, cracks
uniform vec4 pFoldFrame;   // middle of the sheet (mm), cos and sin of the grain its paper coordinates are turned by
uniform vec3 pFoldCore;
${FOLDS_AT_GLSL}
#ifdef P_FOLD_MARKS
${FOLD_MARKS_GLSL}
#endif
#endif
#ifdef P_WAVE
uniform vec2 pWave;        // tile mm, slope
#endif
#ifdef P_STUCK
uniform vec2 pWave;        // a sticker that lies flat: its lean from side to side, tile mm, slope
uniform vec2 pGrain;       // and the grain of the paper under it
#endif
#ifdef P_FLAKES
uniform vec2 pFlake;       // size mm, tilt RMS
uniform vec3 pFlakeCol;
#endif
#ifdef P_FIELDS
uniform sampler2D pFields;
#endif
#ifdef P_EDGE
varying float vEdgeMm;
#endif
#ifdef P_RAW
uniform float pRawMm;      // mm per texel of pFields
#endif
#ifdef P_LIP
uniform vec2 pLip;         // width mm, amount
#endif
#ifdef P_TRACE
uniform vec4 pTrace;       // width mm, how far it wanders (mm), its mean offset 0..1, 1 = felt-tip
#endif
#ifdef P_TORN
uniform vec4 pTorn;        // core colour, band mm
#endif
#ifdef P_WEAR
uniform vec2 pWear;        // wrinkle, aging
uniform vec3 pCoreCol;
#endif
#ifdef P_WALL
uniform vec2 pWall;        // thickness mm, darker centre ply
#endif
#if defined( P_CHAR ) || defined( P_FIRE )
uniform vec3 pChar;        // P_CHAR: a side fire made is char (needs vEdgeMm: mm inside the sheet's own outline); P_FIRE: the faces near it
#endif
#ifdef P_FIRE
varying float vNearFire;   // 1 - mm to the fire's outline
#endif
float pCharK = 0.0;        // how much of this spot is char

// set by the surface block, read by the patched light equations
vec3 pNd;                  // normal that diffuse light sees
vec3 pTrans = vec3( 0.0 ); // transmittance of the sheet
vec3 pSeeT = vec3( 0.0 );
float pCav = 1.0;
vec3 pCoatN;
float pCoatThere = 1.0;    // P_SPLIT: how much of a glossy coat is there
float pCoatA2 = 0.0;       // extra coat alpha^2 from unresolved peel
float pCoatK = 0.0;
float pFold = 0.0;         // foil: how much of what this facet mirrors is other foil

float pLuma( vec3 c ) { return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ); }
vec2 pSlope( vec4 t ) { return ( t.rg * 255.0 - 128.0 ) * ${f(SLOPE_RANGE / 127)}; }
// variance of the slope this mip level no longer resolves (LEAN)
float pRest( vec4 t, vec2 s ) { return max( t.b * ${f(MOMENT_RANGE)} - dot( s, s ), 0.0 ); }
${FLOC_GLSL}
${BITS_GLSL}
#ifdef P_OWN
${OWN_TAPS_GLSL}
#endif
float pH( float v ) { return ( v - 0.5 ) * 6.0; }
// Kubelka-Munk: reflectance over black of a sheet that shows colour C on white and lets T through
vec3 pR0( vec3 C, vec3 T ) {
  vec3 b = 1.0 + C * 0.9;
  return clamp( ( b - sqrt( max( b * b - 3.6 * ( C - T * T * 0.9 ), 0.0 ) ) ) / 1.8, 0.0, 1.0 );
}

#ifdef P_FLAKES
vec4 pHash4( vec2 p ) {
  vec4 q = fract( vec4( p.xyxy ) * vec4( 0.1031, 0.1030, 0.0973, 0.1099 ) );
  q += dot( q, q.wzxy + 33.33 );
  return fract( ( q.xxyz + q.yzzw ) * q.zywx );
}
#endif

#ifdef P_SCREEN
// one halftone plate: coverage a as round dots on a turned grid; below ~3 px per cell it fades to the flat tone
float pPlate( vec2 mm, float ang, float a, float px ) {
  float c = cos( ang ), s = sin( ang );
  vec2 q = mat2( c, s, -s, c ) * mm / pInk.z;
  float spot = 0.5 + 0.25 * ( cos( 6.2831853 * q.x ) + cos( 6.2831853 * q.y ) );
  float lo = min( a, 1.0 - a );
  float v = lo * ( 1.52 - 1.04 * lo );
  v = a <= 0.5 ? v : 1.0 - v;
  float w = px / pInk.z * 1.8;
  return mix( smoothstep( -w, w, spot - 1.0 + v ), a, smoothstep( 0.25, 0.45, px / pInk.z ) );
}
// ink transmittance T -> the same mean colour, as four plates
vec3 pScreen( vec3 T, vec2 mm, float px ) {
  float vis = 1.0 - smoothstep( 0.25, 0.45, px / pInk.z );
  if ( vis <= 0.0 ) return T;
  float k = 1.0 - max( max( T.r, T.g ), T.b );
  vec3 cmy = clamp( ( 1.0 - T - k ) / max( 1.0 - k, 1e-3 ), 0.0, 1.0 );
  float kc = clamp( k / ( 1.0 - pInk.y ), 0.0, 1.0 );
  vec4 a = vec4( pPlate( mm, 0.2618, cmy.x, px ), pPlate( mm, 1.309, cmy.y, px ), pPlate( mm, 0.0, cmy.z, px ), pPlate( mm, 0.7854, kc, px ) );
  // light spreads under the dots (optical gain): the paper between them is never clean white
  float soft = pInk.w;
  a = mix( a, vec4( cmy, kc ), soft );
  vec3 S = ( 1.0 - a.xyz ) * ( 1.0 - a.w * ( 1.0 - pInk.y ) );
  return mix( T, S, vis );
}
#endif
`;

/** Runs where three applies its normal map: diffuseColor, roughnessFactor, normal and nonPerturbedNormal exist. */
const FRAG_SURFACE = /* glsl */ `
{
  vec2 mm = vPaperMm;
  // gradient of the paper coordinates over the surface (Mikkelsen): mm axes in view space, right for bent and mirrored sheets
  vec3 dpx = dFdx( - vViewPosition ), dpy = dFdy( - vViewPosition );
  vec3 r1 = cross( dpy, normal ), r2 = cross( normal, dpx );
  float det = dot( dpx, r1 );
  vec2 mx = dFdx( mm ), my = dFdy( mm );
  float idet = sign( det ) / max( abs( det ), 1e-12 );
  vec3 gX = ( mx.x * r1 + my.x * r2 ) * idet;
  vec3 gY = ( mx.y * r1 + my.y * r2 ) * idet;
  // (a degenerate mapping, e.g. a wall seen along its own edge, must not explode)
  gX *= min( 1.0, 1.5 / max( length( gX ), 1e-6 ) );
  gY *= min( 1.0, 1.5 / max( length( gY ), 1e-6 ) );
  float px = sqrt( max( length( mx ) * length( my ), 1e-12 ) );
  // (also in a parallel straight-down picture the eye is a camera above the card)
  vec3 V = normalize( vViewPosition );

  // --- relief
  #ifdef P_WALL
    // a cut wall: fibres squashed into thin lines along the cut
    vec4 tF = texture2D( pFibreTex, mm * vec2( 1.0, 3.0 ) / pFibre.x + pOffset.xy );
  #else
    vec4 tF = texture2D( pFibreTex, mm / pFibre.x + pOffset.xy );
  #endif
  // the coordinates of the flat renderer: its clouds, and the tile of a paper that has one of its own, lie where they lie there
  vec2 fq = pFloc.w * vec2( mm.x, - mm.y ) + pFlocAt;
  // second, turned and smaller tap: the two tiles never line up again
  mat2 R = mat2( 0.8, 0.6, -0.6, 0.8 );
  #ifdef P_OWN
    #ifdef P_ONCE
      vec2 om = fq;
    #else
      vec2 om = ownSlide( fq );
    #endif
    mat2 Q = OWN_TURN;
    vec4 tT = texture2D( pToothTex, om / pTooth.x ), tU = texture2D( pToothTex, ownTap2( om, pTooth.x ) );
  #else
    mat2 Q = R;
    vec4 tT = texture2D( pToothTex, mm / pTooth.x + pOffset.zw ), tU = texture2D( pToothTex, Q * mm / ( pTooth.x * 0.61 ) + pOffset.wx );
  #endif
  vec2 sF = pSlope( tF ), sT = pSlope( tT ), sU = pSlope( tU );
  #ifdef P_ONCE
    // (ruled lines: one copy)
    sU = sT;
    tU = tT;
    vec2 sT2 = sT;
    float hF = pH( tF.a ), hT = pH( tT.a );
  #else
    vec2 sT2 = ( sT + sU * Q ) * 0.7071;
    float hF = pH( tF.a ), hT = ( pH( tT.a ) + pH( tU.a ) ) * 0.7071;
  #endif
  #ifdef P_OWN
    sT2 *= pFloc.w * vec2( 1.0, -1.0 );
  #endif
  float a2 = pFibre.y * pFibre.y * pRest( tF, sF ) + pTooth.y * pTooth.y * 0.5 * ( pRest( tT, sT ) + pRest( tU, sU ) );
  vec2 sSpec = sF * pFibre.y + sT2 * pTooth.y;
  vec2 sDiff = sF * ( pFibre.y * pFibre.z ) + sT2 * ( pTooth.y * pTooth.z );
  #ifdef P_CRUMPLE
    #ifdef P_FOIL
      vec4 fP = foilPatch( mm / ${FOIL_PATCH_MM.toFixed(1)} );
      mat2 fM = mat2( fP.x, fP.y, - fP.y, fP.x );
      vec2 fm = fM * mm + fP.zw * pCrumple.x * 4.0;                      // where this patch lies in the field, mm
      vec2 fx = fM * dFdx( mm ) / pCrumple.x, fy = fM * dFdy( mm ) / pCrumple.x;
      vec4 tC = textureGrad( pCrumpleTex, fm / pCrumple.x + pOffset.yz, fx, fy );
      vec4 tD = textureGrad( pCrumpleTex, R * fm / ( pCrumple.x * 1.37 ) + pOffset.wz, R * fx / 1.37, R * fy / 1.37 );
    #else
      vec2 fm = mm;
      vec4 tC = texture2D( pCrumpleTex, mm / pCrumple.x + pOffset.yz );
      vec4 tD = texture2D( pCrumpleTex, R * mm / ( pCrumple.x * 1.37 ) + pOffset.wz );
    #endif
    vec2 sC1 = pSlope( tC ), sC2 = pSlope( tD );
    vec2 sC = sC1 * 0.8 + ( sC2 * R ) * 0.6;
    #ifdef P_FOIL
      sC = sC * fM;                                                      // the slopes turn back with the patch
    #endif
    sSpec += sC * pCrumple.y;
    sDiff += sC * pCrumple.y;
    a2 += pCrumple.y * pCrumple.y * ( 0.64 * pRest( tC, sC1 ) + 0.36 * pRest( tD, sC2 ) );
  #endif

  #ifdef P_FOLDS
    // a sheet that was crumpled and smoothed out (Standard: render/shaders/folds.ts)
    float pCrack;
    {
      mat2 G = mat2( pFoldFrame.z, pFoldFrame.w, - pFoldFrame.w, pFoldFrame.z );
      vec2 uvMm = G * mm;
      vec3 f = foldsUnder( pFoldTex, vec2( uvMm.x - pFoldFrame.x, pFoldFrame.y - uvMm.y ), pFoldAt, px, pFoldAmt.y );
      vec2 sFold = vec2( f.x, - f.y ) * G * pFoldAmt.x;
      sSpec += sFold;
      sDiff += sFold;
      pCrack = f.z * pFoldAmt.z;
    }
    #if defined( P_FOLD_MARKS ) && defined( GD_LIT )
      vec2 pFoldMark = vec2( 0.0 );
      if ( gdLamps > 0 )
      {
        // the lamp as the sheet sees it: along its mm axes, then turned as the folds are read
        vec3 L = normalize( ( viewMatrix * vec4( gdPos[ 0 ].xyz - gdW * gdPos[ 0 ].w, 0.0 ) ).xyz );
        vec2 onSheet = mat2( pFoldFrame.z, pFoldFrame.w, - pFoldFrame.w, pFoldFrame.z ) * vec2( dot( L, gX ) / max( length( gX ), 1e-6 ), dot( L, gY ) / max( length( gY ), 1e-6 ) );
        vec2 toL = vec2( onSheet.x, - onSheet.y );
        float across = max( length( toL ), 1e-4 );
        vec2 uvMm = mat2( pFoldFrame.z, pFoldFrame.w, - pFoldFrame.w, pFoldFrame.z ) * mm;
        pFoldMark = foldMarks( pFoldTex, vec2( uvMm.x - pFoldFrame.x, pFoldFrame.y - uvMm.y ), pFoldAt, px, toL / across, abs( dot( L, normal ) ) / across, pFoldAmt.x );
      }
    #endif
  #endif

  // screen derivatives -> derivatives per mm of paper
  float jd = mx.x * my.y - mx.y * my.x;
  jd = sign( jd ) / max( abs( jd ), 1e-12 );
  #define P_PER_MM( v ) ( vec2( dFdx( v ) * my.y - dFdy( v ) * mx.y, dFdy( v ) * mx.x - dFdx( v ) * my.x ) * jd )
  #ifdef P_FIELDS
    // a crease is a shallow groove: one flank catches the light, the other is in shade
    #ifdef P_RAW
      vec4 rawF = texture2D( pFields, vSheetUv );
      float crease = clamp( rawF.b, 0.0, 1.0 );
      // exact, where the mesh only knows the outline's corners
      float edMm = rawF.r * pRawMm;
    #else
      float crease = clamp( texture2D( pFields, vSheetUv ).r, 0.0, 1.0 );
    #endif
    vec2 sG = - 0.06 * P_PER_MM( crease );
    sG *= min( 1.0, 0.6 / max( length( sG ), 1e-6 ) );
    sSpec += sG;
    sDiff += sG;
  #endif
  #if defined( P_EDGE ) && !defined( P_RAW )
    float edMm = vEdgeMm;
  #endif
  #ifdef P_LIP
    // a dull knife or punch pushed the top face down before it went through (paper.ts u_lip): the face bends over the last tenths of a
    // millimetre; in a pixel wider than that the bend is spread out and weaker by the same share
    vec2 lE = P_PER_MM( edMm );
    float lW = max( pLip.x, px );
    float lipT = clamp( 1.0 - max( edMm, 0.0 ) / lW, 0.0, 1.0 ) * pLip.y * clamp( 1.0 + 0.25 * hT, 0.5, 1.5 );
    vec2 sL = lE / max( length( lE ), 1e-3 ) * ( 0.9 * lipT * pLip.x / lW );
    sSpec += sL;
    sDiff += sL;
  #endif

  // --- formation
  // the tile is a few centimetres wide: bent by some millimetres, no two of its repeats look alike
  vec2 wm = mm + 1.5 * sin( mm.yx * vec2( 0.13, 0.15 ) + 6.28 * pOffset.xy ) + 1.1 * sin( mm.yx * vec2( 0.29, 0.26 ) + 6.28 * pOffset.zw );
  #if defined( P_OWN )
    vec4 tM = texture2D( pFormTex, om / pForm.x );         // (its strands and ridges lie on its own relief)
  #elif defined( P_WALL )
    vec4 tM = texture2D( pFormTex, mm / pForm.x + pOffset.yw );
  #else
    vec4 tM = texture2D( pFormTex, wm / pForm.x + pOffset.yw );
  #endif
  #if defined( P_OWN ) && !defined( P_ONCE )
    tM.gb = max( tM.gb, 0.85 * texture2D( pFormTex, ownTap2( om, pForm.x ) ).gb );
  #endif
  #if !defined( P_WALL )
    vec2 fw = flocWander( fq );
    float form = pH( flocMix( texture2D( pFormTex, flocTap1( fq, fw, pFloc.x ) ).r, texture2D( pFormTex, flocTap2( fq, fw, pFloc.x ) ).r, fq ) );
  #else
    float form = pH( tM.r );
  #endif
  #if !defined( P_WALL )
    float blotch = pH( texture2D( pFormTex, R * mm / ( pForm.x * 1.7 ) + pOffset.zx ).a );
  #else
    float blotch = 0.0;
  #endif

  // --- colour: the sheet, then the print in it
  vec3 col = pSheetCol;
  vec3 inkT = vec3( 1.0 );
  #ifdef P_ALBEDO
    vec3 printed = texture2D( pAlbedo, vSheetUv * pAlbedoUv.zw + pAlbedoUv.xy ).rgb;
    #if !defined( P_INK ) && !defined( P_SCREEN )
      col = printed;
    #endif
  #endif
  // dye follows the fibre mass: more fibre = darker AND more saturated, so the change is an exponent. White stays white.
  // (density of the channels that carry the light: a red sheet's light is all in its red, which is hardly dyed at all)
  vec3 colD = max( col, vec3( 1e-3 ) );
  float od = max( pLuma( - log( colD ) * colD ) / pLuma( colD ), 0.35 );
  float dye = ( pForm.z * blotch - pFibre.w * ( hF + 0.25 * hT ) ) / od;
  col = pow( max( col, vec3( 1e-4 ) ), vec3( clamp( 1.0 + dye, 0.5, 1.5 ) ) );
  col = kmScale( col, exp( pFloc.z * form / 3.0 ) ) * ( 1.0 + pFloc.y * form / 3.0 );
  col = mix( col, pow( max( col, vec3( 1e-4 ) ), vec3( 0.75 ) ), min( tM.g * pInclude.x + smoothstep( 0.6, 2.4, 0.7 * hF + 0.7 * hT ) * pShade.y, 1.0 ) );
  #ifdef P_WARM
    float ochre = ochreBit( tM.g, tM.b );
    col = mix( col, paperBits( col, tM.g, ochre ), 0.85 );
    tM.b *= 1.0 - ochre;
    col *= darkBit( tM.b );
  #endif
  #if defined( P_MAT )
    float mk = P_MAT * clamp( hT, -3.0, 3.0 );
    col = pow( max( col, vec3( 1e-4 ) ), vec3( 1.0 - ${f(FELT_LAW.deeper)} * mk ) ) * exp( ( ${f(FELT_LAW.least)} + ${f(FELT_LAW.more)} * ( 1.0 - pLuma( col ) ) ) * mk );
  #elif defined( P_OWN )
    col *= 1.0 + pForm.y * clamp( hT, -2.5, 2.5 );
  #endif
  col *= pShade.x * mix( vec3( 1.0 ), pFleckTint, min( tM.b * pInclude.y, 1.0 ) );
  #ifdef P_ALBEDO
    #if defined( P_INK ) || defined( P_SCREEN )
      // as in the flat renderer: the picture is what the ink lets through, on this sheet's own colour
      inkT = printed;
      #ifdef P_COPY
        inkT = vec3( smoothstep( 0.05, 0.4, pLuma( printed ) + 0.02 * hF ) );
      #endif
      #ifdef P_SCREEN
        inkT = pScreen( inkT, mm, px );
      #endif
      float dens = 1.0 - pLuma( inkT );
      // ink wicks into the fibres: hills and dense clumps take a little less, valleys a little more
      #ifdef P_WEAR
        // print fades with age, blue first
        inkT = mix( inkT, vec3( 1.0 ), pWear.y * vec3( 0.12, 0.15, 0.24 ) );
      #endif
      inkT = pow( max( inkT, vec3( 1e-4 ) ), vec3( 1.0 - pInk.x * ( 0.05 * hF + 0.05 * hT + 0.04 * form ) ) );
      inkT = pInk.y + ( 1.0 - pInk.y ) * inkT;
      col *= inkT;
      #ifdef P_BURNED
        // char is no ink (as render/shaders/piece.ts): the print's darkest black is a grey
        col = mix( col, printed, 1.0 - smoothstep( 0.012, 0.035, pLuma( printed ) ) );
      #endif
    #endif
  #endif
  #ifdef P_BACKINK
    // print on the other side, blurred by about one sheet thickness, dims what this side reflects
    vec3 backInk = texture2D( pBackAlbedo, vSheetUv, 1.0 ).rgb;
    col *= 1.0 - pCoat.w * ( 1.0 - backInk );
  #endif
  #ifdef P_TORN
    // a tear runs through the sheet at a slant: the core shows wide on the side it was pulled from and hardly at all on the other
    #ifdef P_RAW
    // where the printed skin ends is a line of its own (BuiltPiece.fields G below 0); B below 0: there the back skin is the missing one
    float skin = rawF.g < -0.5 ? ( rawF.g + 24.0 ) * pRawMm : 1e3;
    float tornK = ( 1.0 - smoothstep( - 0.04 - 0.5 * px, 0.04 + 0.5 * px, skin + 0.03 * hF ) ) * ( 1.0 - clamp( - rawF.b, 0.0, 1.0 ) );
    #ifdef P_DYED
    // dyed through: loose fibres at the rim, no line where the skin ends
    tornK *= clamp( - skin / max( edMm - skin, 0.05 ), 0.0, 1.0 );
    #endif
    #else
    vec2 en = P_PER_MM( vEdgeMm );
    float lean = dot( en, vec2( cos( pOffset.x * 6.2831853 ), sin( pOffset.x * 6.2831853 ) ) ) / max( length( en ), 1e-3 );
    float slow = pH( texture2D( pFormTex, mm / 110.0 + pOffset.yx ).a );
    float mid2 = pH( texture2D( pToothTex, mm / 75.0 + pOffset.wy ).a );
    float band = pTorn.w * clamp( 0.5 + 0.35 * lean + 0.22 * slow + 0.2 * mid2 + 0.07 * hT, 0.05, 1.5 );
    float tornK = 1.0 - smoothstep( band - 0.04 - 0.5 * px, band + 0.04 + 0.5 * px, vEdgeMm + 0.03 * hF );
    #endif
    col = mix( col, pTorn.rgb, tornK );
  #endif
  #ifdef P_TRACE
  {
    // the template a child drew round, still there where the scissors went outside it: graphite on the tips of the tooth, or felt-tip
    float wn = clamp( 0.5 + 0.17 * pH( texture2D( pFormTex, mm / 110.0 + pOffset.wx ).a ), 0.0, 1.0 );
    float dl = abs( edMm - ( wn - pTrace.z ) * pTrace.y ), hw = 0.8 * pTrace.x, pp = max( px, 0.02 );
    float cov = max( 0.0, min( hw, dl + 0.5 * pp ) - max( - hw, dl - 0.5 * pp ) ) / pp;
    float lineA = pTrace.w > 0.5 ? 0.75 * cov : 0.5 * cov * mix( 0.3, 1.0, smoothstep( -0.8, 0.8, hT ) );
    #ifdef P_BURNED
      lineA *= smoothstep( 0.03, 0.1, pLuma( col ) );
    #endif
    col = mix( col, pTrace.w > 0.5 ? vec3( 0.012 ) : vec3( 0.075, 0.075, 0.08 ), lineA );
  }
  #endif
  #ifdef P_FIELDS
    col *= 1.0 - 0.3 * crease * crease;
  #endif
  #ifdef P_FOLDS
    #if defined( P_INK ) || defined( P_SCREEN )
      col = mix( col, pFoldCore, 0.55 * pCrack );
    #else
      col = mix( col, min( col * 1.3 + 0.02, vec3( 1.0 ) ), 0.55 * pCrack );
    #endif
    #if defined( P_FOLD_MARKS ) && defined( GD_LIT )
      col = foldMarked( col, pFoldMark );
    #endif
  #endif
  #ifdef P_WEAR
    #if defined( P_CRUMPLE ) && ( defined( P_INK ) || defined( P_SCREEN ) )
      // the print cracks off the sharpest ridges: barely there on a handled sheet, plain on a crumpled one (as Standard, piece.ts).
      // The mix is linear light, where a little white over a dark print already shows as a line
      float RD = max( 0.2, px );
      #define P_BEND( ax ) ( pSlope( texture2D( pCrumpleTex, ( fm + RD * ax ) / pCrumple.x + pOffset.yz ) ) - pSlope( texture2D( pCrumpleTex, ( fm - RD * ax ) / pCrumple.x + pOffset.yz ) ) )
      float bend = - ( P_BEND( vec2( 1.0, 0.0 ) ).x + P_BEND( vec2( 0.0, 1.0 ) ).y ) / ( 2.0 * RD );
      col = mix( col, pCoreCol, 0.12 * pWear.x * pWear.x * smoothstep( 1.8, 3.4, bend + 0.35 * hF + 0.35 * hT ) );
    #endif
    if ( pWear.y > 0.0 ) {
      // yellowing from the edges inwards, a brown rim, foxing (as render/shaders/paper.ts applyAging)
      float an = clamp( 0.5 + 0.2 * blotch, 0.0, 1.0 );
      #ifdef P_EDGE
        float ed = max( vEdgeMm, 0.0 );
      #else
        float ed = 1e3;
      #endif
      float eAge = exp( - ed / ( 2.0 + 6.0 * an ) );
      col *= mix( vec3( 1.0 ), vec3( 1.0, 0.78, 0.48 ), min( 0.85 * pWear.y * ( 0.3 + 0.7 * eAge ) * ( 0.55 + 0.9 * an ), 0.92 ) );
      col *= mix( vec3( 1.0 ), vec3( 0.78, 0.62, 0.42 ), 0.6 * exp( - ed / ( 0.6 + 1.6 * an ) ) * smoothstep( 0.3, 0.9, pWear.y ) );
      float fox = smoothstep( 2.3, 3.0, pH( texture2D( pToothTex, R * mm / 40.0 + pOffset.zy ).a ) + 0.5 * blotch );
      col *= mix( vec3( 1.0 ), vec3( 0.74, 0.55, 0.36 ), 0.6 * fox * smoothstep( 0.2, 0.8, pWear.y ) );
    }
  #endif

  #ifdef P_WALL
    // the bulk seen edge-on is paler than the face (Neuman et al. 2011); recycled board has a darker middle
    float mid = smoothstep( 0.12, 0.3, 0.5 - abs( mm.y / pWall.x - 0.5 ) );
    col = mix( col, vec3( pLuma( col ) ), 0.12 ) * ( 1.0 - pWall.y * mid );
    col *= 1.0 + 0.04 * clamp( hF, -2.0, 2.0 );
    #ifdef P_CHAR
      pCharK = smoothstep( ${f(CHAR_SIDE.from)}, ${f(CHAR_SIDE.full)}, vEdgeMm );
    #endif
  #endif
  #ifdef P_FIRE
    pCharK = max( pCharK, 1.0 - smoothstep( ${f(CHAR_FACE_MM - 0.05)}, ${f(CHAR_FACE_MM)}, 1.0 - vNearFire ) );
  #endif
  #if defined( P_CHAR ) || defined( P_FIRE )
    col = mix( col, pChar, pCharK );
  #endif

  float NV = saturate( dot( normal, V ) );
  // strongly dyed sheets turn lighter and paler toward grazing view (Neuman & Edstrom 2010)
  float Y = pLuma( col );
  #ifdef P_MAT
    // (the loose fibres on a mat: the flatter one looks along it, the more of them, and they are paler; raytrace/matter/pile.ts)
    col = mix( col, pow( max( col, vec3( 1e-4 ) ), vec3( ${f(FELT_PALE)} ) ), 1.0 - exp( - ${f(FELT_PILE)} / max( NV, 0.07 ) ) );
  #else
  float gz = ( 1.0 - NV ) * ( 1.0 - NV ) * pInclude.z;
  col = mix( col, vec3( Y ), 0.45 * gz * ( 1.0 - Y ) );
  col *= 1.0 + gz * ( 0.12 + 0.55 * ( 1.0 - Y ) );
  #endif
  col = min( col, vec3( 0.97 ) );

  // --- light through the sheet
  #ifdef P_THIN
    pTrans = pThin.x * pow( clamp( pSheetCol / 0.9, 0.0, 1.0 ), vec3( pThin.y ) ) * sqrt( inkT );
    #ifdef P_SEE
      // (lying on paper, light crosses twice and is evened out on the way: the clouds are fainter than against a lamp)
      pTrans *= clamp( 1.0 - 0.35 * pThin.z * ( form + 0.5 * blotch ), 0.3, 1.7 );
    #else
      pTrans *= clamp( 1.0 - pThin.z * ( form + 0.5 * blotch ), 0.3, 1.7 );
    #endif
    #ifdef P_OWN
      pTrans *= 1.0 - P_OWN * max( tM.g, tM.b );
    #endif
    #ifdef P_BACKINK
      pTrans *= sqrt( backInk );
    #endif
    // char lets no light through (else a side seen edge-on glows grey with what comes from behind it)
    pTrans *= 1.0 - pCharK;
  #endif
  #ifdef P_SEE
    // the given colour is the sheet on white: over black it is darker, and what lies below is added in FRAG_SEE. The light below
    // already lost what this sheet's shadow took (pSee.x is left), so only the rest of T * T is due.
    pSeeT = pTrans * pTrans / pSee.x;
    col = pR0( col, pTrans );
  #endif

  // the surface reflection is part of a matte paper's measured colour: keep a flat, evenly lit sheet at its own colour
  // (under the sampled lights litMaterial.ts does that, for every material: done here as well, coloured card came out some 3 % too dark)
  #if !defined( P_FLAKES ) && !defined( GD_LIT )
    if ( metalness < 0.5 && pInclude.w > 0.0 ) {
      vec2 fab = textureLod( dfgLUT, vec2( roughnessFactor, 1.0 ), 0.0 ).rg;
      float e = pInclude.w * ( 0.04 * fab.x + fab.y );
      // (dark paper: see litMaterial.ts gdLeast)
      e *= min( 1.0, min( col.r, min( col.g, col.b ) ) / max( 2.2 * e, 1e-4 ) );
      col = max( ( col - e ) / ( 1.0 - e ), 0.15 * col );
    }
  #endif
  diffuseColor.rgb = col;

  // --- gloss
  roughnessFactor *= clamp( 1.0 + pForm.w * 0.5 * form, 0.6, 1.6 );
  #if defined( P_SPLIT ) && !defined( P_WALL )
    // (where the coat split, the paper under it is matt)
    pCoatThere = texture2D( pAlbedo, vSheetUv * pAlbedoUv.zw + pAlbedoUv.xy ).a;
    roughnessFactor = mix( 0.95, roughnessFactor, pCoatThere );
  #endif
  float al = roughnessFactor * roughnessFactor;

  #ifdef P_FLAKES
  {
    // glitter: a layer of tilted mirror chips. A cell never gets smaller than ~1.5 px: it then stands for many chips, whose
    // spread moves into the roughness. Two sizes are blended so that zooming does not pop.
    float lod = max( log2( px * 1.5 / pFlake.x ), 0.0 );
    float l0 = floor( lod );
    vec2 tilt = vec2( 0.0 );
    float dark = 0.0, bright = 0.0;
    for ( int i = 0; i < 2; i ++ ) {
      float w = i == 0 ? 1.0 - ( lod - l0 ) : lod - l0;
      if ( w <= 0.0 ) continue;
      float cs = pFlake.x * exp2( l0 + float( i ) );
      vec2 g = R * mm / cs;
      vec2 id = floor( g );
      // nearest of four jittered chips
      float best = 9.0; vec4 h = vec4( 0.5 );
      vec2 o = step( 0.5, fract( g ) ) * 2.0 - 1.0;
      for ( int k = 0; k < 4; k ++ ) {
        vec2 c = id + vec2( float( k & 1 ), float( k >> 1 ) ) * o;
        vec4 q = pHash4( c + 17.0 * float( i ) + pOffset.xy * 91.0 );
        vec2 dv = g - c - 0.5 - ( q.xy - 0.5 ) * 0.8;
        float d = dot( dv, dv );
        if ( d < best ) { best = d; h = pHash4( c * 1.7 + 5.3 ); }
      }
      float n = exp2( 0.5 * ( l0 + float( i ) ) );   // fewer extremes when a cell is many chips
      float rr = sqrt( - 2.0 * log( 1.0 - 0.999 * h.x ) ) * pFlake.y * 0.7071;
      tilt += w * rr * vec2( cos( 6.2831853 * h.y ), sin( 6.2831853 * h.y ) ) / n;
      a2 += w * pFlake.y * pFlake.y * ( 1.0 - 1.0 / ( n * n ) );
      dark += w * mix( 0.2, smoothstep( 0.2, 0.5, best ), 1.0 / n );
      bright += w * mix( 0.5, h.z, 1.0 / n );
    }
    sSpec = tilt;
    sDiff = tilt * 0.3;
    metalnessFactor = 0.85;
    diffuseColor.rgb = mix( pFlakeCol, vec3( pLuma( pFlakeCol ) ), 0.1 ) * ( 0.75 + 0.5 * bright ) * ( 1.0 - 0.55 * dark );
    al = 0.05;
    pCav = 1.0 - 0.4 * dark;
  }
  #endif

  roughnessFactor = pow( min( al * al + a2, 1.0 ), 0.25 );
  pNd = normalize( normal - gX * sDiff.x - gY * sDiff.y );
  pCoatN = normal;
  if ( pCoat.x > 0.0 ) {
    vec4 tP = texture2D( pToothTex, mm / pCoat.z + pOffset.xz );
    vec2 sP = pSlope( tP ) * pCoat.y;
    #ifdef P_CRUMPLE
      sP += sC * pCrumple.y;
    #endif
    pCoatA2 = pCoat.y * pCoat.y * pRest( tP, pSlope( tP ) );
    #ifdef P_WAVE
      sP += pSlope( texture2D( pToothTex, mm / pWave.x + pOffset.zw ) ) * pWave.y;
    #endif
    #ifdef P_STUCK
      vec4 tG = texture2D( pToothTex, mm / pGrain.x + pOffset.xw );
      sP += pSlope( texture2D( pToothTex, mm / pWave.x + pOffset.zw ) ) * pWave.y + pSlope( tG ) * pGrain.y;
      pCoatA2 += pGrain.y * pGrain.y * pRest( tG, pSlope( tG ) );
    #endif
    pCoatN = normalize( normal - gX * sP.x - gY * sP.y );
    // mirror fraction of the coating: near zero looking straight down on magazine paper, large at grazing (Oittinen 1981)
    float q = 22.848 * pCoat.x * NV;
    pCoatK = exp( - q * q );
  }
  #ifdef P_CRUMPLE
    vec3 flatN = normal;
  #endif
  normal = normalize( normal - gX * sSpec.x - gY * sSpec.y );
  #ifdef P_CRUMPLE
    if ( metalnessFactor > 0.5 ) {
      // a foil facet turned away from the eye is hidden behind its fold: turn it back toward the eye (else it mirrors like white glass)
      normal = normalize( normal + V * ( 2.0 * max( 0.2 - dot( normal, V ), 0.0 ) ) );
      // a facet that looks along the sheet mirrors the next fold, not the room: gold in gold, darker and deeper
      float low = - 0.8 * pH( tC.a ) - 0.6 * pH( tD.a );      // SD 1; the bottom of a fold sees less of the room
      pFold = 1.0 - smoothstep( -0.05, 0.6, dot( reflect( - V, normal ), flatN ) - 0.22 * max( low - 0.4, 0.0 ) );
    }
  #endif
  // valleys are darker under soft light; fades by itself in distant mips, where the height averages to zero
  // (+ 0.1: its mean is 1, so it does not darken the sheet as a whole)
  pCav *= clamp( 1.0 + pTooth.w * ( min( 0.7 * hT + 0.4 * hF, 0.6 ) + 0.1 ), 0.6, 1.05 );
}
`;

const FRAG_COAT = /* glsl */ `
#ifdef P_CRUMPLE
  vec3 pAgain = mix( vec3( 1.0 ), diffuseColor.rgb * 0.22, pFold );
  material.specularColor *= pAgain;
  material.specularColorBlended *= pAgain;
  material.specularF90 *= 1.0 - 0.85 * pFold;
#endif
#ifdef USE_CLEARCOAT
  material.clearcoat = pCoatK * pCoatThere;
  material.clearcoatRoughness = pow( min( pow2( pow2( clearcoatRoughness ) ) + pCoatA2, 1.0 ), 0.25 ) + geometryRoughness;
  // one interface, two lobes: what the mirror takes is missing in the wide one
  material.specularColor *= 1.0 - pCoatK;
  material.specularColorBlended *= 1.0 - pCoatK;
  material.specularF90 *= 1.0 - pCoatK;
#endif
#if defined( P_CHAR ) || defined( P_FIRE )
  // char is matte: a side seen edge-on (the rim of a hole) would otherwise mirror the room as a pale line round it
  float pMatte = 1.0 - 0.95 * pCharK;
  material.specularColor *= pMatte;
  material.specularColorBlended *= pMatte;
  material.specularF90 *= pMatte;
  #ifdef USE_CLEARCOAT
    material.clearcoat *= pMatte;
  #endif
#endif
`;

const FRAG_AO = /* glsl */ `
reflectedLight.indirectDiffuse *= pCav;
reflectedLight.directDiffuse *= 0.5 + 0.5 * pCav;
#if defined( P_THIN ) && defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
if ( pThin.w > 0.0 ) reflectedLight.indirectDiffuse += getIBLIrradiance( - pNd ) * pTrans * pThin.w * RECIPROCAL_PI;
#endif
`;

/** What lies below a tissue or vellum sheet (behind.ts), blurred by the sheet and the gap: added to the sheet's own light. */
const FRAG_SEE = /* glsl */ `
#ifdef P_SEE
{
  vec2 texel = 1.0 / vec2( textureSize( pBehind, 0 ) );
  float pxMm = max( length( dFdx( vPaperMm ) ), length( dFdy( vPaperMm ) ) );
  float rad = min( pSee.y / max( pxMm, 1e-5 ), 14.0 );
  // light goes back and forth between the sheet and what it lies on. What is lit down there: this sheet's own glow and some bounce
  #ifdef GD_LIT
    vec3 lit = gdAll * pTrans + gdKeep;
    pSeeT = pTrans * pTrans * gdAll / max( lit, vec3( 1e-3 ) );
  #else
    vec3 lit = vec3( pSee.x );
  #endif
  vec3 below = vec3( 0.0 );
  for ( int i = 0; i < 16; i ++ ) {
    float r = rad * sqrt( ( float( i ) + 0.5 ) / 16.0 ), a = 2.3999632 * float( i );
    vec3 c = texture2D( pBehind, ( gl_FragCoord.xy + r * vec2( cos( a ), sin( a ) ) ) * texel ).rgb;
    if ( pBehindSrgb > 0.5 ) c = mix( c / 12.92, pow( ( c + 0.055 ) / 1.055, vec3( 2.4 ) ), step( 0.04045, c ) );
    // (no lighter than white paper down there: glue that touches the sheet has no glint of its own)
    below += min( c, 1.1 * lit );
  }
  below /= 16.0;
  totalDiffuse += below * pSeeT / ( 1.0 - diffuseColor.rgb * min( below / max( lit, vec3( 1e-3 ) ), 0.9 ) );
}
#endif
`;

function splice(src: string, anchor: string, by: string, all = false): string {
  if (!src.includes(anchor)) throw new Error(`paper material: this three.js version has no "${anchor.slice(0, 60)}"`);
  return all ? src.split(anchor).join(by) : src.replace(anchor, () => by);
}

function lightChunk(): string {
  let c = ShaderChunk.lights_physical_pars_fragment;
  c = splice(
    c,
    'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );',
    `float pNL = dot( pNd, directLight.direction );
	reflectedLight.directDiffuse += saturate( pNL ) * directLight.color * diffuseBRDF * ( 1.0 - F );
	#ifdef P_THIN
	reflectedLight.directDiffuse += saturate( - pNL ) * directLight.color * pTrans * RECIPROCAL_PI;
	#endif`,
  );
  c = splice(
    c,
    'reflectedLight.directDiffuse += lightColor * material.diffuseContribution * LTC_Evaluate( normal, viewDir, position, mat3( 1.0 ), rectCoords );',
    `reflectedLight.directDiffuse += lightColor * material.diffuseContribution * LTC_Evaluate( pNd, viewDir, position, mat3( 1.0 ), rectCoords );
		#ifdef P_THIN
		reflectedLight.directDiffuse += lightColor * pTrans * LTC_Evaluate( - pNd, viewDir, position, mat3( 1.0 ), rectCoords );
		#endif`,
  );
  return c;
}

export function patchShader(shader: { vertexShader: string; fragmentShader: string }): void {
  let v = shader.vertexShader;
  v = splice(v, '#include <common>', `#include <common>\n${VERT_PARS}`);
  v = splice(v, '#include <begin_vertex>', `#include <begin_vertex>\n${VERT_MAIN}`);
  let sh = ShaderChunk.shadowmap_vertex;
  for (const [kind, matrix] of [['directionalLightShadows', 'directionalShadowMatrix'], ['spotLightShadows', 'spotLightMatrix']]) {
    const a = `shadowWorldNormal * ${kind}[ i ].shadowNormalBias`;
    sh = splice(sh, a, `P_SHIFT( ${matrix}[ i ], shadowWorldNormal, ${kind}[ i ].shadowNormalBias )`);
  }
  v = splice(
    v,
    '#include <shadowmap_vertex>',
    `#ifdef P_THIN\n#define P_SHIFT( m, n, b ) pShadowShift( m, n, b )\n#else\n#define P_SHIFT( m, n, b ) ( ( n ) * ( b ) )\n#endif\n${sh}`,
  );
  shader.vertexShader = v;

  let g = shader.fragmentShader;
  g = splice(g, '#include <common>', `#include <common>\n${FRAG_PARS}`);
  g = splice(g, '#include <lights_physical_pars_fragment>', lightChunk());
  g = splice(g, '#include <normal_fragment_maps>', FRAG_SURFACE);
  g = splice(g, '#include <clearcoat_normal_fragment_maps>', '#ifdef USE_CLEARCOAT\n  clearcoatNormal = pCoatN;\n#endif');
  g = splice(g, '#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${FRAG_COAT}`);
  g = splice(g, '#include <lights_fragment_maps>', splice(ShaderChunk.lights_fragment_maps, 'irradiance += getIBLIrradiance( geometryNormal );', '#ifndef P_NO_ENV_DIFFUSE\nirradiance += getIBLIrradiance( pNd );\n#endif'));
  g = splice(g, '#include <aomap_fragment>', `#include <aomap_fragment>\n${FRAG_AO}`);
  g = splice(g, '#include <transmission_fragment>', FRAG_SEE);
  shader.fragmentShader = g;
}

/** Tiles in mm for the uniforms. */
export const tiles = {
  fibre: (scale: number): number => FIBRE_TILE_MM * scale,
  tooth: (cellMm: number): number => TOOTH_CELLS * cellMm,
  form: (flocMm: number): number => FORM_CELLS * flocMm,
  crumple: (cellMm: number): number => CRUMPLE_CELLS * cellMm,
  facets: (cellMm: number): number => FACET_CELLS * cellMm,
};
