/**
 * "An advent calendar" among the ways to send: one press makes it. Choosing what is behind the doors is extra (AdventDialog).
 * The code that draws it is loaded when first used.
 */
import { failText } from '../../gpu/loss';
import { useState } from 'react';
import { useStore } from '../../state/store';
import { adventOf, daysUntil, defaultAdvent, isChristmas, isoDay, openOn, parseDay, targetDay, todayDay, type AdventSettings } from '../../model/advent';
import { Button, Spinner, StickyNote } from '../../ui/kit';
import './advent.css';

export const ADVENT_ABOUT = 'One web page file. They open it on a phone or a computer and open one door a day. It asks nothing of the internet. Your card, and any photos and words you put behind the doors, are inside the file: a curious person can find a way to see all of it early.';

export function editAdvent(recipe: (s: AdventSettings) => void, label: string, coalesce?: string): void {
  useStore.getState().updateProject(
    (d) => {
      d.advent ??= defaultAdvent(d.id);
      recipe(d.advent);
    },
    { label, coalesce },
  );
}

/** Too many doors at once: said plainly, with the two ways out. */
export function ManyDoors() {
  const project = useStore((s) => s.project);
  const s = adventOf(project);
  const today = todayDay();
  const target = targetDay(s, today);
  const open = openOn(target, s.doors, today);
  if (open < 2 || daysUntil(target, today) < 0) return null;
  const christmas = isChristmas(target);
  const left = daysUntil(target, today) + 1;
  const fewer = Math.max(1, Math.min(24, left));
  return (
    <StickyNote seed="advent-many" color="#fde9a9">
      <p className="advent-note">
        {open === s.doors ? `All ${s.doors} doors` : `${open} of the ${s.doors} doors`} could be opened today, because {christmas ? 'Christmas Eve' : 'the day'} is {left === 1 ? 'today' : `only ${left - 1} day${left === 2 ? '' : 's'} away`}.
      </p>
      <div className="advent-row">
        <Button onClick={() => editAdvent((a) => void (a.date = isoDay([target[0] + 1, target[1], target[2]])), 'Count down to next year')}>{christmas ? 'Next Christmas' : 'The same day next year'}</Button>
        {fewer < s.doors && (
          <Button
            onClick={() =>
              editAdvent((a) => {
                a.doors = fewer;
                if (!parseDay(a.date)) a.date = isoDay(target);
              }, 'Fewer doors')
            }
          >
            {fewer === 1 ? '1 door, for today' : `${fewer} doors, the first today`}
          </Button>
        )}
      </div>
    </StickyNote>
  );
}

export function useMakeAdvent() {
  const project = useStore((s) => s.project);
  const [stage, setStage] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const save = async () => {
    setDone(null);
    setStage('Ruling the doors…');
    try {
      const [{ makeAdvent }, { download }] = await Promise.all([import('../make'), import('../../export/run')]);
      const made = await makeAdvent(project, { onStage: setStage });
      const url = URL.createObjectURL(made.blob);
      download(url, made.file);
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setDone(`Saved ${made.file} (${(made.blob.size / 1e6).toFixed(1)} MB) to your downloads.`);
    } catch (e) {
      setDone(failText('Export failed: ', e));
    } finally {
      setStage(null);
    }
  };
  return { save, stage, done };
}

export function SendAdvent() {
  const { save, stage, done } = useMakeAdvent();
  return (
    <div className="advent-send">
      <Button variant="primary" size="lg" icon="download" onClick={() => void save()} disabled={!!stage}>
        Make the advent calendar
      </Button>
      <Button onClick={() => useStore.getState().openDialog('advent')} disabled={!!stage}>
        Choose what is behind the doors…
      </Button>
      <ManyDoors />
      {stage && <Spinner label={stage} />}
      {done && (
        <StickyNote seed="advent-done" color="#d9f2c4">
          {done}
        </StickyNote>
      )}
    </div>
  );
}
