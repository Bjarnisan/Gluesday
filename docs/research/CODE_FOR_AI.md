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

**Step 2, the two long documents in parts (29 Dec): no gain, taken out again.** 25 smaller files, no line lost, and a command that shows one
requirement. Ten questions about what was agreed and how it works, made by an AI that did not know the split; six fresh AIs, all with the guide.

| Three runs each, then the average | In parts | Long, as before |
|---|---|---|
| Facts right, of 10 | 10, 10, 10 | 10, 10, 10 |
| Place right, of 10 | 10, 9, 9 (section 7 for 7.4) | 10, 10, 10 |
| Tokens taken in by searching and reading | 39,800, 32,700, 49,700: 40,800 | 30,300, 38,900, 33,800: 34,300 |
| Tokens handled in all turns together | 646,000 | 568,000 |
| Seconds | 33, 31, 29: 31 | 33, 34, 25: 30 |

The runs overlap, so it is not shown to be worse, but nothing speaks for it. A search finds a row in a long file as well as in a short one. Only one of
three used the command. Kept: a test that no requirement has the number of another one.

**Step 3, one command for the tests a change needs (29 Dec): kept.** `node scripts/near.mjs` in `app`. Tried on 306 commits of six days that changed
code and tests: from the changed code alone, which of the tests changed with it does each way name?

| Way of choosing | Tests named, of 403 | Commits with none missed, of 306 | Seconds of testing, middle |
|---|---|---|---|
| The changed file's own folder | 336 (83 %) | 248 | 157 |
| Its main folder | 357 (89 %) | 266 | 314 |
| `near.mjs` | 388 (96 %) | 291 | 503 |
| `near.mjs --wide` | 394 (98 %) | 297 | 602 |
| Everything that reaches the file | 389 (97 %) | 292 | 865 |
| All tests | 403 | 306 | 2,641 |

So it takes a fifth of the time of all tests, and misses 15 where a folder misses 46 to 67, but it takes longer than a folder. Seconds are those of the last full
test, one after another; three at a time a change in `glue/contact.ts` (84 files) took 219 s. It prints only what failed: 108 characters there, where the
test program prints 7,400. Weak point of the trial: a test that was changed together with the code is not the same as a test that would have failed.
No AI runs were made for this step. The whole suite still runs before a version.

**Step 5, fewer places to forget (29 Dec): no gain in time or tokens; kept for what it prevents.** `WHOSE` in `model/pages.ts` says for every field of a
card whether each page has its own, and turning, saving, clearing and copying go by it; a new field does not compile until it is answered there. The skill
value the cutting tables take has a type of its own (`Research`), so a ladder value does not fit. Two of the 13 circles are gone, among them the largest (ten
files of `craftbox`). The test: six fresh AIs, all with the guide, three on the code before and three after, made the same change (a new thing done to the
paper of one page), checked by twelve hidden tests.

| Three runs each, then the average | Before | After |
|---|---|---|
| Hidden tests passed, of 12 | 12, 12, 12 | 12, 12, 12 |
| Tokens taken in by searching and reading | 106,600, 68,000, 84,500: 86,400 | 87,200, 97,200, 101,800: 95,400 |
| Tokens written | 12,900, 8,700, 10,600: 10,700 | 9,500, 11,300, 9,100: 10,000 |
| Tokens handled in all turns together | 1.86, 0.71, 1.04: 1.21 million | 0.97, 1.57, 1.10: 1.22 million |
| Seconds | 119, 96, 94: 103 | 136, 129, 87: 117 |
| Files changed (the new one not counted) | 10, 10, 11 | 7, 6, 7 |

The runs overlap in every row but the last. Fewer files had to be changed, but the AIs still searched the whole program to be sure. The job named two older
marks to go by, which made the places easy to find for all. What speaks for keeping it: bringing the lists together showed that the photo of a
pop-up card had been forgotten when creases by hand were added (mended), and it costs nothing. All six named one more list by hand (`ui/pages/pageOps.ts`), which now
goes by the same list. A lesson from the full tests: two guards read the types as text and saw nothing in the first, shorter way of writing them; the fields are
written out again, and that reader now stops when it cannot read something. Left: the circle in 3D paper (a job is at work there); the pairs are harmless.

**Step 6, a tool that finds names exactly (29 Dec): half the time and half the tokens for this kind of question; kept.** Nothing had to be installed: the
TypeScript in `node_modules` has a language server in it. `app/scripts/where.mjs` asks it where a name is made and what uses that very thing. The test: eight
times "which files use X made in F", for names that several files make for themselves, so in the tool's favour. Six fresh AIs with the guide each time.

| Three runs each, then the average | With the tool | Without |
|---|---|---|
| Right, of 8 | 8, 8, 8 | 8, 8, 8 |
| Seconds | 28, 45, 33: 35 | 58, 88, 71: 72 |
| Tokens taken in by searching and reading | 16,700, 20,200, 21,700: 19,600 | 34,700, 24,700, 24,700: 28,000 |
| Tokens written | 1,700, 2,400, 2,100: 2,000 | 6,900, 4,500, 7,200: 6,200 |
| Tokens handled in all turns together | 165,000, 294,000, 232,000: 230,000 | 468,000, 419,000, 424,000: 437,000 |

This is the third round. The first does not count: the task named the wrong folder for the guide, and two of the three never heard of the tool. In the second the
runs with the tool were nearly three times **slower** (222 s against 78), tokens about the same: they called it once per name, and each call starts the server
anew, 13 s each while the full test kept the computer busy. Now each name can say its file (`clamp@color/`), so all names go in one call: 2 s for eight. What a plain search
finds is as right: in three rounds nobody missed a file. The gain is for names made in many places (`clamp` is made in 65), and it is less writing of search scripts.

### Step 4, the biggest file in parts: no gain, undone

`Renderer.ts` in 14 files (4,176 lines, then 1,172 and 13 smaller ones); 110 of 110 kept pictures the same, dot for dot. The rule was set before the test: it stays only if time and tokens are both at least 10 % less over two rounds.

Round 1, eight questions and one change, three AIs each, everything right in both:

| Average of three | In parts | Whole |
|---|---|---|
| Seconds | 105 | 117 |
| Tokens taken in by searching and reading | 128,000 | 119,000 |
| Tokens handled in all turns together | 1.83 million | 1.67 million |

Round 2, three planted faults to find and mend. Three AIs were done (two with the file whole in 136 and 271 s, one with the parts in 198 s), all faults right. The other three (one whole, two in parts) were stopped after 48 minutes: by then the parts had used 6.10 million tokens on average and the whole file 4.81, and nothing left to come could turn that round. So the times of round 2 say nothing.

Why it does not help: these AIs search for a word and read the lines round it. They hardly ever read a file from end to end, so its length costs them little; more files mean more places to look.

## Not worth it

- A search index or database of the code: it goes stale, and search on demand works.
- A README in every folder: the comment at the top of each file does that job.
- A long overview written by an AI: the study found that kind the least useful.
- Moving folders about because they use each other both ways: hundreds of files, every running job in trouble, little gained.
