/**
 * The card comes alive: the person's one choice (remembered on this computer, never in the card), the words, and a flag the
 * other idle visitor (the paper cat) reads. Small: this loads with the app.
 */
import { create } from 'zustand';

export const ALIVE_KEY = 'gluesday.alive';

const read = (): boolean => {
  try {
    return localStorage.getItem(ALIVE_KEY) !== '0';
  } catch {
    return true;
  }
};

export const useAlive = create<{ welcome: boolean }>(() => ({ welcome: read() }));

export function setAliveWelcome(on: boolean): void {
  useAlive.setState({ welcome: on });
  try {
    localStorage.setItem(ALIVE_KEY, on ? '1' : '0');
  } catch {
    /* kept for this session */
  }
}

/** True from the moment the lamp starts to go out until the pieces are stuck down again. */
export const onStage = { alive: false };

export const ALIVE_TEXT = {
  heading: 'Card comes alive',
  welcome: 'My card may come alive',
  welcomeHint: 'Leave the program alone for ten minutes and the pieces may get up and walk about. Come back and they stick themselves down again, a little crooked. One Undo puts everything back. At most once a day. Remembered on this computer',
  call: 'Let it come alive now',
  callHint: 'The lamp goes out and the pieces wake up. Press a key or a mouse button to switch the lamp on again',
  step: 'The pieces got up and walked',
  noteTitle: 'Your card came alive!',
  note: 'The pieces went for a walk and are stuck down again, a little crooked.',
  back: 'Put everything back',
  keep: 'Leave it like this',
  putBack: 'Everything is back where you stuck it.',
  nothing: 'Nothing moved: everything is stuck too well.',
  empty: 'There is nothing on the card to wake up yet.',
  standard: 'The card only comes alive in the Standard look.',
  busy: 'The card is waiting: finish what is on screen first, then call it again.',
  waking: 'The lamp is going out… press a key or a mouse button to switch it on again.',
  failed: 'The pieces would not wake up.',
} as const;
