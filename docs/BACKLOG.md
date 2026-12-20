# Backlog (the one queue)

Rule: every owner request goes in here the moment it is said, in the owner's words, with its REQUIREMENTS row. Nothing is
"queued in my head". Each turn starts by reading this file and ends by updating it. States: **Open** (not started),
**Running** (an agent or I am on it; name it), **Built** (code + tests, not seen in a browser), **Seen** (looked at in the
running app), **Blocked** (needs an owner decision; the question is written here). The owner's own words win over my summary.
Work continues down this list without being asked; the only things that wait are the Blocked ones.

Updated: 20 Dec 2026 (all agents finished; tsc clean; 3146 tests pass; glitter gates held twice).

## Running
| Item | Owner's words | Who |
|---|---|---|
| Audit every feature against REQUIREMENTS.md | "check all features up against the requirements and continue work on the backlog" | 6 audit agents (Sonnet), one per area: CUT / SKL+PAP / GLU / CLR+RND / TXT+AI+DOC / UI+REF+NFR. Each returns a punch list of unbuilt/partly built rows; I then build down those lists |

## Built, not yet seen in the running app (look next)
| Item | Row |
|---|---|
| Tape without a stored skill (demo card, older tapes) now uses the project default skill (the owner saw it unaffected: "the tape is still unaffected by skill level") | GLU-135 |
| Tape cut/tear jaggedness, taper, uneven pressure, bubbles, wrinkles, tip curl all by skill; auto strips follow skill (God-like exactly clean) | GLU-135 |
| Ambient occlusion floor on every side (EO_FLOOR 1.0, light-facing side gets the full unshifted ring; tape strips not included) | RND-172 |
| Thin printer/magazine/wrapping paper lets 1.4 to 2.3 % of the layer below through (no extra pass; opaque papers exactly unchanged; values uncalibrated) | PAP-56, PAP-57 |
| Hot-glue strings, skill dependent, long and tangled at low skill | GLU-140 |
| Glitter follows the glue when pieces move | GLU-139 |
| Edge shadow tinted by nearby colour | RND-171 |
| Desk gets the camera look (not lens parts) | RND-171 (desk row) |
| Medium skill glitter about half as patchy | GLU-130 |
| Repeat blows: caught edge flakes are not glued, loosen more, catch less | GLU-132 |
| Glitter patchy / thin angle-dependent edge catches / material stickiness incl. tape | GLU-130..138 |

## Open
| Item | Notes |
|---|---|
| fibres-default-zoom: hairs a little bolder at normal view | needs a browser run and an identity baseline re-record |
| Hot-glue strokes in a glue layer: long strings (needs skill on the glue layer) | owner decision wanted: store skill on the layer? |
| Pour speed gate has a thin margin | optional speed-up |
| Re-run tests/ui/glitter.mjs, tests/glitter picture checks, tests/edgeao, identity baselines | not re-run since the glitter edits |
| Re-check glitter speed gates after the repeat-blow change | 2 gates failed once while agents loaded the machine; confirm idle |

## Blocked
| Item | Needs |
|---|---|
| ai-models (Z-Image-Turbo, 33 GB) | owner said: do not do it now |

## Done and seen
| Tape lies flat, no cast shadow, torn end visible (demo card, 85% zoom, 20 Dec) | GLU-135 (flat part only) |

Still to look at: tape at each skill level, ambient occlusion on the light-facing side, hot glue strings, glitter follow, desk camera look, edge shadow tint, thin paper.
