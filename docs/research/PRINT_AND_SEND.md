# Print and send: what happens after the card is finished

Research, 22 Dec 2026. No app code was changed and nothing was run in a browser.

Marks used: **[C]** read in the code, **[S]** web source (list at the end, numbered), **[E]** estimate or own arithmetic,
not tested. Web facts come from search summaries of the pages; open the page before a number goes into the UI.

## 1. What the app does today [C]

One way out: **Export image** (Ctrl+E, `app/src/ui/dialogs/ExportDialog.tsx`).

- PNG (default) or JPEG (quality 92 %, flattened on white), 1x (300 dpi) or 2x (600 dpi), downloaded as a file.
- The picture is the capture frame (`model/captureLayout.ts`): the card flat to its edge when "Table" is off, or the
  card plus a table margin of 9 % of the short side when it is on. Table is off by default (on in Scrapbook and Rustic).
- With the table off, the card's own cut, torn or deckle edge and its outer shadow are not in the picture
  (the Style tab says so).
- The dialog says "prints at 5.0 x 7.0 in". Nothing in the file says so: `Engine.exportPng` encodes a canvas and adds no
  physical-size chunk. [E] Browser encoders normally write no usable DPI, so the printing program picks its own size.
  Check by listing the chunks of one exported PNG (`pHYs` expected to be missing).
- Sizes: 5x7 in, A6, A5 (both ways), 6x6 in square, 6x4 in, and a photo-shaped card (`model/units.ts`). No DL.
- Missing: print command, PDF, bleed, crop marks, paper layout, folding, a sheet of pieces, share or copy to
  clipboard, video, any "what is this for" choice. Sizes in the dialog are in inches; the rest of the app is in mm.
