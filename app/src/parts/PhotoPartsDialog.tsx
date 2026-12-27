/**
 * "Make a card from a photo" (docs/AUTO_CARD.md): the photo, with what will be cut out of it standing up from it a little,
 * and two sliders: how many cut-outs, and how skilled the hands are. Any part can be put in or taken out by clicking it.
 * Nothing changes until "Make the card"; closing stops the work.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { errorMessage, isAbort, peelReady } from '../ai/client';
import { DEFAULT_PHOTO_LONG_SIDE_MM } from '../model/photoCard';
import { formatSkill, SKILL_END_NAMES, SKILL_LADDER, SKILL_WORDS } from '../model/skill';
import { useStore } from '../state/store';
import { CUT_TOOLS } from '../model/cutTools';
import type { CutToolId } from '../model/types';
import { CUT_ICON, CUT_SHORT } from '../ui/panels/cutToolLooks';
import { Button, ChoiceChips, Dialog, DialogCloseButton, Slider } from '../ui/kit';
import { LevelScope } from '../ui/level/LevelScope';
import { Setting } from '../ui/level/Setting';
import { findParts, LOOKING, type Found, type FoundPart } from './find';
import { takeApart, type Apart } from './apart';
import { asideOf, lastMade, makeCard, MOST_ASIDE_MM, MOST_MARGIN_MM, rememberMade, START_LOOSE, type Loose } from './makeCard';
import { gluedInOrder } from './order';
import { ApartBar, StepBar, type Step } from './progress';
import { pendingPhotoParts, startPhotoParts } from './start';
import './photoParts.css';

const START_SKILL = SKILL_LADDER[2].value;
/** The choice of parts has stood still for so long (ms): the photo is taken apart for it, so that is done when the button is pressed. */
const STILL_MS = 1200;

