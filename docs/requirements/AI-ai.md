## AI (AI)

AI selection for cut-out masks, and a local generative AI for quickly making extra assets. 17 requirements (13 met, 2 partly met, 1 designed, 1 standing rule).

**AI-01 · AI selection for cut-outs** — *Met* · user

- The user can use AI-assisted selection to pick the subject to cut out of a photo (an automatic cut-out mask).
- Source: U001, 17 Dec.
- Check: Selecting a photo and running the AI selection produces a mask of the chosen subject that the cut tools then follow.
- Evidence: `app/src/ui/ai/CuttingMat.tsx` (AI selection on the cutting mat); `backend/server.py:231, :260` (/api/segment/prepare, /api/segment); `app/src/cut/region.ts:4-6` (cut tools follow the mask).

**AI-02 · Local AI models used** — *Met* · deduced

- Local AI uses these models: SAM 2.1 hiera-large for click and box selection, Grounding DINO base plus SAM 2.1 for text selection, BiRefNet for automatic cut-out, SDXL-Lightning 4-step for fast generation and FLUX.2 klein 4B for quality generation; SAM 3 is used only if the user has passed its gate.
- Source: Deduced from U001 (17 Dec); `backend/README.md` (models); `LOCAL_AI.md` §0; work log 2 §2: U001 asks for AI selection and a local generative model; these fit a 10 GB RTX 3080 with open licences.
- Check: `download_models.py` --check lists them; /api/health reports each.
- Evidence: `backend/ai/config.py:47-114` (sam2.1-hiera-large, grounding-dino-base, BiRefNet, SDXL base + SDXL-Lightning, FLUX.2 klein 4B, sam3 gated); `backend/download_models.py:5, :24, :30` (defaults and --check); `backend/server.py:129-201` (/api/health reports each model).
- Note: Z-Image-Turbo (33 GB) only with the user's OK (LOCAL_AI §7 Q2). Also recorded as: "Asset generation offers 'fast' (SDXL-Lightning, about 2 s per image warm) and 'quality' (FLUX.2 klein 4B, about 5 s per image)." Replaces: `LOCAL_AI.md` §6.1 three generator tiers draft/default/best with Z-Image-Turbo as 'best'.

**AI-03 · Text selection picks single instances** — *Met* · deduced

- Selecting by text can pick individual instances (e.g. one of several dogs).
- Source: Deduced from work log 2 §7 (round 2 ai: text-seg instances): Photos often contain several matching subjects.
- Check: Select by text on a photo with two dogs: each can be chosen.
- Evidence: `backend/ai/segment.py:432-447` (union plus each instance); `app/src/ui/ai/CuttingMat.tsx:99-100, :870-888`; `app/src/ui/ai/mat/MatDoc.test.ts:46` 'picks text-prompt instances one, several or all'.

**AI-04 · Magic wand runs in a worker** — *Met* · deduced

- The magic wand selection runs in a worker.
- Source: Deduced from work log 2 §7 (round 2 ai): Keeps the UI responsive on large photos.
- Check: Code review; no main-thread long task on wand click.
- Evidence: `app/src/ai/wand.ts:41` (new Worker of `wand.worker.ts`); `app/src/ai/wand.worker.ts`.

**AI-05 · Image embeddings cached** — *Met* · deduced

- Image embeddings are cached per image content hash, so preparing the same photo again is near instant and cutting several pieces from one photo never re-encodes it.
- Source: Deduced from `LOCAL_AI.md` §2.3; `backend/README.md` (segment/prepare): Interactive selection on large photos.
- Check: Second prepare of the same image returns cached in a few ms.
- Evidence: `backend/ai/segment.py:6, :28, :148-178` (LRU embedding cache of 12, image_id = content hash); `backend/server.py:236-245` (prepare returns cached).
- Note: The hash is a truncated SHA-1 of the uploaded bytes.

**AI-06 · Masks pick pixels; tools make the outline** — *Partly met* (owner: tests-gates) · deduced

- AI masks only decide which pixels are the subject; the final outline comes from the tool and skill simulation (margin offset, hole closing, bridging concavities, tool jitter), never from following single hairs.
- Source: Deduced from `LOCAL_AI.md` §2.3, §3 recommendation 4; `RENDERING.md` §3: A person with scissors cuts a simplified outline; hair-perfect alpha is irrelevant to the paper look.
- Check: Cut a furry subject at any level: outline is a tool path, not the matte's hair.
- Evidence: `app/src/cut/region.ts:4-6, :27, :303` (mask -> coverage -> distance field -> closing -> tool path).
- Note: Audit 20 Dec: code exists (mask -> coverage -> tool path) but Missing: no test or recorded check with a furry subject shows the outline is a tool path, not the matte's hair.

