/**
 * "Follow default | Custom" above the Skill slider (Cut section) and above "Stuck down with" (Glue section): does the
 * selected piece follow the card-wide default or keep a value of its own (docs/PIECE_DEFAULTS.md section 2 item 4; ledger
 * UI-100). A row of two real chips (a radio group: Tab reaches the picked chip, the arrows move between them) and, while
 * the piece follows, a plain line "Using the default: Weekend crafter (Style tab)" whose link opens the Style tab.
 * Mixed selection: no chip is picked; choosing one applies to every selected piece.
 *
 * Pure markup: the panel passes the state and what to do (so the row is tested as static markup). Interface level: basic
 * (a Setting declared "simple"; the Cut and Glue sections have no level of their own yet, so it always shows).
 */
import { ChoiceChips, Button } from '../kit';
import { Setting } from '../level/Setting';
import type { PieceDefaultField } from '../../model/pieceDefaults';
import type { FollowState } from '../../state/pieceDefaults';
import { FOLLOW_HINT, FOLLOW_LABEL, STYLE_TAB_LINK, STYLE_TAB_LINK_HINT, followGroupName, notFollowingLine, usingDefaultLine, type FollowChoice } from './defaultsText';
import './defaults.css';

export interface FollowRowProps {
  field: PieceDefaultField;
  state: FollowState;
  /** The default's value in words ("Weekend crafter"), or null when the selected pieces get different ones. */
  valueName: string | null;
  onChoose: (choice: FollowChoice) => void;
  onOpenStyleTab: () => void;
  /** Default `simple`. A paper shape's Glue section is `more` (the card-wide default decides; the piece keeps its row once it is custom). */
  level?: 'simple' | 'more';
}

export function FollowRow(props: FollowRowProps) {
  const { state } = props;
  return (
    <Setting level={props.level ?? 'simple'} keepWhen={state !== 'follow'}>
      <div className="pp-follow" data-follow={state}>
        <ChoiceChips<FollowChoice | ''>
          value={state === 'mixed' ? '' : state}
          columns={2}
          ariaLabel={followGroupName(props.field)}
          options={(['follow', 'custom'] as const).map((v) => ({ value: v, label: FOLLOW_LABEL[v], hint: FOLLOW_HINT[v] }))}
          onChange={(v) => v && props.onChoose(v)}
        />
        {/* one line in every state, the same height, so touching the control never moves the controls below */}
        <p className="pp-follow-note">
          {state === 'follow' ? (
            <>
              {/* (the trailing space is for the text of the line: copied or read out it says "crafter (Style tab)"; the gap is the CSS) */}
              <span>{usingDefaultLine(props.valueName)} </span>
              <span className="pp-follow-linkset">
                <span aria-hidden>(</span>
                <Button size="sm" variant="plain" className="pp-follow-link" onClick={props.onOpenStyleTab} title={STYLE_TAB_LINK_HINT}>
                  {STYLE_TAB_LINK}
                </Button>
                <span aria-hidden>)</span>
              </span>
            </>
          ) : (
            <span>{notFollowingLine(state)}</span>
          )}
        </p>
      </div>
    </Setting>
  );
}
