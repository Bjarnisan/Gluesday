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
