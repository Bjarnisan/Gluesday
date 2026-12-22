# Making the program easier to understand

22 Dec 2026, branch `team/gui-clarity`. The question from the owner: "research how to make the GUI more understandable".
The look of the program (paper, tape, cut-out letters) is not touched. This is about words, order, what is in sight and what
the program says back.

Not in this document: the minimum version with almost no choices (another spec), and anything
[SIMPLE_INTERFACE.md](SIMPLE_INTERFACE.md) already decided (section order, what Simple shows, tabs always visible, no tour).

## How it was looked at

Ten tasks, done with mouse and keyboard only in a real browser window, at 1440 x 900 and 1280 x 720: a card from my own photo; a
name with one letter in another colour; a messier cut; tape something down; put a piece behind another; move a glued piece;
undo; glitter; change the light; save, export and print. Then the same ten after the changes.

What this can and cannot tell:

- **One tester, and not a person off the street.** I had not used the program before the first round, but I had for the second.
  So steps are counted by one script on both builds, and "wrong turn" in the second round is worth less than in the first.
- "How many people it stops" is my judgement from the tasks and from the owner asking twice for a feature that was there. It is
  not a measurement. Watching two or three real people for ten minutes each would be worth more than all of this.

## The ten findings, most people stopped first

| # | What stops people | Who, how often | State | Cost |
| --- | --- | --- | --- | --- |
| 1 | Starting from your own photo was hidden | everyone with a photo, on the first card | built (by `team/ui-fixes`), the two photo buttons are explained here | small |
| 2 | The program could not print | everyone who wants a card on paper, every card | built | small |
| 3 | The settings you want are below the edge of the window, and nothing says so | everyone, on most pieces | built | small |
| 4 | The "Empty card!" note covers the card and eats the first click | everyone who starts with a tool, once per card | built | tiny |
| 5 | Tape and glue smears do not hold anything, but the program said they did | everyone who tapes something | words, a button; the real question is open | small / medium |
| 6 | Dry fit, Stuck down, For keeps: three names nobody can guess, and a question whose "No" means yes | everyone who tries them | the question is fixed; the names are open | small / medium |
| 7 | "?" seemed to do nothing | everyone who is stuck and asks for help | built | tiny |
| 8 | The bottom line kept talking about something else | everyone, all the time, mildly | built | small |
| 9 | The light is on a tab called Render | most people who want warmer light | open, one word | tiny |
| 10 | Cutting out a photo begins with an AI message and a button that fails on most photos | everyone without the AI helper | words only | words tiny, rest medium |

### 1. Starting from your own photo

The owner asked for this twice while it was there, behind "3 more settings". `team/ui-fixes` put it on the empty card, in the
File menu and in the New card window. What was left: two photo buttons side by side with no hint which is which. The empty card
now says it in one sentence each, and the row of key letters (T, S, L, P, G) is gone from the text; the letters are on the tools.

![Empty card, before and after](gui-clarity/08-empty.jpg)

### 2. Printing

There was no Print anywhere. Ctrl+P printed the program window, buttons and all. Export said "use this for printing", which
leaves a newcomer with a file and no next step.

Now **File > Print…** (Ctrl+P) prints only the card, at its real size, on A4, Letter or smaller paper; it is made smaller only
when it does not fit. Checked by making the pages as PDF: a 127 x 177.8 mm card comes out at that size on A4 and A5. A card that is
wider than high asks for turned paper (checked as a rule, not on a page). Not checked: a real printer, and the print window
itself (a headless browser has none).

![File menu, before and after](gui-clarity/02-print.jpg)

### 3. Below the edge

With a photo picked, Skill (how messy the cut is) sits about 1000 px down. Letter colours start under the edge at 1440 x 900. The
panel ends in the middle of a row of papers, and nothing says there is more. "Skill" is also not the word for "messy".

Now a strip of names stays at the top of the panel: Colours, Paper, **Cut: neat or messy**, Position, Glue. One click opens the
group and brings it up. Under the Skill slider it says "Left: messy and wobbly. Right: neat." The order of the groups is not
changed. The strip takes 38 px.

![The piece panel, before and after](gui-clarity/05-jump.jpg)

### 4. The note over the card

Pick the star tool, drag in the middle of the card: nothing. The note lay on top and took the click. It now steps aside while
a drawing tool is in hand. Shapes can also be placed with one click; the hint now says so.

![The note over the card, before and after](gui-clarity/01-note-over-card.jpg)

### 5. Tape that does not hold

A taped photo slides out from under its tape. The tooltip said "It holds whatever it crosses", and that was not true. The first
kind of tape was clear, which hardly shows on white paper, so the first strip also looked as if nothing had happened.

Now the words are true, the first kind is masking tape, and a strip over a loose piece says so and offers **Fix what it
crosses**. That is a patch. In a newcomer's head tape holds; see choice 2 below.

![Tape, before and after](gui-clarity/04-tape.jpg)

### 6. The three modes

