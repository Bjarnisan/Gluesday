/**
 * The photo that is being taken, outside any window: the dialog (ui/PhotoDialog.tsx) can be closed and opened again while it develops,
 * and one can go on working on the card. One at a time. Nothing of it is part of the card, so there is nothing to undo.
 */
import { create } from 'zustand';
import type { PixelImage } from '../../engine/renderModes';
import { GpuLostError, redoIfLost } from '../../gpu/loss';
import type { Left } from '../../mech/left';
import { useMech } from '../../mech/state';
import { asRectangle } from '../../model/cardShapes';
import { groupIndex } from '../../model/groups';
import type { Project } from '../../model/types';
import { isPopup, usePopupOpen } from '../../popup/left';
import { workSurfaceForCanvas, type WorkSurface } from '../../render/workSurface';
import { useStore } from '../../state/store';
import { thetaNow, useCardView, type CardPose } from '../../ui/pages/card3d/cardView';
import { nominalTarget } from '../../ui/pages/card3d/folded';
import { layerWorldBox } from '../../ui/viewport/geometry';
import { ANGLES, anglesOf, shotSize, type CardShot, type PhotoAngle } from './camera';
import { casual } from './casual';
import { deviceOf } from './device';
import { wordsFor } from './redraw/words';
import type { Scene } from './redraw/real';
import type { PhotoStudio } from './session';
import { RESTARTED } from './take';

export type QualityId = 'quick' | 'good' | 'best';
/** `long`: pixels along the long side. `samples`: light samples for every pixel. */
export const QUALITIES: readonly { id: QualityId; name: string; long: number; samples: number }[] = [
  { id: 'quick', name: 'Quick', long: 2000, samples: 200 },
  { id: 'good', name: 'Good', long: 3000, samples: 600 },
  { id: 'best', name: 'Very best', long: 3000, samples: 1200 },
];

const PREVIEW = { long: 520, samples: 40 };

/** The shape of the picture: 3 to 4 like any camera, lying down for a card that is wider than high; or just the card. */
export function pictureSize(angle: PhotoAngle, w: number, h: number, long: number): { width: number; height: number } {
  const ratio = angle.id === 'card' ? Math.min(w, h) / Math.max(w, h) : 0.75, short = Math.max(8, Math.round(long * ratio));
  return w > h ? { width: long, height: short } : { width: short, height: long };
}

/** "about 40 seconds", "about 6 minutes", "about 3 hours" (a slow graphics card). */
export function aboutTime(ms: number): string {
  const s = ms / 1000;
  if (s < 8) return 'a few seconds';
  if (s < 90) return `about ${Math.round(s / 10) * 10 || 10} seconds`;
  if (s < 5400) return `about ${Math.round(s / 60)} minutes`;
  return `about ${Math.round(s / 3600)} hours`;
}

export interface PhotoJob {
  phase: 'closed' | 'opening' | 'ready' | 'taking' | 'done' | 'failed';
  angle: string;
  /** How a card that folds stands or lies; null: this one is a single sheet. */
  shot: CardShot | null;
  /** The card is an advent calendar, and that is what lies on the table. */
  calendar: boolean;
  quality: QualityId;
  /** "Things on the table" (things/): off unless asked for. */
  things: boolean;
  /** A wall close behind a card that stands (places/behind.ts): off unless asked for. */
  wall: boolean;
  /** "Another shot": how the camera is held this time (casual.ts), 0 is the card's own way. */
  take: number;
  /** Small pictures of the ready angles, as they come. */
  previews: Record<string, PixelImage>;
  /** What stands in for them until then: the card as the program draws it, seen from there (sketch.ts). */
  sketches: Record<string, PixelImage>;
  /** The photo, or as much of it as there is. */
  picture: PixelImage | null;
  progress: { share: number; leftMs: number | null; /** What is being got ready before the light (the hot glue being laid). */ doing?: string };
  /** What went wrong, or what to know about the picture. */
  note: string | null;
  /** For "Make it more real" (redraw/): where the picture shows photos, and what to say about the scene. Of the photo that was taken. */
  scene: Scene;
  /** Pixel samples per ms on this computer; null = not measured yet. */
  speed: number | null;
}

