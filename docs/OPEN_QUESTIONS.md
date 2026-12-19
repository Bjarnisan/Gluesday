# Open questions

Every open design question in Gluesday is listed here with the default we build, so no work waits for an answer.
To change one, reply with its ID and your choice, for example "Desk-Q3: on by default" or "Mark-Q2: make For keeps permanent".
Anything you don't answer keeps its default, and you can still overrule it later.

Snapshot: 18 Dec 2026, after the render-defaults, realistic-scissors and UI-usability jobs landed. No design is still running. Backward-compatibility items are not here: they are in [REQUIREMENTS.md, "Compatibility to add later"](REQUIREMENTS.md#compatibility-to-add-later).

**Where the IDs come from.** Each ID keeps the number its source uses. Design notes are kept outside the repo and are named by a short name.

| Prefix | Source |
|---|---|
| UI-Q, UI-O, UI-X | UI design (design notes, not in repo): Q = paper controls and skill-following UI, O = delete animations and copies, X = between designs |
| UI-A | UI audit (18 Dec): questions the audit raised |
| Print-A, Print-B | print-adjust design, part 1: print-aware colour (design notes, not in repo) |
| Laser-L | print-adjust design, part 2: laser and die (design notes, not in repo) |
| Contact-O | contact design: layer contact, glue, edges, skill mixer (design notes, not in repo) |
| Mark-Q | mark design: editing modes and peel marks (design notes, not in repo) |
| Hist- | history design: saved undo history and crash restore (design notes, not in repo) |
| Desk-Q | workspace design: scraps on the desk (design notes, not in repo) |
| S, G-Q, S-Q | glitter and sticker design: S = shared by both, G-Q = glitter, S-Q = stickers (design notes, not in repo) |
| Paper-Q | paper design: lights, room and paper surface (design notes, not in repo); numbered in the order of its question list |
| Capture-L, Capture-Q | capture design: L = decisions taken, Q = open questions (design notes, not in repo) |
| Render- | render defaults design: B = new defaults, D = the Render switch (design notes, not in repo) |
| Scissors- | realistic-cutting job context (design notes, not in repo) |
| Plan-D | build order decisions (design notes, not in repo) |
| Req-OD | "Open decisions" in [REQUIREMENTS.md](REQUIREMENTS.md#open-decisions) |
| CUT- | a requirement row in [REQUIREMENTS.md](REQUIREMENTS.md) that raised the question |
| Mech-Q | [references/research/PAPER_MECHANICS.md](../references/research/PAPER_MECHANICS.md) §13 |
| Real-Q | [references/research/RENDER_REALISM.md](../references/research/RENDER_REALISM.md) §8 |
| Rend-Q | [references/research/RENDERING.md](../references/research/RENDERING.md), "Open questions for the user" |
| AI-Q | [references/research/LOCAL_AI.md](../references/research/LOCAL_AI.md) §7 |

## Contents

1. [Cutting](#cutting)
2. [Skill](#skill)
3. [Paper and print](#paper-and-print)
4. [Glue, contact, glitter and stickers](#glue-contact-glitter-and-stickers)
5. [Colour](#colour)
6. [Rendering and capture](#rendering-and-capture)
7. [Lettering](#lettering)
8. [Document, history and editing modes](#document-history-and-editing-modes)
9. [UI and motion](#ui-and-motion)
10. [Workspace](#workspace)
11. [Process](#process)
12. [Photos that would help](#photos-that-would-help)

## Cutting

| ID | Question | Default we build | Why |
|---|---|---|---|
| Contact-O6 | Is the roughness of a cut part of skill? | No. Roughness is the tool's character (a deckle or torn edge); skill adds the mistakes on top. | A neat deckle edge stays possible at any skill. |
| Contact-O28 | When you resize a piece, when is it cut again? | Only beyond ±13 % of the size it was cut at; once per crossing, never during a drag. Inside that band the existing cut is just scaled. | Small resizes keep the edge you liked; big ones get edges that fit the new size. |
| Plan-D5 | Resizing a piece that is already glued down | Inside ±13 % it is free (no peel marks). Beyond it, the re-cut counts as replacing the piece and leaves peel marks in Stuck down and For keeps. | Matches the re-cut rule; a nudge in size should not tear anything. |
| Contact-O27 | Mirroring a piece | Mirrors the existing cut (no re-cut). The torn lip, printed side and glued face stay on the front. | Flip in the app is a mirror image, not turning the paper over. |
| Contact-O21 | Photos enlarged far above their build size | Their edges are magnified with the photo, so they can look coarser than real paper. Building edges apart from the photo is later work. | Rare case; the fix is a big change. |
| Rend-Q3, Mech-Q1 | Torn edges: should the white torn band sometimes flip to the back, as real tears do, or always show? | Always on the front, with its width wandering along the edge (the classic collage look). | Readable; no source says which face gets it or how often it flips. Photo-5 would settle it. |
| Mech-Q3 | How smooth is the large-scale wander of a hand-guided tear? | Today's wander (roughness exponent 0.85) stays. | All measured data come from machine tears. |
| Mech-Q7 | How much do mistakes grow on bigger cut-outs? | With size to the power 0.6 (a hypothesis; anything from 0.35 to 0.8 is possible). | Test: one person cuts the same shape at 25, 50 and 100 mm (see Photos). |
| CUT-126 | Does every tool respond to paper grain? | Yes, by different amounts: tearing and folding strongly, scissors, knife and burning weakly, laser and die cut hardly. | Real paper tears and folds along its grain far more than it cuts; research is setting the numbers. |
| Scissors-1 | Holes cut with scissors | Built (18 Dec). Auto cuts the holes this hand would bother with: more skill, smaller holes. Cut out cuts every hole the way this hand would: a slit in from the edge, a fold, or a poke with the tip. Fill keeps them filled. | Your request; these are the real techniques. |
| Scissors-2 | Are tools comparable at the same level? | Built (18 Dec). One hand model for every tool (`cut/toolRegion.ts`) with a small, documented difficulty factor per tool: a tear is a bit less precise than a knife, the laser needs setting up so it follows skill too, and God-like makes no mistakes with any of them. | You asked for comparable tools. |
| Scissors-3 | A small child with a craft knife | Clumsy by estimate: wobbly stop-start strokes, stabs, overcuts past corners, cuts that don't meet and get torn free. Marked as an estimate. | No study measures knives in small hands. |
| Scissors-4 | What is left before the scissors look fully hand-made? | A calibration pass after the two fixes the build order does first (the error on rotated cut-outs, circles that come out with too few sides). Then: Kindergarten and Daycare circles with 8-13 flat sides like real child cuts (about 5 now), margins that stay uneven at Master paper artist and God-like, and holes that are not perfectly round. | A blind test caught the computer-drawn tile in 75 of 76 tiles; most tells were the computer-drawn subjects, and these three are the cutting tells that remain. |
| Scissors-5 | The Roughness slider barely changes shapes | It stays, but at 100 % it changes a shape's card by only about 0.01 (0 to 255 scale). The calibration pass widens its range or folds it into skill. | Found by the UI audit; a slider that does nothing visible is a trap. |
| Scissors-6 | How good exactly is Master paper artist? | Keep the committed Master: 0.058 mm RMS, inside the 0.1 to 0.2 mm band that CUT-047 asks for and under the 0.15 mm floor that CUT-043 states. The two requirements disagree; the code follows the owner's words "almost perfect". | Found by the ledger check of 18 Dec; say if Master should look more hand-made. |
| Laser-L1 | Which kind of laser cutter? | CO2 only, no diode laser. | The usual machine for paper; a second laser kind would be a second look to tune. |
| Laser-L2 | Show smoke masking and holding tabs as controls? | Yes: "Smoke marks: Smoky / Auto / Masked" and "Holding tabs" ("Nicks" for the die cut). Air assist is part of skill. | Real set-up choices that change the look. |
| Laser-L3 | Smoke haze direction | One direction per job (sheet and cut seed), not per piece. | A real job has one air flow. |
| Laser-L4 | Tiny holes whose plug doesn't drop out | Yes, by size and seed: 1.5 mm holes keep their plug 55-65 % of the time at Daycare, 5 % at Master paper artist, never at God-like. Small holes are open from Weekend crafter up. | Real laser cuts leave plugs in tiny holes. |
| Laser-L5 | Melted bead on coated paper | Subtle, film-coated papers only, marked as an estimate; glossy photo paper capped at 0.3. | No photo yet. |
| Laser-L6 | Does paper grain change the laser edge? | The burn band and cut width are the same in every direction. Stretches torn free (where tabs held) use the full grain effect. | Heat doesn't care about grain; tearing does. |
| Laser-L7 | Marks from the cutting bed on the back | Later. | Needs a second mark map. |
| Laser-L8 | Visible facets on curves | On, as small straight steps. | Real lasers cut curves as short chords. |
| Laser-L9 | Laser-cut card edge | Burn band only, no smoke stain on the card. | Keeps the card clean. |
| Laser-L10 | A built-in "Laser cut" style? | No. | The laser is a tool you pick; styles stay hand-made looks. |
| Laser-L11 | Kerf compensation | None: pieces lose half the cut width per side; the default 0.3 mm margin keeps the print. | Like a home set-up. |
| Laser-L12 | Which fader controls smoke? | Cutting sets its shape and amount; Tidiness sets the deposit and masking. | Smoke is a cut result; cleaning up is tidiness. |
| Laser-L13 | Foil and glitter paper under the laser | Treated as film-laminated paper. Solid aluminium foil is marked as unknown. | No data for solid foil. |
| Laser-L14 | Damage when masking tape is peeled off | Not shown. | Small effect, no reference. |
| Laser-L16 | Beaded (pulsed) cut line | Only on stretches not cut through (beads every 0.4 mm). Full cuts get wobble and uneven burn. | Matches what incomplete cuts look like. |
| Laser-L17 | Tool chip layout | A 3 × 3 grid in the Look panel; one row of 9 on the cutting mat. | Fits both places. |
| Laser-L18 | Wet or glue-soaked pieces under the laser | Cut as if dry. | Rare case. |
| Laser-L20 | When does "Auto" smoke masking kick in? | Just above Weekend crafter (ramping in between 0.53 and 0.63 on the ladder), so Weekend crafter still shows a little smoke; Auto shows "(masked)" when masking is on. | From research; a casual maker rarely masks. |
| Laser-L21 | Die cut: what wears the bevel? | The Die wear slider (your control). Skill sets inner radius, nicks and registration. | Your control wins over skill. |
| Mech-Q10, Real-Q11 | Width of the laser char line | An estimate (0.05-0.2 mm). | No source or real photo gives a number. |

## Skill

| ID | Question | Default we build | Why |
|---|---|---|---|
| Print-B1 | A "Materials" channel in the skill mixer (how even the paper is, print quality, glue and blade quality)? | Yes: a seventh channel after Tidiness. It follows the master and can be trimmed. | You asked skill to set material quality; a channel lets a pro cutter use cheap paper. |
| Mark-Q15 | A separate "Peeling" fader (how carefully stuck pieces are lifted)? | No. Tidiness sets peel care (build order). | Fewer faders are easier. |
| Contact-O3 | Detail level (how small a notch the maker bothers to cut): its own fader or part of Cutting? | Part of Cutting. A separate "Detail" fader is a small addition if wanted. | Fewer faders. |
| Contact-O4 | How the channels combine with the master | Each channel is a trim added to the master: a knob stays where you drop it, and every channel can reach both ends. | Predictable, like a mixing desk. |
| Contact-O5 | Does Placing re-tilt pieces already on the card? | No, new pieces only. | Your layout never moves under you. |
| Contact-O13 | Character presets | Yes: "Neat cutter, messy gluer", "Rushed grown-up", "Patient model maker". | Quick starting points. |
| Contact-O14 | Tidiness as its own fader | Yes. | Tidiness is a separate habit from cutting skill. |
| Contact-O20 | Should the master fader snap to the named levels? | Gently, on release only (within 0.02); Page Up and Page Down jump between levels. | Easy to hit a level without fighting the fader. |
| Contact-O24, Plan-D4 | Gluing fader end labels | "Gloopy or skimpy" on the left, "Just right" on the right. | Low skill is both too much and too little glue. |
| Contact-O17 | Where each built-in style sits on the ladder | By who would make that card: Kindergarten style at Kindergarten (0.25), Cut & Glue at Weekend crafter (0.5), Victorian at Master paper artist (0.75); the others keep today's cut look. | The style's skill should match its maker. |
| Render-B2 | Kindergarten style moves from 0.12 to Kindergarten (0.25) | Slightly neater cutting than before; its 4 mm margin and rough edge keep it clumsy. | It is a five-year-old's card; flagged for a visual check. |
| UI-Q3, Contact-O12 | Does the app's own look follow the open card's skill? | Yes, and you can pin it. With no card open it shows Master paper artist (0.75); today's look equals Weekend crafter (0.5). | The app feels like the maker of the card. |

## Paper and print

| ID | Question | Default we build | Why |
|---|---|---|---|
| Req-OD2 | Kids' pencil guide lines inside the cut: only in the Kindergarten style, or whenever skill is low? | Whenever a piece's skill is below Weekend crafter, in any style. | Skill drives the look, not the style. |
| Render-B1 | Cut & Glue pictures: plain printer paper or matte photo paper? | Plain printer paper with an inkjet print. Matte photo paper is a one-line switch if pictures look flat. | The basic home activity; measured just as sharp as unprinted paper. |
| Contact-O25 | Make the default tissue colours lighter? | No change. Colours mean "one sheet on white"; stacked sheets get darker. | Matches how real tissue behaves. |
| Paper-Q4 | Should thin office, magazine and wrapping paper let light through, so a dark card shows faintly through them? | Not yet: they stay opaque. Tissue, vellum, newspaper and parchment do let light through. Letting the others through is one number to lower if speed allows. | Physically right (about 9 levels darker over black), but each see-through piece costs an extra drawing pass. |
| Contact-O29 | A control for a piece's grain direction | None now; grain comes from the sheet. The per-piece field exists for later. | Keeps the panel simple. |
| Paper-Q9 | Which way does each piece's grain run? | All pieces of a layer share one grain, 0° or 90° (picked per layer), with a tiny wobble per piece. Printed pictures follow their layer, not the picture's upright. | Pieces of one layer come from one sheet. |
| Print-A12 | Do flat margins print as bare paper? | Yes, in printed modes. The White chip is disabled on non-white paper. | Home printers have no white ink. |
| Print-A15 | Some app paper whites differ from real ones (newsprint should be yellower; glossy photo is whiter than any real paper) | Reported to the paper owner; the colour feature changes no paper colour. | Keeps one owner for paper colours. |
| Print-A17 | How readily weak print areas get a warning hatch | Ratio 0.5: newsprint hatches widely, office inkjet and glossy almost never. | Warn only where it matters. |
| Print-A18 | How dark is inkjet black on plain paper? | The verified research value (about L\* 29, a dark grey). A darker modern pigment black can be added later as an estimate. | Physically right; plain paper never prints deep black. |
| Print-A19 | Halftone dot size in the default style | Auto per paper: newsprint 85-100 lines per inch, uncoated 120, coated 133-150. | Matches real printing. |
| Rend-Q2 | Halftone dots: physically correct (invisible at normal size) or coarse artistic dots? | Physically correct, with a "pop-art dots" option. | Realistic by default; the comic look is one click away. |
| Real-Q1 | How much should the virtual print correct for dot gain (ink spreading)? | Fully corrected, so the colour you picked comes out right (print-adjust design A22). An A/B comparison with you would settle it. | Your colours shouldn't darken by surprise. |
| Real-Q3 | Cut walls of coloured-through paper: paler than the face? | A dim, slightly paler lip on the lit side, never a bright outline. Checked against real photos later. | Research says dyed walls look paler seen edge-on. |

## Glue, contact, glitter and stickers

| ID | Question | Default we build | Why |
|---|---|---|---|
| Contact-O2, Plan-D4 | Glue drying default and words | "Set" for every style until the wet look passes its check; then the Kindergarten style opens with its glue still drying (0.40). The slider reads "Just glued" ↔ "Set"; glue is wet, tacky or set, never "Dry". | "Dry" clashes with Dry fit; wet glue must look right before it becomes a default. |
| Contact-O7 | Stiff card pressed lightly over a piece: show the full 3-8 mm ridge? | Narrower: capped at 2.8 mm with a steeper slope. | The wide ridge is faint and seen only at grazing light; keeps export fast. |
| Contact-O8 | Fine paper texture (under 1 mm) showing through a glued sheet | Later, after a home photo test (see Photos). Coarse relief (cardboard, watercolour, kraft, crumpled paper) shows through now. | Not sure it is visible; a photo decides. |
| Contact-O10 | Is uneven pressing part of the Pressing channel? | Yes: it falls from 0.8 to 0.1 along the ladder. | Careful makers press evenly. |
| Contact-O16 | Faint dry show-through of what lies under thin paper | Yes, without drawing the lower piece's edge as a line. | Real thin paper shows a hint of what's below. |
| Contact-O19 | How much more shows through thin paper while the glue is wet? | At least twice the dry amount. A photo would set an absolute target (see Photos). | The old absolute target was out of reach for printer paper. |
| Contact-O23 | Low-skill makers: too little glue or too much? | 35 % use too little (a seeded trait per card); the rest use too much. | Both happen with real beginners. |
| S1 | How dark the photographer's reflection is in glitter, foil and glossy stickers | One shared value (0.93 strength) for glitter, foil, glossy vinyl, clear film and puffy gel, in one shared default room that the Render tab owns. | One room, one look; without the dark reflection foil looks flat. |
| S2 | Until that shared room exists, how are the glitter and sticker looks checked? | The four look checks that need the room count as expected failures; nothing is tuned against a stand-in room. | Tuning to a stand-in would have to be redone. |
| S3 | Does glitter under a later piece or sticker show through as bumps? | Yes: glitter heaps and seam lines are passed to the contact shading as a 1 mm height map. | Real paper laid over glitter shows ridges. |
| S4 | Who looks after blown-off glitter and sticker backing on the desk? | The desk: glitter hands over its blown-off flakes (up to 400 per colour) when the step is done, and a laid sticker leaves its backing as one desk scrap. Tidy up keeps 30 % of the glitter; "Scraps in the picture" (off) decides exports. | One owner for everything on the desk (see Desk-Q3, Desk-Q6). |
| S5 | Order of the sticker and glitter parts in files both of them change | The sticker part first, then the glitter part; each part has one owner. | No two jobs edit the same lines. |
| G-Q1 | Glitter tool key | J (G is glue); B blows while the tool is active. | Free and close by. |
| G-Q2 | Does glue painted for glitter dry before you pour? | No, it stays open until glittered. A glue clock comes later. | Glue layers have no clock yet. |
| G-Q3 | Does one Blow move all loose glitter on the card? | Yes, from every glitter layer, as one undo step called "Blow". | That is what a breath does. |
| G-Q4 | How much glitter collects on the sheltered side of raised pieces? | An estimate: at most half of the line on the side facing the blow, broken into clumps and gaps. Tuned again once a real photo exists. | No real photo of a seam yet (see Photos). |
| G-Q5 | Glitter defaults | Gold, Fine, Amount 2, width 10 mm, normal blow, towards the top, letters 15 mm high; the last values are remembered for this session. | A pleasant first pour. |
| G-Q6 | Which papers hold glitter more? | Fibrous ones: torn-edge fringes ×4 (also felt or cotton-wool papers, if added), tissue ×1.5, watercolour ×1.3, cardboard ×1.2; foil, vellum and glossy ×0.8. | Fibres trap flakes. |
| G-Q7 | Offer "Pour and blow again?" when the pieces under the glitter change? | Yes, a quiet chip in the panel, only when the pieces' outlines really change (a style switch alone never shows it); never automatic. | Never redo your glitter without asking. |
| G-Q8 | Glitter on the desk in exports | Off; the desk's "Scraps in the picture" decides. | Same rule as other scraps. |
| G-Q9 | A star filter for glints | Not now; later an option in the camera settings. | Keep glitter honest first. |
| G-Q10 | A hard blow lifting flakes of skinned glue | On. | Real hard puffs do this. |
| G-Q11 | Should Daycare sometimes blow towards you (down the screen)? | No; aim error and steep breaths are enough mess. | Avoids glitter flying at the viewer. |
| G-Q12 | Breaths per Blow | 2-4 sweeping breaths on an A6 card, at most 6 on any card. | One breath per 40 mm row, like a real blow. |
| G-Q13 | Blow only one glitter layer | Not now; later "Blow only this glitter" in the layer's right-click menu, never in the tool panel. | Keeps the tool simple. |
| G-Q14 | A saved glitter step no longer matches its pieces when replayed | Keep the saved glitter if it is there; otherwise mark the step "needs Pour and blow again". Never re-simulate silently. | Your glitter never changes by itself. |
| G-Q15 | Deleting glue that holds glitter, in For keeps | The glitter goes with the glue in the same step, shaken off. | Glitter held by glue can't stay behind. |
| G-Q16 | Glitter still stays on too much from Daycare to Weekend crafter: what is tuned first? | In this order: the wobble of each breath, how far the maker's aim strays, how much each puff covers, and last how strongly flakes cling. Judged on an A6 card and the largest card, over 8 seeds. | Those levels keep 2-3.5 times too much glitter today. |
| G-Q17 | Draw fine glitter seen from far away with a faster shortcut? | Only if the shortcut gets ready fast enough in the first test (at most 250 ms); otherwise it is drawn flake by flake, up to a cap. | A slow start would stall the first use of the tool. |
| S-Q1 | What "Make it a sticker" makes | Vinyl: the white-bordered glossy sticker. | What people picture. |
| S-Q2 | Border | 1.5 mm white; 2.5 % of the smaller side for small stickers, at least 0.6 mm. | Looks like real die-cut stickers. |
| S-Q3 | Lettering as stickers | Each letter its own sticker (alphabet stickers); one outline round the whole word is later. | Matches real letter stickers. |
| S-Q4 | Misalignment in Dry fit | None: moves are exact while dry-fitting. A small error (up to ±8°, ±4 mm, softly capped) comes each time the sticker is laid, instead of the random tilt new pieces get. | You place it; the hand slips when sticking. |
| S-Q5 | Removable stickers by default at low levels? | No: Permanent at every level; skill never changes your options. | No gating. |
| S-Q6 | How sticker outlines are cut | Die cut (settled). Laser cut stays a free choice with the real laser look. | Real stickers are die cut. |
| S-Q7 | A full sticker sheet on the desk | No: a sheet piece with one gap, 3-6 mm of backing round it. | Less clutter. |
| S-Q8 | What the bare backing gap looks like | Plain backing with a faint silicone sheen (estimate). | No reference shows one. |
| S-Q9 | White under the print on clear stickers | Off (a pure filter); later a "White under the print" toggle. | Simplest correct look. |
| S-Q10 | Puffy sticker look | A glossy gel pillow, gently domed; a matte foam variant later. | The common puffy sticker. |
| S-Q11 | Peeling a sticker that has another sticker on it | Only the moved sticker peels; the ones above stay. | Same rule as glued pieces. |
| S-Q12 | Fingerprints on glossy stickers | Yes, fewer with more Tidiness. | Real gloss shows fingerprints. |
| S-Q13 | Removable stickers lifting at the edge | No effect when laying; only on removal. | No photo to calibrate it (see Photos). |
| S-Q14 | Stretched vinyl | Warped around the corner where laying started, by estimate. | No photo (see Photos). |
| S-Q15 | Laser-cutting vinyl | Allowed (no gating), with a melted edge and a short note. | Real vinyl should never go in a laser (harmful fumes); the note says so. |
| S-Q16 | Ripping a vinyl sticker off card | Keep the mark design's card tear; the torn fibres are patchy (35-70 % cover), densest where the peel started. | Revisit with a real photo (see Photos). |
| S-Q17 | Default foil colour | Gold; silver through the tint. | Like real seals. |
| S-Q18 | Random tilt for Add → Sticker… | Skipped; only the small laying error applies. | One source of misalignment is enough. |
| S-Q19 | When a puffy sticker floats over a step | Steps under 0.8 mm don't lift it. | Thick foam bridges small steps. |
| S-Q20 | What the picture generator is asked for in Add → Sticker… | Your subject plus "flat illustration, bold outline"; the words "sticker", "die-cut" and "transparent" are removed. The app adds the white border itself. | The app adds the border, so the picture must not bring its own. |
| S-Q21 | Show the back and the sticky band where a corner curls past upright? | On; in practice only at Daycare. | A corner rolled that far shows its underside. |

## Colour

| ID | Question | Default we build | Why |
|---|---|---|---|
| Print-A1 | Several pictures selected: set the same values or nudge each? | The same values, showing "Mixed" where they differ. | Clear and predictable. |
| Print-A2 | In Stuck down and For keeps, does changing a picture's colour peel it off? | No, it is free: a re-print. | Colour is a print choice, not a paper change. |
| Print-A3 | Offer "home printer, no colour management"? | Not yet (later phase). | Most people don't need it. |
| Print-A4 | Test-print step sizes | Brightness and Warmth 15, Contrast and Colour 20, cast 15. | Visible but not wild steps. |
| Print-A6 | Paper brighteners glowing under room light | Later; the numbers are ready. | Small effect. |
| Print-A7 | Should a card style carry its own Quick picks? | No. | Picks stay about the picture, not the style. |
| Print-A8 | An "Auto" button | Later. | Needs per-paper tuning first. |
| Print-A9 | Key for Compare (before and after) | B, plus a button. | Free and easy to reach. |
| Print-A10 | Brightness: exposure with a soft top, or a midtone slider? | Exposure with a soft top (shoulder). | Behaves like a camera and never clips harshly. |
| Print-A24 | How low-quality prints get a colour cast (Materials channel) | Per-ink density, so bare paper stays paper and white is never brightened. | A cast comes from ink, not from the paper. |

## Rendering and capture

| ID | Question | Default we build | Why |
|---|---|---|---|
| Render-D1 | What does turning "Render" off show? | A working view: the card as made (pieces, paper, print, glue, contact shadows, card texture) under plain work light, without camera, film, room, mood or table. Exports always use the full render. | Our reading of "render mode"; please confirm. |
| Render-D2 | Should the Render switch be remembered between sessions? | No: every start shows the render. Remembering it is a one-line change. | Good defaults on every start. |
| Render-D5 | Switch name and shortcut | Label "Render", menu item "Render view", key R. The "Digital render" camera chip keeps its name. | Your word; R was free. |
| Req-OD1 | Light falloff vs "very subtle" unevenness | Falloff follows each lamp's physics, capped per kind (candle 50 %, lamp and fire 25 %, window 15 %): a candle darkens the far side a lot, a window barely. The 12 % "subtle" cap covers only the Unevenness setting. | A real night-lamp photo shows 43 % falloff; a few % looks flat. |
| Paper-Q1 | How warm does white paper look on new cards? | 2.5D Paper Diorama, Victorian Scraps and Burnt & Rustic start at "Christmas warm" (white paper reads slightly cream); the other styles start at "Neutral". The Warmth chips change it. | Christmas cards are usually seen in warm lamp light. |
| Paper-Q5 | Does picking a lighting preset change the camera? | No: a preset sets lights, room and mood only; camera and table stay as they are. | Picking a light shouldn't swap your camera look. |
| Paper-Q6 | After a style switch, what happens to a scene you set by hand? | Each section you changed (lights, room, mood, camera, paper) is kept; untouched sections follow the new style. | Your choices survive; the rest stays matched to the style. |
| Paper-Q7 | The photographer (you, holding the camera): darkens the near edge by 2-3.5 % and shows as a dark shape in glossy reflections. On by default? | On in the photo presets except Studio; off in Studio, Scanner lamp and the working view (Render off). How dark it is in glitter and stickers is S1. | Someone always stands over a card to photograph it. |
| Paper-Q8 | Colour of tree lights reflected in foil and glitter | Multicolour in the "Christmas evening" preset; warm white in every other preset. | Multicolour reads as Christmas; warm white is calmer elsewhere. |
| Capture-L1 | "vet" in your capture list | Read as CRT: the card shown on an old TV or monitor and photographed (scan lines, glowing dots, curved glass). | Best fit; VCR is covered by VHS. |
| Capture-L2 | Framing of VHS, CRT and 90s computer art | Keep the card's shape; "Whole frame" (4:3, card in the middle) is a chip. | Your card stays the picture. |
| Capture-L3 | White balance | "Keep my mood" (the mood's warmth wins); "Like the real device" and "Set by hand" are the alternatives. | Warm scenes should stay warm. |
| Capture-L4 | Extra looks | "Flash snapshot" is a film stock with an orange date; "Photocopy" is a scanner type; "Instant photo" with its white frame ships now. | Fit the existing groups. |
| Capture-L6 | Default date stamps | VHS "DEC 24 1994", flash snapshot "'98 12 24"; both editable and can be switched off. | Nostalgic; the alternative is this year's date. |
| Capture-L5 | Punk Zine's default capture | Colour scan. | A colour photocopy lost too much of the card. |
| Capture-Q1 | Kindergarten style's camera for new cards | Phone camera (fallback: Modern camera). | A taste call. |
| Capture-Q2 | Tile label "VHS tape" uses a format name that was once a trademark | Keep "VHS tape" (your word); the alternative is "Video tape". | Now a generic format name. |
| Capture-Q3 | Old photo: its own tile or film stocks? | Its own tile. | Toning and marks don't fit the film controls. |
| Capture-Q4 | 90s computer art lighting | Its own flat light, with "Use my lights" as the opt-out. | That's how the era looked. |
| Contact-O26 | Clay capture: wet glue and see-through? | Shape only: dry see-through rule, no wet look; ridges and cockles kept. | Clay is about form, not paper optics. |
| Real-Q10 | Use a measured paper reflectance dataset (three paper samples under 205 light and view angles) to calibrate sheen? | Not yet: its licence must be checked, and downloading needs your OK. | Measurements, not renders, but unchecked. |

## Lettering

| ID | Question | Default we build | Why |
|---|---|---|---|
| Contact-O22 | Small letters lose notches at low skill | The same detail rule as for shapes. An optional guard that never fills a letter's holes (the inside of an O) can be added. | Physical; a child really does skip tiny notches. |
| Mark-Q23 | Moving a glued word | Every letter peels; checking letter by letter is later. | Simple first version. |
| UI-O11 | Deleting a word | The letters are swept off together into a loose pile; gathering them into one crumpled ball is later. | Reads as one action. |

## Document, history and editing modes

| ID | Question | Default we build | Why |
|---|---|---|---|
| Hist-1 | How many undo steps do saved cards keep? | The last 150 undo steps and up to 150 redo steps (owner chose 150 on 19 Dec; was 50); Off / 20 / 50 / 150 in the History panel footer. | Covers a long session in a few KB. |
| Hist-2 | Save redo steps too? | Yes. | Redo after reopening works as before saving. |
| Hist-3 | Keep photos you removed, so removing them can be undone after reopening? | No; an opt-in in the footer. | Privacy: a removed photo stays out of a file you share. |
| Hist-4 | A way to save without history | File ▸ Download a copy without history, plus the global Off. | Ctrl+S never asks questions. |
| Hist-5 | Step labels in shared files can hold your text ("Edit text") | Yes, as today; the footer says undo steps travel with the file. | Labels make History readable. |
| Hist-6 | After a crash: what does "without the last change" mean after an Undo or a jump? | The state before your last action. | That's the change under suspicion. |
| Hist-7 | When does "without the last change" become the main button? | After a crash loop, a crash within 90 s of opening with no step since, or a render error within 60 s of the last action. Otherwise "Restore my card" leads. | Only when the last change likely caused the crash. |
| Hist-8 | May crash recovery fetch the saved card to read its history? | Yes, with a 4 s timeout. | Lets it offer a step back. |
| Hist-9 | Cards opened from a file on disk | The crash note offers "Choose the file…" and asks "Open without the last change?" when you open it. | The app can't reopen disk files by itself. |
| Hist-10 | How long that question stays armed | This session, one open of that card. | Never surprises you later. |
| Hist-11 | Should the normal "Unsaved work found!" note also offer "without"? | No. | Nothing crashed. |
| Hist-12 | Name of "Go back further…" | Kept; the picker is titled "Go back to a step". | Plain words. |
| Hist-13 | Undo then Redo back to the saved state: unsaved? | No, it counts as saved. Edits undone all the way back do count as unsaved. | Those steps exist only in this session. |
| Hist-14 | A card opened at an earlier step counts as unsaved? | Yes. | It differs from the file. |
| Hist-15 | Autosave history size | Up to 150 steps, 4 MB of step data and 64 MiB of pictures, all local. | Long lettering edits are the biggest. |
| Hist-16 | Time limit when opening a card's history | Stops after 1.5 s or 150 steps per side; the list says so. | History never slows opening. |
| Mark-Q1 | Tidy, Hide and strength of peel marks in For keeps? | Yes; each tidy is a normal step. | You can really scrub glue off. |
| Mark-Q2 | After leaving For keeps, may ordinary undo go back over the For-keeps steps? | Yes; switching mode is a labelled history step. The alternative is a permanent barrier ("for keeps, even if you leave"). | You asked to switch the feature after the fact. |
| Mark-Q3 | "No, start from here": what happens to the glue? | Everything is glued down now: wet for the next minutes, with tug protection. | Truthful; "cured long ago" was rejected. |
| Mark-Q4 | Export while glue is still wet | Export as seen; an optional "Let the glue set first" checkbox. | What you see is what you get. |
| Mark-Q5 | Name of the hardcore mode | For keeps (runner-up: "No take-backs"). | Reads well in a menu. |
| Mark-Q7 | How far you must drag a glued piece before it peels | Rubber cement 4 px; glue stick, spray, tape 6; foam and glitter glue 8; PVA and hot glue 10; wet glue 3. Arrow keys need a double press within 1.5 s. | Stops stray clicks; revisit after first real use. |
| Mark-Q8, Plan-D1 | Moving a piece that would tear | Never refused: the piece tears (holes and deposits), with a "Peels off · may tear" badge from 30 % predicted and a one-time note. | Every tool stays available. |
| Mark-Q9 | Peel-mark strength slider | 0.2 to 1.5 (Faint, Real at 1.0, Bold). | Calibrated at Real. |
| Mark-Q10 | Mode for new cards | Dry fit; an app preference "New cards start in". | The gentlest start. |
| Mark-Q11 | Keep the clock time of each change? | No. Only a wet glue's time, until it sets; removed when sharing. | Privacy. |
| Mark-Q12 | Crash restore in For keeps | Snapshot-based, as in the other modes. | It recovers from a fault; it is not an undo. |
| Mark-Q13 | History hover preview in For keeps | Off, with a tooltip. | A preview would have to simulate the peels. |
| Mark-Q14 | For-keeps undo speed | Holding Ctrl+Z makes one step; at most 4 steps a second. | Every undo is a physical action. |
| Mark-Q20 | Glued pieces stacked on a piece you move | Later; for now they stay where they are. | Big change. |
| Mark-Q21 | Dust on old tacky residue | Later. | Small effect. |
| Mark-Q22 | Hover tooltips on peel marks | Later. | Nice to have. |
| Mark-Q24 | Curling-corner preview while tugging | Later; only the threshold for now. | Animation work. |
| Mark-Q26 | Old marks showing through a piece glued over them | Later. | Small effect. |
| Mark-Q27 | A scraper brush that removes marks locally | Later. | Tidy works for whole marks today. |
| UI-O3 | Offer Exact copy? | Yes, at every level (Edit menu, context menu, Ctrl+Shift+D / Ctrl+Shift+V). | Sometimes you want a twin. |
| UI-O4 | Cut then Paste: a move or a copy? | A move (keeps its wear) for the first paste only. | That's what Cut means. |
| UI-O5 | Is a copy of a hand-drawn shape redrawn with its own wobble? | Yes: every copy is drawn again by hand. | Real copies are never identical. |
| UI-O6 | Low-skill copies sometimes cut with the grain turned 90°? | Yes: 35 % at Daycare, never from Master paper artist up. | Beginners don't watch the grain. |
| UI-O20 | If the browser keeps Ctrl+Shift+D or Ctrl+Shift+V | The menu items stay; the shortcut moves to Ctrl+Alt+D / Ctrl+Alt+V. | Browsers own some keys. |
| UI-O23 | God-like copies | No error at all. | God-like makes no mistakes. |
| UI-O14 | Pieces above a removed piece sink into the gap | Later; they stay in place. | Physics work. |
| UI-O16 | A tape-mended seam when a torn-up piece is put back in For keeps | Later; the halves butt together. | Nice to have. |
| UI-O17 | Frustration also means a little more damage in For keeps | Only a little (capped at 0.1); "Lively paper" off removes it. | Keeps For keeps fair. |
| UI-X3 | Does the app's look follow a History hover preview? | No; only a committed jump. | Hovering shouldn't restyle the app. |

## UI and motion

| ID | Question | Default we build | Why |
|---|---|---|---|
| UI-Q1 | Menu rows as separate paper slips? | No: the menu sheet is the paper; rows are writing with a highlighter. | Calm and readable. |
| UI-Q4 | Do fonts change with skill? | Never. | Text must stay readable. |
| UI-Q5 | Daycare's stop-motion stepping (125 ms poses): too choppy for daily use? | Keep it; review in a manual session. | It sells the hand-made feel. |
| UI-Q6 | Smudges, crayon scribbles and glue blobs on the UI: follow Tidiness instead of the master? | Master only. | One skill drives the app's look. |
| UI-Q7 | Mouse pointers per level or per band? | Per level (five). | Matches the ladder. |
| UI-Q8, UI-O8 | Where the look and motion settings live | View ▸ App look; View ▸ Motion (Less motion, Animate removing pieces, Lively paper). Less motion overrides the other two. | Easy to find. |
| UI-Q9 | Closing a message slip: peel or crumple? | Peel. | Crumpling means delete. |
| UI-Q10 | Dropdowns in high-contrast mode | Paper list boxes everywhere with full keyboard support; the plain control can be switched back if needed. | Same look, still accessible. |
| UI-Q11 | Should the UI react to how frustrated you seem? | No, never. | The UI stays steady. |
| UI-Q12 | Tab stack edges: show how many tabs exist? | Two fixed edges only. | Less noise. |
| UI-Q15 | Let the next tab peek sideways before it swaps? | No: the page rises out of the stack. | Sideways travel would move controls under the pointer. |
| UI-Q16 | Bigger tilt for large controls at Daycare? | No: tilt caps from 5° (small) down to 1° (wide); extra childishness goes into decorations you can't click. | Tilted big controls are hard to hit. |
| UI-Q17 | Do labels lean with their paper? | The same way, but at most 0.6°. | Text stays easy to read. |
| UI-Q20 | Should the UI's light follow the card's light from the Render tab? | No: one fixed top-left light. Delete animations follow the card's light. | The UI shouldn't shift with your scene. |
| UI-A1 | Camera effects (Noise, Depth of field, Lens character, Specks and streaks): plain amounts or messy-to-neat sliders? | Plain amounts, None to A lot, as they are. Closed by U064 (18 Dec): every slider now has more of what its title says on the right; JPEG quality and Evenness already do, because their titles name the good end. | The owner withdrew the neat-on-the-right rule, so there is nothing left to flip. |
| UI-A2 | Should Position be the first section of a piece's panel? | No: Paper, Cut, Position, Glue, Height. Size is the biggest single number, but pieces are normally moved and scaled with the handles. One constant (`PROPS_SECTION_ORDER` in `PropertiesPanel.tsx`) flips it. | Highest impact first, weighted by how often a panel control is used. |
| UI-A3 | The style "Kindergarten Art Time" and the skill level Kindergarten share a name | Keep the style's name (it is the name you gave in your first request); its text now says "safety scissors". "Classroom Art Time" is a one-line rename if the clash confuses. | The skill ladder allows five names only; the style is not a skill level. |
| UI-A4 | What felt odd about the mouse-wheel zoom? | The steps are smaller (about 10% a notch) and glide, a sideways wheel pans, and the cut-out mat uses the same step. If it still feels odd, tell me what you see (too fast, too slow, jumpy, wrong spot, drifting, a trackpad). | The measurements showed no drift and no frame problem, so the cause was feel. |
| UI-A5 | Is "Simple" the right first-run default, and are the names "Simple" and "All settings" right? | Yes: Simple on first run, no tour; the switch "All settings" is in the menu bar and the key M flips it. The strings live in one file. | People who are new meet fewer settings; you, who want everything, flip one switch once and it is remembered. |
| UI-A6 | Should the menus and right-click menus also fold their rarely used rows in Simple (the Style menu has 17 rows, context menus 11 to 14)? | No: menus stay complete at both levels, because Simple hides Flip, Straighten, New wobble, Lock, Hide, Copy and Cut in the panels and the right-click menu is where they remain. | A compact Style menu can come later as a separate polish. |
| UI-A7 | Should Height (Raised above the card) show in Simple on depth styles such as 2.5D Paper Diorama? | No: Height is only in All settings for every style. | The Simple set must not depend on the style. Say so if people get lost on 2.5D. |
| UI-A8 | The Edit menu has no Copy, Cut or Paste (the piece right-click menu has them). Add them to Edit? | Not now; Duplicate covers the common need. | Menu content is outside the Simple work. |
| UI-A9 | Should the preset cards and the 11 style cards become compact in Simple so Mood, Camera and The card appear in the first screen? | Not in the first build; a polish pass could show name and swatch only. | It changes layout, not what is shown. |
| UI-A10 | The Generate dialog's 33 Ideas are all Christmas themed while the program is not Christmas-only. Should Ideas follow the card style or season? | Not in this work. | The Ideas row is the first thing a beginner sees in Simple; changing it is content, not the Simple mechanism. |
| UI-G1 | When you delete a group that contains a locked piece, what should happen? | The unlocked pieces are deleted and the locked ones stay in the group, with a status line saying so (the same rule as deleting a plain selection today). | One consistent rule for locks; a refusal would be a dead end. Say so if you would rather it refused. |
| UI-G2 | How do you pick one piece inside a group on the card? | Alt+click (Option on a Mac); a plain click picks the whole group and a second click on a piece of the picked group picks that piece; double-click still edits the piece; Shift+click adds or removes a whole group. | Ctrl already means "move freely" and "remove from the selection". |
| UI-G3 | Does a selection rectangle across part of a group pick the whole group? | Yes (hold Alt to pick single pieces). | A half-picked group moved on the card would tear apart. |
| UI-G4 | Grouping pieces that are not next to each other in the stack: may the pieces in between drop below the new group? | Yes: the group gathers at the topmost picked piece and the status line says so; Undo puts it back. Pieces that are already next to each other never change the picture. | Refusing would be a dead end. |
| UI-G5 | Should open or closed groups be remembered in the saved card, in this browser only, or not at all? | In this browser only (per card, never in the file, never an undo step, never "unsaved changes"). | A view preference must not dirty or travel with the card; another computer starts with all groups open. |
| UI-G6 | Groups: how deep, and what comes first? | First release: one level (a group holds pieces). Three levels, thumbnail piles, a list right-click menu, numeric group Width, Height and X, Y, and isolation mode (double-click goes inside a group) come after you have tried it. | The owner asked to group layers; the smallest useful slice first. |
| UI-G7 | Group flip: horizontal only in the first release? | Yes; the model has no vertical flip (vertical is horizontal plus a half turn and can be added later). | Smallest slice. |
| UI-G8 | With groups open the list is only about 3 rows tall at 1024x700. Raise the default list height when the card has groups? | No change now; closed groups, auto-reveal and the splitter are the counter-measures. | The list height is balanced against the Properties panel. |
| UI-G9 | Pieces that are not next to each other when you group them (the question UI-G4 asked), as built | Yes, as UI-G4 says: the group gathers at the topmost picked piece, the pieces between drop just below it, and the status line reads "Grouped 2 pieces as “Group 1” — the pieces between them now sit below it. F2 names it". One Ctrl+Z puts everything back. Checked headless. | Refusing would be a dead end; the line and Undo cover it. |
| UI-G10 | A group left with one piece, and Group with one piece picked | A group of one stays (a delete can leave one); Group with one piece picked is refused with "Pick two or more pieces to group them" and makes no undo step. | A group of one is harmless; grouping one piece does nothing useful. |
| UI-G11 | After you press Enter or Esc in a rename box in the Layers list, where does the keyboard focus go? | Back to the same row (a click away leaves it where you clicked). Found by the headless keyboard run: it used to fall to the page, so H, L and the arrows did nothing. | A keyboard user must keep their place. |
| UI-G12 | Menu rows are about 30 px high; the new group buttons are 44 px | Closed in part 4 (19 Dec): the group rows in the Edit menu and the right-click menu are 44 px high; the other menu rows stay 30 px for now. A taller menu overall is a separate decision. | The owner can ask for 44 px on every menu row. |
| UI-G13 | A "Put in a group" submenu and icons on the Group and Ungroup menu rows | Closed in part 4 (19 Dec): the submenu is built (nearest group first, in the Edit menu and the right-click menu), and so is Take out. Menu rows still have no icons. | The owner can ask for icons later. |
| UI-G14 | Words that section 8 of the design does not list (for example "There is no group just above to put it in", "It is not in a group", "Already at the back of “G”", "Showed “G” (4 pieces)", "Locked “G” (4 pieces)", "Flipped “G”", the Turn labels; and, added with the canvas and menus: "It is already a group", "Pick two or more pieces to group them", "Nothing picked is in a group", "Select group members" with its hint "Pick every piece in the group" and "Every piece of the group is picked already", the "Put in a group" row and its hint "Move the picked pieces into a group that is already on the card", the status line "Group “G” — click a piece again to pick it, Alt+click picks just the piece", "2 locked pieces stayed", the status bar tip "Snowman (group of 4) picked" and "2 groups and 1 piece picked", the tag notes " · locked" and " · some pieces are locked", the About rows "Click again / Alt+click" and "Group the picked pieces / ungroup them") | Built in the same plain voice (the words "group" and "piece" only; names cut to 24 characters). Say so if any should read differently; they are collected in `state/groupOps.ts`, `ui/panels/treeWords.ts`, `groupCardText.ts`, `ui/menus/groupMenu.ts` and `ui/viewport/groupCanvas.ts`. | The design had no line for them. |
| UI-G15 | Turning a group by the Turn left 15 and Turn right 15 buttons: do glue strokes turn with it? | No: glue strokes move with the group but do not rotate (the same limit as any multi-pick today). | Glue turning is the glue owner's change. |
| UI-O1 | Crumple and flick flourishes while dry-fitting | Yes, toned down (×0.6). | Dry fit is playful but calm. |
| UI-O9 | Any mood indicator? | None; crumpled balls on the desk are the only hint. | Not judgemental. |
| UI-O12 | Stop-motion stepping by skill | Yes: choppier poses below 0.625, smooth above; movement steps too below 0.375. | Low skill feels hand-animated. |
| UI-O13 | Tear and crumple sounds | Later, off by default. | Sound can annoy. |
| UI-O15 | History jumps | A 120 ms fade, no physics. | Fast and clear. |
| UI-O21 | Toss deleted pieces toward the wider visible desk side? | No; where a piece lands depends only on the card. | Same card, same desk. |
| Contact-O30 | Does the Card maker panel itself change with skill? | Never: its tracks and targets stay put; only its surface finish may follow skill. | Controls must not move under you. |

## Workspace

| ID | Question | Default we build | Why |
|---|---|---|---|
| Desk-Q1 | Tools on the desk (scissors, glue stick, ruler)? | Not now. Later at most: generic, unbranded and optional. | Keeps the focus on the card. |
| Desk-Q2 | For messy makers: scraps right up against the card, or tucked under its edge? | Up against it, yes; tucked under it, never. The clear zone is 3 mm at Daycare and Kindergarten and grows from Weekend crafter up. | Your call: tucking needs an extra desk layer. |
| Desk-Q3 | Scraps in exports | Off. Per card, "Scraps in the picture" in the Render tab's table section turns them on. | The card is the subject. |
| Desk-Q4 | Leftover photo offcuts in pictures and thumbnails | Face down; "Show photo leftovers" (per card, off) shows them face up. | They show parts of photos you cut away. |
| Desk-Q5 | Should Fit zoom out to show the desk? | Only when plain fit would show under 15 % of the scraps, and by at most 40 mm per side. "Show the whole desk" is one click away. | Card first. |
| Desk-Q6 | What does Tidy up keep? | Glue films (they're stuck) and about 30 % of the glitter. Clean removes everything. | Glue and glitter don't sweep away. |
| Desk-Q7 | "Tidy up as I go" | Off, per card. When on, after every 8 new scraps it tidies all but the newest 8. | Some mess is part of the fun. |
| Desk-Q8 | Scraps on by default? | On, app-wide. Off records and draws nothing; the tag stays, dim, to turn it back on. | It's part of the craft feel. |
| Desk-Q9 | Left or right hand: per card or per app? | Both: the toggle sets the app preference and the current card. | New cards follow your hand. |
| Desk-Q10 | Do scraps move live while you drag a fader? | No; they follow on release (animated). Undo, redo and loading snap. | Calm while adjusting. |
| Desk-Q11 | Can Tidy up and Clean be undone, also in For keeps? | Yes, each is one ordinary step. | Tidying is an action, not a mistake. |
| Desk-Q12 | Who decides how a deleted piece goes (crumple, rip, aside)? | The delete animations decide; the desk decides where it lands. | One owner per decision. |
| Desk-Q13 | Glue on the cutting mat | An estimated look (darker, satin while wet, dull streaky haze when dry). | No real photo yet (see Photos). |
| Desk-Q16 | Should the offcut stack be fully off screen at Fit? | No: its bottom 3 mm peeks into view. | Shows the offcuts were kept. |
| Desk-Q18 | First-time note | Once per app, 6 s, on a paper slip by the tag. | Explains the feature once. |
| Desk-Q19 | "Older scraps have settled…" note | Once per card, the first time it happens. | Explains why old scraps stop moving. |
| Desk-Q20 | Margin around the card in pictures with scraps | Follows where the scraps are (between 0.2 and 0.6 of the short side): a messy desk makes a wider picture, a God-like desk stays close. | Shows the mess that's there. |
| Desk-Q21 | When do trimmed strips become scraps? | Set so that Weekend crafter still leaves snips. | Ordinary makers leave offcuts. |

## Process

| ID | Question | Default we build | Why |
|---|---|---|---|
| Plan-D24 | Add a test library that needs a download (a browser-like test environment)? | No, not without your OK. Tests use static markup and real-browser scripts. | Downloads need your permission. |
| Rend-Q4 | Is Gluesday purely personal? It decides whether code under a non-commercial licence may be used. | Treated as public: only permissive licences (MIT, BSD and similar); ideas from other code, never files. | The repository is public. |
| AI-Q1 | Use the newer gated text-selection model? You would accept its licence and log in once. | Not used; text selection uses the open models. | Works without it, just misses odd phrases more often. |
| AI-Q2 | Add the 33 GB "best quality" image generator? | No; the current quality model stays the default. | Large download. |
| AI-Q3 | Allow AI models licensed for non-commercial use only? | Not used by default. | The repository is public; your call for personal cards. |
| AI-Q4 | A GPU driver setting that turns "out of video memory" into an error instead of a 10-50× slowdown | Up to you to set; nothing changes until you do. | Only you can change driver settings. |
| AI-Q5 | Turn on the operating system's Developer Mode (saves disk when AI models update)? | Optional; off. | Nice to have. |

## Photos that would help

No openly licensed reference covers these, so a few of your own phone photos would settle numbers that are estimates today (REF-23, REF-24). Nothing waits for them.

**How to shoot.** Use the phone's normal camera with filters and HDR off. Put a ruler and a white or grey card in the frame, and note the paper, the glue and the light. Put them in any folder, tell us where, and say what each one shows; they are labelled "real photo" in `references/`, and the images stay on your machine (only the notes are committed).

| ID | What to shoot | Why it helps |
|---|---|---|
| Photo-1 | **A tissue-paper collage under a desk lamp.** A few overlapping tissue pieces glued on white card; one desk lamp at about 45°, 30-50 cm away, other lights off. One shot straight down, one from a low angle. | Sets how tissue darkens and gets more colourful where sheets overlap, and how fast lamp light falls off across a card. |
| Photo-2 | **A warm lamp plus a window: two shadows.** Daylight from a window on one side, a warm bulb on the other; a few pieces raised on foam pads so each casts two shadows. | Sets the colour of each shadow (the warm lamp's shadow looks bluish) and how mixed light balances. |
| Photo-3 | **Foil or glossy paper under tree lights.** Gold or silver foil, glossy photo paper and some glitter on a card, lit only by a string of small lights; a second shot with a room lamp on too. | Sets the size and brightness of small glints and light reflections. |
| Photo-4 | **45° tears on newsprint, wrapping paper and copy paper.** For each paper, tear two strips starting at 45° to the sheet's edge (one each way), lay them on a dark surface with a ruler, shoot straight down. Note which way the paper tears straighter. | How far a tear swings toward the grain gives each paper's grain ratio, used for tears and cuts. |
| Photo-5 | **Which face gets the torn lip, and how wide.** Tear printed copy paper and newsprint, once pulling the piece toward you and once away. Photograph both faces against black, with a lamp low at the side. | Today the white band always shows on the front (Rend-Q3, Mech-Q1); this settles the side and the width. |
| Photo-6 | **The curl of a peeled-off piece.** Glue a strip of printer paper and one of card with a glue stick; peel them off after 1 min and after 30 min; lay each peeled piece on the table and shoot from the side with a ruler. | Sets how much removed pieces curl, for peel marks and delete animations (Mech-Q11). |
| Photo-7 | **A phone-flash photo of plain paper.** A sheet of plain white printer paper and a printed photo on a table; flash on, straight down from about 30 cm, then at 45°. | Sets the flash hot spot and paper sheen when the light sits next to the lens (Real-Q4), for the Phone camera look. |

**Also useful** (from the designs above):

| ID | What to shoot | Why it helps |
|---|---|---|
| Mark-Q6 | Glue stick and white PVA glue on printer paper and on card; lift pieces after 10 s (a slide), 1 min, 5 min and 30 min. One shot straight on and one at a low angle, in daylight. | The only calibration for fresh glue residue, a wet slide and a dent in peel marks. Until then they use documented estimates. |
| Contact-O8 | Tissue and printer paper glued over watercolour paper, lit from a low side angle. | Decides whether fine paper texture shows through a glued sheet. |
| Contact-O19 | Printer paper glued over a print with plenty of white glue, photographed while still wet. | Gives an absolute target for wet show-through. |
| Desk-Q13 | Glue-stick smears on a cutting mat, wet and dry. | The mat's glue look is an estimate. |
| G-Q4 | Plain card, a line of glue, glitter poured and blown: the glitter left along the edge of a raised piece. | The strength of these glitter lines is an estimate, and is tuned only after a real photo. |
| S-Q13, S-Q14, S-Q16 | A removable sticker with a lifting edge; a stretched vinyl sticker; a vinyl sticker ripped off card. | No openly licensed photo shows these. |
| Mech-Q7 | The same simple shape cut by one person at 25, 50 and 100 mm. | Tests how mistakes grow with size. |
| REF-23 | Close-ups of glossy photo paper and glossy magazine paper; if you have a video player and an old tape, a paused frame on a TV. | No openly licensed close-ups or real tape frames exist in the set. |
