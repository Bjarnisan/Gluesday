# Local AI stack for the Christmas Card Creator (Windows 11, RTX 3080 10 GB)

Research date: 2026-12-17. Sources were fetched today (Hugging Face model cards and API, transformers/diffusers docs,
PyPI, GitHub). The web-search quota ran out early in this pass, so most facts come from fetching official pages
directly. Anything I could not confirm is marked **(unverified)** or **(estimate)**.

---------------------------------------------------------------------------------------------------------------------

## 0. TL;DR: the recommended stack

| Job | Default | Optional / fallback | Why |
|---|---|---|---|
| Click / box "AI selection" | `facebook/sam2.1-hiera-large` with `Sam2Model` (Apache-2.0, **not gated**) | `facebook/sam3` with `Sam3TrackerModel` (gated) | Ungated, tiny (0.40 GB measured on this GPU), and a click decodes in milliseconds once the image embedding is cached. |
| Text selection ("the santa hat") | `facebook/sam3` with `Sam3Model` (gated, SAM License). One checkpoint does both clicks and text. | `IDEA-Research/grounding-dino-base` (Apache-2.0) gives boxes, then SAM 2.1 | SAM 3 is the only model that does real concept segmentation with presence scores. Grounding DINO + SAM is the fallback that needs no gate. |
| Automatic subject / background removal | `ZhengPeng7/BiRefNet` (MIT, ungated, `trust_remote_code` pinned to a commit) | `ZhengPeng7/BiRefNet_HR-matting` for fur/hair; `hustvl/vitmatte-*` (native transformers) for trimap refinement | Best open quality. MIT. The remote code risk is handled by pinning a reviewed commit and running offline. |
| Asset generation, default | `black-forest-labs/FLUX.2-klein-4B`, `Flux2KleinPipeline` (Apache-2.0, ungated), 4 steps, fp8-stored transformer | n/a | About 4 s per 1024 px image with a cached prompt and about 9 s with a new prompt on this machine. Good prompt adherence. Can also edit images and take reference images. |
| Asset generation, draft / LoRA styles | `ByteDance/SDXL-Lightning` 4-step UNet on SDXL base | `tianweiy/DMD2` (non-commercial) | About 2 s per image. Has the biggest library of openly downloadable style LoRAs, including two papercut LoRAs. |
| Asset generation, best quality | `Tongyi-MAI/Z-Image-Turbo`, `ZImagePipeline` (Apache-2.0, ungated), 8 NFE, fp8-stored transformer | n/a | Strongest open model that is still realistic on 10 GB. Very good at photos and text. Big download (33 GB). **(estimate)** 12 to 20 s per image. |
| Transparent assets | Generate on a flat, contrasting background, then BiRefNet, then decontaminate edge colour, then cut-path simulation | LayerDiffuse (SDXL base only) for real semi-transparency (glass baubles) | Works with every generator. In a paper look, a scissor cut never follows single hairs anyway (see 2.3). |

Install summary (details in section 4):

```powershell
& "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe" -m venv backend\.venv     # python is NOT on PATH here
backend\.venv\Scripts\python -m pip install -U pip
# latest stable (torch 2.16.0, released today) - driver 610.88 / CUDA 13.3 UMD on this PC supports it:
backend\.venv\Scripts\python -m pip install torch==2.16.0 torchvision --index-url https://download.pytorch.org/whl/cu132
#   (current venv uses torch 2.11.0+cu128 and works - only upgrade between milestones, not mid-feature)
backend\.venv\Scripts\python -m pip install "transformers==5.27.1" "diffusers==0.43.0" "accelerate>=1.16" `
    "huggingface_hub>=1.0" hf_xet safetensors peft timm kornia fastapi "uvicorn[standard]" pillow numpy