Two different things were mixed: what **holds** a piece (loose, glued, taped) and what happens when you **move** it (the mode).
`team/ui-fixes` separated the words. What is left:

- The names answer a question that is never asked. "Dry fit" is a word for joiners. "Stuck down" sounds like something you do to
  a piece, but it does not stick anything down once pieces are placed. "For keeps" says nothing about moving.
- You can be in Dry fit with glued pieces, so "Dry fit: 1 of 2 held" and "Glued" stand next to each other.
- They sit in the smallest text of the window, twice (a label and a switch).

And the question when you leave Dry fit was upside down: title "Switch to Stuck down?", and the button **"No, start from here"**
did switch. It is now "Glue the loose pieces down?" with "Keep dry fitting", "Glue them down" and, when there were moves, "Glue
down, with marks from 3 earlier moves". The checkbox that did the same as the third button is gone. In For keeps a refused move
now also says so next to the card, with a button that switches; it used to be one line at the bottom left.

![The question, before and after](gui-clarity/03-mode-dialog.jpg)
![A refused move, before and after](gui-clarity/06-refused.jpg)

### 7. The question mark

"?" wrote a line of help at the bottom of the window. The good how-to page was in Help under "How to & about" and did not
mention moving, sticking down, light or printing. "?" now opens it, the menu item is "How to make a card…", and it covers all
four.

![The question mark, before and after](gui-clarity/07-help.jpg)

### 8. The bottom line

It kept "Type your text in the panel on the right" through moving, cutting and taping. The longest tip was over 300 letters and cut
off after a third. Now every step that has no message of its own is named with the way back ("Move. Ctrl+Z takes it back."),
picking a piece says what you can do with it, and Fix in place, Make loose and the modes say what is different now.

### 9. Render

Someone who wants warmer light looks for the word light, and no tab has it: the word is only in the tooltip. The presets behind the tab are good. There is also a "Render"
switch under the card that means something else. Renaming a tab is for the owner: choice 3.

### 10. The cutting mat

Without the AI helper the first thing you read is what does not work. The big red button "Auto subject (plain bg)" fails on any
normal photo, and its message sent people to the magic wand, which Simple hides. Now: "Find the subject (plain background)", and
both messages name the two tools that are in sight, Lasso and Brush. Not done: a mat that starts with "draw around it" when
there is no AI. That is a new layout.

### Smaller things

| What | State |
| --- | --- |
| "The local backend isn't running… Open ▸ Open file…": no such menu | fixed: plain words and the real path |
| Right-click menu had no way to stick a piece down | fixed for single pieces: Fix in place / Make loose. Not for a group or a piece in one: that menu is already as tall as a 700 px window, and the panel has the button |
| "Edit cut-out (AI)…" also works without AI | fixed: "Change the cut-out…" |
| Glitter steps looked like three choices | fixed: 1. Glue, 2. Pour, 3. Blow |
| The "Loose" line was brown on brown | fixed: a light ground |
| 0.15 in every layer row, with no unit | open: it is height in mm; showing it was decided earlier |
| Clicking between two letters picks the piece behind | open: needs work in the hit test |
| Layers list: ↓ is grey with no reason on the lowest piece | open, tiny |
| After a new cut the old scrap on the desk looks like a second piece | open; the desk scraps are being changed now |

## Word list

| Today | What a newcomer thinks | Better | State |
| --- | --- | --- | --- |
| Dry fit / Stuck down / For keeps | A kind of glue? A setting for this piece? | Moving a stuck piece: Leaves no mark / Leaves a mark / Not allowed | choice 1 |
| No, start from here | No, do not switch | Glue them down | done |
| Yes, as if glued all along (3 moves) | ? | Glue down, with marks from 3 earlier moves | done |
| Render (tab) | For experts, making a video | Light | choice 3 |
| Render (switch under the card) | The same as the tab | Finished look | open |
| Skill | My own level, or a difficulty | Keep it, with "Left: messy and wobbly. Right: neat." | done |
| Refs | ? | Real paper (does not fit the tab today) | open |
| Assets | Money? Files? | Pictures | open |
| Auto subject (plain bg) | ? | Find the subject (plain background) | done |
| Edit cut-out (AI)… | Needs AI, not for me | Change the cut-out… | done |
| Cut (right-click) | Cut with scissors | Keep: every program has it. The tooltip says "Not the scissors" | done |
| New wobble | Makes it shake? | Cut it again | open; tests and docs use the name |
| Follow default / Custom | Default of what? | Same as the card / Its own | open |
| Fix in place | Repair it? | Stick down | open, goes with choice 1 |
| How to & about | About the makers | How to make a card… | done |
| local backend | ? | the part of Gluesday that keeps saved cards | done |
| 1 · 1 sel. | ? | 1 piece, 1 picked | open |

## The ten tasks, before and after

Steps by the shortest way, counted by the same script: a click, a drag, a wheel notch of 200 px, a run of typing. "Before" is
the build of 22 Dec without `team/ui-fixes`. 1440 x 900 / 1280 x 720.