const NO_MASKS = { keep: null, card: null, edges: null, print: null };

export const usePhoto = create<PhotoJob>(() => ({ phase: 'closed', angle: ANGLES[0].id, shot: null, calendar: false, quality: 'good', things: false, wall: false, take: 0, previews: {}, sketches: {}, picture: null, progress: { share: 0, leftMs: null }, note: null, scene: { ...NO_MASKS, words: '' }, speed: null }));
const set = usePhoto.setState, get = usePhoto.getState;

let card: Project | null = null;
/** The card in the program that `card` was made from. */
let given = '';
let studio: PhotoStudio | null = null;
/** The dialog is on screen. */
let watched = false;
/** What is being drawn now: a preview or the photo. */
let work: { stop: AbortController; done: Promise<void> } | null = null;
let enough = false;
const KEY = 'gluesday:photo';

/** What went wrong, in our own words; what the browser says about it goes to the console. */
const message = (e: unknown): string => {
  if (e instanceof GpuLostError || (e instanceof Error && e.name === 'Error')) return e.message;
  console.warn('photo:', e);
  return 'Something on this computer got in the way.';
};
/** The mat this card lies on in the straight-down view (ui/viewport/workSurfaceView.ts). */
const deskOf = (p: Project): WorkSurface => workSurfaceForCanvas(p.canvas, p.desk?.left ? 'left' : 'right', useStore.getState().ui.theme);
const sizeOf = (p: Project, a: PhotoAngle, long: number): { width: number; height: number } => pictureSize(a, ...shotSize(get().calendar ? asRectangle(p) : p, get().shot), long);
/** Where the words on the card are, mm. */
export const wordsOn = (p: Project): number[][] => p.layers.filter((l) => l.kind === 'text' && groupIndex(p).visible(l)).flatMap((l) => {
  const b = layerWorldBox(p, l), mm = 25.4 / p.canvas.dpi;
  return b ? [[b.x0 * mm, b.y0 * mm, b.x1 * mm, b.y1 * mm]] : [];
});
/** The ready angles for this card, the chosen one first. */
const angles = (): PhotoAngle[] => [...anglesOf(get().shot)].sort((x, y) => Number(y.id === get().angle) - Number(x.id === get().angle));

/** A card that folds is photographed as it is looked at now, as far open as it was drawn; from its pages, standing. */
export function shotNow(p: Project): CardShot | null {
  if (isPopup(p)) return { pose: 'open', angle: (usePopupOpen.getState().open * Math.PI) / 2, fold: 'top', popup: true };
  if (!p.opening) return null;
  const pose = useCardView.getState().pose ?? 'standing', drawn = useCardView.getState().pose === 'standing' ? thetaNow() : 0;
  return drawn > 0.4 && Math.abs(drawn - nominalTarget(pose, p.opening.fold)) > 0.02 ? { pose, angle: drawn, fold: p.opening.fold } : { pose, fold: p.opening.fold };
}

/** The card as it was left: doors stand open as far as they do on screen, and one that is off while somebody works behind it hangs there wide open. */
async function whole(p: Project): Promise<{ project: Project; doors: Left }> {
  const { left } = useMech.getState();
  if (!Object.keys(left).length && !p.layers.some((l) => l.moves && (l.moves.off || l.moves.up))) return { project: p, doors: {} };
  const [{ asLeft }, { geoOf }, { engine }] = await Promise.all([import('../../mech/left'), import('../../mech/art'), import('../../engine/Engine')]);
  await engine.whenIdle();
  return asLeft(p, geoOf(engine, p), left);
}
/** The card and how its moving parts were left: another photo of the same is one of the same scene. */
const stamp = (p: Project): string => JSON.stringify([p, useMech.getState().left]);