```

---------------------------------------------------------------------------------------------------------------------

## 1. What this machine actually has (checked 2026-12-17)

* GPU: RTX 3080, **10 240 MiB**, compute capability **(8, 6)** (Ampere, sm_86). It supports bf16. It has no
  native fp8 matmul, but fp8 *storage* plus bf16 compute (diffusers layerwise casting) works and is already used
  by the backend.
* Driver **610.88**, CUDA UMD **13.3**, so CUDA 12.x and 13.x wheels (cu128, cu132) both run. CUDA 13 dropped
  Maxwell, Pascal and Volta, not Ampere.
* VRAM already used by the desktop, Edge/WebView2 and others: **1.56 to 1.69 GB** (nvidia-smi). Assume about
  **8 GB usable** for AI, minus a safety margin, minus whatever the app's own WebGL canvas holds.
* Python **3.12.10** is installed at `%LOCALAPPDATA%\Programs\Python\Python312\python.exe`. Neither `python` nor
  `py` is on PATH: the Microsoft Store alias is in the way and there is no launcher. Scripts must use the full
  path or the venv's `python.exe`.
* Existing venv `backend\.venv`: torch **2.11.0+cu128** (CUDA OK), transformers **5.27.1**, diffusers **0.43.0**,
  accelerate 1.16.0, huggingface_hub 2.8.0, hf_xet, timm, kornia, safetensors 0.8.0.
  **Missing: `peft`** (needed for `load_lora_weights`), `gguf`, `bitsandbytes`, `triton`, `xformers`,
  `onnxruntime` (none of these are required today).
* I checked by import in that venv that these classes exist: `Flux2KleinPipeline`, `Flux2KleinKVPipeline`,
  `ZImagePipeline`, `ZImageImg2ImgPipeline`, `ZImageInpaintPipeline`, `SanaSprintPipeline`, `QwenImagePipeline`,
  `QwenImageLayeredPipeline`, `Krea2Pipeline`, `GGUFQuantizationConfig`, `Sam2Model`, `Sam3Model`,
  `Sam3TrackerModel`, `Sam3LiteTextModel`, `SamHQModel`, `VitMatteForImageMatting`,
  `GroundingDinoForObjectDetection`, `Owlv2ForObjectDetection`, `EdgeTamModel`.
  `Ideogram46Pipeline` is **not** in 0.43.0; it is only on diffusers main.
* Already downloaded to `backend/models/hub`: FLUX.2-klein-4B (14.9 GB), SDXL-Lightning (4.8 GB),
  SDXL base parts (1.7 GB), sam2.1-hiera-large (0.84 GB), grounding-dino-base (0.87 GB), BiRefNet (0.41 GB).
  SAM 3 is not downloaded because it is gated.

### Speeds observed on this PC (backend prototype, 1024x1024)
Taken from the backend agent's benchmark output timestamps in the session scratchpad. These are rough and include
PNG saving. Run `backend/tests/smoke.py` for the exact table.

| Operation | Observed |
|---|---|
| SDXL-Lightning 4-step, 1024 px, tiled VAE decode | about 2 s per image |
| FLUX.2 klein 4B, 4 steps, fp8-stored transformer, **cached** prompt embedding | about 4 s per image |
| FLUX.2 klein 4B, **new** prompt (Qwen3 text encoder swapped in and out) | about 9 s per image |
| SAM 2.1-L move to GPU (bf16 weights 0.40 GB) | 0.17 to 0.22 s; load from disk to RAM about 4 s |
| Grounding DINO base to GPU (0.87 GB) | 0.70 s; load from disk about 2.9 s |
| BiRefNet to GPU (0.43 GB) | 0.16 s; load from disk about 2.6 s |

The backend notes also record that an **untiled** SDXL VAE decode next to a resident UNet took 6 to 10 s
(cuDNN fallback or WDDM paging), while a tiled decode took about 0.7 s.

---------------------------------------------------------------------------------------------------------------------

## 2. AI selection: interactive and text-prompted segmentation

### 2.1 Candidates

| Model | HF repo | Gated | License | Size | Prompts | transformers API | Verdict |
|---|---|---|---|---|---|---|---|
| **SAM 3** (Meta, Nov 2025) | `facebook/sam3` | **Yes** (accept terms + HF token) | SAM License (custom Meta, royalty-free; see below) | 0.85 to 0.9 B params, F32 safetensors (about 3.4 GB download); about 1.7 GB in bf16 **(estimate)** | text noun phrases, image exemplars/boxes (pos/neg) returning **all instances**; points/boxes/masks returning one instance via Tracker | `Sam3Model` + `Sam3Processor` (concepts), `Sam3TrackerModel` + `Sam3TrackerProcessor` (clicks). **Added in transformers v5.0.0** (26 Jan 2026) | Best. Use it if the user gets access. |
| SAM 3.1 "Object Multiplex" (27 Mar 2026) | `facebook/sam3.1` | Yes | SAM License | same backbone | same | **No transformers integration**; needs the official repo | Only improves **video** multi-object tracking (about 7x faster at 128 objects). Irrelevant for stills. Skip. |
| SAM3-LiteText | `yonigozlan/sam3-litetext-s0` (community, used in the docs); `facebook/sam3_lite_text` returned 401 | probably gated or derived | derived from SAM 3 | text encoder 42 to 124 M instead of 353 M | same as SAM 3 | `Sam3LiteTextModel` + `Sam3Processor` | Saves about 0.3 GB of text-encoder VRAM. Not worth a non-official repo. |
| **SAM 2.1 Hiera-L** | `facebook/sam2.1-hiera-large` (also `-base-plus`, `-small`, `-tiny`) | **No** | **Apache-2.0** | about 224 M params; 0.40 GB bf16 measured on GPU | points (+/-), box, mask | `Sam2Model` + `Sam2Processor` (since **transformers v4.56**); `model.get_image_embeddings(pixel_values)` | Default for clicks. Already integrated. |
| SAM-HQ | `syscv-community/sam-hq-vit-base` / `-large` / `-huge` | No (community-hosted official weights) | Apache-2.0 (original repo) | ViT-B/L/H | points, box | `SamHQModel` + `SamHQProcessor`; `hq_token_only=True`; reusing cached embeddings needs `intermediate_embeddings` too | Crisper boundaries on thin structures. Optional "fine edge" mode. |
| EdgeTAM | (in transformers as `EdgeTamModel`) | n/a | n/a | mobile-size | points/box | `EdgeTamModel` | Built for phones. No need on a 3080. |
| EfficientSAM / EfficientSAM3 | GitHub only | n/a | Apache-2.0 / n/a | small | points/box(/text) | not in transformers | Skip. A SAM 2.1-L decode is already ms-level here. |
| Grounding DINO base | `IDEA-Research/grounding-dino-base` | No | Apache-2.0 | 0.87 GB on GPU (measured) | text → boxes | `GroundingDinoForObjectDetection` | Ungated text fallback: text → boxes → SAM 2.1. Already integrated. |
| MM-Grounding-DINO / OWLv2 / Florence-2 | various | No | mostly Apache/MIT | | text → boxes | `mm-grounding-dino`, `Owlv2ForObjectDetection`, `florence2` docs exist | Alternatives to GDINO if its recall on odd phrases ("tinsel") is poor. |

**SAM License (sam3 repo LICENSE):** royalty-free, worldwide right to use, copy, distribute and modify. When you
redistribute you must pass the agreement along. There is a list of prohibited end uses (military, ITAR and so on),
a no-reverse-engineering clause, and acknowledgement in published research. Using it inside a personal desktop
app is fine. The app must **not** bundle the weights in a public download. Each user downloads them with their
own approved HF account.

**SAM 3 caveat (HF discussion facebook/sam3 #263, May 2026):** after a checkpoint update, `Sam3Model` loaded the
text-encoder weights under the wrong key names (`detector_model.text_encoder.*` vs `text_encoder.text_model.*`).
The text encoder was left random and text prompts returned 0 detections. No resolution was posted. Mitigation:
**pin `revision=<commit>`** after a manual check, and at load time **fail loudly if the load report lists missing
or unexpected `text_encoder` keys**. Do not trust a silent "0 objects found".

### 2.2 Exact APIs (transformers 5.27)

**SAM 2.1 clicks with a cached embedding.** This is how `backend/ai/segment.py` does it today, and it works on this PC.
```python
from transformers import Sam2Model, Sam2Processor
model = Sam2Model.from_pretrained("facebook/sam2.1-hiera-large", dtype=torch.bfloat16).eval().cuda()
proc  = Sam2Processor.from_pretrained("facebook/sam2.1-hiera-large")

# once per image (key = sha1 of the image bytes):
pv  = proc(images=img, return_tensors="pt")["pixel_values"].to("cuda", torch.bfloat16)
emb = [t.detach() for t in model.get_image_embeddings(pv)]          # list of FPN levels, a few MB in total

# per click (milliseconds):
inp = proc(original_sizes=[[H, W]], input_points=[[[[x, y], [x2, y2]]]], input_labels=[[[1, 0]]],
           return_tensors="pt")
out = model(image_embeddings=[e.to("cuda") for e in emb],
            input_points=inp["input_points"].to("cuda", torch.bfloat16),
            input_labels=inp["input_labels"].cuda(), multimask_output=True)
# out.pred_masks (1, 1, 3, 256, 256) low-res logits, out.iou_scores (1, 1, 3)
# refine: pass the best low-res logits back as input_masks=... with the new clicks
masks = proc.post_process_masks(out.pred_masks.cpu(), [[H, W]])   # or upsample the logits yourself (keeps soft edges)
```
Point nesting is `[image][object][point][xy]` and labels are `[image][object][point]`. Labels: 1 is positive,
0 is negative, -10 is padding.

**SAM 3: text to all instances, with vision features cached once per image.**
```python
from transformers import Sam3Model, Sam3Processor
model = Sam3Model.from_pretrained("facebook/sam3", revision=PINNED, dtype=torch.bfloat16).eval().cuda()
proc  = Sam3Processor.from_pretrained("facebook/sam3", revision=PINNED)

img_in = proc(images=img, return_tensors="pt").to("cuda")
vision = model.get_vision_features(pixel_values=img_in.pixel_values.to(torch.bfloat16))   # cache per image