**AI-07 · Selection stays interactive while generating** — *Met* · deduced

- AI selection stays interactive while images are generating: /api/health answers in under 50 ms, clicks and matting run on a high-priority CUDA stream, and the stress test fails on any error, a wrong mask, health over 2 s or click p95 over 3 s.
- Source: Deduced from `backend/README.md` (health, stress test, measured): Cutting out with the AI must not freeze while extra assets generate.
- Check: `backend/tests/stress.py` passes.
- Evidence: `backend/ai/vram.py:45-59` (high-priority CUDA stream); `backend/tests/stress.py:146` (fails on any error, wrong mask, health > 2 s, click p95 > 3 s); `backend/README.md:18, :95, :267` (recorded run).
- Note: Needs the GPU backend to run.

**AI-08 · Local generative AI for assets** — *Met* · user

- A local generative AI model can quickly create extra assets to use on the card.
- Source: U001, 17 Dec. Local means running on the user's own machine.
- Check: From a prompt, the app generates an image asset on the local machine (no cloud service) and puts it on the card as a printable piece.
- Evidence: `backend/server.py:326` (/api/generate); `app/src/ui/ai/GenerateDialog.tsx`; `backend/ai/config.py:98-114` (local models).

**AI-09 · One generation at a time** — *Met* · deduced

- Generations run one at a time.
- Source: Deduced from work log 2 §2: 10 GB of VRAM cannot hold parallel generations.
- Check: Queue two requests: the second waits.
- Evidence: `backend/ai/generate.py:465-475` (_gen_lock, queued); `backend/README.md:161`.

**AI-10 · Generated assets ready to cut** — *Met* · deduced

- Generated cut-out assets show one isolated, uncropped subject on a plain white background with a BiRefNet mask and subject bbox; the app trims to bbox plus margin before the cutting mat; prompts describe the printed content, not paper, and phrase constraints positively.
- Source: Deduced from U001 (17 Dec); `backend/README.md` (generate, prompt lab); `LOCAL_AI.md` §4.3, §4.4; work log 2 §7 (round 2 ai): Shaders add the paper look; distilled models ignore negative prompts; cropped subjects make jagged cut-outs.
- Check: `tests/prompt_lab.py`: clean white border 100 % over the 84-picture set.
- Evidence: `backend/ai/generate.py:44` ('isolated on a plain white background'), :484-493 (bbox, coverage); `app/src/ui/ai/genCrop.ts:21` (subjectCrop); `app/src/ui/ai/aiHelpers.test.ts:6`; `backend/tests/prompt_lab.py`; `backend/README.md:232-237` (100 % clean border over 84 pictures).
- Note: The generator's default style ('vintage') is an open product decision. The generator's default style is still an open product decision.

**AI-11 · Sticker outlines and sticker designs** — *Partly met* (owner: build order: L5, glitter and sticker design) · deduced

- Pictures with a transparent background make a sticker outline automatically (alpha ≥ 0.5, tiny islands dropped, small holes filled), and 'Add → Sticker…' asks the image generator for a die-cut sticker design on a transparent background.
- Source: Deduced from U001 (17 Dec); U031 (18 Dec); sticker design §6.5, §10.3: Easy path from a picture to a sticker.
- Check: T8: Add → Sticker… with an alpha image selects the subject without user action.
- Evidence: `app/src/ui/ai/mat/MatDoc.ts:162-167, :189-201` (a transparent picture selects itself); `backend/ai/imageutil.py:51-65` (alpha used as is). Missing: No 0.5 alpha threshold, island drop or hole fill on the alpha; no 'Add -> Sticker...' entry or die-cut sticker generation. Foundation added: `app/src/model/sticker.ts` `stickerOutline` (constant-width rounded die-cut offset of a contour via the geometry SDF + marching squares; tested on circle and star, no self-intersection, deterministic); Then added (seen: no): `app/src/model/stickerContour.ts` (alpha -> clean contour: threshold, island drop by fraction of foreground, hole fill, sub-pixel trace, resample, smooth, simplify; test `stickerContour.test.ts` with speck + hole + jaggy edge); wired into the build in `build/stickerSource.ts` applySticker (contour = source outline or traced mask). Later 21 Dec (seen: no): "Add sticker" entry (File menu, since there is no Add menu; also "Add a sticker here" on the card right-click menu) adds a shape layer with DEFAULT_STICKER (`addSticker` in ui/menus/actions.ts, tested). Still missing: sticker design generation by the image generator, and an Add entry for an image-based sticker.

**AI-12 · VRAM cap and idle unload** — *Met* · deduced

