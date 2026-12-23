/**
 * The Camera section's rows below the gallery: the type and framing chip rows, the ≤ 4 primary controls, the Table
 * row and the "More..." disclosure (secondary controls). The Photographer toggle lives in the Room section (UI-M1:
 * the model, the presets and the changed marks count the photographer as part of the room, lead decisions 6 and 8).
 * It only draws what captureUi.cameraLayout()
 * returns; every edit goes through sceneOps (setCapture with an undo label like "Film: Grain"; sliders and the date
 * field coalesce into one undo step per drag / typing burst).
 * Built from kit components (Slider, Toggle, Select, TextInput, ColorSwatch) plus SegChips, a kit-styled chip row
 * that can disable an option (the kit's ChoiceChips cannot yet).
 */
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import type { SurfaceKind } from '../../../model/types';
import { isStampDate, isStampTime } from '../../../model/capture';
import { ColorSwatch, Select, Slider, TextInput, Toggle } from '../../kit';
import { chipPolygon, hash32, strHash } from '../../kit/paperGeometry';
import { useUiTheme } from '../../theme/useUiTheme';
import { Setting } from '../../level/Setting';
import { useInterfaceLevel } from '../../level/useInterfaceLevel';
import { setCamera, setCapture } from './sceneOps';
import { coalesceKey, undoLabel, type CameraLayout, type CapControl, type ChipsCtl, type StampCtl } from './captureUi';

/** Tables the card can lie on (moved here from the Style tab). */
export const SURFACES: { value: SurfaceKind; label: string }[] = [
  { value: 'none', label: 'Nothing (just the card)' },
  { value: 'wood', label: 'Wooden table' },
  { value: 'dark-wood', label: 'Dark wooden table' },
  { value: 'grey-paper', label: 'Grey studio paper' },
  { value: 'cutting-mat', label: 'Cutting mat' },
  { value: 'linen', label: 'Linen cloth' },
  { value: 'kraft-desk', label: 'Kraft paper desk' },
  { value: 'felt', label: 'Felt' },
];

// ------------------------------------------------------------------------------------------ chips

export interface SegOption {
  value: string;
  label: string;
  hint: string;
  /** Shown but not pickable (aria-disabled, so it keeps its tooltip and stays focusable). */
  disabled?: boolean;
}

/**
 * A row of hand-cut paper chips (the kit's choice-chip look) with optional disabled options. Every chip is a button
 * (Tab reaches it, Enter / Space picks it); the arrow keys move between chips.
 */
