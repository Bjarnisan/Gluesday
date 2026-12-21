# Progress, 21 Dec 2026 (end of session)

State: origin/main at 7c52c6e. tsc clean, full vitest 283 files / 3831 tests pass (25 skipped), identity 175/175, compile gate ok (render-piece HLSL 0.851; render-table timing is noisy on this machine, HLSL 1.000), first-card budget 74/74. Ledger: 1244 requirements (358 Met, 357 Partly met, 373 Designed, 70 Planned).

## Pushed today (all verified before push)
- Exit motion everywhere (dialogs, footer buttons, store closes, confirms, toasts, notes); dialog flash and CuttingMat args fixed.
- History tab: rendered hover preview, kind icons, themed, popover portal fix, stray tooltip chip fixed.
- Cockle ridges across the grain; roughness exponent data; hand-wander tables wired into tool regions; burn char evenness data (no shader reads it yet).
- Faint effects: glitter curl 4.0, sheet bow 2.8 (still faint).
- Photo piece build 587 to 328 ms (NFR-085 now holds); VHS/CRT measured far inside budget (NFR-123); looks.mjs budget script; NFR-086 root cause = GPU power ramp.
- UI: paper strips on panel and section titles, tape tab, PaperSelect everywhere (kit Select), keep-mounted panes with prewarm and mirrored back swap, Render first reveal 61-73 to 28-34 ms, layer delete ghost, hand-cursor sprite, View > Hand cursors, slider keys (CLR-22), Simple peek links and chip look.
- Print misregistration by skill (u_regScale); clear sticker backing, ink-following shadow, backing sheet.
- Watercolour: wet-edge model, muting, bleed, granulation, skips, Ink bleed slider (save/load clamp), 13 real references in references/29-watercolour/.
- Ledger and backlog restructured and recounted.

## Stopped mid-way (not committed)
Glue bead skill (hot-glue/PVA beads ignore skill; only tape read laid.skill). An agent was stopped before finishing. Its unverified work-in-progress was saved outside the repo and the tree was reverted to the pushed state. It is now the first commit of the local branch `team/glue`, where the work continues; identity will need judging.

## Next (see docs/BACKLOG.md for the full list)
1. Glue-bead skill (above). 2. Camera-section dropdowns look. 3. Edge-shadow tint on a raised piece (RND-173). 4. SKL-70 wander slider widening (changes output). 5. Sticker: rim/glitter/fibre still fade on clear, matte liner piece. 6. Knife ToolId and desk scraps need a design decision (store/model).
Waiting on owner: old gate thresholds, skill on hot-glue layers, DOC-062, 5 s cold-start wording, UI-110 gap. Blocked: ai-models 33 GB download (never started).