| Task | Steps before | Steps after | Wrong turns before | What changed |
| --- | --- | --- | --- | --- |
| 1. Card from my own photo | 5 / 5 | 2 / 2 | 1 (the button that fails on a normal photo) | `team/ui-fixes`, not this branch |
| 2. Name, one letter another colour | 5 / 6 | 5 / 5 | 0 | the strip saves scrolling, costs a click |
| 3. A messier cut | 6 / 7 | 4 / 5 | 0, but a long blind scroll | the strip |
| 4. Tape a piece so it is held | not possible with tape (2, still loose) | 3 / 3 | 1, gave up | the button. In Dry fit it still slides |
| 5. Behind another piece | 2 / 2 | 2 / 2 | 1 (wrong piece picked) | nothing |
| 6. Move a stuck piece | 3 / 3 | 3 / 3 | 1 (refusal not seen) | the refusal is seen |
| 7. Undo | 1 / 1 | 1 / 1 | 0 | nothing |
| 8. Glitter | 6 / 6 | 6 / 6 | 0 | numbers on the steps |
| 9. Change the light | 2 / 2 | 2 / 2 | 0, but nothing says "light" | nothing: the word is still there |
| 10. Export | 2 / 2 | 2 / 2 | 0 | nothing |
| 10. Print | not possible | 2 / 2 (or Ctrl+P) | 1, dead end | new |

Plainly: two things that could not be done now can, one took fewer steps, one is about the same, and six took the same number of
steps. One more wrong turn before was outside the list: the first star, lost under the note (finding 4). In the second round I made no
wrong turns, but I knew the program by then, so that says little. Tasks 5 and 9 have the same trap as before.

## Choices for the owner

Pictures made from the running program; none of this is built.

**1. The three modes.** A: keep them, but write the question out: "Moving a stuck piece: leaves no mark / leaves a mark / not
allowed". B: no modes; each piece is Loose, Stuck or Locked in its own panel. C: leave it. *Recommended: A.* It is mostly words
and can be done now. B is the clearest in the end, but it takes away "try everything without marks" for a whole card.

![The modes](gui-clarity/09-modes-choice.jpg)

**2. Should tape hold?** A: yes, a strip over a loose piece holds it, and lifting the tape lets go. B: as built now, a button. C:
tape is only for looks. *Recommended: A.* It is what tape does. It needs a rule for what one strip holds (medium).

**3. Render or Light?** A: call the tab Light. B: leave it. *Recommended: A.* The camera and the table are in there too, but
light is what people come for. "Light & camera" does not fit the tab.

![The tab](gui-clarity/10-light-choice.jpg)

**4. Words under the tools?** A: a word under every tool in place of the key letter. B: leave the pictures alone.
*Recommended: A.* The hand, the star and the scissors can each mean several things. It needs about 220 px more height, so in a
low window the words would have to go.

![The tools](gui-clarity/11-tools-choice.jpg)

## What the research says

Only pages that were opened and read.

- Hidden things need a clearly named way in, or they do not exist for most people: Nielsen Norman Group, [Progressive
  Disclosure](https://www.nngroup.com/articles/progressive-disclosure/). (Findings 1, 3.)
- Few pictures are understood by everyone; put the word next to it, always in sight: [Icon
  Usability](https://www.nngroup.com/articles/icon-usability/). (Choice 4.)
- An empty screen should say what goes there and offer the first step: [Empty
  States](https://www.nngroup.com/articles/empty-state-interface-design/). (Findings 1, 4.)
- Seeing a name is easier than remembering where it was: [Recognition and
  Recall](https://www.nngroup.com/articles/recognition-and-recall/). (Finding 3.)
- Modes cause mistakes unless the state is shown clearly and the names are clear: [Modes](https://www.nngroup.com/articles/modes/).
  (Finding 6.)
- What you drag should answer at once and in place: [Direct
  Manipulation](https://www.nngroup.com/articles/direct-manipulation/). (Findings 5, 6.)
- Help at the moment it is needed beats a tour at the start: [Onboarding
  Tutorials](https://www.nngroup.com/articles/onboarding-tutorials/). (Finding 7; no tour was built.)
- Buttons must answer the question in the title, with words that say what happens: Microsoft,
  [Confirmations](https://learn.microsoft.com/en-us/windows/win32/uxguide/mess-confirm). (Finding 6.)
- Short, common words, present tense, say who does what: [digital.gov plain
  language](https://digital.gov/guides/plain-language/writing). (The word list.)

## Where it is in the code

| What | Where |
| --- | --- |
| Print | `ui/menus/printCard.ts` |
| The bottom line keeps up | `ui/menus/statusFeedback.ts` |
| The strip of names | `ui/panels/JumpStrip.tsx` |
| What a strip of tape crosses | `ui/panels/crossing.ts`, the button in `ui/panels/HoldNote.tsx` |
| Fix in place and Make loose with their message | `ui/panels/holdActions.ts` |
| The question and the refused move | `ui/menus/ModeSwitch.tsx` |
| Tests | `ui/menus/__tests__/guiClarity.test.tsx` |
