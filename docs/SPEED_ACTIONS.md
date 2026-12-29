# What everyday actions cost a person (28 Dec 2026)

**Since then:** rows 2, 3, 5, 6 and 11 are done (NFR-185, NFR-186), and shadows and worn corners are made beside the page (NFR-188). The table below is from before. To measure again:
`node tests/perf/stock.mjs --base <test build> --card ordinary|crowded|threads --cpu 1|4 --only "pick another|photo: drop"` (in `app`).
Its columns are named differently: `seen` is from the press to the next picture as the browser itself reports it, `piece` until
a new piece is on the card. The numbers of the table and of the script are not to be compared with each other.

Middle / worst of five, before and now, builds in turn, on a computer with other work beside it:
| Doing | What | PC, ordinary | PC, crowded | slowed, ordinary | slowed, crowded |
|---|---|---|---|---|---|
| First click, as soon as the card is seen | seen | 192 / 248, now 72 / 168 | 224 / 248, now 104 / 192 | 552 / 720, now 312 / 880 | 648 / 744, now 304 / 512 |
| First click, all at rest | seen | 160 / 256, now 72 / 88 | 144 / 176, now 88 / 88 | 464 / 504, now 120 / 144 | 536 / 608, now 160 / 176 |
|  | panel | 176 / 386, now 94 / 107 | 99 / 158, now 105 / 112 | 558 / 633, now 379 / 460 | 717 / 889, now 436 / 551 |
| Another piece picked | seen | 88 / 176, now 32 / 56 | 72 / 88, now 56 / 56 | 320 / 360, now 104 / 144 | 232 / 400, now 88 / 88 |
|  | panel | 76 / 146, now 56 / 61 | 73 / 97, now 77 / 91 | 374 / 398, now 399 / 424 | 337 / 566, now 318 / 378 |
| Picked in the list | seen | 32 / 32, now 32 / 32 | 16 / 32, now 16 / 32 | 48 / 72, now 40 / 64 | 16 / 32, now 24 / 56 |
| A piece not picked before, dragged | seen | 72 / 72, now 56 / 56 | 72 / 88, now 72 / 72 | 288 / 376, now 88 / 88 | 280 / 376, now 88 / 104 |
| Photo dropped (the mat opens) | stop | 191 / 334, now 111 / 943 | 198 / 283, now 116 / 303 | 923 / 1059, now 417 / 1402 | 917 / 1032, now 342 / 743 |
| Photo laid down from the mat | piece | 516 / 1418, now 118 / 357 | 528 / 857, now 125 / 158 | 995 / 2177, now 417 / 629 | 1398 / 1682, now 596 / 2928 |
|  | panel | 162 / 344, now 295 / 803 | 161 / 211, now 208 / 493 | 525 / 1084, now 814 / 1154 | 793 / 1172, now 1171 / 4531 |
|  | stop | 106 / 313, now 89 / 280 | 84 / 321, now 54 / 246 | 293 / 511, now 267 / 400 | 448 / 536, now 370 / 2111 |

Shadows and worn corners beside the page (NFR-188), middle / worst of three, before and now, longest stop unless said otherwise:
| Doing | PC, ordinary | PC, crowded | slowed, ordinary | slowed, crowded |
|---|---|---|---|---|
| A word typed | 60 / 79, now 0 / 0 | 66 / 76, now 0 / 87 | 244 / 265, now 91 / 123 | 260 / 284, now 134 / 138 |
| To 3D paper | 158 / 167, now 138 / 218 | 356 / 357, now 209 / 283 | 582 / 593, now 418 / 463 | 1340 / 1343, now 637 / 654 |
| Skill of the card | 106 / 686, now 272 / 751 | 165 / 716, now 107 / 723 | 398 / 427, now 289 / 324 | 596 / 1298, now 640 / 711 |
| Colour, until it is on the card | 171 / 190, now 148 / 175 | 80 / 157, now 157 / 169 | 399 / 597, now 163 / 191 | 265 / 590, now 287 / 379 |
| Photo laid down, until it is on the card | 109 / 124, now 116 / 133 | 115 / 118, now 116 / 132 | 295 / 313, now 299 / 309 | 372 / 398, now 482 / 531 |

