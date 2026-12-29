# Is the code easy to work with, and how to help an AI find its way in it

29 Dec 2026, on the next version (`team/round-42`). The owner: "With all these code changes and fixes I think it's good to take another look at code architecture to make sure that it's easy to work with. Can you also look up solutions for making it easier for AI to work on code bases? Helping find the code etc". It follows `REFACTOR.md` of 22 Dec (branch `research/refactor`).
Nothing is built yet. Counted with a small script over the source; what is marked *(guess)* was not measured.

## The short answer

1. The code itself is in fair shape. It does not need to be built anew or moved about.
2. Finding things is the weak side. There is no short guide, the two main documents are far too long, and the biggest files are the ones changed most.
3. The first study said the same. A search for what its jobs 1, 2, 4, 5 and 6 would have left in the code finds nothing, so they were not done as proposed.

## What was counted

| | 22 Dec | 29 Dec |
|---|---|---|
| Lines of source, tests too | 299,000 | 390,600 (284,400 without tests) |
| Source files, tests too | 1,484 | 2,092 |
| `render/Renderer.ts` | 3,138 lines | 3,994 lines, 213 KB |
| Small circles between files | 9 | 13; one of ten files in `craftbox`, one of five in 3D paper |
| Files over 1,000 lines | not counted | 29 of 1,346 |
| `REQUIREMENTS.md` | 1.4 MB | 1.66 MB |
| Guide for an AI (`AGENTS.md`, `CLAUDE.md`) | none | none |

- **Good:** 1,325 of 1,346 files begin with a comment that can be searched for. Folders are named after what they do. `types.ts` is a clear index of a card.
- **Most changed in five days:** `types.ts` 44 commits, `Renderer.ts` 40, `zip.ts` 39, `Engine.ts` 34, `fromScene3d.ts` 34, `Viewport.tsx` 30, `scene3d/build.ts`, `RayRenderer.ts` and `gluePass.ts` 28 each. Six of these nine are over 1,000 lines and are not mere lists of types. Now, too, jobs have to wait for each other over `Renderer.ts`, `gluePass.ts` and `Engine.ts`.
- An AI reads about 25,000 tokens at a time. `Renderer.ts` takes about three readings, `REQUIREMENTS.md` twenty or more *(guess, from the size)*.
- 1,663 lines are longer than 200 characters, in 504 files. A search that hits one brings much text along.

## What others found

| Finding | Where | How sure |
|---|---|---|
| Guide files did not make agents solve clearly more, and each job cost about 20 % more. Overviews of the code did not help to find files sooner. Named commands were followed. Guides written by an AI did worse than those written by people. Where no other documents existed, a guide helped a little. | [Evaluating AGENTS.md](https://arxiv.org/html/2602.11988v3) | a controlled study; part of it read in summary |
| With a guide the median job took 29 % less time and 17 % fewer written tokens, with about as many jobs done. | [Impact of AGENTS.md](https://arxiv.org/abs/2601.20404) | 124 changes in 10 projects; only its summary read |
| A guide that is out of date is followed against the code in 90 % of the choices, even when the conflict is noticed. One sentence, that the code comes before the guide, turned that round to 91 % for the code. | [Stale instruction files](https://arxiv.org/abs/2610.30571) | 320 runs in 40 projects; only its summary read |
| What an AI spends goes to reading, not writing, and it follows the size of the files. | [CodeHealth and token cost](https://arxiv.org/abs/2610.21914) | 465 changes, a link and not a proof; from a search summary |
| Splitting one large file made small fixes no faster. | [one team's own test](https://blendapp.ai/engineering/split-large-files-ai-coding-agents) | one case; from a search summary |
| Keep the guide short, one line per folder, the test command per part; no index of the code is needed, since search on demand does not go stale; a language server finds a name exactly where a text search finds the same letters. | [Claude Code in large code bases](https://claude.com/resources/articles/how-claude-code-works-in-large-codebases-best-practices-and-where-to-start) | the maker's advice, no numbers |
| Under 200 lines a guide. Rules can be tied to folders and are read only when a file there is opened. | [Claude Code, memory](https://code.claude.com/docs/en/memory) | the maker's manual |

The studies disagree about guides. So ours is short, holds only what the code does not tell, and is measured before it is kept.

## The plan, best first

1. **A short guide.** `AGENTS.md`, at most 120 lines, with `CLAUDE.md` as one line that points to it. In it: the commands, one line per folder, what to touch for a new paper, tool or saved field, the traps that have cost time, and that the code comes before the guide. A test fails when it names a path that is gone. **Measured:** the same ten "where is ..." questions with and without it; it stays only if finding takes clearly less.
2. **The two long documents in parts.** Requirements one file per area, with a small command that shows one row by its number; `ARCHITECTURE.md` in about ten parts. Numbers do not change. No risk for the program.
3. **Near tests by one command.** Give it the changed files, it runs the tests that belong to them. The full test stays before every version.
4. **The big, busy files in parts:** `Renderer.ts` first, then `scene3d/build.ts`, `Engine.ts`, `gluePass.ts`. Code is moved, not rewritten, one part per commit, and pictures must be equal, pixel for pixel. It has the highest risk and the least certain gain, but it also lets more jobs run at once. Only when no running job has the file open.
5. **Fewer places to forget.** One list of what a page of a card owns (now written out by hand in several places), and a type that keeps the two skill scales apart. The circles in `craftbox` and 3D paper are undone on the way.
6. **Try a language server**, on the same ten questions. It may need a program to be installed: the owner is asked first.

## Results

**Step 1, the guide (29 Dec).** Twelve questions made from real changes of eight days by an AI that did not know the guide; the guide was finished
before anybody had seen them. Six fresh AIs of the same kind, at the same time, search and reading only. None opened the answers.

| Three runs each, then the average | With the guide | Without | Less |
|---|---|---|---|
| Tokens taken in by searching and reading | 124,000, 142,000, 119,000: 128,000 | 152,000, 146,000, 158,000: 152,000 | 16 % |
| Tokens written | 11,000, 13,000, 13,700: 12,600 | 15,200, 14,400, 13,600: 14,400 | 13 % |
| Tokens handled in all turns together | 1.84, 2.46, 2.39: 2.23 million | 2.80, 2.80, 3.23: 2.94 million | 24 % |
| Seconds of work | 91, 109, 109: 103 | 124, 118, 119: 120 | 14 % |
| Every file right, of 12 | 12, 12, 12 | 12, 12, 12 | the same |

The owner, on these tests: "How quickly and many tokens they use is also important. Not just answering correctly". So right answers are the condition,
and tokens and time decide. The numbers are from the logs of the runs; every run also began with the same 45,750 tokens, left out above, and waited 195 s
before it could begin, left out too. In all rows but the written tokens the two groups do not overlap, but three each is few. The guide stays. **What this corrects:** "finding things is the weak side" above was a belief, not a measurement. Without any guide everything was found, in about ten
seconds a question; the comment at the head of each file and the names of the folders do the work. So the later steps have less to gain than
thought, and each has to show it. Not tested: whether the guide keeps an AI from breaking a rule, and work that changes code.

## Not worth it

- A search index or database of the code: it goes stale, and search on demand works.
- A README in every folder: the comment at the top of each file does that job.
- A long overview written by an AI: the study found that kind the least useful.
- Moving folders about because they use each other both ways: hundreds of files, every running job in trouble, little gained.
