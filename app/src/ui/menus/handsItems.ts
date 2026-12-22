/** View > Show hands, and which card they are cut from (only while they are on). App preferences: no undo step. */
import { HAND_CARDS, HANDS_TEXT, setHandCard, setShowHands, type HandCard, type HandSettings } from '../../hands/settings';
import type { MenuItem } from './NotepadMenu';

export function handsMenuItems(s: HandSettings): MenuItem[] {
  const show: MenuItem = { id: 'showhands', label: HANDS_TEXT.show, checked: s.on, action: () => setShowHands(!s.on), hint: HANDS_TEXT.showHint };
  if (!s.on) return [show];
  const cards = (Object.keys(HAND_CARDS) as HandCard[]).map((id): MenuItem => ({ id: `hands-${id}`, label: HAND_CARDS[id].name, radio: true, checked: s.card === id, swatches: [HAND_CARDS[id].hand, HAND_CARDS[id].sleeve], action: () => setHandCard(id) }));
  return [show, { id: 'handscard', label: HANDS_TEXT.card, submenu: cards }];
}
