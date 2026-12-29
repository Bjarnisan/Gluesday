# Gluesday requirements

What Gluesday is meant to do and how far each thing is, one file per area. A row has a number that never changes (`NFR-191`), and the
code names those numbers in its comments.

```
node app/scripts/req.mjs NFR-191          one row, whole
node app/scripts/req.mjs --find "yarn"    rows with a word, one line each
node app/scripts/req.mjs --count          how many rows, by area and state
node app/scripts/req.mjs --next GLU       the next free number of an area
```

| Area | File |
|---|---|
| CUT · Cutting | [CUT-cutting.md](requirements/CUT-cutting.md) |
| SKL · Skill | [SKL-skill.md](requirements/SKL-skill.md) |
| PAP · Paper | [PAP-paper.md](requirements/PAP-paper.md) |
| GLU, TAP · Glue, layer contact, glitter and stickers | [GLU-glue-tape-glitter.md](requirements/GLU-glue-tape-glitter.md) |
| CLR · Colour adjustments | [CLR-colour.md](requirements/CLR-colour.md) |
| RND · Rendering | [RND-rendering.md](requirements/RND-rendering.md) |
| TXT · Lettering | [TXT-letters.md](requirements/TXT-letters.md) |
| AI · AI | [AI-ai.md](requirements/AI-ai.md) |
| DOC · Document and editing | [DOC-card-and-editing.md](requirements/DOC-card-and-editing.md) |
| UI · User interface | [UI-screen.md](requirements/UI-screen.md) |
| REF · References, research and explainer | [REF-references.md](requirements/REF-references.md) |
| NFR · Process and non-functional | [NFR-speed-and-process.md](requirements/NFR-speed-and-process.md) |

Also: [the owner's own words](requirements/owner-words.md), numbered U001 and on; [what the states mean and how this is kept](requirements/about.md);
[how it stood on 23 December](requirements/how-it-changed.md) (not kept up: use `--count`).

A new row goes at the end of its area's file.
