# Gluesday: architecture and team brief

**Gluesday** (glue + Tuesday) is a desktop-style web app that runs on this computer. It makes cards, invitations,
posters and collages that look like **real printed paper that was cut out, glued and layered by hand**. It started as
a Christmas card maker ("Cut & Paste Christmas"); Christmas stays a featured theme (styles, the demo card, quick
picks), but the app is not Christmas-only. The repository folder, the tools, the venv, a few storage names and the
`CCC_*` environment variables keep the old `ChristmasCardCreator` name.

Think of a photo editor where every element is a paper piece: printed on a chosen paper type, cut with a chosen tool
(scissors, craft knife, torn by hand, burned, folded, pinking shears, deckle scissors, die / laser cut) at a chosen
**skill level**, stuck down with a chosen glue (glue stick, white school glue, rubber cement, spray, glitter glue, hot
glue, foam pads, tape, or loose), lit by a light rig in a room, and photographed or scanned by a chosen camera. The
look must be convincingly **hand-made**: imperfect edges, a white paper core at cuts, fibres at tears, glue smears,
lifted corners, paper texture, print artefacts. Realism of the paper is THE priority. The UI itself looks like cut
paper (six UI themes).

This file describes the code as it is. What is written but not switched on is listed in
[section 13](10-helper-and-rest.md#13-written-but-not-wired-in), what is only designed in [section 14](10-helper-and-rest.md#14-designed-not-built-yet).
`docs/REQUIREMENTS.md` is the requirements ledger: it tracks every request and the status of every requirement
([section 12](10-helper-and-rest.md#12-the-requirements-ledger)).

**Contents**

1. [Toolchain and running it](01-running-it.md#1-toolchain-and-running-it)
2. [The big picture](02-pipeline.md#2-the-big-picture)
3. [Frontend pipeline and code map](02-pipeline.md#3-frontend-pipeline-and-code-map)
4. [Document, styles and undo](04-document-and-undo.md#4-document-styles-and-undo)
5. [The skill ladder](05-skill-and-builds.md#5-the-skill-ladder)
6. [Building pieces: workers and caches](05-skill-and-builds.md#6-building-pieces-workers-and-caches)
7. [Rendering](07a-rendering.md#7-rendering): render modes, exports and second engines, scene passes, light rig and room, capture stage, render programs and the compile budget, the Render tab
8. [Project files, history and compatibility](08-files-and-crashes.md#8-project-files-history-and-compatibility)
9. [Autosave, crashes and the log](08-files-and-crashes.md#9-autosave-crashes-and-the-log)
10. [Backend](10-helper-and-rest.md#10-backend): request guard, API, AI models
11. [References and research](10-helper-and-rest.md#11-references-and-research)
12. [The requirements ledger](10-helper-and-rest.md#12-the-requirements-ledger)
13. [Written but not wired in](10-helper-and-rest.md#13-written-but-not-wired-in)
14. [Designed, not built yet](10-helper-and-rest.md#14-designed-not-built-yet)
15. [Quality bar and conventions](10-helper-and-rest.md#15-quality-bar-and-conventions)

---