The long single stops that are left (up to 0.9 s here, more on a slowed page) are one question of the page: whether a big shader
program that is made in the background after opening is ready. A photo that is selected in part is not made ahead.

With two strands of hot glue on the ordinary card (new, three runs, middle / worst, PC and slowed; nothing to compare with yet):
another piece picked, seen 56 / 72 and 88 / 104; the first picture of a drag of the star that lies on a strand 73 / 108 and 125 / 222;
a colour in the panel, on the card 62 / 66 and 160 / 179; four letters typed, longest stop 66 / 145 and 306 / 310.

Measured in a test build of 5428f587, in Edge without a window (1440 x 900), on the PC with the RTX 3080, with the real
mouse and keys. Nothing was built or changed for this. Two cards: the ordinary one (the demo) and the crowded one of
`tests/perf/actions.mjs` (24 more pieces and two more texts; no hot glue, no strands).

**Slowed** = the page's own thread slowed 4 times by the browser, as a stand-in for a slower computer. Workers and the
graphics card are NOT slowed by it, so it says nothing about the ARM computer's graphics card or about it going to sleep.

- **answer**: ms from the press, key or first move until the first thing a person can see. For a click, a menu, a tab and a
  dropped photo that is any change on the screen (for the photo only the line "importing"); for all else the first change of
  the card's own picture.
- **stop**: ms of the longest time in which nothing moved: the longest task of the page's thread or the longest gap between
  two screen frames, whichever is longer.
- Middle / worst. Five runs each for "PC, ordinary" and, of "PC, crowded", for the rows about menus, tabs, Render and 3D
  paper; **all other cells have three runs**, not five, so that others could get at the graphics card.
- `*` = the processor as a whole was over 40 % busy during most of these runs: other work beside mine. The slowed, ordinary card had the most of it:
  its drag (530) is slower than the crowded card's (151) for that reason and no other. The queue kept other jobs off the graphics card.
- "PC, ordinary" was measured first, while the measuring script still read the picture back during the action; those stops may
  be some ms too high. The script was mended before the other columns, except their five-run rows.
- The worst is nearly always the first of its kind after opening (a photo 393, then 226 and 160 ms).

