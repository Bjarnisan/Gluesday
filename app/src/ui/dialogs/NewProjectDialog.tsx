/** New card: name, card size, project style. OWNER: UI theme agent. */
import { useRef, useState } from 'react';
import { useStore } from '../../state/store';
import { Button, Dialog, Field, StickyNote, TextInput, Toggle } from '../kit';
import { DEFAULT_STYLE_ID, STYLES } from '../../model/styles';
import { CANVAS_PRESETS } from '../../model/units';
import { createProject, DEFAULT_PROJECT_NAME } from '../../model/factory';
import { getUiTheme } from '../theme/themes';
import { confirmDiscardChanges } from '../../project/io';
import { checkpoint } from '../../project/autosave';
import { StyleThumb } from './StyleThumb';
import { save, zoomFit } from '../menus/actions';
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

export interface NewCardChoice {
  name: string;
  styleId: string;
  presetId: string;
  /** The UI theme to switch the app to (null: keep the current one). */
  themeId: string | null;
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
  st.setProject(createProject({ name, styleId: choice.styleId, presetId: choice.presetId }));
  if (choice.themeId) st.setUi({ theme: choice.themeId });
  st.setUi({ status: `New card “${name}” in ${STYLES.find((s) => s.id === choice.styleId)?.name ?? choice.styleId} style` });
  st.closeDialog();
  // re-fit the view to the new card size once the viewport has the new project
  requestAnimationFrame(() => zoomFit());
  return true;
}

function SizeCard(props: { id: string; name: string; w: number; h: number; active: boolean; onPick: () => void }) {
  const max = 34;
  const k = max / Math.max(props.w, props.h);
  const label = sizeLabel(props.name);
  return (
    <button type="button" className={`pk-size-card ${props.active ? 'is-active' : ''}`} onClick={props.onPick} aria-pressed={props.active} title={`${sizeName(props.name)} — ${props.w} × ${props.h} mm`}>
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
  const chosen = STYLES.find((s) => s.id === style) ?? STYLES[0];
  const suggestedTheme = chosen?.uiTheme ? getUiTheme(chosen.uiTheme) : null;

  // (Enter in the name box or a double-click on a style while the "unsaved changes" question is open must not ask twice)
  const starting = useRef(false);
  const create = async () => {
    if (starting.current) return;
    starting.current = true;
    try {
      await startNewCard({ name, styleId: style, presetId: preset, themeId: matchTheme && suggestedTheme ? suggestedTheme.id : null });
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
          <Button variant="plain" onClick={close}>
            Cancel
          </Button>
          <Button variant="primary" icon="scissors" size="lg" onClick={() => void create()}>
            Start cutting
          </Button>
        </>
      }
    >
      <div className="pk-np">
        <div className="pk-np-side">
          <Field label="Card name">
            <TextInput value={name} onChange={setName} onEnter={() => void create()} maxLength={80} placeholder={DEFAULT_PROJECT_NAME} autoFocus />
          </Field>
          <div className="pk-field-label pk-np-label">Card size</div>
          <div className="pk-size-grid">
            {CANVAS_PRESETS.map((c) => (
              <SizeCard key={c.id} id={c.id} name={c.name} w={c.widthMm} h={c.heightMm} active={c.id === preset} onPick={() => setPreset(c.id)} />
            ))}
          </div>
          <StickyNote seed="np-note">You can switch the style any time later from the <b>Style</b> menu — every piece re-cuts and re-glues itself in the new look.</StickyNote>
        </div>
        <div className="pk-np-main">
          <div className="pk-field-label pk-np-label">Style</div>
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
          {suggestedTheme && suggestedTheme.id !== currentTheme && <Toggle label={`Also switch the app to the “${suggestedTheme.name}” look`} checked={matchTheme} onChange={setMatchTheme} />}
        </div>
      </div>
    </Dialog>
  );
}