/** The outline of a part as a picture in one colour, `grow` px larger all round, at the preview's size. */
function shapeOf(part: Uint8Array, w: number, h: number, W: number, H: number, colour: string): OffscreenCanvas {
  const s = new OffscreenCanvas(w, h), sg = s.getContext('2d')!, px = sg.createImageData(w, h);
  for (let i = 0; i < part.length; i++) px.data[i * 4 + 3] = part[i];
  sg.putImageData(px, 0, 0);
  const c = new OffscreenCanvas(W, H), g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  // (small and soft: drawn large its edge would be a blur, so it is made crisp by laying it on itself)
  g.drawImage(s, 0, 0, W, H);
  g.drawImage(c, 0, 0);
  g.drawImage(c, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = colour;
  g.fillRect(0, 0, W, H);
  return c;
}

function Preview(props: { found: Found; chosen: FoundPart[]; loose: Loose; onToggle: (p: FoundPart) => void }) {
  const { found, chosen, loose, onToggle } = props;
  const { width: w, height: h } = found.small;
  const ref = useRef<HTMLCanvasElement>(null);
  const [photo, setPhoto] = useState<ImageBitmap | null>(null);
  const [over, setOver] = useState<FoundPart | null>(null);
  const k = Math.min(1, 1100 / Math.max(found.width, found.height)), W = Math.round(found.width * k), H = Math.round(found.height * k);
  useEffect(() => {
    let live = true, own: ImageBitmap | null = null;
    void createImageBitmap(found.file, { resizeWidth: W, resizeHeight: H, resizeQuality: 'high' }).then((b) => {
      own = b;
      if (live) setPhoto(b);
      else b.close();
    });
    return () => {
      live = false;
      own?.close();
    };
  }, [found, W, H]);
  const order = useMemo(() => gluedInOrder(found, chosen), [found, chosen]);
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g || !photo) return;
    g.globalAlpha = 1;
    g.drawImage(photo, 0, 0, W, H);
    // what stays in the photo steps back a little, so what is cut out can be told
    g.fillStyle = 'rgba(248, 244, 236, 0.42)';
    g.fillRect(0, 0, W, H);
    const lift = Math.max(2, W / 260), mm = Math.max(W, H) / DEFAULT_PHOTO_LONG_SIDE_MM, border = Math.max(lift * 0.8, loose.marginMm * mm);
    for (const [i, p] of order.entries()) {
      const paper = shapeOf(p.small, w, h, W, H, '#fffdf8'), print = shapeOf(p.small, w, h, W, H, '#000');
      const pg = print.getContext('2d')!;
      pg.globalCompositeOperation = 'source-in';
      pg.drawImage(photo, 0, 0, W, H);
      const aside = asideOf(i, loose.asideMm * mm);
      g.setTransform(1, 0, 0, 1, aside.x, aside.y);
      g.save();
      g.shadowColor = 'rgba(30, 20, 10, 0.55)';
      g.shadowBlur = lift * 2;
      g.shadowOffsetX = lift * 0.6;
      g.shadowOffsetY = lift;
      g.drawImage(paper, 0, 0);
      g.restore();
      for (let a = 0; a < 20; a++) g.drawImage(paper, Math.cos((a * Math.PI) / 10) * border, Math.sin((a * Math.PI) / 10) * border);
      g.drawImage(print, 0, 0);
      g.resetTransform();
    }
    if (over) {
      g.globalAlpha = 0.38;
      g.drawImage(shapeOf(over.small, w, h, W, H, chosen.includes(over) ? '#b3261e' : '#2f7d4f'), 0, 0);
    }
  }, [photo, order, over, chosen, loose, W, H, w, h]);
  /** The part under the pointer: what is cut out first (the topmost), then what is offered, then anything found, the smallest first. */
  const at = (e: React.PointerEvent | React.MouseEvent): FoundPart | null => {
    const r = ref.current!.getBoundingClientRect();
    const i = Math.min(h - 1, Math.max(0, Math.floor(((e.clientY - r.top) / r.height) * h))) * w + Math.min(w - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * w)));
    const size = (p: FoundPart) => p.small.reduce((n, v) => n + (v > 127 ? 1 : 0), 0);
    const hit = (list: readonly FoundPart[]) => list.filter((p) => p.small[i] > 127);
    return hit([...order].reverse())[0] ?? hit(found.parts)[0] ?? hit(found.rest).filter((p) => size(p) > 0.002 * w * h && size(p) < 0.6 * w * h).sort((a, b) => size(a) - size(b))[0] ?? null;
  };
  return (
    <canvas
      ref={ref}
      width={W}
      height={H}
      className="pps-pic"
      role="img"
      aria-label={`Your photo with ${chosen.length} cut-outs: ${chosen.map((p) => p.name).join(', ') || 'none'}`}
      style={{ cursor: over ? 'pointer' : 'default' }}
      onPointerMove={(e) => setOver(at(e))}
      onPointerLeave={() => setOver(null)}
      onClick={(e) => {
        const p = at(e);
        if (p) onToggle(p);
      }}
    />
  );
}

/** A part by itself, small: in the row under the photo, where every part can be had with the keyboard too. */
function Chip({ found, part, on, onToggle }: { found: Found; part: FoundPart; on: boolean; onToggle: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const { width: w, height: h } = found.small;
    let x0 = w, y0 = h, x1 = 0, y1 = 0, live = true;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (part.small[y * w + x] > 127) (x0 = Math.min(x0, x)), (x1 = Math.max(x1, x + 1)), (y0 = Math.min(y0, y)), (y1 = Math.max(y1, y + 1));
    if (x1 <= x0) return;
    const f = found.width / w, v = found.height / h;
    void createImageBitmap(found.file, Math.floor(x0 * f), Math.floor(y0 * v), Math.max(1, Math.floor((x1 - x0) * f)), Math.max(1, Math.floor((y1 - y0) * v)), { resizeHeight: 88, resizeQuality: 'medium' }).then((b) => {
      const c = ref.current;
      if (live && c) {
        c.width = b.width;
        c.height = b.height;
        const g = c.getContext('2d')!;
        const whole = shapeOf(part.small, w, h, Math.round((b.width * w) / (x1 - x0)), Math.round((b.height * h) / (y1 - y0)), '#000');
        g.drawImage(whole, (-x0 * b.width) / (x1 - x0), (-y0 * b.height) / (y1 - y0));
        g.globalCompositeOperation = 'source-in';
        g.drawImage(b, 0, 0);
      }
      b.close();
    });
    return () => {
      live = false;
    };
  }, [found, part]);
  return (
    <button type="button" className={`pps-chip ${on ? 'is-on' : ''}`} aria-pressed={on} aria-label={part.name} title={on ? `${part.name}: click to leave it in the photo` : `${part.name}: click to cut it out`} onClick={onToggle}>
      <canvas ref={ref} aria-hidden />
    </button>
  );
}

