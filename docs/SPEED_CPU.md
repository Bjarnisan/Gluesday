# Processor time, and whether Rust would help (27 Dec 2026)

Measured in the built program, in Edge without a window, on a 6-core desktop that other jobs were also using: medians of
1 to 3 runs, so read the figures as rough (the same old build gave 34 s and 49 s for one cut). The busy card has 35
layers, about 98 pieces, two texts, tape, hot and white glue, crumpled paper. "Right" = until nothing changes any more,
"main" = time the page's own thread is busy (the program does not answer meanwhile; its processor time is within 5 to
25 % of that). The ARM laptop was not
measured; expect it to be slower by some factor of its own.

## Busy card

| Doing | Right, before → now | Main, before → now | Workers now | Graphics card | Most processor time goes to (now) |
|---|---|---|---|---|---|
| Open | 42 s → 19-24 s | 24 s → 6 s | 26 s | 1.7 s | hot glue flow: transport, conduct, advance, settle, face |
| Cut with scissors | 34-49 s → 7.0 s | 16 s → 1.5 s | 6.3 s | 0.5 s | pressing on hot glue: cg, pressPiece, A; then settle, settleFree |
| Tear | 30-44 s → 3.0 s | 26 s → 2.4 s | 2.7 s | 0.7 s | settle, groundOf, inside, applyHotSim, noise |
| Burn | 2.5 s | 1.9 s | 1.4 s | 0.4 s | propagateClosestPoints, edt1d, pass, burnPieces, fieldOf |
| Crumple | 29 s → 7.1 s | 20 s → 2.6 s | 8.6 s | 0.6 s | solveBend, solveEdges, settle, propagateClosestPoints, buildPairs |
| Lay hot glue | 17 s → 16 s | 9 s → 4.3 s | 14 s | 1.5 s | settle, transport, conduct, advance, face |
| Lay white glue | 5.5 s | 2.4 s | 0 | 0.8 s | painting the stroke (FieldGrid.box), inside, paintPvaStroke |
| Type 7 letters | 1.2 s after the last | 0.8 s | 1.1 s | 0.3 s | propagateClosestPoints, signedDistance, wornHeight, shadowMap, edt |
| Drag a piece | 206 s → 15 s | 204 s → 14 s | 9 s | 2.6 s | settle, applyHotSim, noise, inside, shapesAt |
| Change skill | 105 s → 2.9 s | 105 s → 2.4 s | 4.9 s | 0.7 s | settle, propagateClosestPoints, getImageData, applyHotSim |
| Photo at Good (ordinary card, one run) | 230 s | 10 s | 14 s | 168 s | fibreMat, settle, blur, split, dropOrder |

Burn, white glue and typing were measured before the changes only; they do not go through what was changed. "Now" for
crumple, hot glue, drag and skill was measured before the press solver was mended, which can only help them. Opening
read 19 s and, later on a busier machine, 24 s.

On an ordinary card (the demo, before any change): open 1.4 s, cut 0.25 s, tear 0.6 s, change skill 0.8 s, a piece
dragged is right after 2.5 s with no freeze over 0.1 s. Nothing there to rewrite.

## What a person still waits for (busy card)

- Over 1 s: opening, cutting, tearing, burning, crumpling, both glues, dragging.
- Over 0.1 s at a click: longest freezes of 0.1 to 0.5 s after most actions.
- Over 16 ms while dragging: yes. Dragging a piece still shows frames 0.33 s apart (they were 5 s); laying glue about
  0.07 s at worst in the 95th percentile.

## What was mended (same bits out, proved in `app/src/build/__tests__/sameBits.test.ts`)

- Asking which piece lies under a point of glue walked round every outline of every piece. It now skips those whose box
  the point is outside. This was most of the minutes.
- The height of the pieces under the glue was reckoned over the whole field once per piece. Now over each piece's rows.
- The press solver tested every cell in every round. It now walks a list of the cells the plate touches: 3.3 times
  faster in a bench of 24 presses (79 s → 24 s).

## Rust (WebAssembly): yes or no

Plain number work on typed arrays usually runs 1.2 to 2 times faster in WebAssembly than in V8, rarely more. The best
case below takes 2 times for the part named and nothing for the rest.

| Part | Answer | Why |
|---|---|---|
| Hot glue flow (transport, conduct, advance, face, settle) | **Maybe, the one worth trying** | Pure number work in workers, most of the 14 to 26 s after open and laying. At 2 times: perhaps 19 s → 12 s. First thing to try is one function, timed both ways. |
| Pressing on hot glue (conjugate gradients) | Maybe, with the flow | Same kind of work. TypeScript got 3.3 times from doing less; WebAssembly would add 1.2 to 2 times. |
| Cutting and tearing | **No** | 0.25 to 0.6 s on an ordinary card. On a busy one the time is the hot glue re-run, not the cut. |
| Burn | No | 1.9 s on the main thread: moving it to a worker would help more than another language. |
| Crumple | No, for now | 7 s, about 3 s of it two solvers: at 2 times 1.5 s saved at most. |
| Drag and white glue on screen | No | The cost is redoing whole fields and strokes on the main thread. Do less, or move it to a worker. |
| Letters | No | About a second for a word, spread over several small jobs. |
| Photo | No | Three quarters of it is the graphics card. |

**No full rewrite, and no Rust for cutting or tearing.** The largest waits were our own wasteful loops, not the
language. If the hot glue is still too slow on the laptop after this, try WebAssembly there first, on one function.

## Round after: a piece in the hand, and opening (27 Dec 2026)

Changed: while a hand holds something, hot glue stays as it was (no new map and no press job; one already running goes
on) and is made anew at release. It does not travel with the piece. Slow shapes are worked out in up to four workers (two
cores left free) and kept on the computer between openings (`hotSim/kept.ts`). Nothing is painted that is then thrown
away, and more maps are kept.

