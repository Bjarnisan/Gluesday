/**
 * What the controls below are about (the id of the picked piece). A panel that stays when another piece is picked keeps its sheets, its
 * headings and its buttons, but a control that holds something of the piece before begins anew: a text being typed, a knob being
 * dragged, an open list of colours. Its element is another one from then on, so what the hand or the keyboard still does to the old
 * one goes nowhere: never to the piece that is shown now. Without a panel that says so, nothing ever changes.
 */
import { createContext, useContext } from 'react';

export const AnewContext = createContext('');
export const useAnew = (): string => useContext(AnewContext);
