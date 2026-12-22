/**
 * The words of the piece defaults in the panels (docs/PIECE_DEFAULTS.md; ledger UI-99, UI-100, UI-101): the Style tab's
 * "Every piece" section, the Follow default / Custom row in the Cut and Glue sections, and the card picture row. Pure:
 * only model imports, so the sentences are unit-tested as plain strings (defaultsText.test.ts) and no component has to
 * build a sentence of its own.
 *
 * Plain words only. The data names (`pieceDefaults`, `glueType`) never reach the screen.
 */
import { glueTypeName, type PieceDefaultField } from '../../model/pieceDefaults';
import { skillName } from '../../model/skill';
import type { GlueTypeId } from '../../model/types';

/** The Style tab section. */
export const EVERY_PIECE_TITLE = 'Every piece';
export const EVERY_PIECE_INTRO = 'Pieces follow these unless you set their own on the piece.';
export const EVERY_PIECE_RESET_HINT = "Use the style's own skill and way of sticking down for every piece again";
/** Under "Stuck down with" on a card that started as a dry fit, while the style decides the glue. */
export const DRY_START_NOTE = 'New pieces start Loose; "Fix in place" sticks them down with this.';
/** The button under a count of pieces that have their own value. */
export const MAKE_FOLLOW = 'Make them follow';

/** What each default is called where a sentence needs a noun. */
export const DEFAULT_NOUN: Record<PieceDefaultField, string> = { skill: 'skill', glueType: 'attachment' };
/** The control's own title in the panels. */
export const DEFAULT_TITLE: Record<PieceDefaultField, string> = { skill: 'Skill', glueType: 'Stuck down with' };
/** The section a piece's own value lives in (named in the status line: "Glue follows the default again"). */
const SECTION_WORD: Record<PieceDefaultField, string> = { skill: 'Skill', glueType: 'Glue' };

/** The name of a default's value: a skill level ("Weekend crafter") or a glue ("Glue stick"). */
export function defaultValueName(field: 'skill', value: number): string;
export function defaultValueName(field: 'glueType', value: GlueTypeId): string;
export function defaultValueName(field: PieceDefaultField, value: number | GlueTypeId): string;
export function defaultValueName(field: PieceDefaultField, value: number | GlueTypeId): string {
  return field === 'skill' ? skillName(value as number) : glueTypeName(value as GlueTypeId);
}

export interface SourceNoteInput {
  /** The name of the project's style ("Holiday"). */
  styleName: string;
  /** The owner has set this default (it is stored in the project). */
  isSet: boolean;
  /** The name of the style's own value ("Weekend crafter"), shown when the owner's value covers it. */
  styleValueName: string;
  /** The style gives its three kinds of piece different values of this field (the Diorama's foam pads). */
  variesByKind: boolean;
}

/**
 * The one line under a default saying where its value comes from:
 *   "The Holiday style's own."  or  "The Holiday style's own. Some pieces in this style have their own."
 *   "Set by you. The Holiday style has Weekend crafter."
 * "Some pieces in this style have their own" is only true while the style decides (a value the owner sets covers every kind).
 */
export function defaultSourceNote(i: SourceNoteInput): string {
  if (i.isSet) return `Set by you. The ${i.styleName} style has ${i.styleValueName}.`;
  const own = `The ${i.styleName} style's own.`;
  return i.variesByKind ? `${own} Some pieces in this style have their own.` : own;
}

/** "3 pieces have their own skill" / "1 piece has its own attachment". Empty when no piece has one. */
export function ownCountLine(field: PieceDefaultField, n: number): string {
  if (n <= 0) return '';
  return `${n} ${n === 1 ? 'piece has its' : 'pieces have their'} own ${DEFAULT_NOUN[field]}`;
}

/** The title of the make-them-follow button, for the sentence the screen reader reads with it. */
export function makeFollowTitle(field: PieceDefaultField, n: number): string {
  return `${ownCountLine(field, n)}: clear them so every piece follows the default ${DEFAULT_NOUN[field]}`;
}