- A card is one face. There is no inside (folding and opening is `research/bending`'s subject).

## 2. Facts

### Sizes and envelopes
- [S1] C5 envelope 162 x 229 mm, C6 114 x 162, DL 110 x 220.
- [E] C6 takes an A6 card (or A5 folded to A6). C5 takes A5 and 5x7 in (127 x 178 does not fit C6). The US "A7"
  envelope (5.25 x 7.25 in) is the usual one for 5x7. A 6 in (152.4 mm) square needs a 155 or 160 mm square envelope.
- [S2] In the US a square letter is "non-machinable" and costs a surcharge (aspect ratio outside 1.3 to 2.5). Other
  postal services were not checked.

### Home printers
- [S3] Many ordinary inkjets cannot print to the edge. One HP DeskJet: 3 mm top and sides, **12.7 mm at the bottom**,
  no borderless at all. Other models differ.
- [S4] Borderless printing needs a paper size the driver lists as borderless, and it enlarges the picture to overshoot
  the sheet (Epson's settings: 1.25, 2.5 or 5 mm, the largest being the default). It is off when scaling or page
  layout is on.
- [S5] Card stock needs the card stock or matte media setting and often the rear feed. [S6] Textured 216 gsm paper
  jammed or half printed on one HP Envy; HP called textured paper unsupported on that model. Canon advises the matte
  setting for most watercolour papers.
- [S7] Folding: score first, fold along the grain, keep heavy ink off the fold where possible (it cracks).

### Print shops and photo services
- [S8] Common: 3 mm bleed, text 5 mm inside the trim, 300 ppi at final size. Crop marks only if asked (some shops add
  their own). Some ask for CMYK or PDF/X-4; specs differ per shop, so their template wins.
- [S9] Photo labs commonly want sRGB JPEG at 300 dpi. A file whose shape differs from the print is cropped or padded.
- [S10] Lab trimming can take about 1/8 in (3 mm) per edge; keep faces and text about 6 mm inside (a cautious rule).

### Darker than the screen
- [S11] A screen gives light and paper only reflects it, so prints look darker, more so in a dim room. Usual answers:
  lower screen brightness (100 to 120 cd/m2 is a hobby rule of thumb), soft proof, or brighten the file a little for
  print. Let only one of program and printer driver manage colour.
- [E] A lift of the mid tones (gamma about 0.9) is a sensible first value for a "for printing" switch. It needs one
  real test print before it is a default.

### Messages, mail and social
- [S12] WhatsApp reduces pictures; "HD" still compresses; sending as a document keeps the original but shows no inline
  preview. Sources disagree on pixel sizes (about 1600 px long side for standard is the common figure, unofficial).
- [S13] WhatsApp documents up to 2 GB; video in chat is compressed. [S14] Gmail attachments 25 MB in total.
- [S15] Instagram: 1080x1350 (4:5) or 1080x1440 (3:4) feed, 1080x1920 stories (third-party guides).
- [S16] Chrome 126+ records MP4 with `MediaRecorder`; [S17] third-party sources say WhatsApp rejects WebM, so a film
  must be MP4 (H.264).

### A photo of a paper card on a phone
- [S18] Light from the side (card about 90 degrees to a window), a soft fill on the shadow side, diffuse rather than
  direct sun, no flash.
- [E] What reads as "a real card" at phone size: a visible surface around it, a shadow under the card, the card filling
  most of an upright frame. Paper fibres mostly vanish at 1600 px; shadows and edges carry the illusion.

## 3. Real situations against the app

| Situation | Works today | Goes wrong | Fix |
|---|---|---|---|
| Home inkjet, folded A5 (or A6) card | A PNG of the front | No sheet layout or fold line; no file size, so the print program scales as it likes; bottom margin of 12.7 mm [S3] eats an edge | PDF at true size: front placed on A4 / Letter with fold and cut marks, white trim margin, optional message inside |
| Home inkjet, flat card on card stock | PNG at 300 dpi | Same size problem; default vignette and grain print as grey dirt; card colour prints as a tint with a white rim [E] | "For printing" output (no vignette, grain or table), PDF with cut marks |
| Photo shop 10x15 | 6x4 in card preset matches the shape exactly; JPEG | 5x7 on 4x6: filled, loses about 3.6 mm each side plus lab trim; fitted, 5 mm white top and bottom. A6 filled loses about 3.3 mm each side [E] | Choose "photo print 10x15": fit with a chosen border or table, never silent cropping; show the trim-safe line |
| Print shop PDF with bleed | Nothing; 300 dpi raster only | No PDF, no bleed, sRGB only; shop rejects or leaves white slivers | PDF with TrimBox/BleedBox, 3 mm bleed, optional crop marks; state that colour is sRGB |
| Message on a phone | JPEG, quality slider | Default is PNG (large for textured paper [E]); table off, so it arrives as flat artwork; two tabs must be visited to fix | "Send it" choice: table and card shadow, upright frame, JPEG about 2048 px long side; copy or share button |
| Social post | Any export | 5x7 (0.71) cut to 4:5 loses about 11 % of the height, to 3:4 about 5 % [E] | 4:5, 3:4, 1:1 and 9:16 frames that pad with table, never crop the card |
| Short film by phone | Nothing | Not possible | MP4 of a few seconds: the lamp or the view moves slightly over the card |
| Cut out pieces and glue the real card | Nothing | Not possible, although every piece already has its outline and printed surface [C] | "Cut-out kit" PDF |

## 4. Paper in the picture, paper in the hand

- **For printing: flat to the edge.** No table, no outer card shadow, no vignette, grain or camera effect. The real
  sheet brings its own edge, shadow and light. A printed outer shadow or table inside a real card reads as a photo of
  a card, not as a card.
- **Keep the shadows between pieces.** They are the point: the print looks layered although it is flat.
- **For sending: the opposite.** Table, outer shadow and the card's own edge, since the screen has none of them.
- **Keep "exactly as shown"** for people who want a photographic print of the scene, or a VHS or instant look on paper.
- **Printing on textured or coloured stock:** the drawn paper texture then doubles the real one, so offer it lower or
  off. Home printers have no white ink (decision Print-A12), so a dark card colour is solid ink on white paper. [E]
- **The pieces:** `BuiltPiece` carries `rings` (cut outline) and `albedo` (printed surface) for each piece [C], and
  pieces are complete shapes even where another covers them [E, from the layer model]. So a kit is layout work, not new
  simulation. What it needs: true size from the layer's scale, the pieces packed on A4/Letter with 3 to 5 mm between,
  a thin cut line, a number per piece, and a guide page showing the finished card with the numbers. Tape, glue and
  glitter go in a short "you also need" list. Very small pieces (small letters) are better printed onto the base. Two
  variants for coloured paper: printed colour on white (any printer), or outlines only, grouped per paper colour, to
  cut from real coloured paper.

## 5. Shortest list of changes

1. The file knows its size: a PDF at true millimetres (and DPI written into PNG and JPEG).
2. One question in the Export dialog, "What is it for?": Send it, Post it, Print at home, Photo shop, Print shop,
   Just the picture. Each sets table, finish, shape, format and size; the old controls stay under More.
3. Print layouts: fold, cut marks, bleed, envelope hint.
4. The cut-out kit.
5. A short film.

1 and 2 remove most of the disappointment. [E]

## 6. Task briefs

**T1. True size (size S to M)**
Goal: a PDF with the card at its real size on a chosen page (card size, A4, A5, Letter), and DPI metadata in PNG and
JPEG. A hand-written PDF with one embedded JPEG needs no new dependency. [E]
Files: new `app/src/export/pdf.ts`, `app/src/export/imageMeta.ts`, `ui/dialogs/ExportDialog.tsx`; mm in the recap.
Check: unit tests that parse the MediaBox (A4 = 595.28 x 841.89 pt) and the placed image (127 mm = 360 pt), and the
`pHYs` value (300 dpi = 11811 px/m); one test print measured with a ruler (owner).

**T2. "What is it for?" (size M)**
Goal: the six targets of section 5. Send and Post force the table on and pad to 4:5, 3:4, 1:1 or 9:16; Print targets
force table, vignette, grain and camera effects off; Photo shop offers 10x15, 13x18 with fit plus border. The choice
changes only the export, never the saved card or the undo list. Share button (`navigator.share` with a file, where
offered) and Copy picture.
Files: `ExportDialog.tsx`, `model/captureLayout.ts` (an export override and a padded aspect; `fitAspect` exists),
`engine/Engine.ts` (`exportPng` with options). Respect the level system (Simple stays short).
Check: tests of output sizes per target (5x7 to 4:5 never crops the card); project unchanged after export; headless
usability run of the dialog; view two exports at phone size.

**T3. Print layouts: fold, bleed, marks (size M, after T1)**
Goal: (a) folded card on A4 / Letter with score line and crop marks, inside 13 mm clear of the sheet edge so ordinary
printers work, optional message inside as plain text; (b) print shop PDF with 3 mm bleed (first version: mirror the
outer 3 mm), TrimBox, BleedBox, optional marks; (c) a line "fits envelope C6 / C5 / 160 square".
Files: `app/src/export/pdf.ts`, `layouts.ts`, `ExportDialog.tsx`.
Check: unit tests on box and mark coordinates; no mark inside the bleed; printed and folded once (owner).

**T4. Cut-out kit (size L, after T1)**
Goal: section 4, the pieces. First version: colour-on-white pieces and a numbered guide page.
Files: new `app/src/export/kit.ts`, reading `build/types.ts` `BuiltLayer`; packing by bounding box first.
Check: every visible piece layer appears once; piece bounding boxes in mm match the layer scale within 0.5 mm; no two
boxes overlap or leave the printable area; assemble one card from paper (owner).

**T5. Short film (size M, after T2)**
Goal: 3 to 5 s MP4, 1080x1350, the lamp sweeping slowly (shadows move, the cheapest proof that it is paper).
Frames rendered offline through the engine, recorded with `MediaRecorder` as `video/mp4` [S16]; hide the button where
`isTypeSupported` says no. Honour reduced motion in any preview.
Files: new `app/src/export/film.ts`, `ExportDialog.tsx`. First spike: time per frame on the owner's GPU, and whether
`MediaRecorder` keeps even timing when frames render slower than real time (if not, `VideoEncoder` plus a muxer, a
new dependency to decide).
Check: file opens in a player with the stated length; size under 16 MB; sent once by phone (owner).

## 7. Questions for the owner

1. **What should printing give by default?** (a) the card flat to the edge, with shadows between pieces only
   *(recommended)*; (b) exactly what is on screen; (c) ask every time.
2. **Cut-out kit, which first?** (a) pieces printed in colour on white, with a numbered guide *(recommended: any
   printer)*; (b) outlines to trace onto real coloured paper; (c) not now.
3. **Folded cards before the app has an inside page?** (a) yes: front on the fold layout, inside blank or a plain typed
   message *(recommended)*; (b) wait for a designed inside page.

## Sources

- S1 https://www.papersizes.org/c-envelope-sizes.htm , https://en.wikipedia.org/wiki/ISO_269
- S2 https://pe.usps.com/businessmail101?ViewName=Letters
- S3 https://h30434.www3.hp.com/t5/Printer-Setup-Software-Drivers/How-do-I-set-my-margins-on-my-HP-Deskjet-4155e/td-p/8380400 (HP community forum)
- S4 https://epson.com/faq/SPT_CA61201-VM~faq-149329 , https://ij.manual.canon/ij/webmanual/PrinterDriver/M/TR4700%20series/1.0/EN/PPG/dg-c_borderless.html
- S5 https://ij.manual.canon/ij/webmanual/PrinterDriver/W/GX7100%20series/CO/EN/PPG/dg-c_paper_type.html
- S6 https://h30434.www3.hp.com/t5/Printing-Errors-or-Lights-Stuck-Print-Jobs/Printing-with-textured-ink-jet-paper-on-the-HP-Envy-5530/td-p/7293026 , https://community.usa.canon.com/t5/Professional-Photo-Printers/imagePROGRAF-PRO-300-Watercolor-paper-setting/m-p/477424
- S7 https://www.redrivercatalog.com/cardshop/help/how-do-i-fold-my-cards.html , https://creativepro.com/paper-tips-going-against-the-grain/
- S8 https://www.adobe.com/express/learn/blog/how-to-prepare-print-ready-files , https://www.moo.com/us/greeting-cards/design-guidelines , https://www.pdn.cam.ac.uk/system/files/documents/printguide.pdf
- S9 https://help.pic-time.com/en/articles/7915442-how-do-i-prepare-files-for-upload , https://www.smugmughelp.com/hc/en-us/articles/18212498636692-Ensure-my-photos-stay-stunning-in-print
- S10 https://prestophoto.com/help/Cropping+And+Bleed , https://www.smugmughelp.com/hc/en-us/articles/18212545585044-Bleed-trim-margin-for-prints
- S11 https://www.permajet.com/?p=220551 , https://community.adobe.com/t5/lightroom-classic/photo-prints-invariably-too-dark/m-p/11461141
- S12 https://www.idownloadblog.com/2023/12/04/whatsapp-iphone-share-photo-video-full-resolution-tutorial/ , https://www.macrumors.com/how-to/send-original-quality-photos-videos-whatsapp/
- S13 https://faq.whatsapp.com/823886715479103/
- S14 https://support.google.com/mail/answer/6584
- S15 https://buffer.com/resources/instagram-image-size/
- S16 https://groups.google.com/a/chromium.org/g/blink-dev/c/p1OMVj1FrMI
- S17 https://docs.aws.amazon.com/social-messaging/latest/userguide/supported-media-types.html , https://bugzilla.mozilla.org/show_bug.cgi?id=1852800
- S18 https://www.gca.cards/how-to-photograph-greeting-cards/ , https://www.simonsaysstampblog.com/blog/photography-tips-tricks/comment-page-3/
