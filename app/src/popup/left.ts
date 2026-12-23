import { create } from 'zustand';
import type { Project } from '../model/types';

/** How far the pop-up card was opened in its window, 0 shut .. 1 a right angle: a photo is taken of it as it was left. */
export const usePopupOpen = create<{ open: number }>(() => ({ open: 1 }));

/** Somebody chose pieces of this card to stand up. */
export const isPopup = (p: Pick<Project, 'popup'>): boolean => Object.values(p.popup?.stand ?? {}).some(Boolean);
