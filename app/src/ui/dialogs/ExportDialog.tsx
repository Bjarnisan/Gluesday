/**
 * Export: "What is it for?" first, then one short page for that choice. The settings behind it (format, size, table,
 * camera look) start right and sit one chip away. What each choice means: export/choices.ts. OWNER: UI theme agent.
 */
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { engine } from '../../engine/Engine';
import { canTilt, CHOICES, FORMAT_NAME, PHOTO_PAPERS, PHOTO_TRIM_MM, POST_SHAPES, defaultOptions, describePlan, exportRecap, formatsFor, isPrint, planExport, type ExportChoice, type ExportFormat, type ExportOptions, type Make, type Pages, type PhotoPaper, type PostShape } from '../../export/choices';
import { SHEETS, type SheetId } from '../../export/fold';
import { isWhiteCard } from '../../export/bare';
import { openingChoice, openingSend, openExportOn, openSendOn } from '../../export/opening';
import { canCopy, canShare, copyPicture, download, fmtBytes, makeFile, previewBlob, printPlan, safeName, shareFile, type MadeFile } from '../../export/run';
import { candleLit } from '../../model/candle';
import { SendFilm, type FilmKind } from '../../film/ui/SendFilm';
import { ENVELOPE_ABOUT, ENVELOPE_MAIL, SendEnvelope } from '../../envelope/ui/SendEnvelope';
import { MOVING_ABOUT, SendMoving } from '../../mech/send/SendMoving';
import { hasMechanism } from '../../mech/tag';
import { ADVENT_ABOUT, SendAdvent } from '../../advent/ui/SendAdvent';
import { CARD_FILE_ABOUT, SendCardFile } from './SendCardFile';
import { notExported } from '../cardShape/words';
import { Button, ChoiceChips, Dialog, DialogCloseButton, Field, Slider, Spinner, StickyNote, TextArea, TextInput, Toggle } from '../kit';
import { LevelScope } from '../level/LevelScope';
import { Setting } from '../level/Setting';
import './dialogs.css';

// loaded when first asked for: the program starts no slower for it
const SendShow = lazy(() => import('../../theatre/ui/SendShow'));
const PuppetFilm = lazy(() => import('../../puppet/ui/PuppetFilm').then((m) => ({ default: m.PuppetFilm })));

const FORMAT_HINT: Record<ExportFormat, string> = {
  png: 'Keeps every paper fibre, large file',
  jpeg: 'Much smaller file',
  pdf: 'A page of exactly the right size, for printing',
};

