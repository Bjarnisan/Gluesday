/**
 * The quick card (docs/MINIMAL_VERSION.md section 2): what is it for -> a finished card. No Next, no Apply; the card is
 * complete at every moment and can be saved from the first one.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react';
import { getAssetUrl } from '../assets/assetStore';
import { startEarly, takeCanvas } from '../engine/early';
import { engine } from '../engine/Engine';
import type { LevelId } from '../model/compositionRecipes';
import { STOCK } from '../model/occasions';
import type { Project } from '../model/types';
import { isImageFile, isProjectFile } from '../project/photos';
import { openLastCard, startNew, useLastCard } from '../project/lastCardQuestion';
import { sameCard, useStore } from '../state/store';
import { APP_LOGO_SEED, APP_NAME, Button, CutoutTitle, StickyNote } from '../ui/kit';
import { confirmBox, toast } from '../ui/project/overlays';
import { useOlderCard } from '../ui/version/VersionLine';
import { keptOld } from '../project/updateCard';
import { aboutLastCard, LastCardPicture, LastCardQuestion, useLastCardCheck } from '../ui/viewport/LastCardQuestion';
import { anotherColour, anotherOne, anotherShape, change, changeOccasion, greetingLang, partOf, replaceCard, setAskFirst, startCard, takeOff, withoutPlaces, wordsFor } from './actions';
import { MOST_PHOTOS, type QuickPhoto } from './composeCard';
import { openInFull, setStartView, useQuickEntry } from './entry';
import { MOST_LETTERS, photoIndex, photoOnPaper, photosOf, quickOf } from './meta';
import { FIXED } from './motifs';
import { splitWords } from './noteText';
import { keepCard, printCard, savePicture } from './output';
import { takePhoto } from './photo';
import { QuickStage, type StageApi } from './QuickStage';
import { LEVEL_NAMES, T } from './text';
import { themeById, tilesFor, type GreetingLang } from './themes';
import './quick.css';

const TILES = import.meta.glob<string>('./tiles/*.webp', { eager: true, query: '?url', import: 'default' });
/** Pictures of the cards, made by tests/quick/tiles.mjs. */
const tile = (theme: string, level: LevelId, lang: GreetingLang = 'en'): string | null => TILES[`./tiles/${theme}-${level}${level === 'weekend' && lang === 'nb' ? '-nb' : ''}.webp`] ?? null;

const LEVELS = Object.keys(LEVEL_NAMES) as LevelId[];
const REDRAW_MS = 600;
const LANG_KEY = 'gluesday.greetings';
const rememberedLang = (): GreetingLang => {
  try {
    const v = localStorage.getItem(LANG_KEY);
    if (v === 'nb' || v === 'en') return v;
  } catch { /* private window */ }
  return greetingLang();
};

/** (thumb '': it is still to be made, thumbLater) */
interface Kept { project: Project; thumb: string }
/** The small picture of a card that was put aside in the first seconds of a first start: made when all that a file is made with is there. */
async function thumbLater(project: Project): Promise<string> {
  const picture = await engine.exportBitmap(150 / project.canvas.widthPx, project, 'preview');
  const c = document.createElement('canvas');
  c.width = picture.width;
  c.height = picture.height;
  c.getContext('2d')!.drawImage(picture, 0, 0);
  picture.close();
  return c.toDataURL('image/jpeg', 0.85);
}

const viewCanvas = (): HTMLCanvasElement => {
  const c = takeCanvas('q-canvas');
  c.setAttribute('aria-hidden', 'true');
  return c;
};

export function QuickApp() {
  const view = useQuickEntry((s) => s.view);
  return view === 'ask' ? <AskStart /> : <Quick />;
}

function Top(props: { children?: ReactNode }) {
  return (
    <header className="q-top">
      <CutoutTitle text={APP_NAME} seed={APP_LOGO_SEED} size={24} />
      <nav aria-label={APP_NAME}>{props.children}</nav>
    </header>
  );
}
const Link = (props: { onClick: () => void; children: ReactNode; disabled?: boolean }) => <button type="button" className="q-link" disabled={props.disabled} onClick={props.onClick}>{props.children}</button>;

