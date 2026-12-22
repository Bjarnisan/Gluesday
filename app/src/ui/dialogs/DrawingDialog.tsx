/**
 * "Turn a drawing into paper" (src/drawing): the photo and what it will be in paper, side by side, a few plain choices,
 * then "Put it on the card". Nothing changes on the card until then; closing stops the work.
 */
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { addDrawing } from '../../drawing/addToCard';
import { readDrawing } from '../../drawing/read';
import { pendingDrawing, startDrawing } from '../../drawing/start';
import { chosen, DEFAULT_CHOICES, type Choices } from '../../drawing/toPieces';
import type { Drawing, ReadResult } from '../../drawing/vectorize';
import { Button, ChoiceChips, Dialog, DialogCloseButton, Spinner } from '../kit';
import { LevelScope } from '../level/LevelScope';
import { Setting } from '../level/Setting';
import './drawing.css';

const SORRY = {
  empty: 'There is hardly anything drawn on this page. Take the photo closer, in good light, or draw a bit more.',
  notDrawing: 'This looks like a photograph rather than a drawing on paper. To put a person or thing from a photo on the card, use “Cut out a photo” instead.',
  unreadable: "Couldn't read that file as a picture.",
};

/** A quick flat sketch of the pieces: their shapes and colours, before they are cut from real paper. */
function Preview({ drawing, choices }: { drawing: Drawing; choices: Choices }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    const g = c?.getContext('2d');
    if (!c || !g) return;
    c.width = drawing.w;
    c.height = drawing.h;
    g.fillStyle = '#efe7d4';
    g.fillRect(0, 0, c.width, c.height);
    g.lineCap = g.lineJoin = 'round';
    g.shadowColor = 'rgba(40, 25, 10, 0.35)';
    g.shadowBlur = 2;
    g.shadowOffsetY = 2;
    for (const { item, color } of chosen(drawing, choices)) {
      g.beginPath();
      item.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      if (item.kind === 'line') {
        g.strokeStyle = color;
        g.lineWidth = Math.max(4, item.width * 0.85);
        g.stroke();
      } else {
        g.closePath();
        g.fillStyle = color;
        g.fill();
      }
    }
  }, [drawing, choices]);
  return <canvas ref={ref} className="drw-pic" role="img" aria-label="The drawing as paper pieces" />;
}

export function DrawingDialog() {
  const close = useStore((s) => s.closeDialog);
  const [photo, setPhoto] = useState<Blob | null>(pendingDrawing);
  const [result, setResult] = useState<ReadResult | 'unreadable' | null>(null);
  const [choices, setChoices] = useState<Choices>(DEFAULT_CHOICES);
  // (made in an effect, not while rendering: an effect run twice must not leave a revoked address behind)
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!photo) return;
    const u = URL.createObjectURL(photo);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [photo]);
  useEffect(() => {
    if (!photo) return;
    setResult(null);
    let live = true;
    const reading = readDrawing(photo);
    reading.result.then(
      (r) => live && setResult(r),
      (e) => {
        console.warn('drawing not read', e);
        if (live) setResult('unreadable');
      },
    );
    return () => {
      live = false;
      reading.cancel();
    };
  }, [photo]);
  const another = async () => {
    await startDrawing();
    setPhoto(pendingDrawing());
  };
  const drawing = result && result !== 'unreadable' && result.ok ? result.drawing : null;
  const sorry = result === 'unreadable' ? SORRY.unreadable : result && !result.ok ? SORRY[result.why] : null;
  const pieces = drawing ? chosen(drawing, choices).length : 0;

  return (
    <Dialog
      title="A drawing into paper"
      icon="image"
      onClose={close}
      width={940}
      footer={
        <>
          <Button variant="plain" onClick={() => void another()}>
            Choose another picture…
          </Button>
          <DialogCloseButton variant="plain">Cancel</DialogCloseButton>
          <Button
            variant="primary"
            icon="scissors"
            size="lg"
            disabled={!pieces}
            onClick={() => {
              if (drawing && addDrawing(drawing, choices)) close();
            }}
          >
            Put it on the card
          </Button>
        </>
      }
    >
      <LevelScope id="dialog:drawing" title="A drawing into paper" level="simple">
        <div className="drw">
          <div className="drw-pair">
            <figure>
              <figcaption>Your drawing</figcaption>
              {url && <img className="drw-pic" src={url} alt="The drawing you chose" />}
            </figure>
            <figure>
              <figcaption>{drawing ? `In paper: ${pieces} pieces` : 'In paper'}</figcaption>
              {drawing ? (
                <Preview drawing={drawing} choices={choices} />
              ) : sorry ? (
                <p className="drw-note" role="alert">
                  {sorry}
                </p>
              ) : (
                <div className="drw-note" role="status">
                  <Spinner /> Looking at your drawing…
                </div>
              )}
            </figure>
          </div>
          {drawing && (
            <div className="drw-choices">
              <Setting level="simple">
                <div>
                  <div className="pk-field-label">Colours, besides black and white</div>
                  <ChoiceChips
                    ariaLabel="Colours, besides black and white"
                    value={String(choices.colours)}
                    options={[
                      { value: '0', label: 'As drawn' },
                      { value: '5', label: 'Five' },
                      { value: '3', label: 'Three' },
                    ]}
                    onChange={(v) => setChoices({ ...choices, colours: Number(v) as Choices['colours'] })}
                  />
                </div>
              </Setting>
              <Setting level="simple">
                <div>
                  <div className="pk-field-label">Pencil and black lines</div>
                  <ChoiceChips
                    ariaLabel="Pencil and black lines"
                    value={choices.penLines ? 'keep' : 'drop'}
                    columns={2}
                    options={[
                      { value: 'keep', label: 'Keep them' },
                      { value: 'drop', label: 'Leave them out' },
                    ]}
                    onChange={(v) => setChoices({ ...choices, penLines: v === 'keep' })}
                  />
                </div>
              </Setting>
              <Setting level="simple">
                <div>
                  <div className="pk-field-label">Fill the shapes</div>
                  <ChoiceChips
                    ariaLabel="Fill the shapes"
                    value={choices.fill ? 'yes' : 'lines'}
                    columns={2}
                    options={[
                      { value: 'yes', label: 'Yes' },
                      { value: 'lines', label: 'Only the lines' },
                    ]}
                    onChange={(v) => setChoices({ ...choices, fill: v === 'yes' })}
                  />
                </div>
              </Setting>
              <p className="drw-hint">
                The pieces are cut and glued as neatly as your card is set to. Your photo stays on this computer.
                {drawing.dropped > 0 && ` ${drawing.dropped} tiny ${drawing.dropped === 1 ? 'mark was' : 'marks were'} left out.`}
              </p>
            </div>
          )}
        </div>
      </LevelScope>
    </Dialog>
  );
}
