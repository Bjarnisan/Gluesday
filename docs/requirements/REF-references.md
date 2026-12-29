## References, research and explainer (REF)

Reference photos (real vs rendered, where they live, kept in projects), research, and the explainer site. 50 requirements (35 met, 2 partly met, 3 designed, 1 planned, 1 not started, 8 standing rules).

**REF-01 · Research cutting and collect references** — *Met* · user

- Do extensive research on cutting styles and collect plenty of reference photos for them.
- Source: U001, 17 Dec. 'Do a ton of research and find plenty of reference photos'.
- Check: The references folder holds many cutting-style photos with a manifest and notes, and a research summary exists.
- Evidence: `references/01-scissors-cuts` .. 05-folds-creases (`manifest.json` + `NOTES.md`; 226 entries at audit 20 Dec); `references/research/PAPER_MECHANICS.md` §3-5.

**REF-02 · Glue reference photos** — *Met* · user

- Collect a large set of reference photos or footage of glue effects.
- Source: U001, 17 Dec. 'Again look for a ton of reference footage'.
- Check: The references folder has a glue set with a manifest and notes.
- Evidence: `references/06-glue-adhesives` (36 entries), 22-layer-contact-glue-soak (52), 23-peel-residue-marks (34).

**REF-03 · Paper-type reference photos** — *Met* · user

- Download plenty of reference photos of the paper types.
- Source: U001, 17 Dec.
- Check: The references folder has a paper-types set with a manifest and notes.
- Evidence: `references/08-paper-types` (53 entries), 18-special-papers-materials (72).
- Note: Refined by U006 (photos of plain paper, not only paper art).

**REF-04 · Plain-paper reference photos** — *Met* · user

- Material references include photos of plain paper (macro textures, backlit sheets, paper on tables, worn and crumpled paper, special papers), not only paper-cut art.
- Source: U006, 17 Dec. Folders 14-18 hold these.
- Check: Folders 14-18 exist with ground-truth plain-paper photos.
- Evidence: `references/14-paper-macro-textures`, 15-paper-light-transport, 16-paper-on-tables-lighting, 17-paper-wear-deformation, 18-special-papers-materials.

**REF-05 · Tell the user where references are** — *Met* · user