txt = proc(text="santa hat", return_tensors="pt").to("cuda")
out = model(vision_embeds=vision, **txt)        # can also add input_boxes=..., input_boxes_labels=[[0]] for "not this one"
res = proc.post_process_instance_segmentation(out, threshold=0.5, mask_threshold=0.5,
                                              target_sizes=img_in["original_sizes"].tolist())[0]
# res["masks"], res["boxes"] (xyxy px), res["scores"];  final score = sigmoid(pred_logits) * sigmoid(presence_logits)
```
* The native resolution is **1008 px** (ViT, patch 14, 72x72 tokens). A smaller `image_size` is possible through
  `Sam3Config` but the docs warn that accuracy drops.
* `model.get_text_features(**txt)` lets you cache text embeddings per phrase, for example for a "find all
  snowflakes in all layers" action across several images.
* UI tip: SAM 3 returns *every* matching instance. Show them as selectable chips ("3 santa hats found"). The
  presence score lets you say "no santa hat found" instead of returning junk.

**SAM 3 Tracker: clicks from the same checkpoint.** `Sam3TrackerModel` / `Sam3TrackerProcessor` load from
`facebook/sam3`. The API is the same as SAM 2 (`input_points`, `input_labels`, `input_boxes`, `input_masks`,
`image_embeddings`, `multimask_output`), and image features come from `get_image_features(pixel_values)`.
If the user has SAM 3 access you could drop SAM 2.1 entirely. It is still worth keeping SAM 2.1 as the **always
available, 0.4 GB** click model.

**Ungated text fallback** (already implemented): Grounding DINO base finds the phrase, gives boxes with a score
threshold (about 0.3 box / 0.25 text), runs NMS, then each box goes to SAM 2.1 as a box prompt. A positive click
inside the wanted object can be added to break ties.

### 2.3 Design notes specific to the cut-paper look
* **Raw AI masks are not the final cut.** A real person with scissors cuts a *simplified* outline: they bridge
  concavities, skip holes smaller than the blade, leave a margin of background (the "white border" of a cut-out
  photo) and never follow single hairs. So the pipeline should be: SAM/BiRefNet mask, then a smoothed contour,
  then a **tool/skill-specific path simplifier** in the front-end shader stage (offset by margin, close holes,
  round concave notches, add the tool's jitter). The AI only needs to be good at *which* pixels are the object.
  Alpha-perfect hair is irrelevant except in a "digital/clean" mode.
* Keep the soft logits (not just the binary mask) and send them to the front-end. Then margin/offset and edge
  feathering can be computed from a signed-distance field, without another model call.
* Cache embeddings per **source image hash**, not per layer. Cutting several pieces from the same photo then
  never re-encodes.
* Approximate cost on a 3080 **(estimate; smoke.py measures the real numbers)**: SAM 2.1-L embedding at 1024 px
  about 0.15 to 0.35 s and about 1 GB peak; click decode 10 to 30 ms. SAM 3 vision features at 1008 px about
  0.2 to 0.5 s and 2 to 3 GB peak; text query about 50 to 150 ms.

---------------------------------------------------------------------------------------------------------------------

## 3. Automatic subject / background removal

| Model | Repo | License | Gated | Remote code | Notes |
|---|---|---|---|---|---|
| **BiRefNet** (general DIS) | `ZhengPeng7/BiRefNet` | **MIT** | No | **Yes** (`AutoModelForImageSegmentation`, `trust_remote_code=True`) | 1024x1024 input, ImageNet mean/std. Take the last output and apply sigmoid. FP16: about 58 ms on an RTX 4090 and 3.5 GB inference memory. Weights 0.43 GB measured here. Expect about 0.15 to 0.3 s on a 3080 **(estimate)**. |
| BiRefNet_HR | `ZhengPeng7/BiRefNet_HR` | MIT (same author) | No | Yes | Trained at 2048x2048. For large photos. More VRAM. |
| **BiRefNet_HR-matting** | `ZhengPeng7/BiRefNet_HR-matting` | MIT (same author) | No | Yes | Trimap-free **matting** (soft alpha for fur and hair). |
| BiRefNet-matting | `ZhengPeng7/BiRefNet-matting` | MIT | No | Yes | Matting at 1024. |
| BiRefNet_dynamic | `ZhengPeng7/BiRefNet_dynamic` | MIT | No | Yes | Trained at 256 to 2304 px, so it handles any aspect/resolution. A good candidate for big scans. |
| BiRefNet_lite-2K | `ZhengPeng7/BiRefNet_lite-2K` | MIT | No | Yes | Fast, up to 2560x1440. |
| BiRefNet-V2 | separate repo/paper (unverified id) | n/a | n/a | n/a | The README reports DIS5K maxF 0.936 at 18 FPS / 3.2 GB on a 5090 (v1: 0.896). Worth a look when an HF id exists. |
| RMBG-2.0 | `briaai/RMBG-2.0` | **CC BY-NC 4.0** | **Yes** | Yes | BiRefNet architecture on Bria's data. Gated, non-commercial and remote code, with no gain over BiRefNet for us. Skip. |
| RMBG-3.0 | `briaai/RMBG-3.0` | CC BY-NC 4.0 | Yes | n/a | An **8 B** diffusion-based (FIBO 2.0) matting model with a 28.5 GiB peak. Impossible on 10 GB. |
| BEN2 | `PramaLLC/BEN2` | MIT | No | GitHub package (`pip install -e git+https://github.com/PramaLLC/BEN2.git`) | Not on PyPI. The "superior hair" claim refers to their closed enhanced model. No advantage over BiRefNet. |
| rembg | PyPI `rembg` (MIT) | per-model | n/a | ONNX | Models: u2net, isnet, `birefnet-general(-lite)`, `birefnet-portrait`, `birefnet-hrsod`, `birefnet-dynamic`, `ben3`, `bria-rmbg` (non-commercial), `sam`. `rembg[gpu]` needs onnxruntime-gpu with a matching CUDA/cuDNN, which is painful next to torch on Windows. The BiRefNet ONNX export is 75 to 90 % slower than PyTorch. Useful only as a "no remote Python code" fallback. |
| **ViTMatte** | `hustvl/vitmatte-small-composition-1k` (and `-base-`, `-distinctions-646`) | Apache-2.0 (unverified per repo) | No | **No** (native `VitMatteForImageMatting` + `VitMatteImageProcessor`) | Needs a **trimap**: erode the SAM/BiRefNet mask to "sure FG", dilate to "unknown", and the rest is BG. Gives soft hair alpha without remote code. rembg uses it for its `-vm` option. |
| InSPyReNet (`transparent-background` package) | GitHub/PyPI | MIT (unverified) | n/a | n/a | Older than BiRefNet. Not re-checked this pass. |

