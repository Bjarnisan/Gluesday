/**
 * What is behind the doors: the day it counts down to, the card with its doors on it (drag one elsewhere), all the doors as a
 * small sheet, and for the chosen door a photo, a few words, a piece of the card, or a surprise of the program's.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { getAssetUrl, putAsset } from '../../assets/assetStore';
import { defaultOptions, planExport } from '../../export/choices';
import { previewBlob } from '../../export/run';
import { DOOR_CHOICES, WORDS_MAX, adventOf, doorDay, isChristmas, isoDay, parseDay, targetDay, todayDay, type Behind } from '../../model/advent';
import { preparePhoto } from '../../project/photos';
import { useStore } from '../../state/store';
import { Button, ChoiceChips, Dialog, DialogCloseButton, Select, Spinner, StickyNote, TextArea } from '../../ui/kit';
import { AUTO_WORDS, autoFill, type AutoKind } from '../content';
import { movedBox, overlap, type Box, type DoorPlan } from '../layout';
import { canGoBehind, picturesOf } from '../pieces';
import { keepClear, planDoors } from '../plan';
import { ADVENT_ABOUT, ManyDoors, editAdvent, useMakeAdvent } from './SendAdvent';
import './advent.css';

const SHORT: Record<AutoKind, string> = { flake: 'snowflake', ornament: 'bauble', sticker: 'sticker', piece: 'a piece', photo: 'little print', joke: 'joke', candle: 'candle' };
type Kind = 'auto' | 'photo' | 'words' | 'piece';

export default function AdventDialog() {
  const close = useStore((s) => s.closeDialog);
  const project = useStore((s) => s.project);
  const settings = adventOf(project);
  const today = todayDay();
  const target = targetDay(settings, today);
  const [day, setDay] = useState(1);
  const chosen = Math.min(day, settings.doors);
  const [preview, setPreview] = useState<string | null>(null);
  const [clear, setClear] = useState<Box[] | null>(null);
  const [drag, setDrag] = useState<{ day: number; dx: number; dy: number; from: [number, number] } | null>(null);
  /** The kind picked but not yet filled in (no photo chosen, no words written). */
  const [wanted, setWanted] = useState<{ day: number; kind: Kind } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const { save, stage, done } = useMakeAdvent();

  const k = project.canvas.dpi / 25.4;
  const [W, H] = [project.canvas.widthPx / k, project.canvas.heightPx / k];

  useEffect(() => {
    let alive = true;
    let url = '';
    const card = { ...project, candle: undefined };
    void (async () => {
      const boxes = await keepClear(card);
      if (alive) setClear(boxes);
      const blob = await previewBlob(planExport(card, 'send', { ...defaultOptions('send', card), table: false, look: 'plain' }), 700);
      if (!alive) return;
      url = URL.createObjectURL(blob);
      setPreview(url);
    })().catch(() => alive && setClear((c) => c ?? []));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
    // (only the card itself: what is behind the doors changes nothing on its front)
  }, [project.layers, project.background, project.canvas, project.puppet]);

  const plan = useMemo<DoorPlan[] | string>(() => {
    if (!clear) return [];
    try {
      return planDoors(project, settings, clear);
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }, [clear, settings.doors, settings.seed, settings.at, project.layers, project.pieceDefaults]);
  const doors = typeof plan === 'string' ? [] : plan;

  const photos = picturesOf(project);
  const pieces = project.layers.filter((l) => canGoBehind(project, l));
  const feast = isChristmas(target);
  const auto = autoFill({ seed: settings.seed, doors: settings.doors, feast, pictures: photos.length > 0, shuffled: (n) => (settings.behind[n]?.kind === 'auto' ? (settings.behind[n] as { shuffle: number }).shuffle : 0) });

  const behind = settings.behind[chosen];
  const kind: Kind = wanted?.day === chosen ? wanted.kind : (behind?.kind ?? 'auto');
  const own = auto[chosen - 1];
  const put = (n: number, b: Behind | undefined, label: string, coalesce?: string) =>
    editAdvent(
      (s) => {
        if (b) s.behind[n] = b;
        else delete s.behind[n];
      },
      label,
      coalesce,
    );

  const choose = (next: Kind) => {
    setError(null);
    setWanted({ day: chosen, kind: next });
    if (next === 'auto') put(chosen, undefined, 'Leave the door to the program');
    else if (next === 'piece' && pieces.length) put(chosen, { kind: 'piece', layerId: pieces[0].id }, 'A piece of the card behind a door');
    else if (next === 'photo') file.current?.click();
  };

  const addPhoto = async (f: File | undefined) => {
    if (!f) return;
    setError(null);
    try {
      const meta = await putAsset(await preparePhoto(f, 1600), 'source', 'advent photo');
      useStore.getState().updateProject(
        (d) => {
          d.assets[meta.id] = meta;
        },
        { label: 'A photo behind a door', coalesce: `advent-photo-${meta.id}` },
      );
      put(chosen, { kind: 'photo', assetId: meta.id }, 'A photo behind a door', `advent-photo-${meta.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That picture could not be read');
    }
  };

  // --- dragging a door --------------------------------------------------------------------------------------------------------
  const mm = (e: React.PointerEvent): [number, number] => {
    const r = svg.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H];
  };
  const down = (e: React.PointerEvent, n: number) => {
    setDay(n);
    setError(null);
    svg.current!.setPointerCapture(e.pointerId);
    setDrag({ day: n, dx: 0, dy: 0, from: mm(e) });
  };
  const move = (e: React.PointerEvent) => {
    if (!drag) return;
    const p = mm(e);
    setDrag({ ...drag, dx: p[0] - drag.from[0], dy: p[1] - drag.from[1] });
  };
  const moveDoor = (n: number, dx: number, dy: number) => {
    const d = doors.find((q) => q.day === n);
    if (!d) return;
    const to: [number, number] = [((d.box[0] + d.box[2]) / 2 + dx) / W, ((d.box[1] + d.box[3]) / 2 + dy) / H];
    const box = movedBox(d.box, to, W, H);
    setError(null);
    editAdvent((s) => {
      // a door that was dragged there before gives way; the layout finds it (and any other in the way) a free place
      for (const q of doors) if (q.day !== n && overlap(box, q.box) > 0) delete s.at[q.day];
      s.at[n] = [(box[0] + box[2]) / 2 / W, (box[1] + box[3]) / 2 / H];
    }, 'Move a door');
  };
  const up = () => {
    if (drag && Math.hypot(drag.dx, drag.dy) > 1.5) moveDoor(drag.day, drag.dx, drag.dy);
    setDrag(null);
  };
  const keys = (e: React.KeyboardEvent, n: number) => {
    const by: Record<string, [number, number]> = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] };
    if (by[e.key]) {
      e.preventDefault();
      moveDoor(n, ...by[e.key]);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setDay(n);
    }
  };

  const tile = (n: number) => {
    const b = settings.behind[n];
    if (b?.kind === 'photo') return <img src={getAssetUrl(b.assetId)} alt="" />;
    if (b?.kind === 'words') return <span className="advent-tile-words">{b.text}</span>;
    if (b?.kind === 'piece') return <span>your piece</span>;
    return <span className="advent-tile-auto">{SHORT[auto[n - 1].kind]}</span>;
  };
  const words = behind?.kind === 'words' ? behind.text : '';
  const count = DOOR_CHOICES.includes(settings.doors as 7) ? String(settings.doors) : 'other';

  return (
    <Dialog
      title="Behind the doors"
      icon="export"
      onClose={close}
      width={940}
      footer={
        <>
          {stage && <Spinner label={stage} />}
          {done && <span className="pk-dlg-hint" role="status">{done}</span>}
          <Button variant="plain" onClick={() => useStore.getState().openDialog('export')} disabled={!!stage}>
            Back
          </Button>
          <DialogCloseButton variant="plain">Done</DialogCloseButton>
          <Button variant="primary" icon="download" onClick={() => void save()} disabled={!!stage || typeof plan === 'string'}>
            Make the advent calendar
          </Button>
        </>
      }
    >
      <div className="advent-dialog">
        <div className="advent-left">
          <div className="advent-card" style={{ aspectRatio: `${W} / ${H}`, width: `min(100%, calc(min(46vh, 460px) * ${W / H}))` }}>
            {preview ? <img src={preview} alt="Your card" draggable={false} /> : <Spinner label="Ruling the doors…" />}
            <svg ref={svg} viewBox={`0 0 ${W} ${H}`} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)}>
              {doors.map((d) => {
                const t = drag?.day === d.day ? `translate(${drag.dx} ${drag.dy})` : undefined;
                const size = Math.min(d.box[2] - d.box[0], d.box[3] - d.box[1]);
                return (
                  <g key={d.day} transform={t} role="button" tabIndex={0} aria-label={`Door ${d.day}. Arrow keys move it`} aria-pressed={d.day === chosen} data-door={d.day} className={d.day === chosen ? 'on' : settings.behind[d.day] && settings.behind[d.day].kind !== 'auto' ? 'mine' : ''} onPointerDown={(e) => down(e, d.day)} onKeyDown={(e) => keys(e, d.day)}>
                    <polygon points={d.poly.map((q) => q.join(',')).join(' ')} />
                    <circle cx={d.at[0]} cy={d.at[1]} r={size * 0.27} />
                    <text x={d.at[0]} y={d.at[1]} fontSize={size * 0.3}>
                      {d.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
          <p className="pk-dlg-hint">Drag a door to move it. {Object.keys(settings.at).length > 0 && (
            <button type="button" className="advent-link" onClick={() => editAdvent((s) => void (s.at = {}), 'Put the doors back')}>
              Put them all back
            </button>
          )}</p>
          {typeof plan === 'string' && <p className="pk-dlg-error">{plan}</p>}
          <StickyNote seed="advent-honest" color="#f7f0dd">
            <span className="advent-note">{ADVENT_ABOUT}</span>
          </StickyNote>
        </div>
        <div className="advent-right">
          <div className="advent-when">
            <label>
              <span className="pk-field-label">Counts down to</span>
              <input type="date" value={isoDay(target)} min="2000-01-01" max="2199-12-31" onChange={(e) => parseDay(e.target.value) && editAdvent((s) => void (s.date = e.target.value), 'The day it counts down to', 'advent-date')} />
              <span className="pk-dlg-hint">
                {feast ? 'Christmas Eve' : 'Your own day'}
                {settings.date && (
                  <button type="button" className="advent-link" onClick={() => editAdvent((s) => void (s.date = null), 'Count down to Christmas')}>
                    Christmas Eve instead
                  </button>
                )}
              </span>
            </label>
            <div>
              <span className="pk-field-label">Doors</span>
              <ChoiceChips<string> ariaLabel="Doors" value={count} onChange={(v) => v !== 'other' && editAdvent((s) => void (s.doors = Number(v)), 'Number of doors')} columns={count === 'other' ? 4 : 3} options={[...DOOR_CHOICES.map((n) => ({ value: String(n), label: String(n) })), ...(count === 'other' ? [{ value: 'other', label: String(settings.doors) }] : [])]} />
            </div>
          </div>
          <ManyDoors />
          <div className="advent-sheet" role="listbox" aria-label="The doors">
            {Array.from({ length: settings.doors }, (_, i) => i + 1).map((n) => (
              <button type="button" role="option" aria-selected={n === chosen} key={n} data-tile={n} className={`advent-tile${n === chosen ? ' on' : ''}${settings.behind[n] && settings.behind[n].kind !== 'auto' ? ' mine' : ''}`} onClick={() => (setDay(n), setError(null))}>
                <b>{n}</b>
                {tile(n)}
              </button>
            ))}
          </div>
          <div className="advent-editor">
            <h3 className="pk-exp-question">
              Door {chosen}
              <span className="pk-dlg-hint">
                opens {new Date(Date.UTC(...((d) => [d[0], d[1] - 1, d[2]] as [number, number, number])(doorDay(target, settings.doors, chosen)))).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })}
              </span>
            </h3>
            <ChoiceChips<Kind> ariaLabel="What is behind this door" value={kind} onChange={choose} columns={4} options={[{ value: 'auto', label: 'A surprise' }, { value: 'photo', label: 'A photo' }, { value: 'words', label: 'A few words' }, { value: 'piece', label: 'From the card' }]} />
            <input ref={file} type="file" accept="image/*" hidden onChange={(e) => (void addPhoto(e.target.files?.[0]), (e.target.value = ''))} />
            {kind === 'auto' && (
              <div className="advent-row">
                <span>The program puts in {AUTO_WORDS[own.kind]}{own.joke ? `: “${own.joke.replace('\n', ' ')}”` : '.'}</span>
                <Button onClick={() => put(chosen, { kind: 'auto', shuffle: (behind?.kind === 'auto' ? behind.shuffle : 0) + 1 }, 'Another surprise')}>Shuffle</Button>
              </div>
            )}
            {kind === 'photo' && (
              <div className="advent-row">
                {behind?.kind === 'photo' && <img className="advent-photo" src={getAssetUrl(behind.assetId)} alt="The photo behind this door" />}
                <Button onClick={() => file.current?.click()}>{behind?.kind === 'photo' ? 'Another photo…' : 'Choose a photo…'}</Button>
              </div>
            )}
            {kind === 'words' && <TextArea value={words} rows={3} placeholder="I love you more than cocoa." onChange={(v) => put(chosen, v.trim() ? { kind: 'words', text: v.slice(0, WORDS_MAX) } : undefined, 'Words behind a door', `advent-words-${chosen}`)} />}
            {kind === 'piece' &&
              (pieces.length ? (
                <Select<string> label="Which piece?" value={behind?.kind === 'piece' ? behind.layerId : ''} options={[...(behind?.kind === 'piece' ? [] : [{ value: '', label: 'Choose…' }]), ...pieces.map((l) => ({ value: l.id, label: l.name || 'A piece' }))]} onChange={(id) => id && put(chosen, { kind: 'piece', layerId: id }, 'A piece of the card behind a door')} />
              ) : (
                <p className="pk-dlg-hint">There is nothing on the card to put there yet.</p>
              ))}
            {error && <p className="pk-dlg-error">{error}</p>}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