A card covered in glue (the demo, 60 more pieces, six long beads), one piece stuck in a bead dragged. Old = round-7.

| | Old | New |
|---|---|---|
| Press jobs while held (60 moves) | 58 | 0 |
| Press jobs after letting go | 0 (all done while held) | 1, and one quick one |
| Time between pictures, median / 95 % | 18 / 869 ms | 18 / 24 ms |
| Page thread busy while held | 59 s | 1 s |
| Right after letting go | 6.4 s | 0.4 to 6 s (five drags), 8.7 s in one other run |

Old figures from one run that shared the graphics card; new pictures-times from five drags with the card to itself.

Opening the busy card from its file: 17.5 s with nothing kept, 6.5 s from what was kept, 18.6 s (worked out again, same
pixels) with every kept entry damaged. That card keeps 5.5 MB. An entry is found by the build and a SHA-256 of the whole
job given to the worker, carries a SHA-256 of what it holds, and another build's entries are deleted. At most 192 MB of
array data, longest unused first.

Not right yet: while the piece is held, and until the new press has come, the bead still shows the dent where the piece
was. Not measured: the time until one can work, freezes after a click.

### After letting go (same card, five drags, the card shared with nothing else known)

Now the beads stay as they are after release until a map with all its shapes is there, so the card answers at once
(longest page stretch at release 16 to 56 ms; a half-ready map was painted there before). All is right after 0.5 to
8 s: half a second of waiting for the hand to rest, the press job in the worker (3.5 to 5.5 s), then two maps of 0.6 to
0.7 s each on the page thread and four blend steps of about 0.1 s. Those are the long stretches left; the map has to be
made in steps or off the page to remove them, and only then can the dent under a held piece be taken away without
stopping the page at pick-up.

### Maps off the page, the dent at pick-up, and a press that remembers (27 Dec 2026)

- A hot map is now planned on the page (which shapes there are; 10 to 25 ms) and painted in a worker of its own
  (`hotMap.worker.ts`), for a layer whose picture is already on the screen. A new bead, a file and a photo are painted as
  before. Same bytes: a test on ten cases, and 34 maps compared in the running program. An upload takes 1 to 2 ms.
- A piece that has moved 3 mm is off the glue: the map without it is asked for and blended in over four steps, while it is
  still in the hand. The dent was gone 2.5 s after the first pick-up; later drags got the first step in 0.1 to 0.2 s.
- The slow press remembers its parts by all that went into them (levelling over steps group by joined group, the squeeze
  film, the rolls), same bytes. The card's own job, run outside the page on a loaded computer:

| What changed | Whole job | With remembered parts |
|---|---|---|
| The piece on top lifted off | 6.5 s | 0.6 s |
| The piece on top put down elsewhere | 5.8 s | 1.2 s |
| A piece under a bead moved 8 mm | 7.6 s | 1.6 s |

Same card, five drags, other work running on the computer: new glue 0.1 to 2.4 s after letting go (one drag 3.5 s), all
settled after 0.1 to 4.4 s (before: 0.5 to 8 s); between pictures 18 ms median, 25 to 34 ms at the 95th percentile, 93 to
149 ms at most. Longest page stretch from pick-up to settled: 99 to 153 ms per drag, most 50 to 66 ms, so the aim of
50 ms is not met. The single 818 ms gap of the round before did not come back in 15 drags; its cause is not known.

## Opening a crowded card: working sooner (27 Dec 2026)

The busy card above with crumpled paper, opened from its file with nothing kept, in a window 1440 x 900. Old and new build
timed one after the other with no other queued job running (one timeline and two click-and-drag runs of each).

What held the page in the old build, after the first picture:

| When | Stretch | What |
|---|---|---|
| 1.0 s | 0.17 s | new pieces all uploaded in one frame (most of it their shadow maps) |
| 1.9 s | 0.48 s | two crumple programs compiled at their first draw, and the wavy outline worked out; the card jumps from flat to crumpled |
| 3.9 s | 2.6 s | the program for hot glue over paper compiled at its first draw |

| | Old | New |
|---|---|---|
| First picture complete | 0.64 s, flat with a straight edge | 0.85 s, with its crumpled outline |
| Longest page stretch after it | 2.6 to 3.0 s | 0.16 s |
| Stretches over 0.1 s after it | 4 or 5 | 1 to 3 |
| A click selects a piece | 1.5 to 1.7 s | 1.8 to 1.9 s |
| A dragged piece is seen to move | 3.2 to 3.3 s | 3.1 to 3.2 s |
| All pieces cut | 2.9 s | 2.6 s |
| Everything final | 12.3 s | 12.0 s |

Done: the engine starts the compiles beside the page as soon as the card is set (until the glue-over program is there
the screen draws the same beads without its shading; a file waits for it); pieces new to the screen are uploaded a few
a frame; the outline of a crumpled card is taken from the sheets' rims, which take milliseconds, while the maps that
give the paper its light are still being baked. The finished picture is the same, byte for byte, as the old build's.

Still so: a click answers about a quarter of a second later than before, because the outline is now worked out before the
first picture. One frame of new pieces can take 0.16 s. A piece cannot be clicked before it is cut. Hot glue is still
painted on the page in the first picture (about 0.4 s of it). The paper's light comes at about 2 to 3 s.

**The stretch at pick-up** is the card's own redraw, not the glue: on the first move of a drag 0.1 to 0.13 s goes mostly
to stamping the mark where the piece was peeled off (`drawCard`, `drawPeels`, `bakePeelMarks`), and later long frames of a
drag wait inside graphics calls in `drawPiece`.