**Recommendation**
1. Default: **BiRefNet (general)**, fp16, 1024 px, pinned commit
   (`backend/ai/config.py` pins `e2bf8e4460fc8fa32bba5ea4d94b3233d367b0e4`), `HF_HUB_OFFLINE=1` at runtime. If a
   future transformers adds a native BiRefNet class, switch to it; `model_doc/birefnet` returns 404 today, so
   there is none yet.
2. "Fluffy subject" toggle: `BiRefNet_HR-matting` **or** SAM/BiRefNet mask, then trimap, then ViTMatte-small (no
   remote code).
3. Always run **foreground colour decontamination** after matting: estimate F from I and alpha by blur fusion, or
   use BiRefNet's GPU `refine_foreground` (about 80 ms on a 5090). This removes white or green halos that would
   otherwise show up as a coloured fringe along the cut edge.
4. In paper styles the final edge comes from the cut simulation (2.3), so binary quality matters more than alpha.

---------------------------------------------------------------------------------------------------------------------

## 4. Local image generation for extra assets

### 4.1 Comparison (1024x1024, RTX 3080 10 GB, about 8 GB usable)

"Time" is per image with the model already in RAM/VRAM. Times marked *measured* come from this PC. All others
are **estimates** scaled by params x steps from the measured FLUX.2 klein numbers.

| Model | Repo | License | Gated | Params (DiT/UNet + text enc.) | Download | Steps / CFG | diffusers class | How it fits in 10 GB | Time | Verdict |
|---|---|---|---|---|---|---|---|---|---|---|
| **FLUX.2 [klein] 4B** (distilled) | `black-forest-labs/FLUX.2-klein-4B` | **Apache-2.0** | No | 4 B + Qwen3-4B (`Qwen3ForCausalLM`, 8 GB bf16; only layers up to 27 are used) | 16 GB (diffusers folders; skip the 7.75 GB root single-file) | **4** steps, guidance 1.0 (ignored) | `Flux2KleinPipeline` (in 0.43.0) | Transformer fp8-stored about 3.9 GB, plus VAE, resident. Text encoder truncated to 28 layers (6.4 GB) and swapped in only for new prompts. Prompt embeds cached. | **about 4 s cached prompt / about 9 s new prompt (measured)** | **Default.** Also does img2img / multi-reference editing (pass `image=`), which is handy for "make this photo look like a 1950s print". |
| FLUX.2 klein base 4B | `black-forest-labs/FLUX.2-klein-base-4B` | Apache-2.0 | No | same | about 16 GB | about 50 steps, CFG 4 | `Flux2KleinPipeline` | same | about 50 to 90 s | Only for LoRA training. |
| FLUX.2 klein 9B / 9B-KV | `black-forest-labs/FLUX.2-klein-9B` | **non-commercial** (FLUX license) | No | 9 B + Qwen3 | about 26 GB | 4 | `Flux2KleinPipeline` / `Flux2KleinKVPipeline` | fp8 about 9 GB, so it needs group offload | about 15 to 25 s | Personal use is allowed, but it is too tight for 10 GB. |
| **Z-Image-Turbo** | `Tongyi-MAI/Z-Image-Turbo` | **Apache-2.0** | No | 6.15 B + Qwen3-4B class (8 GB) | **33 GB** (transformer shipped in **fp32**, 24.6 GB) | **9 steps = 8 NFE**, `guidance_scale=0.0` | `ZImagePipeline`, plus `ZImageImg2ImgPipeline`, `ZImageInpaintPipeline` | Load bf16 and `enable_layerwise_casting(fp8)`: about 6.2 GB resident, TE swapped like klein. Evict SAM 3 first. | **about 12 to 20 s (estimate)** | **Best-quality option.** Excellent photos and illustration, bilingual text rendering. Community repacks: `unsloth/Z-Image-Turbo-FP8`, `unsloth/Z-Image-Turbo-GGUF`, `jayn7/Z-Image-Turbo-GGUF` (smaller downloads, not official). |
| **SDXL-Lightning 4-step** | `ByteDance/SDXL-Lightning` + `stabilityai/stable-diffusion-xl-base-1.0` | CreativeML OpenRAIL++-M | No | 2.6 B UNet + CLIP-L/G | 5.1 GB UNet + about 1.8 GB base parts | 4 steps, CFG 0, Euler "trailing" | `StableDiffusionXLPipeline` (custom UNet) | fp16 UNet 5.1 GB, VAE in bf16 (fp16 gives NaN), **tiled** decode | **about 2 s (measured)** | Draft mode and SDXL-LoRA styles. Weaker prompt following. |
| DMD2 SDXL | `tianweiy/DMD2` | CC BY-NC(-SA) 4.0 (card and tag disagree) | No | SDXL | UNet `.bin` (pickle!) or **LoRA** `dmd2_sdxl_4step_lora_fp16.safetensors` | 4 steps, `LCMScheduler`, `timesteps=[999,749,499,249]`, CFG 0 | `StableDiffusionXLPipeline` | as SDXL | about 2 s | Often nicer than Lightning. Use only the safetensors LoRA. Personal use only. |
| Hyper-SD | `ByteDance/Hyper-SD` | (not re-verified) | No | SDXL/FLUX.1 LoRAs | small LoRAs | 1 to 8 | LoRA | as base | n/a | Superseded by the rows above. |
| SANA-Sprint 1.6B | `Efficient-Large-Model/Sana_Sprint_1.6B_1024px_diffusers` | Apache-2.0 + Gemma terms; card says "research purposes" | No | 1.6 B + Gemma-2-2B | about 8 GB | 1 to 4 (2 typical) | `SanaSprintPipeline` | fits easily | **under 1 s (estimate; 0.31 s on a 4090)** | Fastest option, but weak photorealism and text. Could serve as a live "preview while typing". Not needed. |
| FLUX.1-schnell | `black-forest-labs/FLUX.1-schnell` | Apache-2.0 | No | 12 B + T5-XXL (9.5 GB) | about 34 GB | 4 | `FluxPipeline` | needs NF4/GGUF-Q4 plus heavy offload | about 25 to 40 s | Obsolete next to klein 4B. |
| SD 3.5 Large Turbo / Medium | `stabilityai/stable-diffusion-3.5-large-turbo` / `-medium` | Stability Community License | **Yes** | 8 B / 2.5 B + T5 | 16 to 30 GB | 4 / about 28 | `StableDiffusion3Pipeline` | offload | 15 to 30 s | Gated, older. Skip. |
| Qwen-Image (20 B) / Qwen-Image-2.1 (7 B DiT) | `Qwen/Qwen-Image`, `Qwen/Qwen-Image-2.1` | Apache-2.0 / **Qwen Research License** | No | 20 B / 7 B + large VL encoder | 40+ GB | 40 to 50 (Lightning LoRAs: 8) | `QwenImagePipeline` / `QwenImage21Pipeline` (main only) | GGUF plus heavy offload | 60 s or more | Great text, far too heavy. |
| Qwen-Image-Layered | `Qwen/Qwen-Image-Layered` | Apache-2.0 | No | 20 B | 40 GB | 50 | `QwenImageLayeredPipeline` | no | n/a | Decomposes an image into **RGBA layers**, which would be lovely, but 20 B. Watch list. |
| HiDream-I1 | `HiDream-ai/*` | MIT | No | 17 B | about 35 GB | 16 to 50 | `HiDreamImagePipeline` | no | n/a | Too big. |
| **2026 newcomers** (trending today) | `black-forest-labs/flux-3-image-klein` (5.6 B, Kommunity licence, **gated**, 16 steps, peak 25 to 31 GB on B200); `ideogram-ai/Ideogram-4.6-dev` (9.3 B + Qwen3-VL-8B, non-commercial < US$1M, **gated**, 12 steps, "fits on 24 GB" quantized); `krea/Krea-2-Turbo` (12 B, gated, 8 steps); `MiniMaxAI/MiniMax-H3-Image` (33 B); `OpenMOSS-Team/MOSS-Image-SFT` (5 B, Apache, 50 steps, custom remote pipeline) | | | | | | | none fit 10 GB at interactive speed | | Re-check in mid-2027. FLUX.3 klein is the one to watch, if a 4B variant appears. |

