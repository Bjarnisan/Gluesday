/**
 * Fire meets the store: the grid of the card on screen, and writing a result as one undo step.
 *
 * What the fire did is worked out by a worker (burn/work.ts), which takes a few tenths of a second; the page goes on meanwhile. For everybody else
 * the edit is made already (state/unfinished.ts): an undo, another edit, a save or another card has it worked out here at once and written first,
 * and burns that follow each other are written in their order. So a card is the same as if the page had waited.
 */
import { engine, layerMatrix } from '../engine/Engine';
import { useStore } from '../state/store';
import { groupIndex } from '../model/groups';
import { effectiveDefault } from '../state/pieceDefaults';
import { changesAnything, gridSteps, marksAsk, writeBurn, type BurnResult, type CardGrid, type Shapes } from './grid';
import type { ID, Project } from '../model/types';
import { keepDecoded } from '../model/burn';
import { anyUnfinished, unfinished, whenFinished } from '../state/unfinished';
import { runInSteps, SOON } from '../util/stepRunner';
import { finish } from '../util/steps';
import { askFire } from './ask';
import { burntOver, keepUnderChar } from './layered';
import { marksSteps, type MarksAsk, type MarksMade } from './result';
import type { SimState } from './sim';
import { burntAway } from '../desk/session';
import { stoppedBy } from '../mech/stopped';

export const shapes: Shapes = {
  built: (l) => engine.builder.latest(l.id),
  matrix: (l, b) => layerMatrix(l, b),
};

export const skillNow = (): number => effectiveDefault(useStore.getState().project, 'skill');

/** Every piece that is seen, built as the card is now. (Only the pieces: whenIdle would also wait for a ray traced picture to come good.) */
async function piecesReady(): Promise<void> {
  const project = useStore.getState().project, gi = groupIndex(project);
  await Promise.all(project.layers.filter((l) => gi.visible(l)).map((l) => engine.builder.ensure(project, l)));
}
/** The pieces as they are now, whatever is built meanwhile. */
function shapesNow(project: Project): Shapes {
  const built = new Map(project.layers.map((l) => [l.id, shapes.built(l)]));
  return { built: (l) => built.get(l.id), matrix: shapes.matrix };
}

export async function cardGrid(): Promise<CardGrid> {
  await whenFinished();
  await piecesReady();
  const { project } = useStore.getState();
  return (await runInSteps(gridSteps(project, shapesNow(project)), { urgency: SOON }).done)!;
}

/** What of `r` is not on the card already (a match can be pressed again on the same grid). */
function news(r: BurnResult, p: Project): BurnResult {
  const card = r.card && r.card.data !== p.burn?.data ? r.card : undefined;
  const by = new Map(p.layers.map((l) => [l.id, l]));
  const layers = r.layers.filter((c) => {
    const l = by.get(c.id);
    if (!l) return false;
    if (c.remove) return true;
    if (c.burn) return c.burn.data !== l.burn?.data;
    if (c.tape) return l.kind === 'tape' && (l.lengthMm !== c.tape.lengthMm || l.widthMm !== c.tape.widthMm || l.color !== c.tape.color);
    return l.kind === 'glue' && JSON.stringify(l.strokes) !== JSON.stringify(c.strokes);
  });
  return { card, back: card ? r.back : undefined, layers };
}

/** null = the fire left no mark. `stopped` says which moving parts the fire has stopped ('' = none); the status line says it too. */
export type Burnt = { stopped: string } | null;

/** Writes a result: one undo step, as it would have been when the fire went out, with `picked` picked. */
function write(result: BurnResult, label: string, picked: ID[]): Burnt {
  const before = useStore.getState().project;
  const r = news(result, before);
  if (!changesAnything(r)) return null;
  const st = useStore.getState();
  const removed = new Set(r.layers.filter((c) => c.remove).map((c) => c.id));
  if (st.selection.some((id) => removed.has(id))) st.select(st.selection === picked ? [] : st.selection.filter((id) => !removed.has(id)));
  let stopped = '';
  burntAway(() =>
    st.updateProject(
      (d) => {
        writeBurn(d, r);
        if (!before.layers.some((l) => l.moves)) return;
        const s = stoppedBy(before, d);
        stopped = s.words && `${s.words} Undo brings it back.`;
        // (a door or cover that was off for the moment comes back: with the part stopped, nothing could put it back)
        for (const l of d.layers)
          if (l.moves?.off && s.ids.includes(l.moves.id)) {
            delete l.moves.off;
            l.visible = true; // own flag: what working the mechanism hid
          }
      },
      { label, asOf: { selection: picked.some((id) => removed.has(id)) ? [] : picked } },
    ),
  );
  if (stopped) useStore.getState().setUi({ status: stopped });
  return { stopped };
}