/** Before the first light: the pieces in full detail, the hot glue laid (60 to 100 s on an RTX 3080, the most where there is hot glue). */
const READY_MS = 60000;
/** A small picture keeps the graphics card waiting between its passes: a photo goes this much faster (15 000 against 26 000 dots a ms). */
const SMALL = 1.7;
/** How long a photo takes here, ms. */
export function guessMs(q: QualityId, speed: number | null, most = Infinity): number | null {
  const s = QUALITIES.find((x) => x.id === q)!, long = Math.min(s.long, most);
  return speed ? READY_MS + (long * long * 0.75 * s.samples) / speed : null;
}

/** Opens a studio like the one that is (or is being) used: after a restart of the graphics card a new one is needed. */
let reopen: (() => Promise<PhotoStudio>) | null = null;

/** The studio there is, or a new one. */
async function live(signal: AbortSignal): Promise<PhotoStudio> {
  if (studio) return studio;
  const s = await reopen!();
  if (signal.aborted) {
    s.close();
    throw new DOMException('cancelled', 'AbortError');
  }
  if (get().shot) s.pose(get().shot!);
  return (studio = s);
}

/** As films do (gpu/loss.ts): after a restart of the graphics card once more from the start, by itself; the second time says so. */
const again = <T,>(job: () => Promise<T>, signal?: AbortSignal): Promise<T> =>
  redoIfLost('photo', job, {
    signal,
    keep: true,
    said: (e) => e instanceof Error && e.message === RESTARTED,
    before: async () => {
      studio?.close();
      studio = null;
    },
  });

/** The dialog opens: a photo under way or just taken is shown again, else the card as it is now is laid on the table. */
export async function openPhoto(project: Project): Promise<void> {
  watched = true;
  if (get().phase === 'taking' || get().phase === 'done' || get().phase === 'opening') return;
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { angle?: string; quality?: string; things?: boolean; wall?: boolean } | null;
    if (kept) set({ angle: ANGLES.find((a) => a.id === kept.angle)?.id ?? ANGLES[0].id, quality: QUALITIES.find((q) => q.id === kept.quality)?.id ?? 'good', things: kept.things === true, wall: kept.wall === true });
  } catch {
    /* storage blocked: the first ones */
  }
  set({ calendar: !!project.advent, shot: project.advent ? null : shotNow(project), take: 0 });
  await layOut(project);
}

/** Which laying-out is the last one asked for. */
let laid = 0;

async function layOut(project: Project): Promise<void> {
  closeStudio();
  const turn = ++laid;
  given = stamp(project);
  card = structuredClone(project);
  if (!project.advent) set({ calendar: false });
  const { shot, calendar } = get();
  if ((calendar || !(project.opening || isPopup(project))) !== !shot) set({ shot: calendar ? null : shotNow(project) });
  if (!anglesOf(get().shot).some((a) => a.id === get().angle)) set({ angle: ANGLES[0].id });
  set({ phase: 'opening', previews: {}, sketches: {}, picture: null, note: null });
  try {
    const mine = given, { project: hung, doors } = await whole(card);
    if (mine !== given) return;
    card = hung;
    void sketchAll(card);
    const { openStudio } = await import('./session');
    const laidOut = card;
    reopen = () => openStudio(laidOut, undefined, deskOf(laidOut), get().shot, calendar ? {} : doors, calendar);
    const s = await again(reopen);
    // (the calendar or the card was chosen meanwhile: that one is on its way)
    if (turn !== laid) return s.close();
    if (!watched) return s.close(), set({ phase: 'closed' });
    studio = s;
    if (get().shot) s.pose(get().shot!); // (chosen anew meanwhile)
    set({ phase: 'ready' });
    void lookAround();
  } catch (e) {
    if (turn === laid) set({ phase: 'failed', note: message(e) });
  }
}

/** The frame is never empty: something to look at while the light is worked out. */
async function sketchAll(p: Project): Promise<void> {
  // (a card that is not one sheet lying there: the frame says that it is being folded up)
  if (get().shot || get().calendar) return;
  try {
    const { flatCard, sketch, lightFrom } = await import('./sketch'), flat = await flatCard(p, 700), { take } = get(), [w, h] = shotSize(p, null), words = wordsOn(p), lightX = lightFrom(p)[0];
    for (const a of angles()) {
      if (card !== p || get().take !== take) return;
      const size = sizeOf(p, a, PREVIEW.long), px = sketch(p, flat, casual(a, p.id, take, { w, h, aspect: size.width / size.height, words, lightX }), size, deskOf(p).mat);
      set((o) => ({ sketches: { ...o.sketches, [a.id]: px } }));
      await new Promise((res) => setTimeout(res, 0));
    }
  } catch {
    /* the frame says in words what is going on */
  }
}

