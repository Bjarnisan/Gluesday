/** View > Paper motion: the two switches of the delete animations (DOC-161, 163). App preferences: no undo step. */
import { MOTION_TEXT, setMotionSetting, type MotionSettings } from '../../fx/settings';
import type { MenuItem } from './NotepadMenu';

export function motionMenuItems(s: MotionSettings): MenuItem[] {
  return [
    { id: 'motionh', label: MOTION_TEXT.heading, heading: true },
    { id: 'animateremoving', label: MOTION_TEXT.animate, checked: s.animate, action: () => setMotionSetting('animate', !s.animate), hint: MOTION_TEXT.animateHint },
    { id: 'livelypaper', label: MOTION_TEXT.lively, checked: s.lively, action: () => setMotionSetting('lively', !s.lively), hint: MOTION_TEXT.livelyHint },
  ];
}
