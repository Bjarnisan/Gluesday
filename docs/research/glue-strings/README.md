# Threads of hot glue drawn out of the melt: today and with `?threads=1`

For the owner to decide from. This branch is for pictures only and is not to be merged. The code is on `cloud/glue-strings`
(`app/src/glue/strings`, GLU-123 and GLU-140), off by default, in test builds only. Glue laid while the switch is on gets the new threads.

In every pair it is the same card, the same seeds, light and camera; the switch is the only difference. Today is on the left.
Second round, after the first one looked worse in a photo.

- `photo-edge-close.png` **look at this one first**: one edge of a piece in a photo, on dark and on pale card, three times as large
- `photo-edge.png` the same photos whole, about 28 mm across (ray traced in software, 10 samples: the grain is from that)
- `photo-drops.png` a photo of threads that stand on a small drop, and of the thread of a line of glue (new only)
- `edge-3d.png` the same edge in 3D paper; `drops-3d.png` the drops there (new only)
- `lines-3d.png` three lines of glue in 3D paper, close up, skill 0.1
- `card-skill-0.1.png`, `card-skill-0.35.png`, `card-skill-0.6.png` a whole card at three levels of skill, 3D paper

What is better
- A thread comes out of the glue in one line and stays thin; today's break where they cross the rim of the glue.
- In a photo they are clear glue: a fine bright line over dark paper, hardly seen on pale paper. Today they are a white solid.
- No stump at the start, no square end.

What is not
- On pale card a thread's shadow is fainter than today's, and the thread is harder to see. That is how clear glue is, but it is less to look at.
- At normal size the difference is small. In Standard there is next to none.
- A few threads are gone: 168 of 182 stayed, on 48 pieces of 35 mm at four levels of skill. The others had no room on the card beside the piece.
- About half of a piece's threads (90 of the 168) find no glue within 1.5 mm and stand on a drop of 0.8 to 1.5 mm beside it.

How long a thread holds, drawn until it snaps from a neck of 1.6 mm (`app/src/glue/strings/melt.ts` has the numbers and where they are from)

| pulled at | cooling as it goes | never cooling |
|---|---|---|
| 100 mm/s | 13.1 s, 1.33 m | 0.46 s, 5 cm |
| 500 mm/s | 3.6 s, 1.81 m | 0.40 s, 21 cm |
| 2000 mm/s | 0.44 s, 0.89 m | 0.36 s, 74 cm |

So it is the cooling that makes angel hair. A card's threads are 40 mm at most and never come near snapping: the hand ends them.