/** The card's marks under what burnt with it came along: the next picture finds them, if they are of what the card has now. */
function keepUnder({ result, under }: MarksMade): void {
  const p = useStore.getState().project, over = burntOver(p);
  if (!under || !p.burn || p.burn !== result.card || over.map((l) => l.id).join() !== under.ids.join()) return;
  keepUnderChar(p.burn, over.map((l) => ({ map: l.burn!, matrix: shapes.matrix(l, undefined) })), under.map);
}

/** What was asked before is written before. */
let last: Promise<unknown> = Promise.resolve();

/**
 * Works out what a fire did, beside the page, and writes it. `ask`: what it is worked out from; `here`: the same on the page, at once, when somebody
 * cannot wait. `then` is told right after it is written.
 */
function burnt(ask: () => Promise<MarksAsk> | MarksAsk, here: () => MarksMade, label: string, then: (b: Burnt) => void): Promise<Burnt> {
  const picked = useStore.getState().selection, stop = new AbortController(), before = last;
  let tell!: (b: Burnt) => void, fail!: (e: unknown) => void, over = false;
  const done = new Promise<Burnt>((ok, no) => ((tell = ok), (fail = no)));
  const end = (result: () => MarksMade): void => {
    if (over) return;
    over = true;
    written();
    try {
      const made = result(), b = write(made.result, label, picked);
      if (b) keepUnder(made);
      then(b);
      tell(b);
    } catch (e) {
      fail(e);
    }
  };
  const written = unfinished(() => {
    stop.abort();
    end(here);
  }, done);
  void (async () => {
    try {
      const made = await askFire<'marks'>({ what: 'marks', marks: await ask() }, { signal: stop.signal, priority: 2 });
      await before.catch(() => {});
      if (over) return;
      for (const { map, grid } of made.grids) keepDecoded(map, grid);
      end(() => made);
    } catch (e) {
      // (given up because it was done here already)
      if (!over) console.error('the fire could not be worked out beside the page', e), await before.catch(() => {}), end(here);
    }
  })();
  last = done;
  // (whoever wants to know asks `done`; the next burn only waits for it)
  done.catch(() => {});
  return done;
}

/**
 * The match is out: the card keeps what it did (one undo step). What hangs on nothing falls at once, so the fire can go on in the same grid. `was`: the
 * fire's marks as they are then (Sim.snapshot).
 */
export function commit(g: CardGrid, label: string, then: (b: Burnt, was: SimState) => void = () => {}): SimState {
  g.sim.crumble();
  const was = g.sim.snapshot(), { mat, had } = g.sim, ask = marksAsk(g, shapesNow(g.project), { ...was, mat, had });
  void burnt(() => ask, () => finish(marksSteps(ask)), label, (b) => then(b, was)).catch((e) => console.error('the burn could not be kept', e));
  return was;
}

export async function burnTheEdges(): Promise<void> {
  // (a burn before this one, and the pieces as they are after it)
  do {
    await whenFinished();
    await piecesReady();
  } while (anyUnfinished());
  const { project } = useStore.getState(), now = shapesNow(project), skill = skillNow(), seed = project.layers.length + Math.round(project.createdAt % 997);
  const edges = { skill, seed };
  const grid = runInSteps(gridSteps(project, now, true), { urgency: SOON });
  const done = await burnt(
    async () => ({ ...marksAsk((await grid.done)!, now), edges }),
    () => finish(marksSteps({ ...marksAsk(grid.now()!, now), edges })),
    'Burn the edges',
    () => {},
  );
  useStore.getState().setUi({ status: done ? done.stopped || 'The edges are singed. Ctrl+Z puts them back.' : 'The edges are burnt already.' });
}
