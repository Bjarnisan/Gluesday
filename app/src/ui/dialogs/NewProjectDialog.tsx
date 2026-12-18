/** New card: name, card size, project style. OWNER: UI theme agent. */
import { useState } from 'react';
import { useStore } from '../../state/store';
import { Button, Dialog, Field, StickyNote, TextInput, Toggle } from '../kit';
import { DEFAULT_STYLE_ID, STYLES } from '../../model/styles';
import { CANVAS_PRESETS } from '../../model/units';
import { createProject, DEFAULT_PROJECT_NAME } from '../../model/factory';
import { getUiTheme } from '../theme/themes';
import { StyleThumb } from './StyleThumb';
import { save, zoomFit } from '../menus/actions';
import './dialogs.css';

function SizeCard(props: { id: string; name: string; w: number; h: number; active: boolean; onPick: () => void }) {
  const max = 34;
  const k = max / Math.max(props.w, props.h);
  const label = props.name.replace(/\s*\((portrait|landscape)\)/, '');
  return (
    <button type="button" className={`pk-size-card ${props.active ? 'is-active' : ''}`} onClick={props.onPick} aria-pressed={props.active} title={`${props.name} — ${props.w} × ${props.h} mm`}>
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
  const setProject = useStore((s) => s.setProject);
  const dirty = useStore((s) => s.dirty);
  const currentTheme = useStore((s) => s.ui.theme);
  const [name, setName] = useState(DEFAULT_PROJECT_NAME);
  const [style, setStyle] = useState(STYLES[0]?.id ?? DEFAULT_STYLE_ID);
  const [preset, setPreset] = useState('5x7-portrait');
  const [matchTheme, setMatchTheme] = useState(false);
  const chosen = STYLES.find((s) => s.id === style) ?? STYLES[0];
  const suggestedTheme = chosen?.uiTheme ? getUiTheme(chosen.uiTheme) : null;

  const create = async () => {
    try {
      const assets = await import('../../assets/assetStore');
      assets.clearAssets();
    } catch (e) {
      console.warn('clearAssets failed', e);
    }
    setProject(createProject({ name: name.trim() || DEFAULT_PROJECT_NAME, styleId: style, presetId: preset }));
    if (matchTheme && suggestedTheme) useStore.getState().setUi({ theme: suggestedTheme.id });
    useStore.getState().setUi({ status: `New card “${name.trim() || DEFAULT_PROJECT_NAME}” in ${chosen?.name ?? style} style` });
    close();
    // re-fit the view to the new card size once the viewport has the new project
    requestAnimationFrame(() => zoomFit());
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
            <TextInput value={name} onChange={setName} onEnter={() => void create()} maxLength={80} placeholder={DEFAULT_PROJECT_NAME} />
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
          <div className="pk-style-grid" role="radiogroup" aria-label="Card style">
            {STYLES.map((s, i) => (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={s.id === style}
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