function AskStart() {
  const last = useLastCard((s) => s.ask);
  useLastCardCheck(!!last);
  // (when the question has been painted: that comes first)
  useEffect(() => {
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => { frame = 0; startEarly(); }); });
    return () => cancelAnimationFrame(frame);
  }, []);
  // a card was opened here (the last one, or a file dropped on the page): shown in the view that can
  const loaded = useStore((s) => s.loaded);
  useEffect(() => {
    if (loaded.kind !== 'new') useQuickEntry.setState({ view: quickOf(useStore.getState().project) ? 'quick' : 'full' });
  }, [loaded]);
  const choice = (view: 'quick' | 'full', title: string, about: string, picture: ReactNode) => (
    <button type="button" className="q-start" onClick={() => { startNew(); setStartView(view); }}>
      <span className="q-start-picture" aria-hidden>{picture}</span>
      <strong>{title}</strong>
      <span>{about}</span>
    </button>
  );
  const img = (theme: string, level: LevelId) => <img src={tile(theme, level) ?? undefined} alt="" />;
  return (
    <div className="quick q-ask">
      <Top />
      <main>
        <h1 className="q-title">{T.askTitle}</h1>
        <div className="q-starts">
          {last && (
            <button type="button" className="q-start q-last" onClick={() => void openLastCard()}>
              <span className="q-start-picture" aria-hidden><LastCardPicture src={last.picture} /></span>
              <strong>{T.askLast}</strong>
              <span>{last.card.name}</span>
              <span>{last.opening ? T.askLastOpening : last.card.kind === 'file' ? T.askLastFile : aboutLastCard(last.card)}</span>
            </button>
          )}
          {choice('quick', T.askQuick, T.askQuickAbout, <>{img('birthday', 'weekend')}</>)}
          {choice('full', T.askFull, T.askFullAbout, <>{img('wedding', 'god')}{img('christmas', 'master')}{img('new-baby', 'daycare')}</>)}
        </div>
        {last && <p className="q-under"><Link onClick={() => useStore.getState().openDialog('open-project')}>{T.askCards}</Link></p>}
        <p className="q-under">{T.askLater}</p>
      </main>
    </div>
  );
}