### 4.2 Memory recipes that work on Windows (no bitsandbytes / triton needed)

```python
# FLUX.2 klein 4B (what backend/ai/generate.py does)
pipe = Flux2KleinPipeline.from_pretrained(path, dtype=torch.bfloat16)
pipe.transformer.enable_layerwise_casting(storage_dtype=torch.float8_e4m3fn, compute_dtype=torch.bfloat16)
# text encoder: only hidden_states[9, 18, 27] are read -> drop layers >= 28 (-1.6 GB); encode once per prompt
pe = pipe._get_qwen3_prompt_embeds(..., hidden_states_layers=(9, 18, 27))   # private API: pin diffusers version
img = pipe(prompt_embeds=pe, width=1024, height=1024, num_inference_steps=4, guidance_scale=1.0).images[0]

# Z-Image-Turbo (same pattern)
pipe = ZImagePipeline.from_pretrained("Tongyi-MAI/Z-Image-Turbo", torch_dtype=torch.bfloat16)   # fp32 files -> bf16 in RAM (about 12 GB)
pipe.transformer.enable_layerwise_casting(storage_dtype=torch.float8_e4m3fn, compute_dtype=torch.bfloat16)
img = pipe(prompt, height=1024, width=1024, num_inference_steps=9, guidance_scale=0.0,
           generator=torch.Generator("cuda").manual_seed(seed)).images[0]

# Simplest fallback for any pipeline (slower, but always fits):
pipe.enable_model_cpu_offload()                      # whole components hop CPU<->GPU
# or finer-grained, near-full speed with CUDA streams (needs about 2x model size in RAM, pinned):
pipe.transformer.enable_group_offload(onload_device=torch.device("cuda"), offload_device=torch.device("cpu"),
                                      offload_type="leaf_level", use_stream=True, record_stream=True)
pipe.vae.enable_tiling()                             # SDXL VAE: always tile at 1024 px on this card
```
* `enable_model_cpu_offload` / group offload install accelerate hooks that **fight a custom VRAM manager**. Pick
  one strategy per pipeline. The backend's own manager (`backend/ai/vram.py`) is the better fit because it also
  juggles SAM and BiRefNet.
* GGUF transformers load through `GGUFQuantizationConfig` and need `pip install gguf` (pure Python). Use them only
  if the 33 GB Z-Image download is a problem; fp8 layerwise casting from the official weights is simpler.
* Negative prompts are **ignored** by the distilled models (klein-4B, Z-Image-Turbo, Lightning, DMD2 all run
  without CFG). Write every constraint as positive phrasing.
* RAM budget (32 GB): parked klein about 10.5 GB, SDXL about 7 GB, small models about 2 GB. Z-Image adds about
  14 GB (6 GB fp8 transformer + 8 GB TE), so drop SDXL from RAM before loading it.

### 4.3 Getting assets with transparent backgrounds

