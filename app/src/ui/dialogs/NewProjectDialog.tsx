/** New card: name, card size, project style. OWNER: UI theme agent. */
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { Button, Dialog, DialogCloseButton, Field, Select, StickyNote, TextInput, Toggle } from '../kit';
import { DEFAULT_STYLE_ID, STYLES } from '../../model/styles';
import { CANVAS_PRESETS } from '../../model/units';
import { createProject, DEFAULT_PROJECT_NAME, startLoose, startStickingOut } from '../../model/factory';
import type { AssetMeta, PaperTypeId } from '../../model/types';
import { getPaperType } from '../../model/papers';
import { writeFraming } from '../../model/cardFraming';
import { DEFAULT_PHOTO_LONG_SIDE_MM, PHOTO_CARD_LONG_SIDES_MM, WHOLE_PHOTO, cardMmForCrop, framingForCrop, isWholePhoto, type Crop } from '../../model/photoCard';
import { drawCardShape, putShape, shapeOf, type ShapeChoice } from '../cardShape/ops';
import { ShapePictures, shapeName } from '../cardShape/ShapePictures';
import { PhotoCropper } from './PhotoCropper';
import { takePendingPhoto } from './photoStart';
import { startPhotoParts } from '../../parts/start';
import { getUiTheme } from '../theme/themes';
import { confirmDiscardChanges } from '../../project/io';
import { readablePhoto } from '../../project/photos';
import { checkpoint } from '../../project/autosave';
import { EDIT_MODES, EDIT_MODE_NAME, getNewCardMode, moveSentence, setNewCardMode, type EditMode } from '../../state/mode';
import { capital } from '../../util/capital';
import { StyleThumb } from './StyleThumb';
import { save, zoomFit } from '../menus/actions';
import { LevelScope } from '../level/LevelScope';
import { Setting } from '../level/Setting';
import { MoreSettings } from '../level/MoreSettings';
import './dialogs.css';

/** A card size's full name, the size first like the others: "Square 6 × 6 in" reads "6 × 6 in square". */
export function sizeName(name: string): string {
  return name.replace(/^Square (.+)$/, '$1 square');
}

/** The name on a size tile: no orientation (the tile's shape shows it). */
export function sizeLabel(name: string): string {
  return sizeName(name).replace(/\s*\((portrait|landscape)\)/, '');
}

/**
 * Where an arrow, Home or End key moves the choice in a radio group of `count` items (null: not a navigation key).
 * The arrows wrap around at both ends.
 */
