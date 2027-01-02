/**
 * Take a photo: the card on its table, as a camera would see it. Choose where the camera is (the first one is good), press the
 * button, watch it get sharper. The work itself is in ../job.ts, so this window can be closed meanwhile. Loaded when it is opened.
 */
import { useEffect, useRef, useState } from 'react';
import { isFramed, LIMITS, zoomed } from '../framing';
import type { RtCamera } from '../../scene';
import type { PixelImage } from '../../../engine/renderModes';
import { download, fmtBytes, safeName } from '../../../export/run';
import { useStore } from '../../../state/store';
import { Button, ChoiceChips, Dialog, DialogCloseButton, Slider, Spinner, StickyNote, Toggle } from '../../../ui/kit';
import { LevelScope } from '../../../ui/level/LevelScope';
import { Setting } from '../../../ui/level/Setting';
import type { CardPose } from '../../../ui/pages/card3d/cardView';
import { anglesOf } from '../camera';
import { deviceOf } from '../device';
import { aboutTime, another, anotherShot, chooseAngle, chooseCalendar, chooseFlash, chooseFraming, choosePerson, choosePose, chooseQuality, chooseShadow, chooseShape, chooseSoftness, chooseStrength, chooseThings, chooseWall, giveUp, guessMs, leavePhoto, openPhoto, putAway, QUALITIES, stopAndKeep, takePhoto, tryAgain, unframe, usePhoto, type QualityId, type Shape } from '../job';
import { CloseLook } from './CloseLook';
import { Frame, Picture } from './Frame';
import { RealPanel } from '../redraw/RealPanel';
import { shownPicture, useReal } from '../redraw/real';
import './photo.css';

/** As the page strip names them. */
const POSES: { value: CardPose; label: string; hint: string }[] = [
  { value: 'standing', label: 'Standing', hint: 'Half open, on its own edges' },
  { value: 'open', label: 'Open', hint: 'Lying open, both inside pages up' },
  { value: 'closed', label: 'Closed', hint: 'Lying shut, the front up' },
];

async function toBlob(px: PixelImage, type: 'image/jpeg' | 'image/png', quality = 0.95): Promise<Blob> {
  const c = new OffscreenCanvas(px.width, px.height);
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
  return c.convertToBlob({ type, quality });
}

const SHAPES: { value: Shape; label: string; hint: string }[] = [
  { value: 'auto', label: 'As the card', hint: 'Upright for an upright card, lying for a wide one' },
  { value: 'upright', label: 'Upright', hint: 'Three wide, four high' },
  { value: 'lying', label: 'Lying', hint: 'Four wide, three high' },
  { value: 'square', label: 'Square', hint: 'As wide as high' },
];

/** The sliders that frame it, for keys and fingers: the same as dragging the picture. */
function FineFraming() {
  const framing = usePhoto((s) => s.framing), shape = usePhoto((s) => s.shape);
  const degrees = (v: number): string => `${Math.round(v)}°`, percent = (v: number): string => `${Math.round(v * 100)} %`;
  const set = (k: keyof typeof framing) => (v: number): void => chooseFraming({ ...framing, [k]: v });
  return (
    <details className="photo-fine">
      <summary>Fine-tune the view</summary>
      <div className="photo-shots photo-fine-zoom" role="group" aria-label="Zoom, finely">
        <span className="pk-field-label">Zoom {framing.zoom.toFixed(1)}×</span>
        <Button size="sm" title="Zoom out a little" disabled={framing.zoom <= LIMITS.zoom[0]} onClick={() => chooseFraming(zoomed(framing, framing.zoom / 1.1))}>
          Smaller
        </Button>
        <Button size="sm" title="Zoom in a little" disabled={framing.zoom >= LIMITS.zoom[1]} onClick={() => chooseFraming(zoomed(framing, framing.zoom * 1.1))}>
          Larger
        </Button>
      </div>
      <Slider label="Round to the right" fx="rotation" min={-180} max={180} step={1} value={framing.turn} defaultValue={0} mark={0} format={degrees} onChange={set('turn')} />
      <Slider label="From higher up" fx="distance" min={-45} max={70} step={1} value={framing.high} defaultValue={0} mark={0} format={degrees} onChange={set('high')} />
      <Slider label="Camera nearer" fx="size" min={0.55} max={2.4} step={0.01} value={framing.near} defaultValue={1} mark={1} format={(v) => `${v.toFixed(2)}×`} onChange={set('near')} />
      <Slider label="Camera tipped to the right" fx="wonkiness" min={-20} max={20} step={0.5} value={framing.roll} defaultValue={0} mark={0} format={degrees} onChange={set('roll')} />
      <Slider label="Card further right" fx="length" min={-0.35} max={0.35} step={0.01} value={framing.x} defaultValue={0} mark={0} format={percent} onChange={set('x')} />
      <Slider label="Card further up" fx="width" min={-0.35} max={0.35} step={0.01} value={framing.y} defaultValue={0} mark={0} format={percent} onChange={set('y')} />
      <div className="pk-field-label pk-np-label">Shape of the picture</div>
      <ChoiceChips<Shape> ariaLabel="Shape of the picture" value={shape} onChange={chooseShape} columns={2} options={SHAPES} />
    </details>
  );
}

