/**
 * The crash note on the next start (crash-safe autosave brief, section D), hosted by DiagHost:
 *
 *   step 1  "Gluesday closed unexpectedly": restore the card / the earlier copy / start fresh
 *           (keeps the autosave) / throw the autosave away (confirmed) / open the saved card again;
 *           the crash-loop version when it closed again soon after restoring.
 *   step 2  "Do you want to view the log file? It shows what happened, so the crash can be fixed."
 *           (+ the AI helper's crash, when it stopped too); alone in a corner when only the AI
 *           helper crashed.
 *
 * A torn notepad sheet with tape, centred on a scrim (role="alertdialog"); focus starts on the
 * primary button and stays inside; Esc = the safe choice ("Start fresh" keeps the autosave /
 * "Not now").
 */
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Button, CutoutTitle, Icon } from '../kit';
import { setClosing } from '../kit/useExit';
import { PrintSheet } from '../project/paper';
import { LevelScope } from '../level/LevelScope';
import { Setting } from '../level/Setting';
import { MoreSettings } from '../level/MoreSettings';
import type { EdgeSet } from '../kit';
import { ASK_LOG_QUESTION, ASK_LOG_WHERE, ASK_LOG_WHERE_SERVER, ASK_LOG_WHY, BACKEND_CRASH_TEXT, clockTime, crashNoteCopy, quoted } from './text';
import type { HistoryRow } from '../../project/history/format';
import type { AskViewLogOptions, CrashNoteChoice, CrashNoteInfo, StepPickerOptions, ViewLogChoice } from './types';
import { useDiagEscape } from './escape';

/** Perforated top (torn off a notepad), a torn bottom. */
const NOTE_EDGES: EdgeSet = ['perforated', 'cut', 'torn', 'cut'];

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The paper card + scrim. `modal`: centred on a scrim, takes the focus and keeps it inside (Tab
 * wraps); else a corner note that leaves the focus alone. Esc calls onEscape when `escape` is on.
 */
