/**
 * The "more settings" chip: a 44 px cut-paper button at the foot of a section (docs/SIMPLE_INTERFACE.md section 3).
 *
 *   closed: "3 more settings" (one: "1 more setting"); with changes "3 more settings, 1 changed"; where only the section is
 *           known to differ "3 more settings (differs from the style)"; open: "Fewer settings".
 *   names:  "Show 3 more settings in Paper", "Show 3 more settings in Paper, 1 of them changed from the style",
 *           "Show fewer settings in Paper". `aria-expanded` true or false; no `aria-controls` (the revealed rows are
 *           interleaved in All order, not in one block).
 *
 * `MoreSettings` reads the scope above and opens or closes that scope's peek; `MoreSettingsView` is the same chip as a plain
 * function of its words, so the exact strings and the markup are unit-tested without any store. The chip keeps its element
 * while it is open (the same button toggles), so keyboard focus stays on it.
 *
 * Drawn like the other paper controls: the kit's chip classes (pk-btn pk-btn-chip) with a hand-cut outline seeded from the
 * scope id (chipPolygon / strHash / hash32, the amplitude of the active theme), `--ui-*` tokens only (level.css).
 */
import { useId, type CSSProperties } from 'react';
import { chipPolygon, hash32, strHash } from '../kit/paperGeometry';
import { useUiTheme } from '../theme/useUiTheme';
import { useLevel } from './levelStore';
import { useScopeInfo } from './scopeContext';
import { focusSoon } from './focusSoon';
import { chipWords, hideSectionWords, type ChipWords } from './wording';
import '../kit/kit.css'; // the chip is drawn by the kit's chip classes: make sure they load first
import './level.css';

export interface MoreSettingsViewProps {
  /** The scope's id: it seeds the paper outline and ties the chip to its scope for focus repair. */
  scopeId: string;
  words: ChipWords;
  open: boolean;
  /** A short plain list under the count and in the tooltip. */
  contains?: string;
  /** One quiet line below the chip while it is closed. */
  recap?: string;
  /** Max inward corner offset of the hand-cut outline, from the theme. */
  amp?: number;
  onToggle?: () => void;
}

export function MoreSettingsView(p: MoreSettingsViewProps) {
  const recapId = useId();
  const seed = strHash(`more:${p.scopeId}`);
  const vars = {
    ['--chip-clip' as string]: chipPolygon(seed, p.amp ?? 2),
    ['--chip-rot' as string]: `${((hash32(seed, 99) - 0.5) * 2 * 0.9).toFixed(2)}deg`,
  } as CSSProperties;
  const showRecap = !p.open && !!p.recap;
  const tip = p.contains ? `${p.words.name}. ${p.contains}` : p.words.name;
  return (
    <div className="lv-more-wrap" data-level-chrome="chip">
      <button
        type="button"
        className={`pk-btn pk-btn-chip pk-size-lg lv-more ${p.open ? 'is-open' : ''}`}
        aria-expanded={p.open}
        aria-label={p.words.name}
        aria-describedby={showRecap ? recapId : undefined}
        title={tip}
        data-level-chip={p.scopeId}
        style={vars}
        onClick={p.onToggle}
      >
        <span className="pk-btn-label lv-more-text">
          <span className="lv-more-main">
            {p.words.label}
            {p.words.note ? (
              <>
                {' '}
                <span className="lv-more-note">{p.words.note}</span>
              </>
            ) : null}
          </span>
          {p.contains && !p.open ? <span className="lv-more-sub">{p.contains}</span> : null}
        </span>
        <span className="lv-more-caret" aria-hidden>
          ▾
        </span>
      </button>
      {showRecap ? (
        <p className="lv-recap" id={recapId}>
          {p.recap}
        </p>
      ) : null}
    </div>
  );
}

/** The chip of the scope above. Renders nothing outside a scope, in an inert one, or when the scope has no chip to show. */
export function MoreSettings() {
  const info = useScopeInfo();
  const theme = useUiTheme();
  if (!info || info.inert) return null;
  if (info.opened) {
    // a section the footnote opened: one button puts it away again, and the focus goes back to its name in the footnote
    const words = hideSectionWords(info.title);
    return (
      <MoreSettingsView
        scopeId={info.id}
        words={words}
        open
        amp={theme.edges.chipAmp}
        onToggle={() => {
          useLevel.getState().peek(info.id, false);
          focusSoon(`[data-level-open="${info.id}"]`);
        }}
      />
    );
  }
  if (!info.showChip) return null;
  const words = chipWords({
    count: info.summary.more,
    changed: info.summary.moreChanged,
    differs: info.sectionChanged,
    open: info.peeked,
    noun: info.noun,
    title: info.title,
    from: info.id.startsWith('dialog:') ? null : undefined,
  });
  return <MoreSettingsView scopeId={info.id} words={words} open={info.peeked} contains={info.contains} recap={info.recap} amp={theme.edges.chipAmp} onToggle={() => useLevel.getState().peek(info.id, !info.peeked)} />;
}