function closeStudio(): void {
  work?.stop.abort();
  work = null;
  const s = studio;
  studio = null;
  s?.close();
}

/** Runs one job on the studio after the one before it has let go. */
async function only(job: (signal: AbortSignal) => Promise<void>): Promise<void> {
  const before = work, stop = new AbortController();
  before?.stop.abort();
  const mine = { stop, done: (async () => { await before?.done.catch(() => undefined); if (!stop.signal.aborted) await job(stop.signal); })() };
  work = mine;
  try {
    await mine.done;
  } finally {
    if (work === mine) work = null;
  }
}

/** The best this computer has shown: short jobs only show their overhead, and so do the first passes of a small picture. */
const measure = (p: { speed: number; samples: number }): void => {
  if (p.samples >= 10 && p.speed * SMALL > (get().speed ?? 0)) set({ speed: p.speed * SMALL });
};

/** Small pictures of all the angles, the chosen one first. */
async function lookAround(): Promise<void> {
  const p = card;
  if (!studio || !p) return;
  try {
    await only((signal) => again(async () => {
      const s = await live(signal);
      for (const a of angles()) {
        if (get().previews[a.id]) continue;
        const size = sizeOf(p, a, PREVIEW.long);
        const { things, wall, take } = get(), px = await s.take(a, { ...size, samples: PREVIEW.samples, things, wall, take: { n: take, words: wordsOn(p) } }, { signal, progress: measure });
        // (finished in the same moment as it was given up: it is of the card as it stood before)
        if (signal.aborted) return;
        if (things !== get().things || wall !== get().wall || take !== get().take) return;
        set((o) => ({ previews: { ...o.previews, [a.id]: px } }));
      }
    }, signal));
  } catch (e) {
    if ((e as Error).name !== 'AbortError' && card === p) set({ phase: 'failed', note: message(e) });
  }
}

const remember = (): void => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ angle: get().angle, quality: get().quality, things: get().things, wall: get().wall }));
  } catch {
    /* storage blocked */
  }
};

export function chooseAngle(id: string): void {
  set({ angle: id });
  remember();
  if (get().phase === 'ready' && !get().previews[id]) void lookAround();
}

/** The card is stood up, opened or shut for the photo. */
export function choosePose(pose: CardPose): void {
  if (!card?.opening || get().shot?.popup || get().shot?.pose === pose) return;
  const now = shotNow(card), shot: CardShot = now?.pose === pose ? now : { pose, fold: card.opening.fold };
  set({ shot, previews: {} });
  if (!anglesOf(shot).some((a) => a.id === get().angle)) set({ angle: ANGLES[0].id });
  studio?.pose(shot);
  if (get().phase === 'ready') void lookAround();
}

/** The calendar with its doors, or the card it is made from. */
export function chooseCalendar(calendar: boolean): void {
  if (calendar === get().calendar || !card?.advent) return;
  set({ calendar });
  void layOut(useStore.getState().project);
}

/** "Another shot": the camera is held differently, from everywhere (or as it was before). */
export function anotherShot(step: 1 | -1 = 1): void {
  if (get().phase !== 'ready' || !card) return;
  set({ take: Math.max(0, get().take + step), previews: {}, sketches: {} });
  void sketchAll(card);
  void lookAround();
}

/** The window will open like this (the Ray traced view asks for a better picture of what it shows). A photo on its way or just taken stays. */
export function aimPhoto(angle: string, quality: QualityId): void {
  if (get().phase !== 'closed') return;
  set({ angle, quality });
  remember();
}

export function chooseQuality(quality: QualityId): void {
  set({ quality });
  remember();
}