function NoteFrame(props: {
  modal: boolean;
  seed: string;
  labelledBy: string;
  describedBy?: string;
  escape: boolean;
  onEscape: () => void;
  className?: string;
  testId: string;
  /** UI-31/33: the host has dropped this note and keeps it for the exit: inert, playing the exit, answers no key. */
  closing?: boolean;
  children: React.ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const closing = !!props.closing;
  useLayoutEffect(() => {
    setClosing(wrap.current, closing);
  }, [closing]);
  useEffect(() => {
    const el = box.current;
    if (props.modal) {
      const first = el?.querySelector<HTMLElement>('.pk-btn-primary') ?? el?.querySelector<HTMLElement>(FOCUSABLE);
      first?.focus({ preventScroll: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useDiagEscape(() => {
    if (!props.escape || closing) return false;
    // a corner note only answers Esc when it has the focus (it must not eat the app's Esc)
    if (!props.modal && !box.current?.contains(document.activeElement)) return false;
    props.onEscape();
    return true;
  });
  const trap = (e: React.KeyboardEvent) => {
    if (!props.modal || e.key !== 'Tab') return;
    const items = [...(box.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter((x) => x.offsetParent !== null);
    if (!items.length) return;
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.shiftKey && i <= 0) {
      e.preventDefault();
      items[items.length - 1].focus();
    } else if (!e.shiftKey && i === items.length - 1) {
      e.preventDefault();
      items[0].focus();
    }
  };
  const card = (
    <div
      ref={box}
      className={`dg-note pp-sheeted ${props.className ?? ''}`}
      role="alertdialog"
      aria-modal={props.modal}
      aria-labelledby={props.labelledBy}
      aria-describedby={props.describedBy}
      data-testid={props.testId}
      onKeyDown={trap}
    >
      <PrintSheet seed={props.seed} color="var(--ui-note)" edges={NOTE_EDGES} tape="corners" curl />
      {props.children}
    </div>
  );
  return props.modal ? (
    <div ref={wrap} className="dg-scrim" data-state="open">
      {card}
    </div>
  ) : (
    <div ref={wrap} className="dg-corner" data-state="open">
      {card}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Step 1
// ---------------------------------------------------------------------------

export function CrashNoteCard(props: { info: CrashNoteInfo; onAnswer: (c: CrashNoteChoice) => void; closing?: boolean }) {
  const { info } = props;
  const uid = useId();
  // "Throw the autosave away?" is asked inside the note (focus and Esc stay with the note)
  const [confirming, setConfirming] = useState(false);
  const discardLink = useRef<HTMLButtonElement>(null);
  const keepBtn = useRef<HTMLSpanElement>(null);
  const copy = crashNoteCopy(info);
  const busy = confirming;
  const done = (c: CrashNoteChoice) => !busy && !props.closing && props.onAnswer(c);
  const keep = () => {
    setConfirming(false);
    // back to where the user was
    requestAnimationFrame(() => discardLink.current?.focus({ preventScroll: true }));
  };
  useEffect(() => {
    if (confirming) keepBtn.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }, [confirming]);
  if (confirming) {
    return (
      <NoteFrame closing={props.closing} modal seed={`crash-note-${copy.variant}`} labelledBy={`${uid}-ct`} describedBy={`${uid}-cd`} escape onEscape={keep} className={`dg-crash dg-crash-${copy.variant} dg-crash-confirm`} testId="crash-note">
        <div className="dg-note-head">
          <Icon name="warning" className="dg-note-icon" />
          <h2 id={`${uid}-ct`} className="dg-note-question">
            Throw the autosave away?
          </h2>
        </div>
        <p id={`${uid}-cd`} className="dg-note-text">
          The autosaved {quoted(info.card?.name ?? info.earlier?.name ?? 'card')}
          {info.card && info.earlier ? ' and its earlier copy' : ''} will be deleted. This can't be undone.
        </p>
        <div className="dg-note-actions">
          <span ref={keepBtn} className="dg-keep">
            <Button variant="primary" onClick={keep}>
              Keep it
            </Button>
          </span>
          <Button variant="danger" onClick={() => props.onAnswer('discard')}>
            Throw it away
          </Button>
        </div>
      </NoteFrame>
    );
  }

  let actions: React.ReactNode;
  // "without the last change" (planCrashRestore): the lead button when the timing suggests the last change, else a link below
  const withoutChoice: CrashNoteChoice | null = !copy.withoutLabel ? null : copy.variant === 'saved' ? 'open-without-last' : copy.variant === 'card' || copy.variant === 'loop' ? 'restore-without-last' : null;
  const withoutLead = withoutChoice && copy.withoutLeads;
  const withoutButton = withoutLead ? (
    <Button variant="primary" icon="undo" onClick={() => done(withoutChoice)} disabled={busy} title={info.steps?.without?.label ? `Leaves out: ${info.steps.without.label}` : undefined}>
      {copy.withoutLabel}
    </Button>
  ) : null;
  const lead = (v: 'primary' | 'plain' | 'chip' = 'primary'): 'primary' | 'plain' | 'chip' => (withoutLead ? 'plain' : v);
  switch (copy.variant) {
    case 'file':
      actions = (
        <>
          <Button variant="primary" icon="open" onClick={() => done('choose-file')} disabled={busy}>
            Choose the file…
          </Button>
          <Button variant="plain" onClick={() => done('fresh')} disabled={busy}>
            Start fresh
          </Button>
        </>
      );
      break;
    case 'loop':
      actions = (
        <>
          {withoutButton}
          <Button variant={lead()} icon="refresh" onClick={() => done('restore')} disabled={busy}>
            Restore anyway
          </Button>
          {info.earlier && (
            <Button icon="undo" onClick={() => done('restore-earlier')} disabled={busy} title={copy.earlierLabel}>
              Restore the earlier copy
            </Button>
          )}
          <Button variant="plain" onClick={() => done('fresh')} disabled={busy}>
            Start fresh (keep the autosave)
          </Button>
        </>
      );
      break;
    case 'card':
      actions = (
        <>
          {withoutButton}
          <Button variant={lead()} icon="refresh" onClick={() => done('restore')} disabled={busy}>
            {copy.restoreLabel ?? 'Restore my card'}
          </Button>
          <Button variant="plain" onClick={() => done('fresh')} disabled={busy} title="Your autosave is kept: you can still restore it next time">
            Start fresh
          </Button>
        </>
      );
      break;
    case 'saved':
      actions = (
        <>
          {withoutButton}
          <Button variant={lead()} icon="open" onClick={() => done('reopen-saved')} disabled={busy}>
            Open {quoted(info.savedCard ?? 'card')} again
          </Button>
          <Button variant="plain" onClick={() => done('fresh')} disabled={busy}>
            Start fresh
          </Button>
        </>
      );
      break;
    default:
      actions = (
        <>
          <Button variant="primary" icon="refresh" onClick={() => done('restore-earlier')} disabled={busy}>
            {copy.earlierLabel || 'Restore the earlier copy'}
          </Button>
          <Button variant="plain" onClick={() => done('fresh')} disabled={busy}>
            Start fresh
          </Button>
        </>
      );
  }
  const showEarlierLink = copy.variant === 'card' && !!info.earlier;
  const canDiscard = !!info.card || (copy.variant === 'earlier' && !!info.earlier);
  const showWithoutLink = !!withoutChoice && !withoutLead;
  // "Go back further…": the card's earlier steps (an autosave or a saved card with steps; a card from a file has none to read)
  const stepsChoice: CrashNoteChoice | null = !info.steps?.canChoose ? null : copy.variant === 'saved' ? 'open-choose-step' : copy.variant === 'card' || copy.variant === 'loop' ? 'choose-step' : null;
  const also = info.steps?.alsoRecord ?? null;
  return (
    <LevelScope id="dialog:crash-note" title="Crash note" level="simple" chip="manual" contains="older copies, going back further, deleting the autosave">
    <NoteFrame closing={props.closing} modal seed={`crash-note-${copy.variant}`} labelledBy={`${uid}-t`} describedBy={`${uid}-d`} escape={!busy} onEscape={() => done('fresh')} className={`dg-crash dg-crash-${copy.variant}`} testId="crash-note">
      <div className="dg-note-head">
        <Icon name="torn" className="dg-note-icon" />
        <h2 id={`${uid}-t`} className="dg-note-title" aria-label={copy.title}>
          <CutoutTitle text={copy.title} variant="strip" seed={copy.variant === 'loop' ? 7 : 3} />
        </h2>
      </div>
      <p id={`${uid}-d`} className="dg-note-text">
        {copy.text}
      </p>
      {copy.detail && <p className="dg-note-text dg-note-also">{copy.detail}</p>}
      <Setting level="simple">
        <div className="dg-note-actions">{actions}</div>
      </Setting>
      {(showEarlierLink || canDiscard || showWithoutLink || stepsChoice || also) && (
        <div className="dg-note-links">
          {showWithoutLink && (
            <Setting level="more">
            <button type="button" className="dg-link" onClick={() => done(withoutChoice)} disabled={busy} title={info.steps?.without?.label ? `Leaves out: ${info.steps.without.label}` : undefined}>
              {copy.withoutLabel}
            </button>
            </Setting>
          )}
          {stepsChoice && (
            <Setting level="more">
            <button type="button" className="dg-link" onClick={() => done(stepsChoice)} disabled={busy}>
              Go back further…
            </button>
            </Setting>
          )}
          {also && (
            <Setting level="more">
            <button type="button" className="dg-link" onClick={() => done('restore-also')} disabled={busy} title={`Autosaved ${clockTime(also.savedAt)}`}>
              Restore the unsaved {quoted(also.name)} instead
            </button>
            </Setting>
          )}
          {showEarlierLink && (
            <Setting level="more">
            <button type="button" className="dg-link" onClick={() => done('restore-earlier')} disabled={busy}>
              {copy.earlierLabel}
            </button>
            </Setting>
          )}
          {canDiscard && (
            <Setting level="more">
            <button ref={discardLink} type="button" className="dg-link dg-link-quiet" onClick={() => setConfirming(true)}>
              Throw the autosave away
            </button>
            </Setting>
          )}
          <MoreSettings />
        </div>
      )}
    </NoteFrame>
    </LevelScope>
  );
}

// ---------------------------------------------------------------------------
// "Go back further…" (DOC-023): the card's steps from before the suspected crashing step
// ---------------------------------------------------------------------------

export function StepPickerCard(props: { rows: HistoryRow[]; opts: StepPickerOptions; onAnswer: (offset: number | null) => void; closing?: boolean }) {
  const { rows, opts } = props;
  const uid = useId();
  const [picked, setPicked] = useState<number | null>(rows[0]?.offset ?? null);
  return (
    <NoteFrame closing={props.closing} modal seed="step-picker-note" labelledBy={`${uid}-t`} describedBy={`${uid}-d`} escape onEscape={() => props.onAnswer(null)} className="dg-crash dg-steps" testId="step-picker">
      <div className="dg-note-head">
        <Icon name="undo" className="dg-note-icon" />
        <h2 id={`${uid}-t`} className="dg-note-question">
          Go back further
        </h2>
      </div>
      <p id={`${uid}-d`} className="dg-note-text">
        Pick the step of {quoted(opts.cardName)} to continue from. The steps after it stay in Redo.
      </p>
      <ul className="dg-steps-list" role="radiogroup" aria-labelledby={`${uid}-t`}>
        {rows.map((r) => (
          <li key={r.key}>
            <label className="dg-steps-row">
              <input type="radio" name={`${uid}-step`} checked={picked === r.offset} onChange={() => setPicked(r.offset)} />
              <span className="dg-steps-label">{r.label}</span>
              {r.at ? <span className="dg-steps-at">{clockTime(r.at)}</span> : null}
              {opts.tags?.[r.key] ? <span className="dg-steps-tag">{opts.tags[r.key]}</span> : null}
            </label>
          </li>
        ))}
      </ul>
      <div className="dg-note-actions">
        <Button variant="primary" icon="refresh" disabled={picked === null} onClick={() => picked !== null && props.onAnswer(picked)}>
          {opts.confirmLabel}
        </Button>
        <Button variant="plain" onClick={() => props.onAnswer(null)}>
          Back
        </Button>
      </div>
    </NoteFrame>
  );
}

// ---------------------------------------------------------------------------
// Step 2 (and the AI helper's crash)
// ---------------------------------------------------------------------------

export function AskLogCard(props: { opts: AskViewLogOptions; onAnswer: (c: ViewLogChoice) => void; closing?: boolean }) {
  const { opts } = props;
  const uid = useId();
  const app = opts.appCrash;
  const backend = !!opts.backendCrash;
  return (
    <NoteFrame
      closing={props.closing}
      modal={app}
      seed={app ? 'ask-log-note' : 'ai-helper-note'}
      labelledBy={`${uid}-t`}
      describedBy={`${uid}-d`}
      escape
      onEscape={() => props.onAnswer(null)}
      className={app ? 'dg-ask' : 'dg-ask dg-ask-corner'}
      testId={app ? 'ask-log' : 'ai-helper-crash'}
    >
      {app ? (
        <>
          <div className="dg-note-head">
            <Icon name="file" className="dg-note-icon" />
            <h2 id={`${uid}-t`} className="dg-note-question">
              {ASK_LOG_QUESTION}
            </h2>
          </div>
          <p id={`${uid}-d`} className="dg-note-text">
            {ASK_LOG_WHY}
          </p>
          {backend && (
            <p className="dg-note-text dg-note-also">
              <Icon name="warning" /> {BACKEND_CRASH_TEXT}
            </p>
          )}
        </>
      ) : (
        <div className="dg-note-head">
          <Icon name="warning" className="dg-note-icon" />
          <p id={`${uid}-t`} className="dg-note-text dg-note-strong">
            {BACKEND_CRASH_TEXT}
          </p>
          <span id={`${uid}-d`} hidden>
            {ASK_LOG_WHY}
          </span>
        </div>
      )}
      <div className="dg-note-actions">
        {app && (
          <Button variant="primary" icon="file" onClick={() => props.onAnswer('app')}>
            View log
          </Button>
        )}
        {backend && (
          <Button variant={app ? 'chip' : 'primary'} icon={app ? undefined : 'file'} onClick={() => props.onAnswer('server')}>
            View its log
          </Button>
        )}
        <Button variant="plain" onClick={() => props.onAnswer(null)}>
          Not now
        </Button>
      </div>
      <p className="dg-note-small">{app ? ASK_LOG_WHERE : ASK_LOG_WHERE_SERVER}</p>
    </NoteFrame>
  );
}