/** The status line after "Make them follow": "3 pieces follow the default skill again." */
export function madeFollowStatus(field: PieceDefaultField, n: number): string {
  if (n <= 0) return '';
  return `${n} ${n === 1 ? 'piece follows' : 'pieces follow'} the default ${DEFAULT_NOUN[field]} again.`;
}

// ---------------------------------------------------------------------------------------------- Follow default / Custom

export type FollowChoice = 'follow' | 'custom';
export const FOLLOW_LABEL: Record<FollowChoice, string> = { follow: 'Follow default', custom: 'Custom' };
export const FOLLOW_HINT: Record<FollowChoice, string> = {
  follow: 'Use the default from the Style tab: this changes when the default does',
  custom: "Keep this value on the piece itself, whatever the default is",
};
/** The name of the chip group. */
export const followGroupName = (field: PieceDefaultField): string => `${DEFAULT_TITLE[field]}: follow the default or custom`;

/**
 * Picking the value a piece already follows is not a choice: it would store a custom value that looks the same (and stop
 * following). `mixed` = the selected pieces show different values, then any pick is a real choice.
 */
export const isNoopPick = (state: 'follow' | 'custom' | 'mixed', mixed: boolean, same: boolean): boolean => state === 'follow' && !mixed && same;

/** The words before the link: "Using the default: Weekend crafter" (the link and its brackets, "(Style tab)", follow). */
export function usingDefaultLine(valueName: string | null): string {
  return valueName ? `Using the default: ${valueName}` : "Using each piece's default";
}
/** The link that opens the Style tab. */
export const STYLE_TAB_LINK = 'Style tab';
export const STYLE_TAB_LINK_HINT = 'Open the Style tab to change the default';
/** The whole line as it reads on screen. */
export const usingDefaultText = (valueName: string | null): string => `${usingDefaultLine(valueName)} (${STYLE_TAB_LINK})`;

/** The line under the chips when the piece does NOT follow (same height as the following line, so nothing jumps). */
export function notFollowingLine(state: 'custom' | 'mixed'): string {
  return state === 'custom' ? 'Set on the piece itself.' : 'Some follow the default, some have their own.';
}

/** Status line after the Follow chip: "Skill follows the default again (Weekend crafter)". */
export function followAgainStatus(field: PieceDefaultField, valueName: string): string {
  return `${SECTION_WORD[field]} follows the default again (${valueName})`;
}
/** Status line after the Custom chip: "Skill is the piece's own now (Weekend crafter)". */
export function customNowStatus(field: PieceDefaultField, valueName: string): string {
  return `${SECTION_WORD[field]} is the piece's own now (${valueName})`;
}

// ---------------------------------------------------------------------------------------------- the card picture

export const CHOOSE_PICTURE = 'Choose a picture…';
export const CHOOSE_AGAIN = 'Choose again';
export const REMOVE_PICTURE = 'Remove';
export const CHOOSE_PICTURE_HINT = 'Pick a picture file from your computer and print it on the card';
export const REMOVE_PICTURE_HINT = 'Take the picture off the card (the picture stays in your library)';

// ---------------------------------------------------------------------------------------------- the card picture's place (card-picture-move)

export const FRAMING_HINT = 'Drag the picture to move it, turn the wheel to zoom. The picture always covers the whole card.';
export const FRAMING_ZOOM = 'Zoom';
export const FRAMING_ZOOM_HINT = '100% shows the whole picture cut to the card; more zooms in on the middle of it';
export const FRAMING_RESET = 'Fit and centre';
export const FRAMING_RESET_HINT = 'Put the picture back: just covering the card, in the middle';
export const FRAMING_RESET_STATUS = 'The card picture is back to fit the card, centred.';
/** The spoken value of the Zoom slider: "150 percent". */
export const zoomWords = (v: number): string => `${Math.round(v * 100)} percent`;