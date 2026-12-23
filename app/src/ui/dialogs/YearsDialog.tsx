/**
 * View > Your card in fifty years: the user's own card, aged. Only looks: the card itself is never changed, so there is
 * nothing to undo and closing gives it back as it was.
 */
import { useGpuAgain } from '../useGpuAgain';
import { failText, watchGpu } from '../../gpu/loss';
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { engine } from '../../engine/Engine';
import { prepare, storyMaps, type Prepared, type StoryMaps } from '../../timemachine/maps';
import { STORIES, STORY_IDS, captionAt, sliderAt, yearsAt, yearsLabel, type StoryId } from '../../timemachine/model';
import { createView, frameSize, type View } from '../../timemachine/view';
import { download, film, oldPicture } from '../../timemachine/output';
import { safeName } from '../../export/run';
import { Button, ChoiceChips, Dialog, DialogCloseButton, Slider } from '../kit';
import './years.css';

const STEPS = 1000;
/** Where the slider starts: far enough in to show what the view is for. */
const START_YEARS = 20;

export default function YearsDialog() {
  const close = useStore((s) => s.closeDialog);
  const name = useStore((s) => s.project.name);
  const [story, setStory] = useState<StoryId>('fridge');
  const [at, setAt] = useState(() => Math.round(sliderAt(START_YEARS) * STEPS));
  const [ready, setReady] = useState<StoryMaps | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const card = useRef<Promise<Prepared> | null>(null);
  const view = useRef<View | null>(null);
  const made = useRef(new Map<StoryId, StoryMaps>());
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const stop = useRef<AbortController | null>(null);
  const years = yearsAt(at / STEPS);
  const other = engine.getRenderMode() !== 'standard';

  // after a restart of the graphics card: another canvas, another view, the same moment
  const [turn, lost] = useGpuAgain();
  const watch = (el: HTMLCanvasElement) => watchGpu(el, () => {
    el.style.visibility = 'hidden';
    view.current = null;
    setReady(null);
    lost();
  });

  // one card for as long as the view is open
  useEffect(() => {
    const whole = prepare(useStore.getState().project);
    card.current = whole;
    whole.catch(() => undefined);
    // the view's program is built meanwhile (not at once: a canvas whose view was thrown away cannot get another)
    const soon = setTimeout(() => {
      try {
        if (canvas.current) view.current ??= (watch(canvas.current), createView(canvas.current));
      } catch {
        // said when the card is to be shown
      }
    });
    return () => {
      clearTimeout(soon);
      stop.current?.abort();
      view.current?.dispose();
      view.current = null;
      made.current.clear();
      void whole.then((p) => p.dispose(), () => undefined);
    };
  }, []);

  useEffect(() => {
    let live = true;
    setReady(null);
    // one story at a time: they share the renderer
    queue.current = queue.current.then(async () => {
      if (!live) return;
      try {
        const p = await card.current!;
        let maps = made.current.get(story);
        if (!maps) made.current.set(story, (maps = await storyMaps(p, story)));
        const el = canvas.current;
        if (!live || !el) return;
        const size = frameSize(p.W, p.H);
        const k = Math.min(1, 1500 / Math.max(size.w, size.h));
        const [w, h] = [Math.round(size.w * k), Math.round(size.h * k)];
        if (el.width !== w || el.height !== h) (el.width = w), (el.height = h);
        view.current ??= (watch(el), createView(el));
        view.current.show(p, maps);
        await view.current.ready();
        if (!live) return;
        setReady(maps);
        setProblem('');
      } catch (e) {
        console.error('time view failed', e);
        if (live) setProblem(e instanceof Error ? e.message : 'The view could not be made.');
      }
    });
    return () => {
      live = false;
    };
  }, [story, turn]);

  useEffect(() => {
    if (!ready) return;
    const frame = requestAnimationFrame(() => view.current?.draw(years));
    return () => cancelAnimationFrame(frame);
  }, [ready, years]);

  const save = async (what: 'picture' | 'film') => {
    if (!ready) return;
    const base = `${safeName(name)} - ${STORIES[story].name.toLowerCase()}`;
    stop.current = new AbortController();
    try {
      const p = await card.current!;
      if (what === 'picture') {
        setBusy('Saving the picture…');
        const file = `${base}, ${yearsLabel(years)}.png`;
        download(await oldPicture(p, ready, years), file);
        setBusy(`Saved ${file} in your downloads.`);
      } else {
        setBusy('Making the film…');
        const made_ = await film(p, ready, (part) => setBusy(`Making the film… ${Math.round(part * 100)} %`), stop.current.signal);
        const file = `${base}, fifty years.${made_.ext}`;
        download(new Blob([made_.bytes as Uint8Array<ArrayBuffer>], { type: made_.mime }), file);
        setBusy(`Saved ${file} in your downloads.`);
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') {
        console.error('time view save failed', e);
        setBusy(failText('That did not work: ', e));
      }
    }
  };

  return (
    <Dialog
      title="Your card in fifty years"
      icon="eye"
      onClose={close}
      width={1040}
      footer={<DialogCloseButton variant="primary">Back to my card</DialogCloseButton>}
    >
      <div className="years">
        <div className="years-picture">
          <canvas key={turn} ref={canvas} data-years-canvas aria-label={`Your card, ${yearsLabel(years)}, ${STORIES[story].name.toLowerCase()}`} />
          {!ready && <p className="years-wait" role="status">{problem || 'Getting your card ready…'}</p>}
        </div>
        <div className="years-side">
          <p className="years-now" aria-live="polite">
            <b>{yearsLabel(years)}</b>
            <span>{ready ? captionAt(ready.story, ready.captions, years) : ' '}</span>
          </p>
          <Slider fx="age" label="Time gone by" value={at} min={0} max={STEPS} step={1} onChange={setAt} format={(v) => yearsLabel(yearsAt(v / STEPS))} valueText={(v) => yearsLabel(yearsAt(v / STEPS))} ends={['just made', 'fifty years later']} />
          <div className="years-story">
            <span className="years-head">Where it has been</span>
            <ChoiceChips<StoryId> value={story} options={STORY_IDS.map((id) => ({ value: id, label: STORIES[id].name }))} onChange={setStory} columns={1} ariaLabel="Where the card has been" />
            <p className="years-note">{STORIES[story].words}</p>
          </div>
          <div className="years-save">
            <Button icon="image" onClick={() => void save('picture')} disabled={!ready}>
              Save this picture
            </Button>
            <Button icon="export" onClick={() => void save('film')} disabled={!ready}>
              Save a film of the years
            </Button>
          </div>
          <p className="years-note" role="status">{busy}</p>
          <p className="years-note">
            This is only a look: your card stays as you made it. The old look is a picture, it cannot be turned into a card with pieces you can move.
            {other ? ' It is drawn the Standard way, also while you work in 3D paper or Ray traced.' : ''}
          </p>
        </div>
      </div>
    </Dialog>
  );
}
