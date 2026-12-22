# Droplets and glue: shape, drying and light

How drops and films of water, oil and glue sit on paper, how they dry and how they catch light, and a one-pass light model
for every glue in the app. Prototype: `references/prototypes/droplets/` (every picture it makes is RENDERED). Shader for the
app, not wired in: `app/src/render/shaders/dropLight.ts`.

Tags on every number: **[C]** cited from a page that was opened and read, **[S]** seen only in a search result or abstract
(not opened: treat as a lead), **[M: photo]** measured or read off a named REAL photo in `references/`, **[D]** derived here,
**[E]** estimated. Sources are listed at the end.

## 1. The ten things that matter

1. **A small drop is a spherical cap, a big one is a flat puddle.** Surface tension wins below the capillary length
   `lc = sqrt(gamma / (rho g))`, 2.7 mm for water [C1]; gravity wins above it and the top goes flat [C1]. Balancing the
   pressure of a puddle of height `e` against the pull at its edge gives `e = 2 lc sin(theta/2)` [D], so water at 75 degrees
   tops out at about 3.3 mm and a 20 degree oil film at about 0.6 mm (oil: lc about 1.9 mm [D from gamma 32 mN/m, rho 0.92,
   both E]). Glue that is thick like paste (PVA, hot melt) does not reach this balance before it sets: its shape is whatever
   the nozzle left, rounded off.
2. **The edge is pinned, and that decides almost everything about the outline.** On rough, uneven paper the contact line
   sticks: the angle can sit anywhere between a low receding and a high advancing value [C2]. So a drop that shrinks (drying,
   soaking in) keeps its outline and gets flatter instead of smaller, and its outline is slightly ragged on the scale of the
   fibres. Sized office paper holds water at roughly 75 to 100 degrees for seconds before it soaks in [S5]; oil wets paper at a
   low angle and never stops spreading into it.
3. **A liquid line breaks into beads only if it is free to move.** A free thread is unstable to bulges longer than its
   circumference, fastest at about 9 radii [C4]. Water on a waxy card does that; glue does not, because its edge is pinned
   and it is far too thick to flow before it sets. Glue beads are uneven because of the hand and the trigger, not physics
   (skill model C.13, C.14).
4. **Drying moves the solids to the edge.** With a pinned edge, evaporation is replaced by flow from the middle outwards,
   which carries dissolved or suspended solids to the rim: the coffee ring [C5]. Thick polymer solutions skin over first
   (the skin starts at the edge when the drop is flat, and all over when it is tall, which then dimples or buckles [S7]).
   For white PVA, 43 to 57 % solids by weight [S8], this gives a dried film of about half the wet volume with the same
   outline, a low raised rim just inside the edge and a thin, slightly sunken, wavy middle. Hot melt has no solvent: it
   keeps its volume and shape as it sets [C6].
5. **Wet white glue is white for the same reason paper is; dry it is clear for the same reason oiled paper is.** PVA glue is
   particles (index about 1.47) in water (1.33): every particle surface scatters, so the liquid is an opaque white. When the
   water leaves, the particles merge into one material with nothing left to scatter from, and it is clear [C9].
6. **Liquid in paper makes it darker and more see-through, oil more than water.** Paper is white because light scatters at
   each fibre-to-air surface. Replace the air with a liquid whose index is nearer the fibre's (cellulose 1.54 [C8]) and the
   light scatters less, goes deeper, and more is absorbed or passes through [C10]. Water (1.333 [C7]) still differs by 0.21;
   cooking oil (1.47 [C7]) by only 0.07, so oil turns paper far more translucent, and it never dries out. Dried PVA and
   glue-stick film in the fibres do the same, permanently, but weaker because they stay near the surface.
7. **A clear drop has no bright outline. It has a bright patch, a shifted picture and a shadow.** The surface turns the
   lamp's beam towards the middle of the drop: the card under the crest and a little away from the lamp gets more light than
   bare card (up to about 3 to 4 times under a hemisphere, 1.2 to 1.5 times under a typical bead) and the steep edges get
   less [D, checked against a traced reference in the prototype]. Outside, on the side away from the lamp, is a real shadow,
   because the light that would have landed there was bent into the drop. The only bright edge a real drop shows is a
   **mirror image** of a lamp or window on a steep flank: one-sided, broken, and it moves with the light.
