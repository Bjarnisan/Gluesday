# Gluesday: how it is built

In parts. For where things are, begin with `AGENTS.md` in the root. Numbers of sections are as before ("ARCHITECTURE.md 7.4" is below).

**[00-start.md](architecture/00-start.md)**


**[01-running-it.md](architecture/01-running-it.md)**
- 1. Toolchain and running it
  - Toolchain (Windows 11, no admin rights used)
  - Development
  - `start.ps1`: the whole app
  - Environment variables
  - Checks and tests

**[02-pipeline.md](architecture/02-pipeline.md)**
- 2. The big picture
- 3. Frontend pipeline and code map
  - Code map

**[04-document-and-undo.md](architecture/04-document-and-undo.md)**
- 4. Document, styles and undo
  - Undo
  - Layer groups
  - Pages (a card that opens)
  - Writing and drawing
  - A drawing into paper
  - Craft box
  - Needle and thread
  - Pin holes
  - Poked holes
  - Glitter and stickers
  - The paper cat
  - The card's shape and pieces over its edge
  - Crumpling the card
  - Glue, wet and dried

**[05-skill-and-builds.md](architecture/05-skill-and-builds.md)**
- 5. The skill ladder
- 6. Building pieces: workers and caches
  - The layer builder and its cache (`app/src/build/builder.ts`)
  - Workers
  - GPU-side caches
  - Handmade paper (`app/src/papermill`)

**[07a-rendering.md](architecture/07a-rendering.md)**
- 7. Rendering
  - 7.0 Render modes
  - 7.1 Exports, second engines, film and quick card
  - Scene passes
  - 7.2 The light rig and the room
  - 7.3 The capture stage
  - 7.4 Render programs, rules and the compile budget

**[07b-rendering.md](architecture/07b-rendering.md)**
  - 7.5 The Render tab
  - 7.5b The candle behind the card, windows and secrets
  - 7.6 Zoom and texture classes
  - Fire (the match, and "Burn the edges")

**[08-files-and-crashes.md](architecture/08-files-and-crashes.md)**
- 8. Project files, history and compatibility
  - The `.gluesday` file
  - Undo and redo history in the file
  - Versions and compatibility
- 9. Autosave, crashes and the log

**[10-helper-and-rest.md](architecture/10-helper-and-rest.md)**
- 10. Backend
  - Request guard (`backend/guard.py`)
  - API
  - AI models
- 11. References and research
- 12. The requirements ledger
- 13. Written but not wired in
- 14. Designed, not built yet
- 15. Quality bar and conventions

**[16-small-shows.md](architecture/16-small-shows.md)**
- The little sibling (`app/src/sibling`)
- The toy theatre (`app/src/theatre`)
- Paper snowflakes (`app/src/snowflake`)
