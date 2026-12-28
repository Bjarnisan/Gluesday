import type { DialogId } from '../../state/store';

/** Every dialog there is. The type check wants each one named here. */
const DIALOG_NAMES: Record<Exclude<DialogId, null>, true> = {
  'new-project': true,
  show: true,
  years: true,
  'cutting-mat': true,
  snowflake: true,
  generate: true,
  export: true,
  advent: true,
  popup: true,
  'take-photo': true,
  'open-project': true,
  'update-card': true,
  about: true,
  references: true,
  drawing: true,
  'photo-parts': true,
};

/** A name from the address bar opens a dialog only when there is one of that name. */
export const isDialogName = (name: string): name is Exclude<DialogId, null> => Object.prototype.hasOwnProperty.call(DIALOG_NAMES, name);