/** `initialChoice` opens the second page straight away (tests). */
export function ExportDialog(props: { initialChoice?: ExportChoice } = {}) {
  const close = useStore((s) => s.closeDialog);
  const project = useStore((s) => s.project);
  const [name, setName] = useState(safeName(project.name));
  // (File > Print opens straight on printing at home)
  const [first] = useState<ExportChoice | null>(() => props.initialChoice ?? openingChoice());
  useEffect(() => {
    openExportOn(null);
    openSendOn(null);
    return () => void import('../../export/engineFor').then((m) => m.releaseSpare());
  }, []);
  const [choice, setChoice] = useState<ExportChoice | null>(first);
  const [last, setLast] = useState<ExportChoice>(first ?? 'send');
  const [changed, setChanged] = useState<Partial<ExportOptions>>({});
  const [picked, setWhat] = useState<'picture' | FilmKind | 'envelope' | 'sings' | 'moving' | 'show' | 'advent' | 'cardfile'>(() => openingSend() ?? 'picture');
  const [stage, setStage] = useState<string | null>(null);
  const [result, setResult] = useState<{ url: string; file: string; size: number } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const urls = useRef<string[]>([]);
  const shownFor = useRef<ExportChoice | null>(null);
  const made = useRef<{ key: string; file: MadeFile } | null>(null);

  // (a card that is tilted on screen is saved tilted, unless the person switches that off)
  const [tilted] = useState(() => engine.tiltedShot?.() ?? null);
  const options: ExportOptions | null = choice ? { ...defaultOptions(choice, project), ...(tilted ? { tilted } : {}), ...changed } : null;
  // (a renderer that shows the card as a rectangle also saves it as one)
  const plan = choice && options ? planExport(engine.asDrawn?.(project) ?? project, choice, options) : null;
  const rectangle = plan && choice ? notExported(project, isPrint(choice) && choice !== 'photo' ? (options?.make === 'folded' ? 'folded' : 'print') : picked === 'picture' || picked === 'moving' || choice !== 'send' ? 'picture' : picked === 'show' || picked === 'advent' ? 'flat' : 'film') : null;
  const settingsKey = JSON.stringify([choice, options, name]);
  const set = (patch: Partial<ExportOptions>) => setChanged((c) => ({ ...c, ...patch }));
  const pick = (c: ExportChoice) => {
    setChanged({});
    setWhat('picture');
    setLast(c);
    setChoice(c);
  };

  // a changed setting makes the last "Saved …" note stale: drop it, so the button says "Export …" again
  useEffect(() => setResult(null), [settingsKey]);
  useEffect(() => {
    setNote(null);
    setError(null);
  }, [settingsKey]);

  // small preview of the file that will come out
  const previewKey = JSON.stringify([choice, options && { ...options, quality: 0 }]);
  useEffect(() => {
    if (!plan) return;
    let alive = true;
    // while words are typed the old preview stays; another choice starts from nothing
    const typing = shownFor.current === choice;
    shownFor.current = choice;
    if (!typing) setPreview(null);
    (async () => {
      try {
        await new Promise((r) => setTimeout(r, typing ? 300 : 0));
        if (!alive) return;
        const blob = await previewBlob(plan, 420);
        if (!alive) return;
        const u = URL.createObjectURL(blob);
        urls.current.push(u);
        setPreview(u);
      } catch {
        if (alive) setPreview('');
      }
    })();
    return () => {
      alive = false;
    };
  }, [previewKey, project]);

  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  /** Runs one of the three ways out (save, copy, share) with the spinner and the error line around it. */
  const run = async (label: string, work: () => Promise<void>) => {
    setError(null);
    setNote(null);
    setStage(label);
    try {
      await work();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      useStore.getState().setUi({ status: `Export failed: ${msg}` });
    } finally {
      setStage(null);
    }
  };

  const fileNow = async (): Promise<MadeFile> => {
    if (made.current?.key === settingsKey && made.current.file) return made.current.file;
    const file = await makeFile(plan!, name);
    made.current = { key: settingsKey, file };
    return file;
  };
  // the card may have changed since the last file was made
  useEffect(() => {
    made.current = null;
  }, [project]);

  const doExport = () =>
    plan &&
    run('Gluing everything down…', async () => {
      setResult(null);
      await new Promise((r) => setTimeout(r, 30));
      const f = await fileNow();
      const url = URL.createObjectURL(f.blob);
      urls.current.push(url);
      download(url, f.file);
      setResult({ url, file: f.file, size: f.blob.size });
      useStore.getState().setUi({ status: `Exported ${f.file} (${f.width}×${f.height}, ${fmtBytes(f.blob.size)})` });
    });

  const doPrint = () =>
    plan && run('Getting the card ready to print…', () => printPlan(plan, name));

  const doCopy = () => {
    if (!plan) return;
    // the clipboard is asked at once (inside the click); the picture follows
    const copied = copyPicture(plan);
    void run('Copying the picture…', async () => {
      await copied;
      setNote('Copied. Paste it into a message or an e-mail.');
    });
  };

  const doShare = () =>
    plan &&
    run('Getting it ready to share…', async () => {
      if ((await shareFile(await fileNow())) === 'again') setNote('It is ready. Press Share once more.');
    });

  const share = choice && !isPrint(choice) && canShare();
  const title = CHOICES.find((c) => c.id === choice)?.title;
  // (a card they can move: offered while something on the card moves)
  const moves = hasMechanism(project.layers);
  const what = picked === 'moving' && !moves ? 'picture' : picked;
  // a film, an envelope or a moving card has its own button and its own save link: the picture's settings give way to it
  const envelope = choice === 'send' && what === 'envelope';
  const moving = choice === 'send' && what === 'moving';
  const advent = choice === 'send' && what === 'advent';
  // the card itself, as a file for somebody who has the program too
  const cardFile = choice === 'send' && what === 'cardfile';
  const film = choice === 'send' && what !== 'picture' && what !== 'envelope' && what !== 'moving' && what !== 'advent' && what !== 'cardfile';
  const own = film || envelope || moving || advent || cardFile;
  // at home the card goes to the printer; a file is the other way
  const home = choice === 'home';
  const whole = !!plan?.zip;

  return (
    <Dialog
      title="Save or send"
      icon="export"
      onClose={close}
      width={760}
      footer={
        !plan ? (
          <DialogCloseButton variant="plain">Cancel</DialogCloseButton>
        ) : (
          <>
            {stage && <Spinner label={stage} />}
            <Button variant="plain" onClick={() => setChoice(null)} disabled={!!stage} title="Choose again what it is for">
              Back
            </Button>
            {(result || own) && <DialogCloseButton variant="plain">Done</DialogCloseButton>}
            {!own && (
              <Button variant={home ? 'plain' : 'primary'} icon={home ? undefined : 'download'} size={home ? undefined : 'lg'} onClick={() => void doExport()} disabled={!!stage}>
                {result ? 'Export again' : `Export ${whole ? 'ZIP' : FORMAT_NAME[plan.options.format]}`}
              </Button>
            )}
            {home && (
              <Button variant="primary" size="lg" autoFocus onClick={() => void doPrint()} disabled={!!stage}>
                Print…
              </Button>
            )}
          </>
        )
      }
    >
      <LevelScope id="dialog:export" title="Export" level="simple" contains={choice && isPrint(choice) ? 'file type, size and camera look' : 'file type, size, table and camera look'} recap={plan && !own ? exportRecap(plan) : undefined}>
        {!plan || !choice || !options ? (
          <Setting level="simple">
            <h3 className="pk-exp-question">What is it for?</h3>
            <div className="pk-exp-choices">
              {CHOICES.map((c) => (
                <Button key={c.id} size="lg" className="pk-exp-choice" autoFocus={c.id === last} onClick={() => pick(c.id)}>
                  <b>{c.title}</b> <span>{c.about}</span>
                </Button>
              ))}
            </div>
          </Setting>
        ) : (
          <div className="pk-export">
            <div className="pk-export-preview">
              <div className="pk-exp-shown">
                <div className="pk-exp-file">
                  {preview ? <img src={preview} alt="How the file will look" /> : preview === '' ? <span className="pk-dlg-hint">Preview not available</span> : <Spinner label="Developing preview…" />}
                  {preview && choice === 'photo' && (
                    <span
                      className="pk-exp-trim"
                      aria-hidden
                      style={{ left: `${(100 * PHOTO_TRIM_MM) / plan.widthMm}%`, right: `${(100 * PHOTO_TRIM_MM) / plan.widthMm}%`, top: `${(100 * PHOTO_TRIM_MM) / plan.heightMm}%`, bottom: `${(100 * PHOTO_TRIM_MM) / plan.heightMm}%` }}
                    />
                  )}
                </div>
                <p className="pk-dlg-hint pk-exp-what">{film ? 'The film is made on this computer and stays here until you send it.' : envelope ? ENVELOPE_ABOUT : moving ? MOVING_ABOUT : advent ? ADVENT_ABOUT : cardFile ? CARD_FILE_ABOUT : describePlan(project, plan)}</p>
                {envelope && <p className="pk-dlg-hint pk-exp-what">{ENVELOPE_MAIL}</p>}
                {rectangle && <p className="pk-dlg-hint pk-exp-what" role="note">{rectangle}</p>}
              </div>
            </div>
            <div className="pk-export-form">
              <h3 className="pk-exp-question">{title}</h3>
              {choice === 'send' && (
                <Setting level="simple">
                  <div className="pk-field-label pk-np-label">What to send</div>
                  <ChoiceChips<'picture' | FilmKind | 'envelope' | 'sings' | 'moving' | 'show' | 'advent' | 'cardfile'> ariaLabel="What to send" value={what} onChange={setWhat} columns={2} options={[{ value: 'picture', label: 'A picture' }, { value: 'show', label: 'A show', hint: 'A film: the things on your card act a little play in a toy theatre' }, ...(candleLit(project) ? [{ value: 'candle' as const, label: 'The candle burning', hint: 'A film of your card in the dark with the candle flickering behind it' }] : []), { value: 'making', label: 'A film of making it', hint: 'A short stop-motion film of your card being made' }, { value: 'box', label: 'A music box', hint: 'A film in which your card plays itself as a tune' }, { value: 'sings', label: 'Your pet sings', hint: 'A film: the pet in a picture on your card barks or meows a song' }, { value: 'envelope', label: 'In an envelope they tear open', hint: 'A web page file: your card arrives as post' }, ...(moves ? [{ value: 'moving' as const, label: 'A card they can move', hint: 'A web page file: they move the parts themselves' }] : []), { value: 'advent' as const, label: 'An advent calendar', hint: 'A web page file: they open one door a day' }, { value: 'cardfile' as const, label: 'The card itself', hint: 'A card file for somebody who has Gluesday too: they can open it and go on working on it' }]} />
                </Setting>
              )}
              {own ? (
                <Setting level="simple">
                  {what === 'sings' ? (
                    <Suspense fallback={<Spinner label="Fetching the scissors…" />}>
                      <PuppetFilm />
                    </Suspense>
                  ) : what === 'show' ? (
                    <Suspense fallback={<Spinner label="Fetching the scissors…" />}>
                      <SendShow />
                    </Suspense>
                  ) : film ? (
                    <SendFilm kind={what as FilmKind} />
                  ) : cardFile ? (
                    <SendCardFile />
                  ) : advent ? (
                    <SendAdvent />
                  ) : moving ? (
                    <SendMoving />
                  ) : (
                    <SendEnvelope />
                  )}
                </Setting>
              ) : (
              <>
              <Setting level={home ? 'more' : 'simple'}>
                <Field label="File name">
                  <TextInput value={name} onChange={setName} onEnter={() => void doExport()} maxLength={100} autoFocus={!home} ariaLabel="File name" />
                </Field>
              </Setting>
              {!isPrint(choice) && (
                <Setting level="simple">
                  <Button variant="plain" onClick={() => useStore.getState().openDialog('take-photo')} title="Your card on its table, lit and photographed like a real one">
                    Or take a photo of it on the table…
                  </Button>
                </Setting>
              )}
              {project.opening && (choice === 'send' || choice === 'post' || choice === 'picture') && (
                <Setting level="simple">
                  <div className="pk-field-label pk-np-label">Which pages?</div>
                  <ChoiceChips<Pages>
                    ariaLabel="Which pages?"
                    value={choice === 'post' && options.pages === 'all' ? 'spread' : options.pages}
                    onChange={(pages) => set({ pages })}
                    columns={choice === 'post' ? 2 : 3}
                    options={[
                      { value: 'front', label: 'Front' },
                      { value: 'spread', label: 'Open card', hint: 'The two inside pages together' },
                      ...(choice === 'post' ? [] : [{ value: 'all' as const, label: 'All pages', hint: 'A zip with every page and the open card' }]),
                    ]}
                  />
                </Setting>
              )}
              {tilted && canTilt(project, choice, options) && (
                <Setting level="simple">
                  <Toggle label="Tilted, as on screen" hint="Off: the card from straight above" checked={!!options.tilted} onChange={(on) => set({ tilted: on ? tilted : null })} />
                </Setting>
              )}
              {choice === 'post' && (
                <Setting level="simple">
                  <div className="pk-field-label pk-np-label">Shape of the post</div>
                  <ChoiceChips<PostShape> ariaLabel="Shape of the post" value={options.shape} onChange={(shape) => set({ shape })} columns={4} options={(Object.keys(POST_SHAPES) as PostShape[]).map((v) => ({ value: v, label: POST_SHAPES[v].label, hint: `${v}, ${POST_SHAPES[v].w} × ${POST_SHAPES[v].h}` }))} />
                </Setting>
              )}
              {choice === 'photo' && (
                <Setting level="simple">
                  <div className="pk-field-label pk-np-label">Print size</div>
                  <ChoiceChips<PhotoPaper> ariaLabel="Print size" value={options.paper} onChange={(paper) => set({ paper })} columns={2} options={(Object.keys(PHOTO_PAPERS) as PhotoPaper[]).map((v) => ({ value: v, label: PHOTO_PAPERS[v].name, hint: `${PHOTO_PAPERS[v].shortMm} × ${PHOTO_PAPERS[v].longMm} mm` }))} />
                </Setting>
              )}
              {(choice === 'home' || choice === 'shop') && (
                <Setting level="simple">
                  <div className="pk-field-label pk-np-label">How is the card made?</div>
                  <ChoiceChips<Make>
                    ariaLabel="How is the card made?"
                    value={options.make}
                    onChange={(make) => set({ make, format: formatsFor(choice, make)[0] })}
                    columns={choice === 'home' ? 3 : 2}
                    options={[
                      { value: 'flat', label: 'Flat card', hint: 'One piece, printed on one side' },
                      { value: 'folded', label: 'Folded card', hint: 'Folds once, like a greeting card' },
                      ...(choice === 'home' ? [{ value: 'kit' as const, label: 'Cut-out kit', hint: 'The pieces on their own, to cut out and glue' }] : []),
                    ]}
                  />
                  {choice === 'home' && (
                    <Button variant="plain" onClick={() => useStore.getState().openDialog('popup')}>
                      Or print it as a pop-up card…
                    </Button>
                  )}
                </Setting>
              )}
              {(choice === 'home' || choice === 'shop') && options.make === 'folded' && !plan.paper?.others.some((f) => f.page === 1 && !f.blank) && (
                <Setting level="simple">
                  <Field label="Message inside (or leave it blank)">
                    <TextArea value={options.message} onChange={(v) => set({ message: v.slice(0, 500) })} rows={3} placeholder="Merry Christmas! Love from all of us." />
                  </Field>
                </Setting>
              )}
              {!isPrint(choice) && !whole && (canCopy() || share) && (
                <Setting level="simple">
                  <div className="pk-exp-pass">
                    <span className="pk-dlg-hint">Or without a file:</span>
                    {canCopy() && (
                      <Button icon="duplicate" onClick={doCopy} disabled={!!stage}>
                        Copy picture
                      </Button>
                    )}
                    {share && (
                      <Button onClick={() => void doShare()} disabled={!!stage}>
                        Share…
                      </Button>
                    )}
                  </div>
                </Setting>
              )}
              {(choice === 'home' || choice === 'shop') && options.make === 'folded' && !isWhiteCard(project.background.color) && (
                <Setting level="more">
                  <Toggle label="Save ink" hint="Leaves the empty pages white instead of printing the card’s colour on them" checked={options.saveInk} onChange={(saveInk) => set({ saveInk })} />
                </Setting>
              )}
              {!whole && (
              <Setting level="more">
                <div className="pk-field-label pk-np-label">File type</div>
                <ChoiceChips<ExportFormat> ariaLabel="File type" value={options.format} onChange={(format) => set({ format })} columns={formatsFor(choice, options.make).length} options={formatsFor(choice, options.make).map((v) => ({ value: v, label: FORMAT_NAME[v], hint: FORMAT_HINT[v] }))} />
              </Setting>
              )}
              <Setting level="more">
                <Slider label="JPEG quality" fx="jpeg" value={options.quality} min={0.6} max={1} step={0.01} onChange={(quality) => set({ quality })} format={(v) => `${Math.round(v * 100)}%`} ends={['Smaller file', 'Sharper']} disabled={options.format === 'png'} hint={options.format === 'png' ? 'Only for JPEG: a PNG keeps everything' : undefined} />
              </Setting>
              {choice === 'send' && (
                <Setting level="more">
                  <Toggle label="Small enough to send" checked={options.small} onChange={(small) => set({ small })} />
                </Setting>
              )}
              {(choice === 'home' || choice === 'shop' || choice === 'picture') && options.make !== 'kit' && (
                <Setting level="more">
                  <div className="pk-field-label pk-np-label">Size</div>
                  <ChoiceChips<'1' | '2'> ariaLabel="Size" value={options.detail === 2 ? '2' : '1'} onChange={(v) => set({ detail: v === '2' ? 2 : 1 })} columns={2} options={[{ value: '1', label: `Normal · ${project.canvas.dpi} dpi` }, { value: '2', label: `Extra sharp · ${project.canvas.dpi * 2} dpi`, hint: 'Four times the dots, slower' }]} />
                </Setting>
              )}
              {choice === 'home' && options.make !== 'flat' && (
                <Setting level="more">
                  <div className="pk-field-label pk-np-label">Paper in the printer</div>
                  <ChoiceChips<SheetId> ariaLabel="Paper in the printer" value={options.sheet} onChange={(sheet) => set({ sheet })} columns={2} options={(Object.keys(SHEETS) as SheetId[]).map((v) => ({ value: v, label: SHEETS[v].name }))} />
                </Setting>
              )}
              {choice === 'shop' && (
                <Setting level="more">
                  <Toggle label="Extra around the edges (bleed)" hint="3 mm past the cut, so that no white sliver shows" checked={options.bleed} onChange={(bleed) => set({ bleed })} />
                </Setting>
              )}
              {choice === 'shop' && (
                <Setting level="more">
                  <Toggle label={plan.outline ? 'Cutting line' : 'Cutting marks'} checked={options.marks} onChange={(marks) => set({ marks })} />
                </Setting>
              )}
              {!isPrint(choice) && (
                <Setting level="more">
                  <Toggle label="Table and card shadow" checked={options.table} onChange={(table) => set({ table })} />
                </Setting>
              )}
              <Setting level="more">
                <Toggle label="Light and camera as on screen" hint="Keeps the lamp colour, grain, darker corners and the camera look" checked={options.look === 'card'} onChange={(v) => set({ look: v ? 'card' : 'plain' })} />
              </Setting>
              {result && (
                <StickyNote seed="export-done" color="#d9f2c4">
                  Saved <b>{result.file}</b> ({fmtBytes(result.size)}) to your downloads.{' '}
                  <a href={result.url} download={result.file}>
                    Download again
                  </a>
                </StickyNote>
              )}
              {note && <p className="pk-dlg-hint" role="status">{note}</p>}
              {error && <p className="pk-dlg-error">Export failed: {error}</p>}
              </>
              )}
            </div>
          </div>
        )}
      </LevelScope>
    </Dialog>
  );
}