/** The very best through an old digicam, which has only so many dots. */
const BEST_OF_FEW = 'As good, with the least grain in the dark parts.';
const WHAT_FOR: Record<QualityId, string> = { quick: 'Fine on a phone.', good: 'Fine to keep and to print.', best: 'As real as it gets: look close, and you see single fibres in the paper and at every edge.' };
/** At 250 dots to the inch, which nobody sees any more. */
const inCm = (dots: number): number => Math.round((dots / 250) * 2.54);
const inPrint = (px: PixelImage): string => [px.width, px.height].map(inCm).join(' × ');

export default function PhotoDialog() {
  const close = useStore((s) => s.closeDialog);
  const job = usePhoto();
  const [saved, setSaved] = useState<string | null>(null);
  const kept = useRef(false);
  useEffect(() => {
    void openPhoto(useStore.getState().project);
    return () => {
      leavePhoto();
      if (kept.current) putAway();
    };
  }, []);

  const { phase, picture, previews, sketches, view } = job;
  const taking = phase === 'taking', done = phase === 'done';
  const angles = anglesOf(job.shot), angle = angles.find((a) => a.id === job.angle) ?? angles[0];
  const more = useReal(), kept_ = done ? shownPicture(more, picture) : picture;
  // (all its dots, for keeping; the window shows a smaller one)
  const all = kept_ === picture ? (job.full ?? picture) : kept_;
  // (the chosen angle as it is framed, where that has been traced; else the ready-made one, leant to where the camera is)
  const framedNow = !angle.clean && isFramed(job.framing), framedPx = framedNow && view?.angle === job.angle ? view : null;
  const small = framedPx ? framedPx.px : previews[job.angle], camera = framedPx ? framedPx.camera : (job.cameras[job.angle] ?? null);
  // (after a choice that needs a new picture, the last one of this view stays until it is there)
  const last = useRef<{ of: string; px: PixelImage; camera: RtCamera | null } | null>(null), of = JSON.stringify([job.angle, job.shot, job.calendar, job.shape]);
  if (small) last.current = { of, px: small, camera };
  const before = phase === 'ready' && last.current?.of === of ? last.current : null;
  const real = kept_ ?? small ?? null, shown = real ?? before?.px ?? (framedNow ? sketches.now : null) ?? sketches[job.angle] ?? null;
  // (it can be moved from the moment the card lies there, not only when its first picture is done: "I really just want to be able to move the camera and zoom in the view window")
  const live = phase === 'ready' && !angle.clean && !!shown, from = small ? camera : (before?.camera ?? null);
  const project = useStore((s) => s.project), device = deviceOf(project), most = angle.clean ? Infinity : device.long;
  const time = guessMs(job.quality, job.speed, most, angle.clean);

  const name = () => `${safeName(useStore.getState().project.name)} photo${kept_ !== picture ? ', more real' : ''}`;
  const save = async () => {
    const blob = await toBlob(all!, 'image/jpeg', angle.clean ? 0.95 : device.jpeg), url = URL.createObjectURL(blob), file = `${name()}.jpg`;
    download(url, file);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    kept.current = true;
    setSaved(`Saved ${file} (${all!.width} × ${all!.height}, ${fmtBytes(blob.size)}) to your downloads.`);
  };
  const copy = async () => {
    try {
      // (asked for inside the click; the picture follows)
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': toBlob(kept_!, 'image/png') })]);
      kept.current = true;
      // (nobody can paste 48 million dots into a message)
      setSaved(`Copied${all === kept_ ? '' : `, at ${kept_!.width} × ${kept_!.height} dots`}. Paste it into a message or an e-mail.${all === kept_ ? '' : ' Save it to have every dot.'}`);
    } catch {
      setSaved('This browser does not let me copy the photo. Save it instead.');
    }
  };

  return (
    <Dialog
      title="Take a photo"
      icon="camera"
      onClose={close}
      width={920}
      footer={
        taking ? (
          <>
            <Button variant="plain" onClick={giveUp}>
              Cancel
            </Button>
            <Button variant="primary" size="lg" onClick={stopAndKeep} disabled={!picture} title="Ends here and keeps the photo as sharp as it is now">
              Stop and keep it
            </Button>
          </>
        ) : done ? (
          <>
            <Button
              variant="plain"
              onClick={() => {
                setSaved(null);
                kept.current = false;
                another(useStore.getState().project);
              }}
            >
              Take another
            </Button>
            <Button onClick={() => void copy()}>Copy photo</Button>
            <Button variant="primary" size="lg" icon="download" onClick={() => void save()}>
              Save photo
            </Button>
          </>
        ) : (
          <>
            <DialogCloseButton variant="plain">Close</DialogCloseButton>
            {phase === 'failed' ? (
              <Button variant="primary" size="lg" onClick={() => tryAgain(useStore.getState().project)}>
                Try again
              </Button>
            ) : (
              <Button variant="primary" size="lg" onClick={() => void takePhoto()} disabled={phase !== 'ready'}>
                Take the photo
              </Button>
            )}
          </>
        )
      }
    >
      <LevelScope id="dialog:photo" title="Take a photo" level="simple" chip="none">
        <div className="photo">
          <div className="photo-view">
            {done && kept_ && all ? <CloseLook px={kept_} full={all} label="Your photo" /> : shown ? <Frame px={shown} label={taking ? 'The photo so far' : `Your card, ${angle.name.toLowerCase()}`} camera={kept_ ? null : from} live={live} /> : phase !== 'failed' && <Spinner label={phase === 'ready' ? 'Setting up the camera…' : job.calendar ? 'Cutting the doors of your calendar…' : job.shot ? 'Folding your card up…' : 'Laying your card on the table…'} />}
            {shown && !real && phase !== 'failed' && (
              <span className="photo-soon">
                <Spinner label="Working out the light…" />
              </span>
            )}
          </div>
          <div className="photo-side">
            {phase === 'failed' ? (
              <p className="pk-dlg-error" role="alert">
                No photo this time. {job.note} Your card is just as it was.
              </p>
            ) : taking ? (
              <div role="status">
                <h3 className="pk-exp-question">{picture ? 'It gets sharper as you watch' : job.progress.doing ?? 'Opening the shutter…'}</h3>
                <div className="photo-bar" role="progressbar" aria-label="How far the photo is" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(job.progress.share * 100)}>
                  <span style={{ width: `${(100 * job.progress.share).toFixed(1)}%` }} />
                </div>
                <p className="photo-left">{job.progress.leftMs != null ? `${aboutTime(job.progress.leftMs)} to go`.replace(/^./, (c) => c.toUpperCase()) : 'Working out how long it takes…'}</p>
                <p className="pk-dlg-hint">You can close this window and go on with your card: the photo keeps developing, and changes you make now are not in it. Leave this browser tab open. In a hidden tab it goes on too, but it can be slower.</p>
              </div>
            ) : done ? (
              <>
                <h3 className="pk-exp-question">Here it is</h3>
                <p className="pk-dlg-hint">{job.note ?? `${all!.width} × ${all!.height} dots: a print stays sharp up to about ${inPrint(all!)} cm.`}</p>
                <p className="pk-dlg-hint">Click the photo to look close.</p>
                <RealPanel picture={picture!} scene={job.scene} onChange={() => setSaved(null)} />
                {saved && (
                  <StickyNote seed="photo-saved" color="#d9f2c4">
                    <span role="status">{saved}</span>
                  </StickyNote>
                )}
              </>
            ) : (
              <>
                {project.advent && (
                  <Setting level="simple">
                    <div className="pk-field-label pk-np-label">What is on the table?</div>
                    <ChoiceChips<'calendar' | 'card'> ariaLabel="What is on the table?" value={job.calendar ? 'calendar' : 'card'} onChange={(v) => chooseCalendar(v === 'calendar')} columns={2} options={[{ value: 'calendar', label: 'The calendar', hint: 'With its numbers, the first doors open' }, { value: 'card', label: 'The card', hint: 'As you made it, without doors' }]} />
                  </Setting>
                )}
                {job.shot && !job.shot.popup && (
                  <Setting level="simple">
                    <div className="pk-field-label pk-np-label">How is the card?</div>
                    <ChoiceChips<CardPose> ariaLabel="How is the card?" value={job.shot.pose} onChange={choosePose} columns={3} options={POSES} />
                  </Setting>
                )}
                <Setting level="simple">
                  <div className="pk-field-label pk-np-label">Where is the camera?</div>
                  <div className="photo-angles" role="radiogroup" aria-label="Where is the camera?">
                    {angles.map((a) => (
                      <button key={a.id} type="button" role="radio" aria-checked={a.id === job.angle} className={`photo-angle ${a.id === job.angle ? 'is-active' : ''}`} onClick={() => chooseAngle(a.id)} title={a.about}>
                        <span className="photo-thumb">{(previews[a.id] ?? sketches[a.id]) && <Picture px={previews[a.id] ?? sketches[a.id]} label="" />}</span>
                        <span>{a.name}</span>
                      </button>
                    ))}
                  </div>
                  <p className="pk-dlg-hint">{angle.about}.</p>
                  {!angle.clean && (
                    <>
                      <p className="pk-dlg-hint">In the picture: drag to move the camera round the card, scroll or pinch to zoom, and drag with the right button (or with Shift) to move the card.</p>
                      {framedNow && (
                        <div className="photo-shots">
                          <Button size="sm" onClick={unframe}>
                            Back to the ready-made view
                          </Button>
                        </div>
                      )}
                      <FineFraming />
                    </>
                  )}
                  {!angle.clean && (
                    <div className="photo-shots">
                      <Button size="sm" onClick={() => anotherShot()} disabled={phase !== 'ready'} title="From the same side, but a little nearer, more crooked or from higher up">
                        Hold the camera differently
                      </Button>
                      {job.take > 0 && (
                        <Button size="sm" variant="plain" onClick={() => anotherShot(-1)} disabled={phase !== 'ready'}>
                          Back to how it was
                        </Button>
                      )}
                    </div>
                  )}
                </Setting>
                <Setting level="simple">
                  <Toggle label="Flash" checked={job.flash} onChange={chooseFlash} />
                  {job.flash && <p className="pk-dlg-hint">The small light beside the lens of a phone: bright near you and darker further off, with narrow, sharp shadows and a glint on all that shines. {angle.clean ? '' : 'The hand that holds the phone leaves no shadow then. '}It works with every camera you choose for the look.</p>}
                </Setting>
                {!angle.clean && (
                  <Setting level="simple">
                    <Toggle label="Shadow of a hand with a phone" checked={job.person !== 'none'} disabled={job.flash} hint={job.flash ? 'Not with the flash: it shines from beside the lens, so the hand shades nothing' : undefined} onChange={(on) => choosePerson(on ? 'phone' : 'none')} />
                    {job.person !== 'none' && !job.flash && (
                      <>
                        <p className="pk-dlg-hint">As if somebody took it with a phone in one hand. It works with every camera you choose for the look.</p>
                        <details className="photo-fine">
                          <summary>Adjust the shadow</summary>
                          <Slider label="Shadow size" fx="size" min={0} max={1} step={0.05} value={job.shadow} defaultValue={0.5} format={(v) => (v < 0.01 ? 'none' : `${Math.round(v * 100)} %`)} ends={['None', 'Large']} onChange={(v) => usePhoto.setState({ shadow: v })} onCommit={chooseShadow} />
                          <Slider label="Shadow strength" fx="strength" min={0} max={1} step={0.05} value={job.strength} defaultValue={0.5} format={(v) => `${Math.round(v * 100)} %`} ends={['Faint', 'Dark']} onChange={(v) => usePhoto.setState({ strength: v })} onCommit={chooseStrength} />
                          <Slider label="Softness" fx="softness" min={0} max={1} step={0.05} value={job.softness} defaultValue={0.5} format={(v) => `${Math.round(v * 100)} %`} ends={['Clear edge', 'Very soft']} onChange={(v) => usePhoto.setState({ softness: v })} onCommit={chooseSoftness} />
                        </details>
                      </>
                    )}
                  </Setting>
                )}
                <Setting level="simple">
                  <div className="pk-field-label pk-np-label">How good a picture?</div>
                  <ChoiceChips<QualityId> ariaLabel="How good a picture?" value={job.quality} onChange={chooseQuality} columns={3} options={QUALITIES.map((q) => ({ value: q.id, label: q.name, hint: `${q.long > most && q.fine ? BEST_OF_FEW : WHAT_FOR[q.id]} In print it is sharp up to about ${inCm(Math.min(q.long, most))} cm.` }))} />
                  <p className="pk-dlg-hint" role="status">
                    {time ? `Takes ${aboutTime(time)} on this computer. The light is followed ray by ray, so better means longer.` : 'Working out how long it takes on this computer…'}
                  </p>
                </Setting>
                <Setting level="simple">
                  <Toggle label="Things on the table" checked={job.things} onChange={chooseThings} />
                  <p className="pk-dlg-hint">A pencil, offcuts of your paper and the tools you used lie beside the card, never on it.</p>
                </Setting>
                {job.shot?.pose === 'standing' && project.background.surface !== 'grey-paper' && (
                  <Setting level="simple">
                    <Toggle label="A wall behind the card" checked={job.wall} onChange={chooseWall} />
                    <p className="pk-dlg-hint">A painted wall close behind it, with the shadow of your card on it.</p>
                  </Setting>
                )}
                <p className="pk-dlg-hint">The light and the table are the ones of your card. Change them in the Light tab.{most < 3000 ? ' It is taken with the 2000s digicam you chose under Camera, so it has fewer dots.' : ''}</p>
              </>
            )}
          </div>
        </div>
      </LevelScope>
    </Dialog>
  );
}