- PyTorch is capped at total VRAM minus a 1.5 GB reserve (8.5 of 10 GB) so running out raises an error (HTTP 503) instead of silently spilling to shared memory, and idle generators are parked in RAM after 120 s so the browser's WebGL renderer keeps room.
- Source: Deduced from `backend/README.md` (VRAM / RAM strategy); `LOCAL_AI.md` §6.2; work log 2 §2; work log 3 §2; work log 2 §7: On Windows spilling to shared memory is 10-50× slower; the card is shared with the app's renderer.
- Check: `stress.py` passes; idle VRAM after warm-up about 0.9 GB.
- Evidence: `backend/server.py:530` (CCC_VRAM_RESERVE_GB default 1.5); `backend/ai/vram.py:487` (set_per_process_memory_fraction); `backend/ai/generate.py:75` (CCC_GEN_IDLE_S 120); `backend/server.py:221` (/api/models/unload); `backend/README.md:191, :212-214, :275` (idle 0.9 GB).
- Note: Also recorded as: "The generator unloads after CCC_GEN_IDLE_S seconds idle (default 120), and POST /api/models/unload frees models on demand." '8.5 of 10 GB' is specific to the dev machine's GPU.

**AI-13 · Status bar shows the AI state** — *Met* · deduced

- The status bar shows the AI state from one shared source, including 'AI warming up'.
- Source: Deduced from work log 3 §5 item (k); work log 4 §7: Users must know when AI isn't ready yet.
- Check: Cold backend: status bar shows 'AI warming up', then 'AI ready'.
- Evidence: `app/src/ui/menus/StatusBar.tsx:3-5, :25-29` ('AI warming up...'); `app/src/ai/status.ts:61`; `app/src/ui/menus/menuStore.ts:75-84` ('AI ready').

**AI-14 · App works without AI models** — *Met* · deduced

- Without the AI models the app still works: AI buttons stay disabled and /api/health explains why.
- Source: Deduced from `README.md` (start it); `backend/README.md` (health): The models are about 25 GB and not in the repo; the craft tools must not depend on them.
- Check: Start with no models: app loads, AI controls disabled with an explanation.
- Evidence: `backend/server.py:129-201` (availability and notes in /api/health); `app/src/ui/ai/CuttingMat.tsx:165-167, :228, :345` (AI tools off, with the reason); `app/src/ui/ai/GenerateDialog.tsx:351, :365`.
- Note: Wording: 'Auto subject' (`CuttingMat.tsx:836`) stays on and falls back to a non-AI background selection instead of being disabled.

**AI-15 · Gated models never bypassed** — *Standing rule* · deduced

- Gated models (SAM 3) are never downloaded or worked around unless the user requests access and logs in themselves.
- Source: Deduced from `backend/README.md` (SAM 3 gating); `LOCAL_AI.md` §7 Q1; work logs 1-8 standing constraints: Respects the model licence gate; text selection works without it.
- Check: `download_models.py` fetches SAM 3 only with --with-sam3 and the user's own login.
- Evidence: `backend/download_models.py:7-9, :31-36` (SAM 3 only with --with-sam3 and the user's own login); `backend/server.py:136-143` (health note).
- Note: Standing rule. Enforced by the downloader flag and the project rules.

**AI-16 · Default models openly licensed** — *Met* · deduced

- Default AI models are openly licensed for this use (Apache-2.0, MIT, CreativeML OpenRAIL++-M); non-commercial models (DMD2, FLUX.2 klein 9B, RMBG) are not used by default.
- Source: Deduced from `LOCAL_AI.md` §3, §4.1, §7 Q3; `backend/README.md` (models table): The repo is public and the user has not decided whether non-commercial models are acceptable.
- Check: Model table licences; no non-commercial weights in the downloader defaults.
- Evidence: `backend/ai/config.py:50, :69, :79, :94, :103, :112` (Apache-2.0, MIT, CreativeML OpenRAIL++-M); `backend/download_models.py:24` (defaults leave out sam3; no non-commercial weights).

**AI-17 · The 33 GB image model is added** — *Designed* (owner: owner decisions build, docs/DECISIONS.md) · user

- Add the 33 GB best-quality image generator (Z-Image-Turbo) as a third quality tier next to fast and quality, with an honest download notice.
- Source: U071 (19 Dec, answered on the questions page), question ai-models, answer "Add the 33 GB image model".
- Check: The model downloads once on request, fits the VRAM manager on a 10 GB card, shows in the AI status dialog, and generation works offline.
- Evidence: Decision only (docs/DECISIONS.md, size L). Needs a downloader entry, disk check, VRAM offload or quantisation for 10 GB, licence check of the exact revision (see NFR-149). Nothing built.