8. **Thin clear film darkens the card; a tall clear bead does not.** Light scattered back by the card under a flat film
   meets the film's top at all angles, and beyond 42 degrees (n = 1.5) it is reflected back down: about 60 % of it [D]. The
   card looks darker and more saturated (varnish, the "wet look"). Under a dome the same light meets the surface nearly
   square on and gets out, so a bead is a bright magnifier, not a dark stain [D; M: `06b-hot-glue/flickr-hot-glued-in-place-blobs-board`,
   the domes on pale wood are about as light as the wood].
9. **The glint tells the gloss and the lamp.** Reflection at a clear surface is only 4 % face on (n = 1.5) [D], but a lamp is
   tens of times brighter than the white card it lights, so its image is a hard clipped spot whose size is the lamp's size
   bent by the surface; a soft box gives a long streak on a bead. On dark card the faint mirror image of the whole room is
   also visible and is what makes clear glue look grey there. Seen straight from above, a flat film mirrors the camera and
   the ceiling above it, which is usually dim: flat films look deep, slopes look pale.
10. **All of this fits in one pass from a height map,** 13 texture reads (today's hot-glue lighting: 8; both add a 6 to 7 read shadow march). Measured in the prototype on the
    same height map: 0.20 against 0.095 ms per megapixel of glue, about 2.1 times (RTX 3080, headless Edge, 200 full-tile
    draws, three runs; today's side leaves out the app's room map, bubbles and strings, so the true ratio is lower). The focusing of the lamp needs only the slope and the Laplacian of the
    height, which come from the same five reads.

## 2. Shape

| What | Rule | Tag |
| --- | --- | --- |
| Capillary length | `lc = sqrt(gamma/(rho g))`; water 2.7 mm; Bond number `(L/lc)^2` | C1 |
| Cap height, small drop | `h = a tan(theta/2)`, radius of curvature `R = (a^2 + h^2)/(2h)`, `a` = half width | D |
| Puddle height, big drop | `e = 2 lc sin(theta/2)`; the edge keeps the cap arc over a width `e / tan(theta/2)` | D |
| Flat-top size | footprint wider than about `2 lc` (5 mm for water) | C1, D |
| Hysteresis | angle anywhere between receding and advancing; cause: roughness and patchy chemistry | C2 |
| Rough surface | Wenzel: `cos theta* = r cos theta`: roughness makes a wetting liquid wet more | C2, C3 |
| Complete wetting | spreading parameter `S = g_SG - g_SL - g_LG > 0`: no drop, a film (oil on paper) | C3 |
| Merging | two drops that touch join in a rounded neck; with pinned edges the joined outline keeps both footprints | D |
| Break-up of a line | only wavelengths longer than the circumference grow; fastest at 9.0 radii | C4 |
| Squashed under a piece | volume kept: a 3 mm round bead pressed to 0.5 mm is about 14 mm wide | D (skill model C.14) |

For the renderer this means: build the height from the **distance to the outline** `D` and a contact angle, not from a blurred
mask. Near the edge `h = min(H, D tan(theta))` (H = the stored thickness); the prototype's `arc()` is the exact cap. With the
app's glue map (0.25 mm cells, 8 bit) the light model must take its slopes over 0.5 mm (two cells): closer taps show the
cell grid in the refraction (tested, `coarse=1`).

## 3. Paper as the surface

- **Coated (glossy) against plain paper.** A coating has few pores: water and glue sit on top at a higher angle, stay wet
  longer, slide when pressed, and leave no halo. Plain paper pulls the water out of a drop within seconds to minutes
  (sized office paper first holds it at 75 to 100 degrees [S5]); the wet patch grows past the drop and is ragged along the
  fibres. In the prototype: `soak` width and feather.
- **Darkening.** One rule fits water, oil and glue: `rho_wet = rho (1 - k) / (1 - k rho)` per colour channel, `k` = how much
  of the scattering is switched off (water on plain paper 0.5, oil 0.6 to 0.7, dried PVA or glue stick 0.1 to 0.2) [D form,
  E values]. It darkens dark colours more than white and raises saturation, which is what wet paper does [C10, M:
  `17-paper-wear-deformation/stain__grease-translucency-paper-towel`, `09-print-halftone/show-through__wet-printed-paper-goes-translucent`].
  A soaked sheet passes about three times more light (see `references/research/RENDER_REALISM.md`), so over a dark table it
  darkens more than over white card.
- **Water dries back; oil does not.** A water mark leaves cockle (the fibres swell, then shrink unevenly) and sometimes a tide
  line where dissolved size or dye was carried to the edge (the coffee ring in paper [C5]). Oil leaves a permanent
  translucent patch with a soft edge that keeps growing for hours.
- **What each dried glue looks like** (from the photos in `references/06-glue-adhesives`, `06b-hot-glue`, `22-layer-contact-glue-soak`
  and their notes):
  - *PVA*: clear, glossy, slightly wavy film with a raised rim; faint haze where thick; paper under it a shade deeper;
    cockle round it on thin paper [M: `clear-glue__dried-film-microbubbles-white-smears`].
  - *Glue stick*: almost no thickness (tens of microns), satin streaks in the direction of the stroke, crumbs at the start of a
    stroke, a faint damp-looking band while fresh [M: `glue-stick__damp-translucent-glue-band-folded-paper`,
    `glue-stick__elmers-stick-crumb-satin-sheen-green-paper`].
  - *Gum (stamp, envelope)*: thin hard glossy film, yellowish, cracks when bent.
  - *Rubber cement*: thin amber rubbery film; excess rolls into small dark balls and strings when rubbed; yellows and stains
    with age.
  - *Spray*: separate tiny domes (0.05 to 0.3 mm) that glint, denser to a continuous pebbly film; no outline at all.
  - *Glitter glue*: a clear or tinted gel bead that shrinks on drying so the flakes stand proud; the surface between flakes is
    concave.
  - *Epoxy or dimensional glaze*: a tall clear dome with a 60 to 90 degree edge that does not shrink: the strongest lens of
    all (the far-side bright patch is obvious).
  - *Hot melt*: a tall rounded bead, clear to milky, with tails and hair-thin strings; never soaks in, never shrinks [C6].

## 4. Light

**Reflection.** `F0 = ((n-1)/(n+1))^2`: 2.0 % for water, 3.6 % for oil and PVA, 3.9 % for hot melt [D]. Schlick's curve is
enough. A lamp of angular radius `a` that puts the key share `k` of the light on the card has a radiance of about
`k / (a^2 sin(elevation))` times that of white paper [D]: 30 to 300 times, so 4 % of it clips. Roughness widens the image and
lowers it by the same factor.

**The card through the glue.** Refract the view ray at the surface and follow it down to the card: the point seen is shifted
uphill by `h tan(refracted angle)`. Sample the card there (a little further for blue).

**The lamp on the card under the glue.** Light landing at card point `c` entered the surface at `q = c + (towards the lamp) * tau h`.
At `q` three things happen: the surface catches more or less light than flat card (`flux = (L.N) / (N.z L.z)`), a little is
reflected (`1 - F`), and the beam is squeezed or spread. The area ratio of the map "entry point to landing point" is, to first
order,

```
det = 1 + tau . grad h + ((n - 1) / n) * h * laplace h        tau = sideways travel of the refracted ray per mm of depth
gain = flux * (1 - F) / |det|                                 (capped at 4.5; 0 where the surface faces away from the lamp)
```

A dome has `laplace h < 0`, so `det < 1`: brighter. A steep edge has a large slope term: darker. This is the whole "bright
patch away from the lamp, no bright rim" effect, from one extra 5-tap stencil. The prototype checks it against light traced
on the CPU through the same height field (`mode=ref`, `mode=gain` against `mode=gainref`): same pattern and level on domes
and beads; the cheap form is too strong at sharp creases and cannot put focused light outside the outline (a tall drop lit
from low down throws a bright spot into its own shadow: not modelled).

**Trapped light (the wet look).** For a flat film in contact with the card: `rho' = rho (1 - Fi) / (1 - Fi rho)`, `Fi` = the
inner reflectance for diffuse light = `1 - (1 - Fd) / n^2`, about 0.60 for n = 1.5 and 0.47 for water [D]. Under a dome
multiply `Fi` by `1 - 0.85 * clamp(-0.6 h laplace h, 0, 1)` [E fit]. Where the glue does not wet the fibres (hot melt on rough
card) blend towards plain transmission with the `contact` value.

**Absorption** is Beer's law along the way in and out, `exp(-sigma_a * path)`; **milkiness** is one number, scattering per mm
`sigma_s`: the share `1 - exp(-sigma_s * path)` of what you see is the glue's own scattered light, lit like a soft solid, and
the rest is the card. Wet PVA is `sigma_s` about 45 per mm (opaque past 0.1 mm, translucent bluish-white feather at the very
edge); a clear hot-melt stick about 0.02; a "frosted" one 0.1 to 0.3.

**Shadow.** March from the pixel towards the lamp over the height map (6 reads). Clear glue still casts a real shadow just
outside its far edge; it looks weak in photos only because the lamp is large.

**How others do it.** Screen-space refraction (offset the backdrop lookup by the surface normal, Fresnel-blend a reflection)
is the standard cheap method [C11]; drops on a surface from a height map, blurred, turned into normals and lit with Fresnel
[S12]; wet materials as a thin liquid layer plus more forward scattering inside the material [S13]. None of the cheap
methods found handle the focusing of the lamp; the formula above is the addition.

## 5. Table per glue type

`theta` = edge angle, `h` = typical thickness, `n` = index, `sigma_a` = absorption per mm (R, G, B), `sigma_s` = scattering
per mm, `rough` = surface roughness (0 mirror to 1 matt), `k` = how much the glue darkens the paper it soaks into, `contact` =
optical contact with the card. For the ray tracer: `n`, `sigma_a`, `sigma_s`, `rough` are the physical inputs; `k` and `contact`
only matter for one-pass shading.

| Glue (app id) | theta | h mm | n | sigma_a /mm | sigma_s /mm | rough | Edge look | Wet against dry | Paper effect |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Water (reference only) | 75-100 on sized paper [S5], falling as it soaks | up to 3.3 [D] | 1.333 [C7] | 0 | 0 | 0.02 [E] | sharp, slightly ragged, dark soaked halo | gone in minutes, leaves cockle | k 0.5 [E], cockle strong |
| Cooking oil (reference only) | 15-30 [E] | 0.2-0.6 [D] | 1.47 [C7] | 0.004, 0.02, 0.11 [E] | 0 | 0.02 [E] | soft, wide halo | never dries | k 0.6-0.7 [E], permanent, translucent |
| `pva` wet | 50-70 [E; M: `kids-collage__child-squeezing-white-glue-blob-blue-paper`] | 0.5-2 | 1.40 [D: half water, half polymer] | 0 | 45 [E] | 0.035 [E] | rounded, opaque white to the very edge | milky white | k 0.3 in a 0.3 mm halo, cockle |
| `pva` dry | 10-25 at the rim [E] | 0.05-0.3, rim 0.2 [E; about 45 % of wet volume, S8] | 1.47 [C9; 1.4665 S] | 0.004, 0.008, 0.03 [E] | 0.08, more where thick [E] | 0.09 plus 2-5 mm waviness [E] | low raised rim, no line | clear, glossy | k 0.12 under the film, cockle stays |
| `glue-stick` | none (a smear) | 0.02-0.06 [E] | 1.50-1.53 [E: PVP or PVA base] | about 0 | 1-3 while wet, 0.3 dry [E] | 0.25-0.4, streaky [E] | streaks end in crumbs | faint milky band, dries to satin | k 0.1, almost no cockle |
| `rubber-cement` | 20-40 [E] | 0.05-0.35 | 1.52 [C8: natural rubber 1.519] | 0.02, 0.06, 0.25, yellows with age [E] | 0.3 [E] | 0.15-0.3 [E] | rounded, rubbed-off balls | wet: glossy amber; dry: satin | k 0.15, stains thin paper with age |
| `spray` | 60-90 per droplet [E] | 0.02-0.12 | 1.47-1.50 [E: acrylic or rubber base] | about 0 | 0.1 [E] | 0.05 per droplet [E] | none: separate droplets | same | none |
| `glitter-glue` | 40-60 wet, 20-30 dry [E] | 0.4-1.1 wet, half that dry | 1.40 wet, 1.48 dry [E] | tinted: by colour | 0.5 wet, 0.1 dry [E] | 0.05, broken by flakes | rounded bead, flakes proud when dry | wet: cloudy; dry: clear and shrunk | k 0.2, curls thin paper |
| `hot-glue` | 60-90 [E; height 0.2-0.4 of width, M: `06b-hot-glue` notes] | 1-3 (2.4 = map full scale) | 1.48-1.49 [C8: EVA 28-40 % VA 1.476-1.485] | 0.01, 0.03, 0.10 [M: `06b-hot-glue` notes: 1, 5, 15 % per mm; app uses 0.006, 0.026, 0.095] | 0.02 clear stick, 0.1-0.3 milky [E] | 0.05 [M: notes] | steep, rounded, no line; thin skirt 0.2-1 mm | same hot and cold [C6] | contact 0.8, no soak, no cockle |
| Epoxy / dimensional glaze (not in app) | 60-90 [E] | 0.5-2 | 1.50-1.57 [E] | about 0, yellows with age | 0 | 0.02 [E] | steep, perfectly smooth | same | contact 1, k 0.1 |
| `foam-pads` | not a liquid | 2 | - | - | - | matt foam | cut square | - | - |

## 6. What to change in the app (proposals, not done)

1. Hot glue: replace the two `rimBand` terms and the `flank`/`lit`/`away` shading of `hotGlueShader.ts` with `dlShade`. That
   removes the outline on every card colour (it is not only a dark-paper fault: on brown card the line is just as even).
2. Take slopes over 0.5 mm, and rebuild the edge from `D` and a contact angle (78 degrees for hot glue).
3. Dried PVA: add the raised rim and thin middle to the painted height (painters), and use `k = 0.12` under the film instead
   of the amber tint: on brown card today's film reads as honey.
4. A wet/dry choice for PVA and glitter glue ("still wet" is a strong, readable look for Daycare).
5. The light model also covers a water or oil stain as a new kind of mark, if that is ever wanted.

## Sources

Opened and read:
- C1. Wikipedia, "Capillary length". https://en.wikipedia.org/wiki/Capillary_length
- C2. Wikipedia, "Contact angle". https://en.wikipedia.org/wiki/Contact_angle
- C3. Wikipedia, "Wetting". https://en.wikipedia.org/wiki/Wetting
- C4. Wikipedia, "Plateau-Rayleigh instability". https://en.wikipedia.org/wiki/Plateau%E2%80%93Rayleigh_instability
- C5. Wikipedia, "Coffee ring effect" (summarises Deegan et al., Nature 389, 827, 1997; the paper itself was not readable here).
  https://en.wikipedia.org/wiki/Coffee_ring_effect
- C6. Wikipedia, "Hot-melt adhesive" (EVA base, 18-29 % vinyl acetate, clear to amber, sets in seconds to a minute, does not
  lose thickness on setting while solvent glues lose 50-70 %). https://en.wikipedia.org/wiki/Hot-melt_adhesive
- C7. Wikipedia, "List of refractive indices" (water 1.333, vegetable oil 1.47, glycerol 1.4729, PMMA 1.489).
  https://en.wikipedia.org/wiki/List_of_refractive_indices
- C8. Scientific Polymer Products, "Refractive index of polymers by index" (cellulose 1.54, cellulose acetate 1.475, EVA 28 /
  33 / 40 % vinyl acetate 1.4845 / 1.482 / 1.476, cis-polyisoprene 1.5191; the page was cut off before poly(vinyl acetate)).
  https://www.scipoly.com/technical-library/refractive-index-of-polymers-by-index/
- C9. J. Seymour, "Why does Elmer's glue change color as it dries?" (PVA 1.46-1.47 against water, particles scatter, dries
  clear). https://johnthemathguy.blogspot.com/2014/10/why-does-elmers-glue-change-color-as-it.html
- C10. Physics Forums, "Wax rubbed on paper: why paper becomes translucent" (index matching between fibre and filler; forum
  discussion, not reviewed). https://www.physicsforums.com/threads/wax-rubbed-on-paper-why-paper-becomes-translucent.621917/
- C11. T. Sousa, "Generic refraction simulation", GPU Gems 2, chapter 19.
  https://developer.nvidia.com/gpugems/gpugems2/part-ii-shading-lighting-and-shadows/chapter-19-generic-refraction-simulation
- Wikipedia, "Polyvinyl acetate" (density 1.19, glass transition 30-45 C; no index given). https://en.wikipedia.org/wiki/Polyvinyl_acetate

Seen only as a search result or abstract (PDF not readable or page refused; numbers from these are leads):
- S5. Contact angle of water on sized papers, 76 to 102 degrees with Cobb values (TECNICELPA 2010 conference paper); Monash
  study on internal and surface sizing (wetting, then a pause, then absorption).
- S7. Pauchard and Allain 2003 (skin and buckling of drying polymer drops); Mirzahossein, Grzelka and Bonn, Soft Matter 2025
  (skin starts at the contact line for a 30 degree drop, all over for 110 degrees).
- S8. PVA wood and craft glue data sheets: solids 43 to 57 %.
- S12. I. Stuppacher, "Rendering of water drops in real-time", CESCG 2007.
- S13. Jensen, Legakis and Dorsey, "Rendering of wet materials", EGWR 1999.
- Deegan et al., "Capillary flow as the cause of ring stains from dried liquid drops", Nature 389, 827 (1997).
- De Gennes, Brochard-Wyart and Quere, "Capillarity and Wetting Phenomena" (2003): the puddle-height formula is the textbook
  result; it is derived above, not quoted.

Not found: a readable source for the index of poly(vinyl acetate) film (1.4665 is the handbook value quoted in search results),
a measured contact angle of molten EVA on paper, measured scattering of craft glues. Those table cells are estimates.