export default function PhotoPartsDialog() {
  const close = useStore((s) => s.closeDialog);
  const [file, setFile] = useState<File | null>(pendingPhotoParts);
  const [found, setFound] = useState<Found | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [again, setAgain] = useState(0);
  const [count, setCount] = useState(0);
  /** Put in or taken out by hand; the slider leaves these alone. */
  const [byHand, setByHand] = useState<ReadonlyMap<FoundPart, boolean>>(new Map());
  const [skill, setSkill] = useState<number>(START_SKILL);
  const [tool, setTool] = useState<CutToolId>(() => lastMade().tool);
  const [loose, setLoose] = useState<Loose>(() => lastMade().loose);
  const [making, setMaking] = useState(false);
  const [step, setStep] = useState<Step>(LOOKING.photo);
  /** The photo is being taken apart, or that is done and the card is being made; null: neither. */
  const [busy, setBusy] = useState<'apart' | 'together' | null>(null);
  // (loaded while the parts are looked for and chosen: without the helper that says so by itself)
  useEffect(() => void peelReady().catch(() => undefined), []);
  useEffect(() => {
    if (!file) return;
    const stop = new AbortController();
    setFound(null);
    setProblem(null);
    findParts(file, { signal: stop.signal, longMm: DEFAULT_PHOTO_LONG_SIDE_MM, onStep: (s) => !stop.signal.aborted && setStep(s) }).then(
      (f) => {
        if (stop.signal.aborted) return;
        setByHand(new Map());
        setCount(f.start);
        setFound(f);
      },
      (e: unknown) => {
        if (!stop.signal.aborted && !isAbort(e)) setProblem(errorMessage(e));
      },
    );
    return () => stop.abort();
  }, [file, again]);
  const chosen = useMemo(() => (found ? [...found.parts.filter((p, i) => byHand.get(p) ?? i < count), ...found.rest.filter((p) => byHand.get(p))] : []), [found, byHand, count]);
  const toggle = (p: FoundPart) => setByHand(new Map(byHand).set(p, !chosen.includes(p)));
  const another = async () => {
    await startPhotoParts();
    setFile(pendingPhotoParts());
  };
  /** The photo taken apart for one choice of parts: being done, or done. Null in it: this computer cannot. */
  const apart = useRef<{ chosen: FoundPart[]; stop: AbortController; done: Promise<Apart | null> } | null>(null);
  const apartFor = (f: Found, parts: FoundPart[]) => {
    if (apart.current?.chosen !== parts) {
      apart.current?.stop.abort();
      const stop = new AbortController();
      // (the card can be made without: the reason is in the log)
      const mine = { chosen: parts, stop, done: takeApart(f, parts, stop.signal).catch(() => null) };
      apart.current = mine;
      setBusy('apart');
      void mine.done.then(() => apart.current === mine && setBusy((b) => (b === 'apart' ? null : b)));
    }
    return apart.current!.done;
  };
  useEffect(() => {
    if (!found || !chosen.length) return;
    const t = setTimeout(() => void apartFor(found, chosen), STILL_MS);
    return () => clearTimeout(t);
  }, [found, chosen]);
  useEffect(() => () => apart.current?.stop.abort(), []);
  const make = async () => {
    if (!found || making) return;
    setMaking(true);
    try {
      const taken = await apartFor(found, chosen);
      setBusy('together');
      rememberMade(tool, loose);
      await makeCard(found, chosen, skill, DEFAULT_PHOTO_LONG_SIDE_MM, taken, tool, loose);
    } catch (e) {
      setProblem(errorMessage(e));
    } finally {
      setMaking(false);
      setBusy(null);
    }
  };
  const offered = found ? [...found.parts, ...found.rest.filter((p) => byHand.has(p))] : [];

  return (
    <Dialog
      title="Make a card from a photo"
      icon="magic"
      onClose={close}
      width={940}
      footer={
        <>
          <Button variant="plain" onClick={() => void another()}>
            Choose another photo…
          </Button>
          <DialogCloseButton variant="plain">Cancel</DialogCloseButton>
          <Button variant="primary" icon="scissors" size="lg" disabled={!chosen.length || making} onClick={() => void make()}>
            {making ? 'Making the card…' : 'Make the card'}
          </Button>
        </>
      }
    >
      <LevelScope id="dialog:photo-parts" title="Make a card from a photo" level="simple">
        {problem ? (
          <div className="pps-note" role="alert">
            <p>{problem}</p>
            <Button onClick={() => setAgain(again + 1)}>Try again</Button>
          </div>
        ) : !found ? (
          <div className="pps-note">
            <StepBar step={step} />
          </div>
        ) : (
          <div className="pps">
            <div className="pps-main">
              <Preview found={found} chosen={chosen} loose={loose} onToggle={toggle} />
              {busy && <ApartBar together={busy === 'together'} />}
            </div>
            <div className="pps-side">
              {found.parts.length ? (
                <Setting level="simple">
                  <Slider label="Cut-outs" fx="count" value={count} min={found.parts.length > 1 ? 1 : 0} max={found.parts.length} step={1} defaultValue={found.start} format={() => String(chosen.length)} valueText={() => `${chosen.length} cut-outs`} ends={['Few', 'Many']} onChange={setCount} />
                </Setting>
              ) : (
                <p>Nothing in this photo stands out by itself. Point at something in it and click to cut it out.</p>
              )}
              <Setting level="simple">
                <div>
                  <Slider label="Skill" fx="skill" value={skill} min={0} max={1} step={0.01} defaultValue={START_SKILL} format={formatSkill} ends={SKILL_END_NAMES} onChange={setSkill} />
                  <p className="pp-desc">{SKILL_WORDS}</p>
                </div>
              </Setting>
              <Setting level="simple">
                <Slider label="Border" fx="margin" value={loose.marginMm} min={0} max={MOST_MARGIN_MM} step={0.05} defaultValue={START_LOOSE.marginMm} format={(v) => `${+v.toFixed(2)} mm`} ends={['None', 'Wide']} hint="White paper left round each piece" onChange={(marginMm) => setLoose((l) => ({ ...l, marginMm }))} />
              </Setting>
              <Setting level="simple">
                <Slider label="Out of place" fx="wonkiness" value={loose.asideMm} min={0} max={MOST_ASIDE_MM} step={0.1} defaultValue={START_LOOSE.asideMm} format={(v) => `${v.toFixed(1)} mm`} ends={['As in the photo', 'Moved']} hint="How far each piece is glued from where it was in the photo" onChange={(asideMm) => setLoose((l) => ({ ...l, asideMm }))} />
              </Setting>
              <Setting level="simple">
                <div className="pp-cut-tools">
                  <div className="pk-field-label">How they are cut out</div>
                  <ChoiceChips<CutToolId> ariaLabel="How they are cut out" value={tool} columns={4} options={CUT_TOOLS.map((t) => ({ value: t.id, label: CUT_SHORT[t.id], icon: CUT_ICON[t.id], hint: `${t.name}: ${t.description}` }))} onChange={setTool} />
                </div>
              </Setting>
              <div>
                <div className="pk-field-label" id="pps-parts">Click a part to cut it out or leave it</div>
                <div className="pps-chips" role="group" aria-labelledby="pps-parts">
                  {offered.map((p, i) => (
                    <Chip key={i} found={found} part={p} on={chosen.includes(p)} onToggle={() => toggle(p)} />
                  ))}
                </div>
              </div>
              <p className="pps-hint">A new card in the shape of your photo, with these parts taken out and glued back on, one on top of the other. What was behind them is drawn in. Everything can still be moved and changed. Your photo stays on this computer.</p>
            </div>
          </div>
        )}
      </LevelScope>
    </Dialog>
  );
}