export function radioTarget(key: string, index: number, count: number): number | null {
  if (count < 1) return null;
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (index + 1) % count;
    case 'ArrowLeft':
    case 'ArrowUp':
      return (index - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

/** A card that starts from the owner's own photo: the photo, the part of it kept, and the card's long side. */
export interface PhotoStart {
  file: File;
  /** The photo's pixel size (for the card's shape). */
  imgW: number;
  imgH: number;
  crop: Crop;
  longSideMm: number;
}

export interface NewCardChoice {
  name: string;
  styleId: string;
  presetId: string;
  /** The UI theme to switch the app to (null: keep the current one). */
  themeId: string | null;
  /** When set, the card takes the shape of the (cropped) photo and the photo is printed on it; presetId is then not used. */
  photo?: PhotoStart | null;
  /** Absent: a rectangle. 'own': the person draws it on the new card. */
  shape?: ShapeChoice;
  /** What the card is printed on (a paper type id from PRINT_ON_PAPERS); absent or null: the style's own card paper. */
  paperId?: PaperTypeId | null;
}

/** Papers a picture can be printed on, the ones people actually put through a printer first (the rest come out dark or dyed). */
export const PRINT_ON_PAPERS: PaperTypeId[] = ['cardstock', 'printer', 'matte-photo', 'glossy-photo', 'watercolor', 'magazine', 'parchment', 'kraft'];

/** Imports the photo into the new card and prints it so exactly the crop fills the card. Returns a problem in plain words, or null. */
async function printPhotoOnCard(photo: PhotoStart): Promise<string | null> {
  const { importImages } = await import('../ai/sources');
  const { setCardBackground } = await import('../ai/assetActions');
  let res: { metas: AssetMeta[]; errors: string[] };
  try {
    res = await importImages([photo.file]);
  } catch {
    return `Couldn't read ${photo.file.name || 'that photo'} (unsupported format?).`;
  }
  const meta = res.metas[0];
  if (!meta) return res.errors.find((e) => e && e.trim()) ?? `Couldn't read ${photo.file.name || 'that photo'} (unsupported format?).`;
  setCardBackground(meta.id);
  const st = useStore.getState();
  const { widthPx: W, heightPx: H } = st.project.canvas;
  const f = framingForCrop(meta.width || photo.imgW, meta.height || photo.imgH, photo.crop, W, H);
  st.updateProject((d) => writeFraming(d.background, f), { label: 'Fit photo to card' });
  // the card starts here: one clean history, so undo cannot leave a card with the right size and no picture
  useStore.setState({ past: [], future: [] });
  return null;
}

/**
 * Replaces the card with a new one and closes the dialog. If the current card has unsaved changes it asks first
 * (as Open does) and keeps that card as the earlier autosave copy. Returns false when the user chose to keep
 * working: then nothing changes and the dialog stays open.
 */
export async function startNewCard(choice: NewCardChoice): Promise<boolean> {
  if (!(await confirmDiscardChanges('start a new card'))) return false;
  if (useStore.getState().dirty) {
    // (at most 2 s: a slow or broken browser storage must not hang the new card)
    await Promise.race([checkpoint('before a new card', { keepAsEarlier: true }).catch(() => false), new Promise((r) => setTimeout(r, 2000))]);
  }
  try {
    const assets = await import('../../assets/assetStore');
    assets.clearAssets();
  } catch (e) {
    console.warn('clearAssets failed', e);
  }
  const name = choice.name.trim() || DEFAULT_PROJECT_NAME;
  const st = useStore.getState();
  const photo = choice.photo ?? null;
  const sizeMm = photo ? cardMmForCrop(photo.imgW, photo.imgH, photo.crop, photo.longSideMm) : undefined;
  const project = startLoose(createProject({ name, styleId: choice.styleId, presetId: choice.presetId, sizeMm }));
  if (choice.paperId) {
    // the owner's pick of what the card (and a picture printed on it) is made of; plain, so no dyed tint stays
    project.background.paper = { ...project.background.paper, type: choice.paperId, tint: null };
  }
  // (a photo fills its card: it and what is cut out of it are trimmed at the edge)
  if (!photo) startStickingOut(project);
  const shape = choice.shape ?? 'rect';
  if (shape !== 'own') putShape(project, shapeOf(shape));
  project.editMode = getNewCardMode(); // the new-cards preference (DOC-090)
  st.setProject(project);
  if (choice.themeId) st.setUi({ theme: choice.themeId });
  const styleName = STYLES.find((s) => s.id === choice.styleId)?.name ?? choice.styleId;
  st.setUi({ status: `New card “${name}” in ${styleName} style` });
  if (photo) {
    const problem = await printPhotoOnCard(photo);
    useStore.getState().setUi({ status: problem ?? `New card “${name}” from your photo, ${sizeMm!.w} × ${sizeMm!.h} mm, in ${styleName} style` });
  }
  st.closeDialog();
  if (shape === 'own') drawCardShape();
  // re-fit the view to the new card size once the viewport has the new project
  requestAnimationFrame(() => zoomFit());
  return true;
}

function SizeCard(props: { id: string; name: string; w: number; h: number; active: boolean; onPick: () => void }) {
  const max = 34;
  const k = max / Math.max(props.w, props.h);
  const label = sizeLabel(props.name);
  // a radio of the size group: the picked size is the one Tab stop, the arrows move between the others (like the style list)
  return (
    <button type="button" role="radio" aria-checked={props.active} tabIndex={props.active ? 0 : -1} className={`pk-size-card ${props.active ? 'is-active' : ''}`} onClick={props.onPick} title={`${sizeName(props.name)} — ${props.w} × ${props.h} mm`}>
      <span className="pk-size-shape" style={{ width: props.w * k, height: props.h * k }} />
      <span className="pk-size-name">{label}</span>
      <span className="pk-size-mm">
        {Math.round(props.w)}×{Math.round(props.h)} mm
      </span>
    </button>
  );
}

export function NewProjectDialog() {
  const close = useStore((s) => s.closeDialog);
  const dirty = useStore((s) => s.dirty);
  const currentTheme = useStore((s) => s.ui.theme);
  const [name, setName] = useState(DEFAULT_PROJECT_NAME);
  const [style, setStyle] = useState(STYLES[0]?.id ?? DEFAULT_STYLE_ID);
  const [preset, setPreset] = useState('5x7-portrait');
  const [matchTheme, setMatchTheme] = useState(false);
  // start from the owner's own photo: the file, its preview address and pixel size, the part kept and the card's long side
  const [photo, setPhoto] = useState<{ file: File; url: string; w: number; h: number } | null>(null);
  const [crop, setCrop] = useState<Crop>({ ...WHOLE_PHOTO });
  const [longSide, setLongSide] = useState(DEFAULT_PHOTO_LONG_SIDE_MM);
  const [photoProblem, setPhotoProblem] = useState<string | null>(null);
  const [shape, setShape] = useState<ShapeChoice>('rect');
  const [paperId, setPaperId] = useState<PaperTypeId | ''>('');
  const [startIn, setStartIn] = useState<EditMode>(getNewCardMode);
  const photoUrl = useRef<string | null>(null);
  const dropPhoto = () => {
    if (photoUrl.current) URL.revokeObjectURL(photoUrl.current);
    photoUrl.current = null;
    setPhoto(null);
    setCrop({ ...WHOLE_PHOTO });
  };
  useEffect(() => () => void (photoUrl.current && URL.revokeObjectURL(photoUrl.current)), []);
  const choosePhoto = async () => {
    const { pickImageFiles } = await import('../ai/sources');
    const file = (await pickImageFiles(false))[0];
    if (file) void loadPhoto(file);
  };
  // opened with a photo already picked (File menu, the note on an empty card)
  useEffect(() => {
    const file = takePendingPhoto();
    if (file) void loadPhoto(file);
  }, []);
  const loadPhoto = async (picked: File) => {
    let file: File;
    try {
      file = await readablePhoto(picked);
    } catch (e) {
      setPhotoProblem(e instanceof Error ? e.message : String(e));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (photoUrl.current) URL.revokeObjectURL(photoUrl.current);
      photoUrl.current = url;
      setPhotoProblem(null);
      setCrop({ ...WHOLE_PHOTO });
      setPhoto({ file, url, w: img.naturalWidth, h: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setPhotoProblem(`Couldn't read ${file.name || 'that file'} as a picture (unsupported format?).`);
    };
    img.src = url;
  };
  const photoMm = photo ? cardMmForCrop(photo.w, photo.h, crop, longSide) : null;
  const size = CANVAS_PRESETS.find((c) => c.id === preset) ?? CANVAS_PRESETS[0];
  // (part of the size: the card is this large and has this shape)
  const shapes = (
    <>
      <div className="pk-field-label pk-np-label">
        Card shape: <span className="cs-name">{shapeName(shape)}</span>
      </div>
      <ShapePictures value={shape} w={photoMm?.w ?? size.widthMm} h={photoMm?.h ?? size.heightMm} onPick={setShape} />
      {shape === 'own' && <p className="pk-photo-note">You draw it on the card after “Start cutting”.</p>}
    </>
  );
  const chosen = STYLES.find((s) => s.id === style) ?? STYLES[0];
  const suggestedTheme = chosen?.uiTheme ? getUiTheme(chosen.uiTheme) : null;

  // (Enter in the name box or a double-click on a style while the "unsaved changes" question is open must not ask twice)
  const starting = useRef(false);
  const create = async () => {
    if (starting.current) return;
    starting.current = true;
    try {
      await startNewCard({
        name,
        styleId: style,
        presetId: preset,
        shape,
        themeId: matchTheme && suggestedTheme ? suggestedTheme.id : null,
        paperId: paperId || null,
        photo: photo ? { file: photo.file, imgW: photo.w, imgH: photo.h, crop, longSideMm: longSide } : null,
      });
    } finally {
      starting.current = false;
    }
  };
  const group = useRef<HTMLDivElement>(null);
  // radio group keys: the arrows, Home and End move the choice (and the focus); only the checked style is a Tab stop
  const onStyleKey = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    const to = radioTarget(e.key, STYLES.findIndex((s) => s.id === style), STYLES.length);
    if (to == null) return;
    e.preventDefault();
    setStyle(STYLES[to].id);
    group.current?.querySelectorAll<HTMLElement>('[role="radio"]')[to]?.focus();
  };
  const sizes = useRef<HTMLDivElement>(null);
  const onSizeKey = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    const to = radioTarget(e.key, CANVAS_PRESETS.findIndex((c) => c.id === preset), CANVAS_PRESETS.length);
    if (to == null) return;
    e.preventDefault();
    setPreset(CANVAS_PRESETS[to].id);
    sizes.current?.querySelectorAll<HTMLElement>('[role="radio"]')[to]?.focus();
  };

  return (
    <Dialog
      title="New card"
      icon="file"
      onClose={close}
      width={980}
      footer={
        <>
          {dirty && (
            <span className="pk-dlg-warn pk-np-dirty">
              Your current card has unsaved changes.
              <Button size="sm" icon="save" onClick={() => void save()}>
                Save it first
              </Button>
            </span>
          )}
          <DialogCloseButton variant="plain">Cancel</DialogCloseButton>
          <Button variant="primary" icon="scissors" size="lg" onClick={() => void create()}>
            Start cutting
          </Button>
        </>
      }
    >
      {/* Simple (budget 7): name, size, style, Cancel, Start and the X, the photo button, plus ONE chip for the rest (paper, the
          what moving does, the app look). Paper and the photo stay in view whenever the card needs them (a photo is chosen). */}
      <LevelScope id="dialog:new-card" title="New card" level="simple" chip="manual" contains="card paper, moving stuck pieces" recap={startIn === 'dry-fit' ? undefined : `New cards: ${moveSentence(startIn).toLowerCase()}.`}>
      <div className="pk-np">
        <div className="pk-np-side">
          <Setting level="simple">
            <Field label="Card name">
              <TextInput value={name} onChange={setName} onEnter={() => void create()} maxLength={80} placeholder={DEFAULT_PROJECT_NAME} autoFocus />
            </Field>
          </Setting>
          <div className="pk-field-label pk-np-label">{photo ? 'Card from your photo' : 'Card size'}</div>
          {photo && photoMm ? (
            <Setting level="simple">
            <div className="pk-photo" data-photo-card>
              <PhotoCropper url={photo.url} imgW={photo.w} imgH={photo.h} crop={crop} onChange={setCrop} />
              <div className="pk-photo-size" aria-live="polite">
                The card will be {photoMm.w} × {photoMm.h} mm
              </div>
              <Select
                label="Longest side"
                value={String(longSide)}
                options={PHOTO_CARD_LONG_SIDES_MM.map((v) => ({ value: String(v), label: `${v} mm` }))}
                onChange={(v) => setLongSide(Number(v))}
              />
              <div className="pk-photo-row">
                <Button size="sm" icon="refresh" onClick={() => setCrop({ ...WHOLE_PHOTO })} disabled={isWholePhoto(crop)}>
                  Whole photo
                </Button>
                <Button size="sm" onClick={() => void choosePhoto()}>
                  Choose another photo…
                </Button>
                <Button size="sm" variant="plain" onClick={dropPhoto}>
                  Use a standard size instead
                </Button>
              </div>
              <p className="pk-photo-note">Drag the bright box to move it and its handles to crop. The card gets the shape of the box. You can still move and zoom the picture later in the Style tab.</p>
              {shapes}
            </div>
            </Setting>
          ) : (
            <>
              <Setting level="simple">
              <div ref={sizes} className="pk-size-grid" role="radiogroup" aria-label="Card size" onKeyDown={onSizeKey}>
                {CANVAS_PRESETS.map((c) => (
                  <SizeCard key={c.id} id={c.id} name={c.name} w={c.widthMm} h={c.heightMm} active={c.id === preset} onPick={() => setPreset(c.id)} />
                ))}
              </div>
              {shapes}
              </Setting>
              <Setting level="simple">
                <div className="pk-photo-row">
                  <Button icon="image" onClick={() => void choosePhoto()} title="Use one of your own photos as the card, with the card taking the photo's shape. You can crop it.">
                    Start from my own photo…
                  </Button>
                  <Button icon="scissors" onClick={() => void startPhotoParts()} title="The best parts of your photo are found for you, cut out and glued back on it. You choose how many.">
                    Make a card from a photo…
                  </Button>
                </div>
              </Setting>
              {photoProblem && (
                <p className="pk-dlg-warn" role="alert">
                  {photoProblem}
                </p>
              )}
            </>
          )}
          <Setting level="more" keepWhen={!!photo || paperId !== ''}>
            <Select
              label={photo ? 'Print the photo on' : 'Card paper'}
              value={paperId}
              options={[{ value: '', label: "The style's own card" }, ...PRINT_ON_PAPERS.map((id) => ({ value: id, label: getPaperType(id).name }))]}
              onChange={(v) => setPaperId(v as PaperTypeId | '')}
            />
          </Setting>
          <Setting level="more">
            <Select label="New cards: moving a stuck piece" value={startIn} options={EDIT_MODES.map((m) => ({ value: m, label: capital(EDIT_MODE_NAME[m]) }))} onChange={(v) => { setStartIn(v as EditMode); setNewCardMode(v as EditMode); }} />
          </Setting>
          <MoreSettings />
          <StickyNote seed="np-note">You can switch the style any time later from the <b>Style</b> menu — every piece re-cuts and re-glues itself in the new look.</StickyNote>
        </div>
        <div className="pk-np-main">
          <div className="pk-field-label pk-np-label">Style</div>
          <Setting level="simple">
          <div ref={group} className="pk-style-grid" role="radiogroup" aria-label="Card style" onKeyDown={onStyleKey}>
            {STYLES.map((s, i) => (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={s.id === style}
                tabIndex={s.id === style ? 0 : -1}
                className={`pk-style-card ${s.id === style ? 'is-active' : ''}`}
                title={s.description}
                style={{ ['--i' as string]: i } as React.CSSProperties}
                onClick={() => setStyle(s.id)}
                onDoubleClick={() => {
                  setStyle(s.id);
                  void create();
                }}
              >
                <span className="pk-style-photo">
                  <StyleThumb style={s} />
                </span>
                <span className="pk-style-name">{s.name}</span>
              </button>
            ))}
          </div>
          </Setting>
          {chosen && (
            <div className="pk-style-caption" aria-live="polite">
              <span className="pk-style-caption-name">
                {chosen.name}
                <span className="pk-menu-swatches" aria-hidden>
                  {chosen.palette.slice(0, 7).map((c, k) => (
                    <span key={k} style={{ background: c }} />
                  ))}
                </span>
              </span>
              <span className="pk-style-caption-desc">{chosen.description}</span>
            </div>
          )}
          {suggestedTheme && suggestedTheme.id !== currentTheme && (
            <Setting level="more" keepWhen={matchTheme}>
              <Toggle label={`Also switch the app to the “${suggestedTheme.name}” look`} checked={matchTheme} onChange={setMatchTheme} />
            </Setting>
          )}
        </div>
      </div>
      </LevelScope>
    </Dialog>
  );
}