- Tell the user where the reference photos are stored so they can review them.
- Source: U001, 17 Dec (also: work log 1 §7; work log 6 §7; work log 7 §7; work log 8 §7). Answers U001's 'Let me know where you place the reference photos'.
- Check: The user has been told the references folder and its gallery page, and the README points there.
- Evidence: the user was told on 17 Dec (the `references\` folders, the `references\index.html` gallery and `references\research\`), and again on 18 Dec; `README.md:34-35` points there too. The final report will repeat the locations (NFR-034).
- Note: Pending. Also recorded as: "The final report tells the user where the references are: `references/01-27` folders, `references/index.html`, `references/research/` and the in-app Refs tab." Leftover.

**REF-06 · Reference folder layout** — *Met* · deduced

- Reference photos live in references/&lt;NN-topic>/ folders, each with a `manifest.json` and `NOTES.md`.
- Source: Deduced from work log 1 §7; work log 2 §3: Organises U001's 'ton of reference photos' for review.
- Check: Every `references/NN-*` folder has both files.
- Evidence: `references/01..28` plus `06b-hot-glue` each have `manifest.json` and `NOTES.md` (26 uses glitter/ and stickers/ subfolders with their own manifests). Audit 20 Dec: checked by script over 1368 entries; 2 entries lack a `title`.
- Note: Folders 01-21 committed; 22-23 committed; 24-27 from design jobs pending.

**REF-07 · Real vs rendered labels** — *Met* · user

- Reference images are labelled as real photos or scans versus rendered or illustrated images.
- Source: U005, 17 Dec.
- Check: Every reference manifest entry has a capture label (photo, scan, render, illustration...), and the gallery shows it.
- Evidence: manifest field capture on every entry; `references/index.html:53-151` (real/render badges).

**REF-08 · Manifest fields and capture labels** — *Met* · deduced

- Every reference image's manifest entry records title, description, source page, image URL, licence, author, capture type (photo, scan, photo-composite, render, digital-illustration, ai-generated, screenshot) and realism use (ground-truth or mood-only), and the gallery shows the label.
- Source: Deduced from U005 (17 Dec); work log 3 §2 (manifest schema); work log 3 §2, §5 (reference audit): Standing-rules note references-real-vs-rendered defines the fields.
- Check: Every `manifest.json` entry has capture and realism_use; gallery 'Unlabelled' count is 0.
- Evidence: every manifest entry in `references/01-27` has file, subtopic, title, description, source_page, image_url, license, author, capture, realism_use, capture_note.

**REF-09 · Disputed labels default to mood-only** — *Met* · deduced

- Disputed capture labels default to mood-only.
- Source: Deduced from work log 3 §5 (reference audit): When unsure whether an image is real, don't calibrate realism on it.
- Check: Entries with capture_disputed have realism_use mood-only.
- Evidence: the 3 disputed entries have realism_use mood-only; `references/index.html:53-151` (disputed handling).

**REF-10 · Calibrate on real photos only** — *Standing rule* · deduced

- Realism is calibrated only on real photos or scans marked ground-truth; never on renders, digital illustrations, composites, screenshots or mood-only images.
- Source: Deduced from U005 (17 Dec); U006 (17 Dec); standing-rules note references-real-vs-rendered; `PAPER_MECHANICS.md` (calibration rule); `RENDER_REALISM.md` (labels); work log 3 §7; standing-rules note references-real-vs-rendered; build order: build_plan W5 realism-a gates, §3.1; build order: wave-1 tests-gates T1 brief; mark design §6.3; mark design open questions Q6; paper design plan §0; paper design review checklist; contact design header; contact design §11 'Targets move only with a photo measurement': U005 asks to differentiate rendered from real photos; the reason is to calibrate only on reality.
- Check: All gate photos are tagged ground-truth (review check: 32 of 32).
- Evidence: manifest field realism_use; `references/index.html` calibration filter; `references/research/RENDER_REALISM.md` §6 (gates against named ground truth).
- Note: Standing rule. Standing-rules note: real vs rendered references. A home photo shoot is proposed for fresh residue, a wet slide and a dent (C2, C8, C11). Also recorded as: "Contact, glue and edge realism are calibrated only on real photos and scans (capture photo or scan, realism_use ground-truth); targets move only with a photo measurement, and NC/ND-licensed photos are measured on local crops that are never reproduced." Each design brief names its calibration photos; the developer checks at each wave.

**REF-11 · Visual checks against real photos** — *Standing rule* · deduced

- Every realism effect is checked visually against real reference photos at 100 % and at viewport zoom, and numeric realism gates are measured only against ground-truth photos at equal px/mm in linear light.
- Source: Deduced from U001 (17 Dec); U005 (17 Dec); `docs/ARCHITECTURE.md` (quality bar); `RENDER_REALISM.md` §6; standing-rules note references-real-vs-rendered: Realism of the paper simulation is the priority (U001); calibrating on renders would copy someone else's mistakes.
- Check: Each gate names its ground-truth photos (all 32 gate photos are tagged ground-truth).
- Evidence: `docs/ARCHITECTURE.md:124-130` (checked against photos at 100 % and viewport zoom); `references/research/RENDER_REALISM.md` §6.
- Note: Checked in each wave's visual review.

**REF-12 · Laser calibrated on named photos** — *Designed* (owner: build order: L4, print-adjust design) · deduced

- Laser realism is calibrated by measuring named real photos (band widths, colours, smoke profiles) first; gates compare to those numbers, and photos with unknown operator skill are bracket gates (the photo must fall inside the skill sweep); every rendered output is labelled rendered.
- Source: Deduced from U005 (17 Dec); U006 (17 Dec); laser design §9.2: Calibrate realism on real photos only.
- Check: Photo-measurement section in the laser references notes; gates L1-L12 reference it.
- Evidence: `references/25-laser-cut-paper` (32 entries, manifest and notes tracked). Audit 20 Dec: the laser cut core exists (`app/src/cut/laser.ts`, kerf and registration meta) but no photo-measurement section or gates L1-L12 tie it to these photos. Missing: calibration against the named photos.

**REF-13 · Glitter checked on real photos** — *Partly met* (owner: build order: L5, glitter and sticker design) · deduced

- Glitter realism is checked against real photos and scans (glitter lettering postcards, classroom card, pour halo, brightness spread), with missing evidence (seam and blow-off photos) listed as a reference gap.
- Source: Deduced from U005 (17 Dec); U031 (18 Dec); glitter design §11, §15: Calibrate on real photos only.
- Check: G-R1-G-R5 side-by-side reviews.
- Evidence: `references/26-glitter-and-stickers` (41 entries, `glitter/` and `stickers/` manifests tracked). Audit 20 Dec: the glitter slice is built (`app/src/glitter/`, G5 numbers under NFR-137) and `docs/GLITTER.md` §1.8, G-R1 to G-R5 name the REAL photos it is judged against. Missing: no recorded G-R1 to G-R5 side-by-side sheet found in the repo; the full photo review (G4) is not done.

**REF-14 · Sticker gates use real photos** — *Designed* (owner: build order: L5, glitter and sticker design) · deduced

- Sticker realism gates use named real photos only (ground-truth for numbers, mood-only for shape); defects with no open-licence photo (bubbles, wrinkles over a layer, lifted paper corners, fingerprints, vinyl stretch and others) are held to physics numbers and a review pass, never to a render.
- Source: Deduced from U005 (17 Dec); U031 (18 Dec); sticker design §12.2: Calibrate realism on real photos only.
- Check: G1-G12; reference gaps listed in notes.
- Evidence: `references/26-glitter-and-stickers` (41 entries, manifests tracked). Audit 20 Dec: only the lay-plan seam exists (`app/src/sticker/laySlip.ts` and its test); stickers are not built. Missing: the sticker feature and its gates.

**REF-15 · Desk realism from real photos** — *Designed* (owner: build order: workspace roles, workspace design) · deduced

- Desk realism is calibrated on real workspace photos only (ratios of spread messy/tidy and average/tidy), not absolute distances.
- Source: Deduced from U005 (17 Dec); U033 (18 Dec); workspace design §1, gate G12: Calibrate on real photos only.
- Check: G12 side-by-side with ground-truth photos.
- Evidence: `references/27-craft-workspace-mess` (25 entries, tracked). No-gating rule: pinned by `noGating.test.ts` (a static check). This row's own work: see the other evidence.

**REF-16 · Licensing of reference images** — *Standing rule* · deduced

- Reference images are openly licensed (CC0, CC BY, CC BY-SA, public domain or similar free licences); NC and ND images are kept for internal reference only and never shipped, redistributed or used as textures; copyrighted images and videos are kept as links only.
- Source: Deduced from U001 (17 Dec); U005 (17 Dec); `references/01-scissors-cuts/NOTES.md` (licence note); `references/14-paper-macro-textures/NOTES.md` (licences); `references/index.html` (licence list); work logs 1-8 standing constraints; realistic-cutting brief Research and references; build order: wave-1 tests-gates T1 brief: Public repo and copyright; the gallery lists 53 licences including NC and ND.
- Check: Licence field per manifest entry; no NC/ND image used in app assets.
- Evidence: license field on every manifest entry; .gitignore keeps reference images out of the repo; `app/public/samples/SOURCES.md`.
- Note: Standing rule. Standing rule shared with every design job. Also recorded as: "Reports never reproduce non-commercially licensed reference images; measurements come from local crops with their location recorded." About 260 entries are NC/ND (internal only). 47 entries say Unsplash License and 7 Pexels License, which are not in the listed licences: flag them as internal-only or name these licences in the rule.

**REF-17 · Reference files not committed** — *Met* · deduced

- Reference image files are not committed to the public repository (gitignored); manifests and NOTES are tracked, so a clone lists every image's source, author and licence.
- Source: Deduced from `README.md` (not in the repository); .gitignore (`references/**/*.jpg` etc.); work log 1 §3 (.gitignore); work log 5 §2: Third-party photos must not be redistributed; binaries are large.
- Check: git ls-files references shows no image files.
- Evidence: .gitignore (references jpg/jpeg/png/webp/gif); git ls-files lists no reference image (only `app/public/capture-thumbs/*.webp` and `app/public/samples/*.jpg` are tracked).

**REF-18 · Every reference image verified** — *Standing rule* · deduced

- Every reference image folder is verified before use: each image viewed whole, its licence checked against the source page, its file hash re-checked against a fresh download, its description matched to what it shows, duplicates removed, and the gallery rebuilt with zero unlabelled or disputed images.
- Source: Deduced from U001 (17 Dec); U005 (17 Dec); UI design references verification report (design notes, not in repo); work log 2 §3 (0-byte file); work log 2 §7 (broken-file scan); `references/14-paper-macro-textures/NOTES.md` (audit logs); `references/22-layer-contact-glue-soak/NOTES.md` (audit log): Honest labelling and licensing of a large public reference set.
- Check: Verification report per folder; gallery script reports 0 unlabelled and 0 disputed.
- Evidence: the audit logs in the folders' `NOTES.md` (for example `references/14-paper-macro-textures/NOTES.md` 'Audit log (independent verification pass, 2026-12-18)', `references/22-layer-contact-glue-soak/NOTES.md`) and the labels in each folder's `manifest.json`.
- Note: Seen for folder 24 (41 of 43 images kept); glitter/sticker and workspace folders have the same verify step. Also recorded as: "Every kept reference file is verified as a real image (magic bytes, over 15 KB, opens), checked for duplicates across all folders, and viewed at 1:1 to confirm it is a real capture before being labelled ground-truth." Each new folder goes through a verification job before use.

**REF-19 · Design reference folders privacy-scanned** — *Standing rule* · deduced

- Reference folders made by design jobs (22-27) are committed only after a privacy scan.
- Source: Deduced from work log 8 §7 item 5: Work items' notes may contain local paths.
- Check: Privacy grep over the folders before commit.
- Evidence: folders 22-27 are tracked (audit 20 Dec: manifests and notes only, no image tracked); build plan (design notes, not in repo) §7 steps 1 and 10 (whitelist, privacy grep).
- Note: 24-27 wait for the privacy scan before commit.

**REF-20 · Reference gallery page** — *Met* · deduced

- `references/index.html` is a static gallery of every reference picture with a real-vs-render badge, filters for real photos and scans only and for the calibration set (real, ground truth), and the author, licence and source link per picture; it is rebuilt with `scripts/build-reference-gallery.mjs`.
- Source: Deduced from U001 (17 Dec); U005 (17 Dec); `references/index.html`; `README.md` (where things are); work log 1 §7; work log 3 §7; work log 5 §3: U001: the user wants to review the reference photos; U005: real vs rendered visible.
- Check: Open the gallery: badges present, filters work, counts match manifests.
- Evidence: `references/index.html:53-151`; `scripts/build-reference-gallery.mjs`.

**REF-21 · In-app reference library** — *Met* · deduced

- The app's Reference library (GET /api/references) shows every category with its notes and images, has a 'real only' filter and serves cached resized thumbnails.
- Source: Deduced from U001 (17 Dec); `backend/README.md` (references); `backend/tests/references_test.py`; work log 4 §7; work log 5 §3; work log 2 §7 (round 2 ai): Reference photos reviewable in-app and usable in projects.
- Check: `references_test.py` passes; Refs tab filter shows only real captures.
- Evidence: `backend/references.py`; `backend/tests/references_test.py`; `app/src/ui/references/ReferenceLibrary.tsx`; `app/src/ui/references/RealOnlyToggle.tsx`.
- Note: Also recorded as: "The backend reference API skips '_' folders and serves resized thumbnails via ?w=."

**REF-22 · Refs tab label** — *Met* · deduced

- The in-app references tab is labelled 'Refs'.
- Source: Deduced from work log 5 §7 (design decisions): Short tab label decision.
- Check: Screenshot of the right panel tabs.
- Evidence: `app/src/ui/panels/RightPanel.tsx:124` (label 'Refs').

**REF-23 · Ask the user for calibration photos** — *Met* · deduced

- Ask the user, without blocking, for a few real phone photos for calibration: a tissue collage under a desk lamp, a warm lamp plus a window giving two shadows, foil or glossy paper under tree lights.
- Source: Deduced from work log 4 §7; work log 5 §7: No open-licence references exist for these lighting cases.
- Check: The final report or `OPEN_QUESTIONS.md` contains the request.
- Evidence: `docs/OPEN_QUESTIONS.md` "Photos that would help" (tracked): how to shoot (normal phone camera, filters and HDR off, a ruler and a white or grey card in frame), Photo-1 (tissue collage under a desk lamp), Photo-2 (warm lamp plus window, two shadows), Photo-3 (foil or glossy paper under tree lights), Photo-4 to Photo-7 for REF-24, and an "Also useful" list that includes glossy photo and magazine close-ups and a paused tape frame on a TV. Nothing waits for the photos.
- Note: The user is also asked in the lead's report in chat.

**REF-24 · Open calibrations need new photos** — *Not started* (owner: user photos (REF-23)) · deduced

- Open calibrations are settled on new real photos before final tuning: which face gets the torn lip and how wide it is, real grain ratios from 45° tears on newsprint, wrapping and copy paper, the curl radius of a removed (peeled) piece, and a phone-flash photo of plain paper.
- Source: Deduced from `PAPER_MECHANICS.md` §13 Q1, Q2, Q11; `RENDER_REALISM.md` §8 Q4, Q9; insights_marks M2 (research notes, not in repo): Several gates rest on [E] values that no source or photo in the set settles.
- Check: Ground-truth photos for each item added to references with labels, and the [E] values refit.
- Evidence: the request is made: `docs/OPEN_QUESTIONS.md` Photo-4 (45° tears for grain ratios), Photo-5 (torn-lip face and width), Photo-6 (peel curl), Photo-7 (phone flash on plain paper). Missing: The photos themselves; nothing can be refit until they arrive.
- Note: Blocked on the user's photos (REF-23). GAP until they arrive.

**REF-25 · Research notes location** — *Met* · deduced

- Research notes live in `references/research/` (RENDERING, LOCAL_AI, PAPER_MECHANICS and RENDER_REALISM).
- Source: Deduced from work log 2 §3; work log 8 §3: U023, U024 research must be kept and reviewable.
- Check: Files exist in the repo.
- Evidence: `references/research/` (`RENDERING.md`, `LOCAL_AI.md`, `PAPER_MECHANICS.md`, `RENDER_REALISM.md`).

**REF-26 · Research ripping and cutting papers** — *Met* · user

- Look for research papers on ripping and cutting paper for more realism insights.
- Source: U023, 18 Dec.
- Check: A research summary on paper tearing and cutting mechanics exists, with sources, and its findings feed the cut tools.
- Evidence: `references/research/PAPER_MECHANICS.md` (sections 3-9, 14 References).

**REF-27 · Research render realism** — *Met* · user

- Research what can be done to improve the realism of the render.
- Source: U024, 18 Dec.
- Check: A render-realism research summary exists, with sources and proposals.
- Evidence: `references/research/RENDER_REALISM.md`.

**REF-28 · Research turned into numeric changes** — *Met* · deduced

- Research papers on ripping, cutting and render realism are reviewed and turned into concrete numeric changes for Gluesday.
- Source: Deduced from U023 (18 Dec); U024 (18 Dec): Delivered as `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`.
- Check: Both documents exist with prioritised change lists and gates.
- Evidence: `references/research/PAPER_MECHANICS.md` §12 (prioritised change list); `references/research/RENDER_REALISM.md` §5 (prioritised change list), §6 (gates).

**REF-29 · Research print media and colour** — *Met* · user

- Research how print media and printing techniques affect colour and brightness.
- Source: U030, 18 Dec.
- Check: A research note on print media, techniques and colour exists and feeds the adjustment design.
- Evidence: `references/research/PRINT_COLOUR.md` (tracked; audit 20 Dec), written in plain words from the verified print-adjust colour research and design (design notes, not in repo): §0 the short version; §2 what soft-proofing simulates (paper white, black and black-point compensation, gamut, dot gain, viewing light); §3 numbers per medium (registered print conditions, Gluesday paper × print → condition, screen ruling, misregistration); §4 why newsprint cannot print bright, saturated colours; §5 how edits survive printing; §6 the model; §7 the seven controls; §8 the Materials channel; §9 brighteners; §10 today's code (checked: `app/src/render/shaders/piece.ts:272` 6 % saturation boost, `paper.ts:338` inkjet black floor, `piece.ts:292` newsprint grey mix); §11-§14 disagreements, open questions, illustration ideas and a Sources list. No quotations from sources; the only quote is the user's own request. `references/09-print-halftone` (47 entries) for texture.

**REF-30 · Colour constants from verified research** — *Standing rule* (owner: build order: L4, print-adjust design) · deduced

- Colour constants per medium come only from verified, independently re-checked research data with real citations; estimates are marked as estimates and vendor claims are not used.
- Source: Deduced from U030 (18 Dec); print-adjust design §3; print-adjust brief Rules (Citations): The user asked for research; it must be checkable.
- Check: Each constant traced to the print-conditions data or marked [est].
- Evidence: print-adjust brief (design notes, not in repo).
- Note: Enforced by the independent verifier step in the print-adjust job.

**REF-31 · Independent check of research claims** — *Standing rule* · deduced

- Research claims are checked by an independent verifier before use: corrections made, unsupported claims struck, extrapolations flagged.
- Source: Deduced from work log 7 §5 (hand-precision verifier, mechresearch reviewer): Requirements and gates are built on these numbers.
- Check: Verifier and review reports exist for each research set.
- Evidence: `references/research/RENDER_REALISM.md:7-9` (review record).
- Note: Every research job has a verifier/review role.

**REF-32 · Research citation and wording rules** — *Standing rule* · deduced

- Research documents give every claim a checkable citation (authors, year, title, venue, DOI/arXiv/publisher URL), never invent a paper, author or number, mark each number's evidence level ([S], [fig], [D], [E], [M]), state recommendations in physical units, and summarise in our own words with at most one short quote per source and no copied figures.
- Source: Deduced from mechresearch brief rules (research notes, not in repo); `PAPER_MECHANICS.md` (tags); `RENDER_REALISM.md` (labels); work log 7 standing constraints; work log 8 standing constraints: The research drives implementation constants and the explainer site; copyright.
- Check: Review spot-check of sources (21 re-opened, all derived numbers re-computed).
- Evidence: `references/research/RENDER_REALISM.md:7-9`; `references/research/PAPER_MECHANICS.md` §14 References.
- Note: Standing rule. Checked by the review role of each research job.

**REF-33 · RENDER_REALISM overrides RENDERING** — *Met* · deduced

- Where `RENDER_REALISM.md` disagrees with the older `RENDERING.md`, `RENDER_REALISM.md` wins (its section 2 lists the corrections).
- Source: Deduced from `RENDER_REALISM.md` header and §2: Avoids implementing superseded estimates.
- Check: Implementers cite RENDER_REALISM values for the corrected topics.
- Evidence: `references/research/RENDER_REALISM.md:3-5` (this file wins), §2 at line 95 (corrections to `RENDERING.md`).
- Note: Replaces: `RENDERING.md` §5.3 diffuse/specular, §5.4 wet and show-through, §5.2 formation, §5.5 print constants, §6.2 light sizes, §6.3 ambient lobe, §8.2 noise.

**REF-34 · Explainer site of the research** — *Met* (owner: none) · user

- Make a site that explains the research findings and how the techniques work, so the user can learn about them.
- Source: U025, 18 Dec. 'a Claude site': a web page or artifact made with Claude.
- Check: An explainer site exists covering the cutting, tearing, paper and render research.
- Evidence: `docs/explainer/` (index.html, site.css, site.js and 14 ch-\*.js, committed); created as a private Claude artifact on 18 Dec ("Why paper looks real", 12 chapters, 54 figures, 50 interactive). Built from the research in `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`, then fact-checked (28 findings fixed), tested headless (14 of 14 runs clean at 400, 720 and 1280 px in light, dark and both auto themes, plus reduced motion: 0 console errors, 54 of 54 figures drawn, no sideways scroll, every target at least 44 px, no text under 13 px, keyboard check) and design-reviewed (22 findings, 17 fixed).
- Note: Known leftovers, none blocking: sliders redraw at full quality while dragged, so a phone may stutter (QA-04); the controls come after each figure in page order and there is no skip link past a chapter (QA-15); a few comparisons still sit behind toggles; the paper-thickness numbers in the mixer readout are the page's own estimates until the Materials design gives real ones. Republish the artifact when the site changes.

**REF-35 · Explainer has many illustrations** — *Met* (owner: none) · user

- The explainer site has lots of illustrations.
- Source: U025, 18 Dec.
- Check: Most sections have a diagram or illustration.
- Evidence: `docs/explainer/index.html`, `site.js`, `site.css` and 13 ch-\*.js (tracked, 17 files at audit 20 Dec). Done and checked 18 Dec: Built from the research in `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`, then fact-checked (28 findings fixed), tested headless (14 of 14 runs clean at 400, 720 and 1280 px in light, dark and both auto themes, plus reduced motion: 0 console errors, 54 of 54 figures drawn, no sideways scroll, every target at least 44 px, no text under 13 px, keyboard check) and design-reviewed (22 findings, 17 fixed).

**REF-36 · Explainer after research, no rush** — *Met* · user

- Finish the research before building the explainer site; there is no rush.
- Source: U025, 18 Dec.
- Check: The site was started after the research reports were done.
- Evidence: git log: `references/research/` was first added on 18 Dec at 13:56 ('Research write-ups and reference folders 22-23: paper mechanics, render realism, layer contact and peel marks') and `docs/explainer/` at 18:30 the same day ('Explainer site, five-name ladder in the research, refreshed open questions').

**REF-37 · Explainer chapters** — *Met* (owner: none) · deduced

- The explainer site ('Why paper looks real') teaches how real paper tears, cuts, burns, peels, folds and catches light, and what makes a render read as a photo, in 12 chapters (Torn edges, Grain, Cutting by hand, Scissors and knives, Burning, Peeling, Folds and crumples, Light in paper, Ink, Shadows and lights, Looking real, In Gluesday) plus a ten-findings summary at the top and a sources band at the end.
- Source: Deduced from U025 (18 Dec); explainer brief (design notes, not in repo); explainer site plan (design notes, not in repo); work log 7 §8: Concrete structure for the illustrated explainer the user asked for.
- Check: Page has the 12 chapter anchors, the findings strip with links and the sources band.
- Evidence: `docs/explainer/index.html:5` (title 'Why paper looks real'); `docs/explainer/ch-*.js`. Done and checked 18 Dec: Built from the research in `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`, then fact-checked (28 findings fixed), tested headless (14 of 14 runs clean at 400, 720 and 1280 px in light, dark and both auto themes, plus reduced motion: 0 console errors, 54 of 54 figures drawn, no sideways scroll, every target at least 44 px, no text under 13 px, keyboard check) and design-reviewed (22 findings, 17 fixed).
- Note: Owner: explainer job; it waits until the research is finished (no rush). An earlier plan had about 11 chapters; the site plan has 12.

**REF-38 · Explainer claims from research only** — *Met* (owner: none) · deduced

- Every claim on the explainer site comes only from the project's verified research documents and research reports, with their numbers, citations and hedges: estimates are shown as estimates, Gluesday measurements are labelled 'Gluesday today' (never 'paper'), derived numbers say 'derived', and drawing-style values are never stated as numbers; no number, paper or result is invented.
- Source: Deduced from U025 (18 Dec); explainer brief Sources and rules for claims; explainer site plan (tags); work log 7 §8; work log 8 §5; explainer brief (design notes, not in repo); mechresearch brief (research notes, not in repo): The user wants to learn what was actually found.
- Check: Review: every number traced to a source section; estimate tags present.
- Evidence: `docs/explainer/` (tracked, 17 files). Done and checked 18 Dec: Built from the research in `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`, then fact-checked (28 findings fixed), tested headless (14 of 14 runs clean at 400, 720 and 1280 px in light, dark and both auto themes, plus reduced motion: 0 console errors, 54 of 54 figures drawn, no sideways scroll, every target at least 44 px, no text under 13 px, keyboard check) and design-reviewed (22 findings, 17 fixed).
- Note: Also recorded as: "Explainer claims come only from the research documents and verified research notes, keep their hedges ([E], estimate, unconfirmed), cite sources per section as plain links, never copy or trace a paper's figure, and use the five ladder names." Replaces: explainer brief's 10-level ladder list.

**REF-39 · Explainer sources and own figures** — *Met* (owner: none) · deduced

- The explainer cites sources as plain DOI or arXiv links in a short 'Sources' line per chapter and a de-duplicated list at the end, summarises in its own words with no long quotes, and draws all figures itself, never copying or tracing a paper's figure.
- Source: Deduced from U025 (18 Dec); explainer brief rules for claims; explainer site plan Sources band: Copyright and checkability.
- Check: Footer states drawings are original; no copied figures.
- Evidence: `docs/explainer/` (145 doi.org and 7 arXiv links). Done and checked 18 Dec: Built from the research in `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`, then fact-checked (28 findings fixed), tested headless (14 of 14 runs clean at 400, 720 and 1280 px in light, dark and both auto themes, plus reduced motion: 0 console errors, 54 of 54 figures drawn, no sideways scroll, every target at least 44 px, no text under 13 px, keyboard check) and design-reviewed (22 findings, 17 fixed).

**REF-40 · Explainer chapter structure** — *Met* (owner: none) · deduced

- Each explainer chapter opens with a heading that states its point, has 3-6 illustrations of which at least half are interactive (sliders, drag, toggles) showing a mechanism with its real numbers, and ends with a short concrete 'What changes in Gluesday' and a 'Sources' line.
- Source: Deduced from U025 (18 Dec); explainer brief Design direction; explainer brief, design direction (design notes, not in repo): 'Lots of illustrations to help explain.'
- Check: Per-chapter figure count and interactive share.
- Evidence: `docs/explainer/` (tracked, 17 files). Done and checked 18 Dec: Built from the research in `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`, then fact-checked (28 findings fixed), tested headless (14 of 14 runs clean at 400, 720 and 1280 px in light, dark and both auto themes, plus reduced motion: 0 console errors, 54 of 54 figures drawn, no sideways scroll, every target at least 44 px, no text under 13 px, keyboard check) and design-reviewed (22 findings, 17 fixed).

**REF-41 · Interactive tear hero** — *Met* (owner: none) · deduced

- The explainer opens with an interactive hero that fills 35-55 % of the first screen: a sheet you tear by dragging, whose tear swings toward the grain by the research rule (e.g. a 45° pull runs 28-34° off course for r 2-3), with grain angle, paper and pull-length controls, forbidden directions shown, a white fibre lip on one half, a keyboard alternative and a pre-drawn tear at load.
- Source: Deduced from U020 (18 Dec); U025 (18 Dec); explainer brief (hero); explainer site plan Hero: The hero is the mechanism working.
- Check: Hero works by pointer and keyboard; readout reports the deflection.
- Evidence: `docs/explainer/` (tracked, 17 files). Done and checked 18 Dec: Built from the research in `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`, then fact-checked (28 findings fixed), tested headless (14 of 14 runs clean at 400, 720 and 1280 px in light, dark and both auto themes, plus reduced motion: 0 console errors, 54 of 54 figures drawn, no sideways scroll, every target at least 44 px, no text under 13 px, keyboard check) and design-reviewed (22 findings, 17 fixed).

**REF-42 · Explainer looks like paper** — *Met* (owner: none) · deduced

- The explainer looks like a well-made paper object: flat real-paper colour fields (white card, kraft, deep red, dark green), cut and torn edges drawn from the research's own rules, soft correct contact shadows and one light direction across all drawings; it avoids cream with a serif and rust and other listed clichés.
- Source: Deduced from U025 (18 Dec); explainer brief Design direction and Leave out: The subject has its own world: paper on a desk.
- Check: Design review against the rules list.
- Evidence: `docs/explainer/` (tracked, 17 files). Done and checked 18 Dec: Built from the research in `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`, then fact-checked (28 findings fixed), tested headless (14 of 14 runs clean at 400, 720 and 1280 px in light, dark and both auto themes, plus reduced motion: 0 console errors, 54 of 54 figures drawn, no sideways scroll, every target at least 44 px, no text under 13 px, keyboard check) and design-reviewed (22 findings, 17 fixed).

**REF-43 · Explainer page rules** — *Met* (owner: none) · deduced

- The explainer page meets the artifact page rules: a 2-4 word sentence-case title with a search description (no personal names, under 600 characters), works at 400 px and about 700 px without sideways scroll, reads well in light, dark and system themes, shows all text at load, has 44 px controls with visible focus, stops every animation under reduced motion with a still alternative, uses figures with captions stating their claim and aria labels, and isolates each chapter's script so one error cannot blank the page.
- Source: Deduced from U025 (18 Dec); explainer brief Page rules; work log 7 §2 (artifact rules); explainer brief, page rules (design notes, not in repo): Hard rules of the artifact server and accessibility.
- Check: Checks at 400/700 px in three themes; reduced-motion check; console free of errors.
- Evidence: `docs/explainer/` (tracked, 17 files). Done and checked 18 Dec: Built from the research in `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`, then fact-checked (28 findings fixed), tested headless (14 of 14 runs clean at 400, 720 and 1280 px in light, dark and both auto themes, plus reduced motion: 0 console errors, 54 of 54 figures drawn, no sideways scroll, every target at least 44 px, no text under 13 px, keyboard check) and design-reviewed (22 findings, 17 fixed).
- Note: Also recorded as: "The explainer works at 400 px and about 700 px wide without sideways scrolling, reads well in light, dark and unset themes, turns every animation off under prefers-reduced-motion with a still alternative, and runs from file:// with classic scripts."

**REF-44 · Explainer without console errors** — *Met* (owner: none) · deduced

- The explainer site shows no console errors at 400, 720 and 1280 px in light, dark and unset themes.
- Source: Deduced from work log 7 §8 (QA reviewer): Quality bar for the site.
- Check: Playwright QA run log.
- Evidence: `docs/explainer/` (tracked, 17 files). Done and checked 18 Dec: Built from the research in `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`, then fact-checked (28 findings fixed), tested headless (14 of 14 runs clean at 400, 720 and 1280 px in light, dark and both auto themes, plus reduced motion: 0 console errors, 54 of 54 figures drawn, no sideways scroll, every target at least 44 px, no text under 13 px, keyboard check) and design-reviewed (22 findings, 17 fixed).

**REF-45 · Explainer source and publishing** — *Met* (owner: none) · deduced

- The explainer site source lives in the repo under `docs/explainer` (`index.html`, `site.css`, `site.js` and one script per chapter, classic scripts only so it works from a local file), loads nothing external except allowed fonts, and is published by the developer as a private Claude artifact; build work items never publish.
- Source: Deduced from U025 (18 Dec); explainer brief Output; work log 7 §3 (explainer brief); work log 7 §7, §9; work log 8 §7 item 3: Reproducible site in the repo; publishing controlled by the developer.
- Check: Files present in `docs/explainer`; page opens from file://.
- Evidence: `docs/explainer/` holds index.html, site.css, site.js and one classic script per chapter (opens from file://). Its only external load is Google Fonts (`index.html:8-10`; verified: 22 requests per page, 17 to its own files, the rest to the font hosts). Created as a private Claude artifact on 18 Dec ("Why paper looks real"); source committed.
- Note: The URL went to the user with one sentence on what it is. Build work items never publish; the developer republishes after changes.

**REF-46 · Explainer uses the five levels** — *Met* (owner: none) · deduced

- The explainer uses the current five-level skill ladder (Daycare, Kindergarten, Weekend crafter, Master paper artist, God-like) wherever skill is named, including the skill-mixer figure (five named stops, the channel trims of SKL-05 including Materials, 'up = more skilled', no gating).
- Source: Deduced from U025 (18 Dec); U050 (18 Dec); explainer brief OVERRIDE five levels; explainer site plan chapter 3 and 12: One ladder everywhere.
- Check: Grep the site for old level names: none.
- Evidence: `docs/explainer/`: every skill setting is named on the five-name ladder (research index 0.5 shows as "Kindergarten +", the app's own label), ages appear only as study-group labels, the skill mixer has seven channels including Materials, God-like reads "no mistakes at all, slightly better than the tool physically allows", no gating. Verified by an independent grep of the folder, the rendered text and all SVG text at 8 widths (0 off-ladder setting names).
- Note: Replaces: explainer site plan: ten named stops, 'Elementary school' anchor tables and 'Gluing: Preschool' example.

**REF-47 · Explainer shows today's shortfalls** — *Met* (owner: none) · deduced

- The explainer's 'In Gluesday' chapter shows, in numbers, where today's edges and renders fall short (edge wobble concentrated at 10-100 mm, a texture tile repeating every 28.9 mm and pinking every 294 mm) and the order of the planned fixes.
- Source: Deduced from U025 (18 Dec); explainer site plan chapter 12: 'Say what Gluesday will change because of each finding.'
- Check: Chapter 12 figures and ordered list present.
- Evidence: `docs/explainer/ch-gluesday.js` ('In Gluesday' chapter; 28.9 mm tile figure present). Done and checked 18 Dec: Built from the research in `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`, then fact-checked (28 findings fixed), tested headless (14 of 14 runs clean at 400, 720 and 1280 px in light, dark and both auto themes, plus reduced motion: 0 console errors, 54 of 54 figures drawn, no sideways scroll, every target at least 44 px, no text under 13 px, keyboard check) and design-reviewed (22 findings, 17 fixed).
- Note: Measured values are 'Gluesday today' and may change as waves land.

**REF-48 · Explainer shows the burn span** — *Met* (owner: none) · deduced

- The explainer also reflects the burn-evenness span: very uneven burned edges at Kindergarten and below and a perfectly even, razor-sharp char line at God-like.
- Source: Deduced from U051 (18 Dec); explainer brief ADDED REQUIREMENT burn span: The brief carries the requirement into the explainer.
- Check: Burning chapter shows the skill span.
- Evidence: `docs/explainer/ch-burn.js:190` (skill span data). Done and checked 18 Dec: Built from the research in `references/research/PAPER_MECHANICS.md` and `RENDER_REALISM.md`, then fact-checked (28 findings fixed), tested headless (14 of 14 runs clean at 400, 720 and 1280 px in light, dark and both auto themes, plus reduced motion: 0 console errors, 54 of 54 figures drawn, no sideways scroll, every target at least 44 px, no text under 13 px, keyboard check) and design-reviewed (22 findings, 17 fixed).

**REF-49 · Real photos of hot glue and duct tape tears** — *Partly met* (owner: hot-glue and duct-tape jobs) · deduced

- The reference library has real, openly licensed photos of hot glue (blobs, strings, squeeze-out) and of torn duct tape (ends, threads, the cloth under the film), each marked as a real photo, with notes of what was measured.
- Source: Deduced from U057 and U058: the references so far had no real photo of hot glue on paper (the glue notes say so) and none of a torn duct tape end.
- Check: The new reference folders have a manifest and notes; every entry says REAL.
- Evidence: Duct tape: 11 REAL photos (Wikimedia Commons, CC0 and CC BY or CC BY-SA, with source, author and licence) in `references/28-duct-tape-tears/` with a manifest and measured notes. Hot glue: 8 REAL photos (Flickr, CC BY and CC BY-SA) in `references/06b-hot-glue/` with a manifest and notes. Missing: 8 is short of the 10 to 20 asked for (Wikimedia Commons answered HTTP 429, Pexels refused the automated request, Unsplash and Pixabay had almost nothing usable); no photo shows a thin film or squeeze-out along a glued paper edge, strings lying on paper in close-up or glue on coloured card, and the notes say those looks are reasoned. The images are git-ignored, like the other references.

**REF-50 · The owner supplies photos for calibration** — *Planned* (owner: owner decisions build, docs/DECISIONS.md) · user

- The owner will take photo series with a ruler in frame: edges, tape and hot glue; glue, glitter and stickers; lights, foil and a phone flash; tears, curls and cut sizes. They calibrate the numbers that are estimates today.
- Source: U071 (19 Dec, answered on the questions page), questions photos-edges-tape ("I will take them"), photos-glue-glitter, photos-lighting, photos-tears ("I will take some").
- Check: Photos arrive in references/ with notes; each calibrated constant names its photo.
- Evidence: Owner action; nothing arrives yet. Related: REF-23, REF-24, REF-49.
