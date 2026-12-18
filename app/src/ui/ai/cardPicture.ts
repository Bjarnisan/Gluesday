/**
 * "Choose a picture…" for the card (docs/PIECE_DEFAULTS.md section 2 item 9; ledger UI-101): pick one file,
 * import it into the project's picture library (the same import the cutting mat uses), print it on the
 * card with `setCardBackground` (paper swap note, status line, undo). The Style tab's card section calls
 * `chooseCardPicture()` and reads `cardPictureOf` / `cardPictureChoices` / `cardPictureEmptyText`.
 */
import type { AssetMeta, Project } from '../../model/types';
import { useStore } from '../../state/store';
import { setCardBackground } from './assetActions';
import { importImages, pickImageFiles, pictureAssets, useThumb } from './sources';

export type CardPictureResult = 'set' | 'cancelled' | 'error';

export interface CardPictureDeps {
  /** Opens the file picker for one picture (default: `pickImageFiles(false)`). An empty list = cancelled. */
  pick?: () => Promise<File[]>;
  importImages?: (files: File[]) => Promise<{ metas: AssetMeta[]; errors: string[] }>;
  /** Prints the picture on the card (default: `setCardBackground`, which writes the status line itself). */
  setCardBackground?: (assetId: string) => unknown;
  /** Writes the status line (default: the store's `ui.status`). */
  setStatus?: (text: string) => void;
}

const defaultSetStatus = (text: string): void => useStore.getState().setUi({ status: text });

/** The plain-words problem for a failed pick (the first one), never an empty string. */
function firstProblem(errors: string[], file: File | undefined): string {
  const first = errors.find((e) => e && e.trim());
  if (first) return first;
  return `Couldn't read ${file?.name || 'that picture'} (unsupported format?).`;
}

/**
 * Picks one file, imports it and prints it on the card.
 * - cancelled picker: nothing changes, no status line;
 * - a file that is not a picture, or one that cannot be read: the status line says so, nothing is set;
 * - otherwise the picture is registered in `project.assets` and `background.imageAssetId` is set to it.
 * Undo: when the import and the print each made one undo step, they are merged into ONE step (undo takes
 * the picture off the card and out of the library together, redo brings both back).
 */
export async function chooseCardPicture(deps: CardPictureDeps = {}): Promise<CardPictureResult> {
  const pick = deps.pick ?? (() => pickImageFiles(false));
  const doImport = deps.importImages ?? importImages;
  const doSet = deps.setCardBackground ?? ((id: string) => setCardBackground(id));
  const say = deps.setStatus ?? defaultSetStatus;

  let files: File[];
  try {
    files = await pick();
  } catch {
    say("Couldn't open the file picker.");
    return 'error';
  }
  const file = files[0];
  if (!file) return 'cancelled';

  const pastBefore = useStore.getState().past.length;
  let res: { metas: AssetMeta[]; errors: string[] };
  try {
    res = await doImport([file]);
  } catch {
    say(firstProblem([], file));
    return 'error';
  }
  const meta = res.metas[0];
  if (!meta) {
    say(firstProblem(res.errors, file));
    return 'error';
  }
  doSet(meta.id);
  mergeLastTwoUndoSteps(pastBefore);
  return 'set';
}

/**
 * The import registers the asset (one undo step) and the print sets the background (a second one). When
 * the history grew by exactly those two, drop the middle state so one undo takes both back. Does nothing
 * for any other shape of history (injected deps, a store that already grouped them, an unrelated edit).
 */
function mergeLastTwoUndoSteps(pastBefore: number): void {
  const { past } = useStore.getState();
  if (past.length !== pastBefore + 2) return;
  const [importStep, printStep] = past.slice(-2);
  if (!/^Import /.test(importStep.label) || printStep.label !== 'Picture as card background') return;
  useStore.setState({ past: [...past.slice(0, -2), { ...importStep, label: printStep.label }] });
}

/** The picture printed on the card: its asset id and its name without the file extension; null when none or when the asset is missing. */
export function cardPictureOf(project: Pick<Project, 'background' | 'assets'>): { assetId: string; name: string } | null {
  const id = project.background.imageAssetId;
  if (!id) return null;
  const meta = project.assets[id];
  if (!meta) return null;
  return { assetId: id, name: (meta.name || 'Picture').replace(/\.[A-Za-z0-9]{2,5}$/, '') };
}

/** Pictures the owner can print on the card from the library: source and generated, newest first. */
export function cardPictureChoices(project: Project): AssetMeta[] {
  return pictureAssets(project);
}

/** The Select's "None" option text. Plain "None": the Choose a picture… button exists, so no hint to import first. */
export function cardPictureEmptyText(_count: number): string {
  return 'None';
}

/** The card picture's thumbnail for the Style tab (a 56 px box; asked at 112 px so it is sharp at 2x). Null while loading. */
export function useCardPictureThumb(assetId: string | null | undefined): string | null {
  return useThumb(assetId, 112);
}