1. **Default pipeline (works with every generator):** prompt for one isolated subject on a *flat, contrasting*
   background, run BiRefNet (or the matting variant), decontaminate the edge colour, then hand the mask to the
   cut-path simulator.
   * Choose the background colour from the subject. White subjects (snowman, polar bear, snow globe) get
     `plain medium-blue background`. Red or green subjects get `plain light-grey background`. Default to light
     grey (about #d4d4d4) instead of pure white so white highlights stay separable.
   * Ask for **no cast shadow** and **generous margin**. Cropped subjects make jagged cut-outs.
2. **LayerDiffuse (true RGBA, semi-transparent glass/tinsel):** `rootonchair/diffuser_layerdiffuse` (MIT code;
   weights `LayerDiffusion/layerdiffusion-v1` + `rootonchair/diffuser_layerdiffuse`). It supports **SD 1.5 and SDXL
   base only**, not FLUX/Z-Image. It is installed by cloning the repo (not pip), and diffusers-0.43 compatibility
   is unverified. Optional later, for glass baubles.
3. **Two-background difference matting (experimental, klein edit):** generate the subject on white, then ask
   `Flux2KleinPipeline` (with `image=`) to "change only the background to pure black". Compute
   alpha = 1 - (I_white - I_black) per channel. This gives real transparency for glass ornaments if the edit
   keeps the subject pixel-stable. Needs testing.
4. Qwen-Image-Layered is the "right" model for RGBA layers, but it is 20 B, so it is not used here.

### 4.4 Prompt templates for clean, printable cut-out subjects

`{subject}` is the user's text. `{bg}` is chosen as in 4.3. These are appended or prepended by a "print style"
preset that matches the paper type the user picked. The paper/print *look* itself is done by our shaders, so the
prompt should describe **the printed content**, not paper.

| Preset (maps to project style) | Template |
|---|---|
| Photo print (default, glossy photo paper) | `Studio product photograph of a single {subject}, the entire subject fully in frame and centered with a wide empty margin, isolated on a seamless plain {bg} background, soft even lighting, no cast shadow, sharp focus, high detail` |
| Vintage card / scrapbook | `{subject} as a 1950s Christmas card illustration, gouache and lithograph print look, one single subject centered, isolated on a plain off-white background, no border, no text` |
| Magazine cut-out (zine/punk) | `{subject} in a glossy 1980s mail-order catalog photo, centered single subject, plain light grey studio background, flash lighting, slightly saturated colours` |
| Newspaper | `{subject} as a black-and-white newspaper photograph, visible coarse halftone dots, single subject centered on a plain white background` |
| Flat cartoon (South Park-like) | `flat 2D cartoon of {subject}, simple geometric shapes, solid flat colours, no gradients, thick clean outline, front view, centered, isolated on a plain white background` |
| Kindergarten | `{subject} drawn by a five-year-old with thick crayons, simple wobbly shapes, bright primary colours, centered on plain white paper, lots of empty space` |
| 2.5D diorama background plate | `layered scenic background of {subject}, wide landscape, few large simple shapes in depth planes, no foreground subject` (optionally with the klein paper-diorama LoRA) |

Always add: `one {subject}` (avoids duplicates), `full body` for characters, `not cropped`. Pick the aspect ratio
from the subject: tall 832x1216 for a tree or Santa, wide 1216x832 for a sleigh.

### 4.5 Openly downloadable "paper" LoRAs (and whether to use them)

| LoRA | Base | License | Trigger | Usable here? |
|---|---|---|---|---|
| `rehan-fal/flux-2-klein-4b-paper-diorama-lora` | FLUX.2 klein base 4B (served on the distilled 4B, 4 steps) | Apache-2.0 | `pprdrma style,` (scale about 1.0) | **Yes.** 2.5D diorama backgrounds. |
| `TheLastBen/Papercut_SDXL` | SDXL base | CreativeML OpenRAIL-M | `papercut` | Yes, with SDXL-Lightning UNet (weight 0.6 to 0.9, **unverified**). |
| `Norod78/sdxl-PaperCutouts-Dreambooth` | SDXL base | MIT | `PaperCutout style` | Yes (same note). |
| `Norod78/Flux_1_Dev_LoRA_Paper-Cutout-Style`, `Crowbar-Dub/magazine-cutout-flux-lora`, `Muapi/paper-cutout-style-flux-1-dev` | FLUX.1-dev | various | | **No.** FLUX.1 LoRAs do not load on FLUX.2. |
| `ilkerzgi/krea-2-layered-papercraft-diorama-lora` and siblings | Krea-2 | | | No (Krea-2 is 12 B and gated). |
| SD 1.5-era (`Fictiverse/Stable_Diffusion_PaperCut_Model`, `OlafII/papercutcraft-v1`) | SD 1.5 | various | | Not worth an SD1.5 pipeline. |

**Caution:** our shaders already add paper grain, cut edges, glue and shadows. A LoRA that bakes paper texture
and drop-shadows into the pixels will **double up** and look fake once composited. Use the LoRAs only for whole
"background plates" or the kindergarten/diorama styles. For individual assets, generate clean printed content.
`load_lora_weights` needs **`pip install peft`**, which is currently missing from the venv.

---------------------------------------------------------------------------------------------------------------------

## 5. Install recipe and Windows pitfalls

### 5.1 Versions (as of today)
* **PyTorch 2.16.0** was released 2026-12-17. Stable CUDA is **13.2** (`cu132`); there are experimental 13.4 / 13.5
  wheels. Python 3.11 to 3.15. The `cu132` index has `torch-2.16.0+cu132-cp312-win_amd64` (checked). Since 2.16,
  Windows CUDA wheels pull NVIDIA's runtime from PyPI.
  * Older but proven on this PC: **torch 2.11.0 + cu128** (`--index-url https://download.pytorch.org/whl/cu128`).
    According to the compatibility matrix in RELEASE.md, 2.11 is the last line with a CUDA 12.8 build. 2.12 to
    2.14 offer 12.6 and 13.x. **2.15 and later are CUDA 13.x only.**
  * The **plain PyPI `torch` wheel on Windows is CPU-only**. Always pass `--index-url`. (Long-standing behaviour;
    not re-verified for 2.16.)
* **transformers 5.27.1** (2026-12-11, Python >= 3.11). Required for SAM 3 (`Sam3*` since v5.0.0) and SAM 2
  (`Sam2*` since v4.56).
* **diffusers 0.43.0** (2026-11-12). It has `Flux2KleinPipeline`, `ZImagePipeline`, `SanaSprintPipeline`,
  `QwenImageLayeredPipeline`, `Krea2Pipeline` and `GGUFQuantizationConfig`. It does **not** have
  `Ideogram46Pipeline` (main only).
* accelerate >= 1.16, huggingface_hub >= 1.0 (2.8.0 installed), `hf_xet` (fast Xet downloads, included).
* bitsandbytes **0.51.0** (2026-12-11) ships a `win_amd64` wheel with CUDA support (SM60+, SM75+ recommended).
  It is only needed for NF4/int8, which we avoid.
* triton-windows **3.9.0.post30** (2026-10-28, community package by woctordho, MIT). It is only needed for
  `torch.compile`. Its version must match the torch minor version; check its README table.

### 5.2 Commands
```powershell
$py = "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe"
& $py -m venv backend\.venv
$vpy = "backend\.venv\Scripts\python.exe"
& $vpy -m pip install -U pip wheel

# PyTorch - choose ONE line
& $vpy -m pip install torch==2.16.0 torchvision --index-url https://download.pytorch.org/whl/cu132   # latest
# & $vpy -m pip install torch==2.11.0 torchvision==0.26.0 --index-url https://download.pytorch.org/whl/cu128  # current venv

# HF stack + server
& $vpy -m pip install "transformers==5.27.1" "diffusers==0.43.0" "accelerate>=1.16" "huggingface_hub>=1.0" hf_xet `
    safetensors peft sentencepiece timm kornia fastapi "uvicorn[standard]" python-multipart pillow numpy

# optional
& $vpy -m pip install gguf            # GGUF transformer files
# & $vpy -m pip install bitsandbytes  # only if NF4 is ever needed
# & $vpy -m pip install triton-windows  # only for torch.compile

# sanity check
& $vpy -c "import torch;print(torch.__version__, torch.version.cuda, torch.cuda.is_available(), torch.cuda.get_device_capability())"
```
Pin exact versions in `backend/requirements.txt` after the smoke test passes. The backend uses a private diffusers
method (`_get_qwen3_prompt_embeds`) that can change between releases.

### 5.3 Model download / cache placement
* The cache lives in the repo at `backend/models` (git-ignored). `backend/ai/config.py` sets
  `HF_HOME=backend/models` before importing HF libraries. **Downside:** `hf auth login` then writes the
  **HF token** into `backend/models/token`. Prefer setting **`HF_HUB_CACHE=backend/models/hub`** and leaving
  `HF_HOME` at its default (token stays in `%USERPROFILE%\.cache\huggingface`). Otherwise make sure that folder is
  never zipped into a saved project or shared.
* Download up front (`backend/download_models.py`, with `snapshot_download(repo, revision=<commit>,
  allow_patterns=[...])`). Then run with **`HF_HUB_OFFLINE=1`** so the app never touches the network at runtime
  and remote code can't update itself.
* Use `allow_patterns`. For example, FLUX.2-klein-4B has a duplicate 7.75 GB root single-file
  `flux-2-klein-4b.safetensors` that diffusers doesn't need, and the Z-Image repo has about 50 MB of gallery
  PDFs/PNGs.
* Gated repos (SAM 3): the user accepts the license on the model page, creates a read token, and runs
  `hf auth login`. The downloader then pulls `facebook/sam3` at a pinned revision.
* Disk need: current set about 24 GB; with SAM 3 about 27 GB; with Z-Image-Turbo (official fp32) about 60 GB.

### 5.4 Windows pitfalls (checklist)
1. **Symlinks:** without Developer Mode (or admin), the HF cache stores real files in `snapshots/` instead of
   symlinks. That works, but other revisions get duplicated. Set `HF_HUB_DISABLE_SYMLINKS_WARNING=1` (done).
   Turning on Developer Mode is optional and is the user's decision.
2. **Silent VRAM spill (WDDM sysmem fallback):** when VRAM runs out, the Windows driver spills to shared system
   RAM instead of raising OOM, and everything gets 10 to 50x slower. Budget VRAM proactively from
   `torch.cuda.mem_get_info()` (this includes other processes, unlike `memory_allocated`). Optionally the user can
   set NVIDIA Control Panel → Manage 3D settings → *CUDA – Sysmem Fallback Policy* → *Prefer No Sysmem Fallback*
   for the venv's `python.exe`, to get a real OOM instead.
3. **No `python` on PATH** (Store alias). Use full paths in `start.ps1` and the test scripts.
4. **xformers:** don't install it. PyTorch SDPA (flash / mem-efficient kernels for sm_86) is the default in both
   diffusers and transformers. xformers wheels pin exact torch builds and often downgrade torch when installed.
5. **flash-attn:** no official Windows wheels. The FA3 that the SAM 3 repo mentions is Hopper-only. SDPA is fine.
6. **triton / torch.compile:** Linux-only on PyPI. `triton-windows` exists, but compile adds minutes of warm-up
   and recompiles on every resolution change, which is a poor trade for an interactive app. Skip.
7. **bitsandbytes:** it now works on Windows, but prefer `enable_layerwise_casting(float8_e4m3fn)`, which is pure
   PyTorch with zero extra dependencies.
8. **fp16 SDXL VAE gives NaN/black images.** Run the VAE in bf16 (as the backend does) or use
   `madebyollin/sdxl-vae-fp16-fix`. Always use tiled decode at 1024 px on 10 GB.
9. **`trust_remote_code`** (BiRefNet): pin `revision=<sha>`, review the `.py` files once, then run offline.
10. **Pickle checkpoints** (`.bin`, `.pth`; for example the DMD2 UNet): prefer `.safetensors` variants. torch
    >= 2.6 defaults to `weights_only=True`, which blocks arbitrary-code pickles, so don't override it.
11. **uvicorn `--reload` / multiple workers** would load every model twice. Run the AI server with 1 worker and
    no reload.
12. **Long paths:** HF cache paths are about 150 characters from `C:\Source\ChristmasCardCreator`. That is fine,
    but don't move the project into a deep OneDrive folder (OneDrive also fights with 10 GB files).
13. **Antivirus** scanning of multi-GB safetensors on first load can add tens of seconds. An exclusion for
    `backend\models` is the user's decision.
14. **Ctrl+C / process exit** with CUDA tensors in pinned memory can hang for a few seconds. Release models in
    the FastAPI lifespan shutdown hook.

---------------------------------------------------------------------------------------------------------------------

## 6. FastAPI server design (local, 127.0.0.1 only)

This is what `backend/server.py` already mostly implements; endpoints are listed for completeness.

### 6.1 Endpoints
| Method / path | Body | Returns | Notes |
|---|---|---|---|
| `GET /api/health` | n/a | device, GPU name, VRAM total/free, per-model state (`unloaded|cpu|gpu`), feature flags (`text_seg: sam3|gdino|none`) | The UI uses it to grey out features, for example when SAM 3 is not downloaded. |
| `POST /api/segment/prepare` | multipart image | `{image_id (sha1), width, height, ms}` | Computes and caches SAM 2.1 embeddings. SAM 3 vision features are computed lazily on the first text query. |
| `POST /api/segment` | `{image_id, points[[x,y]], labels[], box?, text?, multimask?, prev_mask_id?}` | mask PNG (8-bit soft alpha), score(s), bbox, `backend` used, ms | Click and box go to SAM 2.1 (or the SAM 3 tracker). Text goes to SAM 3, or GDINO → SAM 2.1, and returns *all* instances. |
| `POST /api/matting` | multipart image + `{model: general|hr|matting, decontaminate: bool}` | RGBA PNG + alpha PNG | BiRefNet family. |
| `POST /api/generate` | `{prompt, preset, quality: draft|default|best, width, height, seed?, count, cutout: bool, bg?}` | images (+ alpha if `cutout`), seeds, timings | draft = SDXL-Lightning, default = FLUX.2 klein, best = Z-Image-Turbo. Use `callback_on_step_end` for progress and cancel. |
| `POST /api/generate/edit` (future) | image + prompt | image | `Flux2KleinPipeline(image=...)` or `ZImageImg2ImgPipeline`. |
| `GET /api/jobs/{id}` or `WS /api/events` | n/a | progress / cancel | Generation takes 2 to 20 s, so the UI needs progress. |
| `POST /api/models/unload` | `{names?}` | n/a | Frees VRAM, for example before a heavy WebGL export. |
| `/api/projects*`, `/api/references*` | n/a | n/a | Already present (project save with the reference photos). |

### 6.2 Lazy loading and VRAM policy (10 GB card shared with the desktop and the app's WebGL)
* **Budget:** usable = `mem_get_info().free` minus a 0.7 GB safety margin. Never trust a static number, because
  the browser canvas grows and shrinks.
* **Tiers**
  * *Interactive tier* (priority high, evicted last, stays on the GPU when idle): SAM 2.1-L about 0.4 GB,
    BiRefNet about 0.45 GB, GDINO about 0.9 GB. Total under 2 GB.
  * *Text tier:* SAM 3 about 1.7 GB of weights plus about 1 to 2 GB of activations. It loads on the first text
    query and is evicted before generation.
  * *Generator tier* (one at a time): klein (about 3.9 GB fp8 transformer + VAE resident; text encoder 6.4 GB
    swapped in only for new prompts), SDXL-Lightning (about 5.3 GB), Z-Image (about 6.4 GB). Before a generator
    goes to the GPU, evict SAM 3 and other generators **to CPU RAM, not to disk**.
* **Park, don't drop:** moving a parked model RAM → VRAM costs 0.2 to 1.5 s, while loading from disk costs 3 to
  30 s. Keep a RAM budget of about 18 GB of the 32 GB, dropping the least-recently-used item when over.
* **Cache everything that is per-input:** SAM embeddings per image hash (LRU, about 8 images; move to CPU on
  eviction), SAM 3 vision features per image, text-encoder prompt embeddings per prompt string on CPU. That is
  why a repeated klein prompt takes about 4 s instead of about 9 s.
* **Concurrency:** one global placement lock plus a per-model inference lock. SAM clicks get their own path, so
  a click during generation works if both fit. Long jobs run in a single worker thread
  (`run_in_threadpool`/queue). Check a cancel flag in `callback_on_step_end`.
* **Precision:** bf16 for SAM/SAM 3/GDINO/BiRefNet (fp16 works too), fp16 for the SDXL UNet with a bf16 VAE,
  fp8-storage/bf16-compute for the big DiTs. Always use `torch.inference_mode()`.
* **Offline at runtime:** `HF_HUB_OFFLINE=1`, pinned revisions, models fetched by the downloader script.

### 6.3 Minimal skeleton (illustrative function names; the real implementation is `backend/server.py` + `backend/ai/*`)
```python
from contextlib import asynccontextmanager
from fastapi import FastAPI, UploadFile
from fastapi.concurrency import run_in_threadpool
from ai import config            # sets HF_HUB_CACHE / OFFLINE before HF imports
from ai import segment, matting, generate
from ai.vram import manager

@asynccontextmanager
async def lifespan(app):
    await run_in_threadpool(segment.warmup)      # SAM 2.1 to GPU: first click is instant
    yield
    manager.unload_all()

app = FastAPI(lifespan=lifespan)

@app.post("/api/segment/prepare")
async def prepare(file: UploadFile):
    data = await file.read()
    return await run_in_threadpool(segment.prepare_bytes, data)

@app.post("/api/segment")
async def seg(req: segment.Request):
    return await run_in_threadpool(segment.segment, **req.model_dump())

@app.post("/api/generate")
async def gen(req: generate.Request):
    return await run_in_threadpool(generate.generate, **req.model_dump())
# run: backend\.venv\Scripts\python.exe -m uvicorn server:app --host 127.0.0.1 --port 8765 --workers 1
```

---------------------------------------------------------------------------------------------------------------------

## 7. Decisions / questions for the user (work continues with the defaults meanwhile)
1. **SAM 3 access:** do you want text selection with SAM 3? You would need to accept Meta's license on
   https://huggingface.co/facebook/sam3 and run `hf auth login` once with a read token. Without it the app uses
   Grounding DINO + SAM 2.1, which works but misses odd phrases more often.
2. **Z-Image-Turbo download (about 33 GB)** for a "best quality" generator: OK to add? FLUX.2 klein 4B stays the
   default either way.
3. **Non-commercial models** (DMD2, FLUX.2 klein 9B): the cards are for personal use. Is the app only ever for
   your own cards? If so, they are allowed. They are not needed for the defaults.
4. **NVIDIA "Prefer No Sysmem Fallback"** for the backend's python.exe: you would have to set this yourself. It
   makes running out of VRAM an error instead of a silent 10 to 50x slowdown.
5. **Windows Developer Mode** (enables HF cache symlinks, which saves disk when models update): optional.

---------------------------------------------------------------------------------------------------------------------

## 8. Sources (fetched 2026-12-17)
* SAM 3 docs: https://huggingface.co/docs/transformers/model_doc/sam3 ;
  tracker: https://huggingface.co/docs/transformers/model_doc/sam3_tracker ;
  LiteText: https://huggingface.co/docs/transformers/v5.27.0/model_doc/sam3_lite_text.md
* SAM 3 model card / gating: https://huggingface.co/facebook/sam3 ; SAM 3.1: https://huggingface.co/facebook/sam3.1 ;
  repo + license: https://github.com/facebookresearch/sam3 , https://github.com/facebookresearch/sam3/blob/main/LICENSE ;
  key-mismatch issue: https://huggingface.co/facebook/sam3/discussions/263
* SAM 2 docs: https://huggingface.co/docs/transformers/model_doc/sam2 ; card: https://huggingface.co/facebook/sam2.1-hiera-large
* SAM-HQ docs: https://huggingface.co/docs/transformers/v5.27.0/model_doc/sam_hq.md ; ViTMatte: https://huggingface.co/docs/transformers/model_doc/vitmatte
* transformers v5.0.0 release (SAM3 added): https://github.com/huggingface/transformers/releases/tag/v5.0.0 ; PyPI: https://pypi.org/project/transformers/
* BiRefNet: https://huggingface.co/ZhengPeng7/BiRefNet , https://github.com/ZhengPeng7/BiRefNet
* RMBG-2.0: https://huggingface.co/briaai/RMBG-2.0 ; RMBG-3.0: https://huggingface.co/briaai/RMBG-3.0 ; BEN2: https://huggingface.co/PramaLLC/BEN2 ; rembg: https://github.com/danielgatis/rembg
* FLUX.2 klein: https://huggingface.co/black-forest-labs/FLUX.2-klein-4B ; diffusers Flux2 docs: https://huggingface.co/docs/diffusers/main/en/api/pipelines/flux2 ;
  file sizes: https://huggingface.co/api/models/black-forest-labs/FLUX.2-klein-4B/tree/main?recursive=true ; BFL org: https://huggingface.co/black-forest-labs ;
  FLUX.3 klein: https://huggingface.co/black-forest-labs/flux-3-image-klein
* Z-Image-Turbo: https://huggingface.co/Tongyi-MAI/Z-Image-Turbo ; docs: https://huggingface.co/docs/diffusers/main/en/api/pipelines/z_image ;
  sizes: https://huggingface.co/api/models/Tongyi-MAI/Z-Image-Turbo/tree/main?recursive=true ; repacks: https://huggingface.co/api/models?search=Z-Image-Turbo&sort=downloads
* Qwen-Image-2.1: https://huggingface.co/Qwen/Qwen-Image-2.1 ; Qwen-Image-Layered: https://huggingface.co/Qwen/Qwen-Image-Layered
* Krea-2-Turbo: https://huggingface.co/krea/Krea-2-Turbo ; Ideogram 4.6 dev: https://huggingface.co/ideogram-ai/Ideogram-4.6-dev ;
  MiniMax-H3: https://huggingface.co/MiniMaxAI/MiniMax-H3-Image ; MOSS-Image: https://huggingface.co/OpenMOSS-Team/MOSS-Image-SFT ;
  trending list: https://huggingface.co/models?pipeline_tag=text-to-image&sort=trending
* DMD2: https://huggingface.co/tianweiy/DMD2 ; SANA-Sprint: https://huggingface.co/Efficient-Large-Model/Sana_Sprint_1.6B_1024px_diffusers
* LayerDiffuse (diffusers port): https://github.com/rootonchair/diffuser_layerdiffuse
* LoRAs: https://huggingface.co/rehan-fal/flux-2-klein-4b-paper-diorama-lora , https://huggingface.co/TheLastBen/Papercut_SDXL ,
  https://huggingface.co/Norod78/sdxl-PaperCutouts-Dreambooth , searches: https://huggingface.co/models?search=paper%20cut ,
  https://huggingface.co/models?search=papercraft , https://huggingface.co/models?search=cutout
* diffusers memory guide: https://huggingface.co/docs/diffusers/main/en/optimization/memory ; PyPI diffusers: https://pypi.org/project/diffusers/
* PyTorch: https://pypi.org/project/torch/ , https://github.com/pytorch/pytorch/blob/main/RELEASE.md , https://github.com/pytorch/pytorch/releases ,
  https://download.pytorch.org/whl/cu132/torch/
* bitsandbytes: https://pypi.org/project/bitsandbytes/ ; triton-windows: https://pypi.org/project/triton-windows/
* HF cache / symlinks / xet: https://huggingface.co/docs/huggingface_hub/main/en/guides/manage-cache