export function chooseThings(things: boolean): void {
  set({ things, previews: {} });
  remember();
  if (get().phase === 'ready') void lookAround();
}

export function chooseWall(wall: boolean): void {
  set({ wall, previews: {} });
  remember();
  if (get().phase === 'ready') void lookAround();
}

export async function takePhoto(): Promise<void> {
  const p = card;
  if (!studio || !p || get().phase !== 'ready') return;
  const angle = angles()[0], q = QUALITIES.find((x) => x.id === get().quality)!;
  const size = sizeOf(p, angle, angle.clean ? q.long : Math.min(q.long, deviceOf(p).long));
  enough = false;
  const guess = guessMs(q.id, get().speed, angle.clean ? undefined : deviceOf(p).long);
  set({ phase: 'taking', picture: null, note: null, scene: { ...NO_MASKS, words: wordsFor(p, angle.clean) }, progress: { share: 0, leftMs: guess } });
  // (the computer should not fall asleep over it; a browser that does not know this just goes on)
  const awake = await (navigator as { wakeLock?: { request(k: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen').catch(() => null);
  let partly: unknown;
  try {
    await only(async (signal) => {
      const picture = await again(async () => (await live(signal)).take(angle, { ...size, samples: q.samples, things: get().things, wall: get().wall, take: { n: get().take, words: wordsOn(p) } }, {
        signal,
        enough: () => enough,
        progress: (o) => {
          set({ progress: { share: o.samples / o.of, leftMs: o.leftMs ?? get().progress.leftMs, doing: o.doing } });
        },
        look: (px) => set({ picture: px }),
        mask: (masks) => set((o) => ({ scene: { ...o.scene, ...masks } })),
      // (part of the photo is there already: it is kept as it is, not begun again)
      }).catch((e: unknown) => {
        if (!get().picture) throw e;
        partly = e;
        return null;
      }), signal);
      if (!picture) throw partly;
      set({ phase: 'done', picture, progress: { share: 1, leftMs: 0 } });
      if (!watched) useStore.getState().setUi({ status: 'Your photo is ready: View > Take a photo…' });
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') {
      set({ phase: studio ? 'ready' : 'closed', picture: null });
      // (the photo had stopped the small pictures: on with them)
      if (studio && card === p && watched) void lookAround();
    }
    else if (get().picture) set({ phase: 'done', note: `It stopped early (${message(e)}), but this much of the photo is yours.`.replace('.)', ')') });
    else set({ phase: 'failed', note: message(e) });
  } finally {
    void awake?.release().catch(() => undefined);
    // nobody is looking: the memory goes back, the picture stays
    if (!watched) closeStudio();
  }
}

/** The studio goes and gives the graphics card back (the picture generator needs it); "Take another" lays the card out anew. */
export function freeCard(): void {
  if (get().phase === 'done') closeStudio();
}

/** Enough: the photo as it is now. */
export const stopAndKeep = (): void => void (enough = true);
/** No photo after all. */
export const giveUp = (): void => work?.stop.abort();

/** Back to choosing an angle, with the card as it is now. */
export function another(project: Project): void {
  set({ picture: null, note: null });
  if (studio && !studio.lost() && card && project === useStore.getState().project && stamp(project) === given) {
    set({ phase: 'ready' });
    void lookAround();
  } else void layOut(project);
}

/** After something went wrong: the card is laid on the table once more. */
export const tryAgain = (project: Project): void => void layOut(project);

/** The dialog closes. A photo under way goes on; anything else is put away. */
export function leavePhoto(): void {
  watched = false;
  const { phase } = get();
  if (phase === 'taking') {
    useStore.getState().setUi({ status: 'The photo goes on developing. Look at it again with View > Take a photo…' });
    return;
  }
  closeStudio();
  if (phase !== 'done' && phase !== 'opening') set({ phase: 'closed', previews: {}, sketches: {}, picture: null });
}

/** The finished picture was dealt with: the next time starts fresh. */
export function putAway(): void {
  if (get().phase === 'done') set({ phase: 'closed', previews: {}, sketches: {}, picture: null, note: null });
}