export function SegChips(props: { value: string; options: SegOption[]; onChange: (v: string) => void; columns: number; label: string; className?: string; id?: string }) {
  const theme = useUiTheme();
  const ref = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: KeyboardEvent) => {
    const keys: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    const d = keys[e.key];
    if (!d) return;
    const btns = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
    const i = btns.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0 || !btns.length) return;
    e.preventDefault();
    btns[(i + d + btns.length) % btns.length].focus();
  };
  return (
    <div
      ref={ref}
      id={props.id}
      className={`pk-chips sc-seg ${props.className ?? ''}`}
      role="radiogroup"
      aria-label={props.label}
      style={{ gridTemplateColumns: `repeat(${props.columns}, minmax(0, 1fr))` }}
      onKeyDown={onKeyDown}
    >
      {props.options.map((o, i) => {
        const seed = strHash(`${props.label}:${o.value}:${i}`);
        const on = o.value === props.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            aria-disabled={o.disabled || undefined}
            className={`pk-chip ${on ? 'is-active' : ''} ${o.disabled ? 'is-disabled' : ''}`}
            style={{ ['--i' as string]: i, ['--chip-clip' as string]: chipPolygon(seed, theme.edges.chipAmp), ['--chip-rot' as string]: `${((hash32(seed, 99) - 0.5) * 2.8).toFixed(2)}deg` } as CSSProperties}
            title={o.hint}
            onClick={() => !o.disabled && !on && props.onChange(o.value)}
          >
            <span className="pk-chip-label">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------------------------------ one control

/**
 * Why a control cannot be used right now (e.g. "Make Depth of field shallower first"), or undefined. captureUi may set
 * `disabled` (the reason) on any control; the control is then shown greyed out with the reason as its tooltip.
 */
export function disabledReason(ctl: unknown): string | undefined {
  const off = (ctl as { disabled?: unknown }).disabled;
  return typeof off === 'string' && off ? off : undefined;
}

function ChipsRow(props: { L: CameraLayout; ctl: ChipsCtl; bare?: boolean }) {
  const { L, ctl } = props;
  const off = disabledReason(ctl);
  const options = off ? ctl.options.map((o) => ({ ...o, disabled: true, hint: off })) : ctl.options;
  const row = <SegChips value={ctl.value} label={ctl.label} columns={ctl.columns} options={options} onChange={(v) => setCapture(ctl.patch(v), undoLabel(L, ctl, v))} className={props.bare ? 'sc-cap-type' : ''} />;
  if (props.bare) return row;
  return (
    <div className="sc-cap-ctl" title={ctl.hint}>
      <div className="pk-field-label sc-cap-label">{ctl.label}</div>
      {row}
    </div>
  );
}

/** The date stamp row: toggle, YYYY-MM-DD (and HH:MM for video). An invalid entry keeps the previous value. */
function StampRow(props: { L: CameraLayout; ctl: StampCtl }) {
  const { L, ctl } = props;
  const [date, setDate] = useState(ctl.stamp.date);
  const [time, setTime] = useState(ctl.stamp.time);
  const [bad, setBad] = useState<null | 'date' | 'time'>(null);
  const editing = useRef<'date' | 'time' | null>(null);
  const hintId = useId();
  useEffect(() => {
    if (editing.current !== 'date') setDate(ctl.stamp.date);
    if (editing.current !== 'time') setTime(ctl.stamp.time);
  }, [ctl.stamp.date, ctl.stamp.time]);
  const label = undoLabel(L, ctl);
  // (UI-L1) the error shows only for a complete entry (10 / 5 characters): not on every keystroke while typing
  const onDate = (s: string) => {
    const full = s.length >= 10;
    setDate(s);
    if (isStampDate(s)) {
      setBad(null);
      if (s !== ctl.stamp.date) setCapture(ctl.patch({ date: s }), label, coalesceKey(ctl));
    } else setBad(full ? 'date' : null);
  };
  const onTime = (s: string) => {
    const full = s.length >= 5;
    setTime(s);
    if (isStampTime(s)) {
      setBad(null);
      if (s !== ctl.stamp.time) setCapture(ctl.patch({ time: s }), label, `${coalesceKey(ctl)}:time`);
    } else setBad(full ? 'time' : null);
  };
  return (
    <div className="sc-cap-ctl sc-stamp" title={ctl.hint}>
      <div className="sc-stamp-row">
        <Toggle label={ctl.label} checked={ctl.stamp.show} hint={ctl.hint} onChange={(v) => setCapture(ctl.patch({ show: v }), `${label} ${v ? 'on' : 'off'}`)} />
        <span
          className={`sc-stamp-field ${bad === 'date' ? 'is-bad' : ''}`}
          title="The date in the picture: YYYY-MM-DD, a real date between 1900 and 2099"
          onFocus={() => (editing.current = 'date')}
          onBlur={() => {
            // leaving the field puts the stored date back: its error goes with the entry
            editing.current = null;
            setDate(ctl.stamp.date);
            setBad(null);
          }}
        >
          <TextInput value={date} onChange={onDate} placeholder="YYYY-MM-DD" maxLength={10} ariaLabel={`${ctl.label}: date (YYYY-MM-DD)`} />
        </span>
        {ctl.withTime && (
          <span
            className={`sc-stamp-field is-time ${bad === 'time' ? 'is-bad' : ''}`}
            title="The time in the picture: HH:MM (24-hour), or empty for no time line"
            onFocus={() => (editing.current = 'time')}
            onBlur={() => {
              editing.current = null;
              setTime(ctl.stamp.time);
              setBad(null);
            }}
          >
            <TextInput value={time} onChange={onTime} placeholder="HH:MM" maxLength={5} ariaLabel={`${ctl.label}: time (HH:MM, may be empty)`} />
          </span>
        )}
        <span className={`sc-stamp-preview is-${ctl.block} ${ctl.stamp.show ? '' : 'is-off'}`} title="How the date looks in the picture" aria-hidden>
          {ctl.preview}
        </span>
      </div>
      {bad && (
        <p className="sc-stamp-bad" id={hintId} role="alert">
          {bad === 'date' ? 'Use a real date between 1900 and 2099' : 'Use a time like 19:42, or leave it empty'}
        </p>
      )}
    </div>
  );
}

export function CaptureControl(props: { L: CameraLayout; ctl: CapControl }) {
  const { L, ctl } = props;
  const off = disabledReason(ctl);
  switch (ctl.kind) {
    case 'slider':
      return (
        <Slider
          label={ctl.label}
          fx={ctl.fx}
          value={ctl.value}
          min={ctl.min}
          max={ctl.max}
          step={ctl.step}
          ends={ctl.ends}
          format={ctl.format}
          hint={off ?? ctl.hint}
          disabled={!!off}
          onChange={(v) => setCapture(ctl.patch(v), undoLabel(L, ctl, v), coalesceKey(ctl))}
        />
      );
    case 'toggle':
      return <Toggle label={ctl.label} checked={ctl.value} hint={off ?? ctl.hint} disabled={!!off} onChange={(v) => setCapture(ctl.patch(v), undoLabel(L, ctl, v))} />;
    case 'chips':
      return <ChipsRow L={L} ctl={ctl} />;
    case 'select':
      return <Select label={ctl.label} value={ctl.value} hint={off ?? ctl.hint} disabled={!!off} options={ctl.options} onChange={(v) => setCapture(ctl.patch(v), undoLabel(L, ctl, v))} />;
    case 'colour':
      return (
        <div className="sc-cap-ctl sc-cap-colour" title={ctl.hint}>
          <span className="pk-field-label">{ctl.label}</span>
          <ColorSwatch color={ctl.value} label={ctl.label} title={ctl.hint} onChange={(v) => setCapture(ctl.patch(v), undoLabel(L, ctl, v), coalesceKey(ctl))} />
        </div>
      );
    case 'stamp':
      return <StampRow L={L} ctl={ctl} />;
  }
}

// ------------------------------------------------------------------------------------------ table row

/** "Table" and "Lying on" in ONE row (the select only while the table is shown). */
export function TableRow(props: { on: boolean; surface: SurfaceKind }) {
  return (
    <div className="sc-table-row">
      <Toggle label="Table" checked={props.on} hint="Show the table around the card" onChange={(v) => setCamera({ showSurface: v }, v ? 'Camera: Table on' : 'Camera: Table off')} />
      {props.on && (
        <span className="sc-table-on" title="What the card lies on">
          <span className="sc-table-lbl" aria-hidden>
            Lying on
          </span>
          <Select<SurfaceKind> value={props.surface} options={SURFACES} hint="Lying on: what the card lies on" onChange={(v) => setCamera({ surface: v }, 'Camera: Lying on')} />
        </span>
      )}
    </div>
  );
}

// ------------------------------------------------------------------------------------------ the rows

export function CaptureControls(props: { L: CameraLayout; surface: SurfaceKind }) {
  const { L } = props;
  const [more, setMore] = useState(() => {
    try {
      return localStorage.getItem('sc-cap-more') === '1';
    } catch {
      return false;
    }
  });
  const moreId = useId();
  const toggleMore = () => {
    setMore(!more);
    try {
      localStorage.setItem('sc-cap-more', more ? '0' : '1');
    } catch {
      /* ignore */
    }
  };
  const { level } = useInterfaceLevel();
  // Simple (docs/SIMPLE_INTERFACE.md section 7, A5): the type and framing rows, the first two primary controls, the Table and
  // anything that is on by default (the date stamp) are basic; the rest of the primary list and the rows of the More... fold
  // are more, behind the section's chip. The old fold is an All-settings device: a chip and the fold never show together.
  const simple = level === 'simple';
  const tableRow = <TableRow on={L.table.on} surface={props.surface} />;
  const table = <Setting level="simple">{tableRow}</Setting>;
  const hasMore = !simple && (L.more.length > 0 || (L.table.show && L.table.inMore));
  return (
    <div className="sc-cap-rows">
      {L.typeRow && (
        <Setting level="simple">
          <ChipsRow L={L} ctl={L.typeRow} bare />
        </Setting>
      )}
      {L.framingRow && (
        <Setting level="simple">
          <ChipsRow L={L} ctl={L.framingRow} bare />
        </Setting>
      )}
      {L.primary.map((c, i) => (
        <Setting key={c.id} level={i < 2 || c.kind === 'stamp' ? 'simple' : 'more'}>
          <CaptureControl L={L} ctl={c} />
        </Setting>
      ))}
      {L.table.show && (!L.table.inMore || simple) && table}
      {simple &&
        L.more.map((c) => (
          <Setting key={c.id} level="more">
            <CaptureControl L={L} ctl={c} />
          </Setting>
        ))}
      {hasMore && (
        <>
          <button type="button" className="pk-btn pk-btn-plain pk-size-sm sc-more-btn" aria-expanded={more} aria-controls={moreId} onClick={toggleMore} title={more ? 'Hide the extra settings' : 'More settings for this look'}>
            <span className={`pp-caret ${more ? '' : 'is-collapsed'}`} aria-hidden>
              ▾
            </span>
            <span className="pk-btn-label">{more ? 'Fewer settings' : 'More…'}</span>
          </button>
          {more && (
            <div className="sc-more" id={moreId}>
              {L.more.map((c) => (
                <Setting key={c.id} level="more">
                  <CaptureControl L={L} ctl={c} />
                </Setting>
              ))}
              {L.table.show && L.table.inMore && table}
            </div>
          )}
        </>
      )}
    </div>
  );
}