Worst first, by the middle stop on the slowed, crowded card:
| | Doing | PC, ordinary: answer | stop | PC, crowded: answer | stop | slowed, ordinary: answer | stop | slowed, crowded: answer | stop |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Switch to 3D paper | 1872 / 5827 | 196 / 216 | 3017 / 7571* | 430 / 501* | 3491 / 7360 | 556 / 681 | 6840 / 10700 | 1411 / 1434 |
| 2 | Photo dropped on the card (the cutting mat opens) | 19 / 19 | 197 / 365 | 20 / 21 | 249 / 413 | 28 / 29 | 931 / 1913 | 35 / 38 | 862 / 1018 |
| 3 | First click on a piece, as soon as the card is seen | 187 / 199 | 107 / 107 | 151 / 164* | 144 / 144* | 631 / 856* | 525 / 1066* | 543 / 613* | 622 / 769* |
| 4 | Skill of the whole card | 163 / 230 | 179 / 485 | 145 / 169 | 269 / 324 | 531 / 565 | 537 / 630 | 584 / 666* | 573 / 715* |
| 5 | Photo laid down from the mat | 465 / 507 | 118 / 144 | 502 / 678 | 124 / 160 | 552 / 2370 | 574 / 1631 | 491 / 1155 | 484 / 533 |
| 6 | First click on a piece, all at rest | 84 / 132 | 36 / 72 | 107 / 116* | 62 / 68* | 537 / 620* | 342 / 357* | 502 / 596* | 394 / 412* |
| 7 | Four letters typed | 138 / 532 | 72 / 197 | 64 / 355 | 72 / 197 | 885 / 1499* | 401 / 929* | 466 / 836 | 323 / 517 |
| 8 | Freehand cut, from letting go | 46 / 198 | 53 / 70 | 42 / 206 | 54 / 72 | 238 / 653 | 286 / 340 | 256 / 297 | 322 / 341 |
| 9 | Back from 3D paper | 159 / 194 | 60 / 72 | 220 / 230 | 72 / 89 | 394 / 483 | 233 / 307 | 527 / 579 | 314 / 342 |
| 10 | A shape put down with the shape tool | 91 / 94 | 36 / 54 | 82 / 86 | 54 / 90 | 446 / 525* | 448 / 691* | 281 / 298 | 269 / 286 |
| 11 | Another piece picked | 62 / 109 | 36 / 36 | 66 / 91 | 28 / 32 | 407 / 481 | 268 / 428 | 415 / 434* | 250 / 286* |
| 12 | Tape, from letting go | 25 / 48 | 36 / 215 | 45 / 49 | 54 / 54 | 157 / 217* | 250 / 371* | 206 / 219 | 233 / 251 |
| 13 | Colour in the panel | 144 / 195 | 30 / 36 | 135 / 155 | 27 / 36 | 123 / 140 | 144 / 162 | 426 / 494* | 197 / 197* |
| 14 | Skill of one piece | 77 / 80 | 31 / 161 | 71 / 82 | 36 / 144 | 154 / 198 | 142 / 233 | 172 / 255 | 161 / 198 |
| 15 | Glue line drawn | 22 / 24 | 18 / 19 | 14 / 17 | 18 / 18 | 66 / 69 | 138 / 498 | 62 / 82 | 148 / 151 |
| 16 | Delete | 26 / 50 | 21 / 90 | 44 / 91 | 22 / 75 | 97 / 210 | 90 / 198 | 145 / 300 | 143 / 287 |
| 17 | Drag | 65 / 105 | 29 / 73 | 76 / 111 | 22 / 64 | 530 / 818* | 262 / 707* | 151 / 286* | 133 / 254* |
| 18 | Turn | 27 / 30 | 30 / 33 | 35 / 35 | 25 / 93 | 76 / 90 | 81 / 99 | 100 / 111* | 118 / 126* |
| 19 | Render off | 17 / 18 | 18 / 19 | 24 / 26 | 36 / 36 | 46 / 69 | 36 / 54 | 97 / 132 | 97 / 126 |
| 20 | Another panel tab | 60 / 76 | 25 / 27 | 79 / 118 | 26 / 51 | 144 / 181 | 108 / 125 | 151 / 174 | 90 / 162 |
| 21 | Undo ten times | 24 / 28 | 22 / 24 | 30 / 31 | 20 / 27 | 77 / 93 | 72 / 322 | 97 / 103 | 90 / 107 |
| 22 | Render on | 23 / 24 | 32 / 33 | 32 / 33 | 36 / 50 | 51 / 53 | 36 / 36 | 99 / 105 | 88 / 97 |
| 23 | Drag, from letting go | 6 / 14 | 19 / 108 | 9 / 14 | 18 / 19 | 51 / 54* | 59 / 399* | 37 / 40* | 59 / 82* |
| 24 | Turn, from letting go | 9 / 19 | 19 / 33 | 9 / 12 | 19 / 19 | 23 / 34 | 19 / 36 | 31 / 33* | 57 / 59* |
| 25 | Menu of a piece | 75 / 76 | 32 / 108 | 76 / 76 | 27 / 28 | 114 / 134 | 36 / 144 | 137 / 170 | 54 / 143 |
| 26 | Glue line, from letting go | 10 / 12 | 19 / 19 | 9 / 13 | 19 / 19 | 10 / 11 | 18 / 19 | 11 / 12 | 51 / 53 |
| 27 | Menu at the top | 19 / 20 | 27 / 30 | 20 / 21 | 27 / 28 | 54 / 84 | 29 / 63 | 60 / 83 | 37 / 63 |
| 28 | Freehand cut, while drawing | 37 / 37 | 27 / 32 | 37 / 37 | 22 / 31 | 42 / 44 | 23 / 41 | 44 / 44 | 26 / 89 |
| 29 | Tape, while drawing | 36 / 37 | 25 / 34 | 37 / 37 | 30 / 31 | 42 / 43* | 25 / 30* | 46 / 47 | 24 / 54 |

Until all was final (middle, PC crowded / slowed crowded): 3D paper 4.8 / 14.6 s, skill of the card 2.0 / 4.6 s, back from 3D
paper 1.4 / 3.0 s, a word 1.3 / 1.8 s.

**On this PC the everyday things are quick:** drag, turn, delete, undo, tape, glue, colour and menus answer in 14 to 160 ms and
stop for no more than 54 ms in the middle. Noticeable here are only 3D paper, a dropped photo, the skill of the card, and
the wait for a photo laid down.