function Quick() {
  const project = useStore((s) => s.project);
  const loaded = useStore((s) => s.loaded);
  const canUndo = useStore((s) => s.past.length > 0);
  const q = useMemo(() => quickOf(project), [project]);
  const [canvas, setCanvas] = useState(viewCanvas);
  const [picking, setPicking] = useState(!q);
  /** "Open your last card?" has the place of the first page, or may still get it. */
  const lastFirst = useLastCard((s) => s.waiting || !!s.ask);
  /** The next occasion makes a new card, not another version of the open one. */
  const [fresh, setFresh] = useState(!q);
  const [lang, setLang] = useState(rememberedLang);
  const [picked, setPicked] = useState<string | null>(null);
  const [kept, setKept] = useState<Kept[]>([]);
  const [saved, setSaved] = useState<string | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  /** Photos taken in for the card that is made next. */
  const carried = useRef<QuickPhoto[]>([]);
  /** How many photos were just taken in while the occasion is chosen: said under the tiles. */
  const [took, setTook] = useState(0);
  /** Where a photo dropped now goes, for photos that are ready later: the card, or the next one (`waits`). */
  const screen = useRef({ waits: !q || (picking && fresh), picking });
  screen.current = { waits: !q || (picking && fresh), picking };
  /** The photo that the next chosen file takes the place of; null = the file is one more. */
  const instead = useRef<number | null>(null);
  const stage = useRef<StageApi>(null);
  /** The card's picture from before the tiles took its place on the screen. */
  const lastLook = useRef('');
  const words = useRef<HTMLTextAreaElement>(null);
  const chooser = useRef<HTMLInputElement>(null);

  // (another canvas when the graphics card was restarted and the old one stays dead)
  useEffect(() => engine.onDeadCanvas?.(() => setCanvas(viewCanvas())), []);
  // the engine warms up while the occasion is chosen
  useEffect(() => {
    engine.attach(canvas);
    engine.setRenderOn(true);
    return () => engine.detach();
  }, [canvas]);

  // a card was opened or restored: one of ours is shown here, any other one needs the full app
  const seq = useRef(loaded.seq);
  useEffect(() => {
    if (seq.current === loaded.seq) return;
    seq.current = loaded.seq;
    // what was kept beside the card before belongs to that card
    setKept([]);
    carried.current = [];
    setTook(0);
    if (quickOf(useStore.getState().project)) { setPicking(false); setFresh(false); setPicked(null); setSaved(null); }
    else if (loaded.kind !== 'new') useQuickEntry.setState({ view: 'full' });
  }, [loaded]);

  const keep = useCallback((): Kept => ({ project: useStore.getState().project, thumb: stage.current?.thumb() || lastLook.current }), []);
  const putKept = useCallback((k: Kept): void => {
    setKept((list) => [k, ...list.filter((x) => x.project !== k.project)].slice(0, 8));
    // (without one the card can still be brought back)
    if (!k.thumb) void thumbLater(k.project).then((thumb) => setKept((list) => list.map((x) => (x.project === k.project && !x.thumb ? { ...x, thumb } : x))), (e: unknown) => console.warn('no small picture', e));
  }, []);
  useEffect(() => setAskFirst(async () => {
    const old = keep();
    const yes = await confirmBox({ title: T.changedTitle, message: T.changedAsk, confirmLabel: T.changedYes, cancelLabel: T.changedNo });
    if (yes) putKept(old);
    return yes;
  }), [keep, putKept]);

  // any change to the card: what was said about the saved one no longer holds
  useEffect(() => setSaved(null), [project]);
  useEffect(() => {
    if (picked && picked !== 'card' && !partOf(project, picked)) setPicked(null);
  }, [project, picked]);

  const giveFocus = (): void => {
    // not on a touch screen: the keyboard would cover the card
    if (!matchMedia('(pointer: coarse)').matches) requestAnimationFrame(() => { words.current?.focus(); words.current?.select(); });
  };
  const pickOccasion = async (theme: string): Promise<void> => {
    if (!q || fresh) {
      startCard({ theme, skill: q && !fresh ? q.skill : 'weekend', lang, photos: carried.current });
      setKept([]);
      carried.current = [];
    } else if (theme !== q.theme) {
      const old = keep();
      if (!(await changeOccasion(theme))) return;
      putKept(old);
    }
    setPicked(null);
    setTook(0);
    setFresh(false);
    setPicking(false);
    giveFocus();
  };

  /** New photos join those that are there; when the card is full, or one is to be replaced, they take its place. */
  const usePhotos = async (files: readonly File[], at: number | null = null): Promise<void> => {
    if (!files.length) return;
    startNew(); // (a photo dropped on the question about the last card is for a new one)
    setWorking(T.photoBusy);
    const still = sameCard();
    /** Where new photos go among `had`, and how many fit. */
    const slot = (had: readonly QuickPhoto[]): { from: number; room: number } => {
      const own = at !== null && at < had.length, from = own ? at : Math.min(had.length, MOST_PHOTOS - 1);
      return { from, room: own ? 1 : MOST_PHOTOS - from };
    };
    try {
      const { room } = slot(screen.current.waits ? carried.current : photosOf(useStore.getState().project));
      const pictures = files.filter(isImageFile), taken: QuickPhoto[] = [];
      for (const f of pictures.slice(0, room)) { const p = await takePhoto(f); if (p) taken.push(p); }
      if (!taken.length) { toast(T.notAPhoto, 'warn'); return; }
      if (pictures.length > room) toast(T.photoTooMany, 'ok', 6000);
      // looking at them can take 20 s: where they go, and what is there, is read now. A card opened meanwhile did not
      // ask for them (one made here meanwhile did)
      if (!still() && useStore.getState().loaded.kind !== 'new') return;
      const into = (had: readonly QuickPhoto[]): QuickPhoto[] => {
        const { from, room: n } = slot(had), put = taken.slice(0, n);
        return [...had.slice(0, from), ...put, ...had.slice(from + put.length)];
      };
      const { waits } = screen.current;
      if (waits) carried.current = into(carried.current);
      else await change((input) => ({ photos: into(input.photos ?? []), edits: withoutPlaces(input.edits) }), taken.length > 1 ? 'Photos' : 'Photo');
      if (screen.current.picking) setTook(waits ? carried.current.length : photosOf(useStore.getState().project).length);
    } catch (e) {
      toast((e as Error).message, 'warn');
    } finally {
      setWorking(null);
    }
  };
  const another = async (): Promise<void> => {
    const old = keep();
    setPicked(null);
    if (await anotherOne()) putKept(old);
  };
  const bring = (k: Kept): void => {
    const now = keep();
    if (!replaceCard(k.project, 'Earlier card')) return;
    setKept((list) => list.map((x) => (x === k ? now : x)));
    setPicked(null);
  };
  const out = async (how: 'save' | 'print'): Promise<void> => {
    if (working) return;
    setWorking(T.saving);
    try {
      if (how === 'print') await printCard(useStore.getState().project);
      else {
        const shown = useStore.getState().project;
        const file = await savePicture(shown);
        setPicked(null);
        // "saved" is said of the card on screen only: one changed meanwhile is saved again
        if (file && (await keepCard(shown))) setSaved(file);
        else toast(T.saveChanged, 'warn');
      }
    } catch {
      toast(how === 'print' ? T.printFailed : T.saveFailed, 'error');
    } finally {
      setWorking(null);
    }
  };
  const act: Act = {
    choose: (at) => { instead.current = at; chooser.current?.click(); },
    write: () => { words.current?.focus(); words.current?.select(); },
    noPhoto: (at) => void (q && change({ photos: at === null ? [] : photosOf(project).filter((_, i) => i !== at), edits: withoutPlaces(q.edits) }, 'No photo')),
    whole: (at) => {
      const photos = photosOf(project), photo = photos[at];
      if (photo && q) void change({ photos: photos.map((p, i) => (i === at ? { ...p, whole: !p.whole } : p)), edits: withoutPlaces(q.edits) }, photo.whole ? T.photoCut : T.photoWhole);
    },
  };
  const off = (role: string): void => {
    if (photoIndex(role) >= 0) act.noPhoto(photoIndex(role));
    else if (role === 'note') void change({ words: splitWords(q?.words ?? '').head }, 'No note');
    else if (role.startsWith('words')) void change({ words: '' }, 'No words');
    else takeOff(role);
    setPicked(null);
    stage.current?.focus('card');
  };

  const keys = (e: KeyboardEvent): void => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) useStore.getState().undo();
    else if (k === 'y' || (k === 'z' && e.shiftKey)) useStore.getState().redo();
    else return;
    e.preventDefault();
  };
  const drops = {
    onDragOver: (e: DragEvent) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setOver(true); } },
    onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); },
    onDrop: (e: DragEvent) => {
      setOver(false);
      const files = [...e.dataTransfer.files];
      if (!files.length || files.some(isProjectFile)) return; // a saved card is opened by the app itself
      e.preventDefault();
      void usePhotos(files);
    },
  };

  const file = (
    <input ref={chooser} type="file" accept="image/*" multiple hidden onChange={(e) => { void usePhotos([...(e.target.files ?? [])], instead.current); instead.current = null; e.target.value = ''; }} />
  );

  if (picking || !q) {
    return (
      <div className={`quick ${over ? 'is-over' : ''}`} {...drops} onKeyDown={keys}>
        <Top>
          {q && !fresh && <Link onClick={() => setPicking(false)}>{T.backToCard}</Link>}
          <Link onClick={() => useStore.getState().openDialog('open-project')}>{T.made}</Link>
          <Link onClick={() => setStartView('full')}>{T.full}</Link>
        </Top>
        {lastFirst && !q ? <main className="q-lastcard"><LastCardQuestion /></main> : <Pick lang={lang} now={q && !fresh ? q.theme : null} onPick={(t) => void pickOccasion(t)} />}
        <p className="q-under" role="status">{working ?? (took > 1 ? T.photosReady : took ? T.photoReady : '')}</p>
      </div>
    );
  }

  const occasion = themeById(q.theme).occasion;
  return (
    <div className={`quick q-make ${over ? 'is-over' : ''}`} {...drops} onKeyDown={keys}
      onPaste={(e) => { const f = [...e.clipboardData.files].filter(isImageFile); if (f.length) { e.preventDefault(); void usePhotos(f); } }}>
      <Top>
        <Link onClick={() => { lastLook.current = stage.current?.thumb() ?? ''; setFresh(false); setPicking(true); }}>{T.other}</Link>
        <Link onClick={openInFull}>{T.openFull}</Link>
      </Top>
      {file}
      <main className="q-work">
        <h1 className="q-spoken">{T.describe(occasion.name, LEVEL_NAMES[q.skill], (q.words ?? q.greeting).replace(/\s+/g, ' '))}</h1>
        <section className="q-middle">
          <QuickStage
            ref={stage} project={project} canvas={canvas} picked={picked} onPick={setPicked} onTakeOff={off}
            first={q.take === 0 && q.words === undefined && !q.photos ? tile(q.theme, 'weekend', q.lang) : null}
            describe={T.describe(occasion.name, LEVEL_NAMES[q.skill], (q.words ?? q.greeting).replace(/\s+/g, ' '))}
          />
        </section>
        <aside className="q-side">
          {!picked && !saved && <OlderNote />}
          {picked && <Actions role={picked} project={project} act={act} off={off} />}
          {kept.length > 0 && (
            <div className="q-kept" role="group" aria-label={T.earlier}>
              {kept.map((k, i) => <button key={k.thumb.length + ':' + i} type="button" aria-label={T.earlierCard(i + 1)} title={T.earlierCard(i + 1)} onClick={() => bring(k)}>{k.thumb && <img src={k.thumb} alt="" />}</button>)}
            </div>
          )}
        </aside>
        <div className="q-row">
          <Button size="lg" onClick={() => void another()}>{T.another}</Button>
          <Button size="lg" disabled={!canUndo} onClick={() => useStore.getState().undo()}>{T.undo}</Button>
        </div>
        <section className="q-right">
          {saved ? (
            <Saved file={saved} print={() => void out('print')} again={() => { setFresh(true); setPicking(true); }} close={() => { setSaved(null); act.write(); }} />
          ) : (
            <>
              <div className="q-sheet">
                <Words ref={words} project={project} lang={lang} setLang={(l) => { setLang(l); try { localStorage.setItem(LANG_KEY, l); } catch { /* private window */ } }} />
                <Photo project={project} busy={working === T.photoBusy} act={act} />
                <Makers theme={q.theme} skill={q.skill} pick={(skill) => void change({ skill, edits: withoutPlaces(q.edits), letters: 0 }, LEVEL_NAMES[skill])} />
              </div>
              <div className="q-out">
                <Button variant="primary" size="lg" disabled={!!working} onClick={() => void out('save')}>{T.save}</Button>
                <button type="button" className="q-print" disabled={!!working} onClick={() => void out('print')}>{T.print}</button>
                <span role="status">{working === T.saving ? T.saving : ''}</span>
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}

function Pick(props: { lang: GreetingLang; now: string | null; onPick: (theme: string) => void }) {
  const { themes, soon } = useMemo(() => tilesFor(new Date()), []);
  const box = useRef<HTMLDivElement>(null);
  // arrow keys walk over the tiles as they lie
  const keys = (e: KeyboardEvent): void => {
    const all = [...box.current!.querySelectorAll('button')], own = document.activeElement as HTMLButtonElement, i = all.indexOf(own);
    if (i < 0) return;
    const middle = (b: HTMLElement): number => b.offsetLeft + b.offsetWidth / 2;
    // up and down: the nearest tile in the next row; the rows are not equally long
    const next = (way: 1 | -1): HTMLButtonElement | undefined => {
      const beyond = all.filter((b) => (b.offsetTop - own.offsetTop) * way > 10);
      const row = Math.min(...beyond.map((b) => b.offsetTop * way)) * way;
      return beyond.filter((b) => b.offsetTop === row).sort((a, b) => Math.abs(middle(a) - middle(own)) - Math.abs(middle(b) - middle(own)))[0];
    };
    const to = { ArrowRight: all[i + 1], ArrowLeft: all[i - 1], ArrowDown: next(1), ArrowUp: next(-1) }[e.key];
    if (!to) return;
    e.preventDefault();
    to.focus();
  };
  return (
    <main className="q-pick">
      <h1 className="q-title">{T.pickTitle}</h1>
      <div className="q-tiles" ref={box} role="group" aria-label={T.pickTitle} onKeyDown={keys}>
        {themes.map((t) => (
          <button key={t.occasion.id} type="button" className="q-tile" aria-current={props.now === t.occasion.id || undefined} onClick={() => props.onPick(t.occasion.id)}>
            <img src={tile(t.occasion.id, 'weekend', props.lang) ?? undefined} alt="" draggable={false} />
            <span>{t.occasion.name}</span>
            {soon === t.occasion.id && <em>{T.soon}</em>}
          </button>
        ))}
      </div>
    </main>
  );
}

function Words(props: { project: Project; lang: GreetingLang; setLang: (l: GreetingLang) => void; ref: React.Ref<HTMLTextAreaElement> }) {
  const q = quickOf(props.project)!;
  const shown = q.words ?? q.greeting;
  const [typed, setTyped] = useState<string | null>(null);
  const pending = useRef<{ text: string; timer: number } | null>(null);
  const commit = useCallback((): void => {
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    clearTimeout(p.timer);
    void change({ words: p.text }, 'Words').then(() => { if (!pending.current) setTyped(null); });
  }, []);
  useEffect(() => commit, [commit]);
  const type = (text: string): void => {
    setTyped(text);
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = { text, timer: window.setTimeout(commit, REDRAW_MS) };
  };
  const speak = (lang: GreetingLang): void => {
    props.setLang(lang);
    if (lang !== q.lang) void change({ lang, words: wordsFor(q.words, q.theme, q.theme, q.lang) }, 'Greeting');
  };
  const value = typed ?? shown;
  const noted = q.parts.some((p) => p.role === 'note');
  const hint = value.length >= MOST_LETTERS ? T.wordsFull : noted ? (splitWords(shown).head ? T.wordsNote : T.wordsAllNote) : T.wordsHint;
  return (
    <div className="q-field">
      <label htmlFor="q-words">{T.words}</label>
      <textarea id="q-words" ref={props.ref} rows={Math.min(3, value.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 40)), 0))} value={value} maxLength={MOST_LETTERS} aria-describedby="q-words-hint" spellCheck={false}
        onChange={(e) => type(e.target.value)} onBlur={commit} />
      <div className="q-hint">
        <span id="q-words-hint" role="status">{hint}</span>
        {q.words === undefined && (
          <span className="q-lang" role="group" aria-label={T.greetings}>
            {(['en', 'nb'] as const).map((l) => <button key={l} type="button" aria-pressed={q.lang === l} lang={l} onClick={() => speak(l)}>{T.languages[l]}</button>)}
          </span>
        )}
      </div>
    </div>
  );
}

