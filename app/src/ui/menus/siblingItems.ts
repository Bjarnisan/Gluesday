/** View > Little sibling (a submenu): the switch (off unless turned on) and taking off what it made. */
import { useStore } from '../../state/store';
import { setSibling, SIBLING_TEXT as T, takeOffSibling } from '../../sibling/choice';
import type { MenuItem } from './NotepadMenu';

export function siblingMenuItems(on: boolean, made: number): MenuItem[] {
  const say = (status: string) => useStore.getState().setUi({ status });
  return [
    {
      id: 'sibling',
      label: T.heading,
      submenu: [
        {
          id: 'siblingon',
          label: T.on,
          checked: on,
          hint: T.onHint,
          action: () => {
            setSibling(!on);
            say(on ? T.gone : T.coming);
          },
        },
        { id: 'siblingoff', label: T.takeOff, disabled: !made, hint: made ? T.takeOffHint : T.nothing, action: () => void takeOffSibling() },
      ],
    },
  ];
}