## The first five: cause, and what to do

The causes come from profiles of the slowed, crowded card (two each, taken beside other jobs: good for shares, not for times).
The gains are guesses from those shares; nothing was tried.

| | Cause | What I would do | Guess |
|---|---|---|---|
| 1. To 3D paper | The longest stop is one piece of work without a break: the pieces are painted on their sheets, and for that every piece's shadow map (`render/shadowMap.ts`) is worked out anew, though the standard view has just had the same ones: about 60 % of the stop. Uploads and glue make up most of the rest. The long wait for the picture is something else: the sheets are built in steps on the page (`buildSteps`, about 40 % of all the time), and programs are waited for. | Work the shadow map out once, in the piece workers, and keep it with the piece for both views. Break the painting after each piece. Later, the building of the sheets in a worker. | Stop 1.4 to 0.3-0.5 s slowed, 0.43 to about 0.15 s here. The wait for the picture only 10 to 15 % shorter from this; the worker for the sheets might halve it, and is a much bigger job. |
| 2. Photo dropped | When the mat opens, the photo is scaled down on the page with the best quality (`MatCanvas.tsx`): 50 to 60 % of the stop. The green cover over what is not chosen is painted twice, by two effects that both run at the start: 20 to 30 % together, half of it for nothing. | Scale down in a worker, paint the cover once. | Stop 0.86 to about 0.3 s slowed, 0.25 to about 0.1 s here. |
| 3. First click on a piece (with 6 and 11, the same cause) | The outline waits for the whole panel on the right: the panel is made (40 to 110 ms slowed), its paper sheets measure themselves and force a layout (50 to 170), the browser lays out and paints it, and the marks for a later drag are prepared before the answer is seen (30 to 130). Right after opening, the building and uploading of the card comes on top (not profiled). | Outline first, the panel one frame later, the marks after that. | Answer 0.4-0.5 to 0.1-0.15 s slowed, 60-110 to 20-40 ms here. The panel itself comes no sooner. |
| 4. Skill of the card | Every piece is cut anew in the workers, but two things are left to the page: the shadow map (20 to 25 % of the time) and worn corners (`build/cornerPiece.ts`, up to 22 %, none in the other profile). Uploads of new pictures up to 10 %. | Both into the piece workers. | All final a quarter to a third sooner, stop 0.57 to about 0.35 s slowed. The first answer stays as it is. |
| 5. Photo laid down | The mat closes, the piece is put down and its panel is made in one go: making the panels about 25 %, the layout they force about 35 %, the browser's own work about 25 %. | Put the piece down first, close the mat and fill the panel in the next frames. | Stop 0.48 to about 0.25 s slowed. The 0.5 s until the piece is seen here on the PC is mostly not this; I do not know its cause. |

**What I would do first: shadow map and worn corners into the piece workers.** It is one change and it reaches rows 1 and 4
and also 7 and 9: in the profiles of a typed word the longest stops are mostly one of these two (60 % and 90 %), and
on the way back from 3D paper they are a third of all the time. The bytes must come out the same, which a test can prove as in
`sameBits.test.ts`; the price is one more array to send per piece. Then the outline before the panel, because clicking on a
piece is what a person does most.

What this does not show: cards with hot glue, zooming, a photo taken, and the ARM computer.

## Dragging: what is still drawn whole (29 Dec 2026)

Counted on the PC, 40 moves, at fit, 100 % and 200 % (numbers per thing: NFR-200). A drag now draws only the part that changes, except:

| Still whole | Why | What I would do |
|---|---|---|
| Tape over hot glue, clear tape over other tape | A rule (`influence.ts` unsteadyBoxes) from the time when a part had another corner than the picture. That reason is gone. | Take the rule out and let gate G24 judge. |
| Once more after letting go, near tape, glue or glitter | The same reason (`Renderer.loose`). | Only after a pan, or on a card with a torn edge: there a last bit can really be another. |
| Hot glue in the hand | Not looked into. A guess: its shape is new with every move, and with what lies on it that is more than 80 % of the picture. | First find out. |
| Yarn round the card | A guess: it is as large as the card. | Several parts along the thread instead of one box. |