/** at = which photo; null = one more (choose) or all of them (noPhoto). */
interface Act { choose: (at: number | null) => void; write: () => void; noPhoto: (at: number | null) => void; whole: (at: number) => void }

function Photo(props: { project: Project; busy: boolean; act: Act }) {
  const photos = photosOf(props.project), n = photos.length;
  const paper = n ? photoOnPaper(props.project) : 'fine';
  return (
    <div className="q-field" role="group" aria-labelledby="q-photo">
      <span className="q-label" id="q-photo">{n > 1 ? T.photos : T.photo}</span>
      {n ? (
        <div className="q-photo">
          {photos.map((p, i) => <img key={i} src={getAssetUrl(p.asset.id)} alt={p.asset.name} title={p.asset.name} />)}
          <div>
            {n < MOST_PHOTOS && <Link onClick={() => props.act.choose(null)}>{T.photoMore}</Link>}
            {n === 1 && <Link onClick={() => props.act.choose(0)}>{T.photoAnother}</Link>}
            <Link onClick={() => props.act.noPhoto(null)}>{n > 1 ? T.photosNone : T.photoNone}</Link>
          </div>
        </div>
      ) : (
        <button type="button" className="q-drop" onClick={() => props.act.choose(null)} aria-busy={props.busy}>{props.busy ? T.photoBusy : T.photoDrop}</button>
      )}
      <div className="q-hint" role="status">{n ? (props.busy ? T.photoBusy : paper === 'fine' ? '' : <strong>{paper === 'soft' ? T.photoSoft(n) : T.photoBlurred(n)}</strong>) : T.photoFine}</div>
    </div>
  );
}

function Makers(props: { theme: string; skill: LevelId; pick: (s: LevelId) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const keys = (e: KeyboardEvent): void => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const i = (LEVELS.indexOf(props.skill) + d + LEVELS.length) % LEVELS.length;
    props.pick(LEVELS[i]);
    (box.current!.children[i] as HTMLElement).focus();
  };
  return (
    <div className="q-field">
      <span className="q-label" id="q-who">{T.who}</span>
      <div className="q-makers" role="radiogroup" aria-labelledby="q-who" ref={box} onKeyDown={keys}>
        {LEVELS.map((l) => (
          <button key={l} type="button" role="radio" aria-checked={props.skill === l} tabIndex={props.skill === l ? 0 : -1} onClick={() => props.skill !== l && props.pick(l)}>
            <img src={tile(props.theme, l) ?? undefined} alt="" draggable={false} />
            <span>{LEVEL_NAMES[l]}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** An older card, told in this view's own way: a note beside it, and the same window as the full view has, with the card before and after. */
export function OlderNote() {
  const older = useOlderCard(), id = useStore((s) => s.project.id);
  // (read again when the window has closed: "Keep the old look" may just have been said there)
  useStore((s) => s.ui.dialog);
  if (!older || keptOld(id)) return null;
  return (
    <div className="q-actions q-older" role="group" aria-label={T.older}>
      <StickyNote>{T.older}</StickyNote>
      <Button size="lg" onClick={() => useStore.getState().openDialog('update-card')}>{T.olderShow}</Button>
    </div>
  );
}

function Actions(props: { role: string; project: Project; act: Act; off: (role: string) => void }) {
  const { role, act } = props;
  const q = quickOf(props.project)!;
  const part = partOf(props.project, role);
  const at = photoIndex(role), photo = photosOf(props.project)[at];
  const b = (label: string, on: () => void) => <Button key={label} size="lg" onClick={on}>{label}</Button>;
  if (role === 'card') {
    return (
      <div className="q-actions" role="group" aria-label={T.card}>
        <div className="q-colours">
          {themeById(q.theme).occasion.sets.map((s, i) => (
            <button key={i} type="button" aria-label={T.cardColour(i + 1)} title={T.cardColour(i + 1)} aria-pressed={q.set === i} style={{ background: STOCK[s.card] }} onClick={() => q.set !== i && void change({ set: i }, 'Card colour')} />
          ))}
        </div>
        <StickyNote>{T.cardHint}</StickyNote>
      </div>
    );
  }
  if (!part) return null;
  return (
    <div className="q-actions" role="group" aria-label={part.label}>
      {at >= 0
        ? [b(T.photoAnother, () => act.choose(at)), ...(photo?.cutout ? [b(photo.whole ? T.photoCut : T.photoWhole, () => act.whole(at))] : []), b(T.takeOff, () => props.off(role))]
        : role === 'note'
          ? [b(T.write, act.write)]
        : role.startsWith('words')
          ? [b(T.write, act.write), b(T.letters, () => void change({ letters: (q.letters ?? 0) + 1 }, T.letters)), b(T.colours, () => void change({ ink: (q.ink ?? 0) + 1 }, T.colours))]
          : [b(T.shape, () => void anotherShape(role)), ...(FIXED[part.shape ?? ''] ? [] : [b(T.colour, () => void anotherColour(role))]), b(T.takeOff, () => props.off(role))]}
      <StickyNote>{T.dragHint}</StickyNote>
    </div>
  );
}

function Saved(props: { file: string; print: () => void; again: () => void; close: () => void }) {
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => head.current?.focus(), []);
  return (
    <div className="q-sheet q-saved">
      <h2 tabIndex={-1} ref={head}>{T.savedTitle}</h2>
      <p>{T.savedWhere}<br /><b>{props.file}</b></p>
      <Button size="lg" onClick={props.print}>{T.print}</Button>
      <Button size="lg" onClick={props.again}>{T.makeAnother}</Button>
      <Button size="lg" onClick={openInFull}>{T.keepWorking}</Button>
      <p className="q-hint">{T.keepWorkingAbout}</p>
      <Link onClick={props.close}>{T.backToCard}</Link>
    </div>
  );
}
