/** About / how-to. OWNER: UI theme agent. */
import { useStore } from '../../state/store';
import { APP_LOGO_SEED, APP_NAME, Button, CutoutTitle, Dialog, DialogCloseButton, Icon, Kbd, StickyNote, type IconName } from '../kit';
import { STYLES } from '../../model/styles';
import { openReferenceLibrary } from '../references/ReferenceLibrary';
import { LEVEL_KEY, LEVEL_KEY_HELP } from '../level/wording';
import './dialogs.css';
import { SoundCredits } from '../../puppet/ui/SoundCredits';

const styleList = (() => {
  const names = STYLES.map((s) => s.name);
  return names.length > 5 ? `${names.slice(0, 5).join(', ')} and ${names.length - 5} more` : names.join(', ');
})();

const STEPS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'palette', title: 'Pick a style', text: `File → New card, or the Style menu at any time: ${styleList}.` },
  { icon: 'image', title: 'Bring in your photo', text: 'File → New card from my own photo makes the whole photo the card. AI → Cut out a photo takes one person or thing out of it. File → Turn a drawing into paper remakes a drawing as paper pieces. You can also drop a picture on the card.' },
  { icon: 'text', title: 'Add letters & shapes', text: 'Use the tool strip on the left for cut-out lettering (every letter its own colour), paper shapes, freehand cuts, tape and glue smears.' },
  { icon: 'scissors', title: 'Neat or messy', text: 'Click a piece, then “Cut: neat or messy” on the right. Skill to the left gives wobbly, messy cuts, to the right neat ones. The Style tab has the same slider for all pieces at once.' },
  { icon: 'glue', title: 'Move it, then stick it down', text: 'Drag pieces where you want them. “Fix in place” on the right sticks a piece down: move it after that and it leaves a mark. Tape holds what it covers until you lift it. A glue smear is for looks.' },
  { icon: 'light', title: 'Change the light', text: 'The Light tab on the right has the lamps, the room, the camera and the table. Try a preset first.' },
  { icon: 'magic', title: 'Need more bits?', text: 'AI → Make a picture with AI… makes stars, ornaments or anything else on this computer, ready to print and cut.' },
  { icon: 'export', title: 'Save, send or print', text: 'Ctrl+S keeps the card so you can change it later. Ctrl+E makes a picture, a PDF or a film to send. Ctrl+P prints the card at its real size.' },
];

const KEYS: [string, string][] = [
  ['Ctrl+Alt+N', 'New card'],
  ['Ctrl+O', 'Open a saved card'],
  ['Ctrl+S', 'Save'],
  ['Ctrl+Shift+S', 'Save as'],
  ['Ctrl+I', 'Import photos'],
  ['Ctrl+E', 'Save or send'],
  ['Ctrl+P', 'Print the card'],
  ['Ctrl+Z / Ctrl+Y', 'Undo / redo'],
  ['Ctrl+0 / Ctrl+1', 'Fit card / actual pixels'],
  ['Ctrl++ / Ctrl+−', 'Zoom in / out'],
  ['Press Alt during a drag', 'No snapping to the card edges, centre or other pieces'],
  ['Hold Alt, then drag', 'Drag a copy of the piece'],
  ['Shift while turning', 'Turn in steps of 15°'],
  ['Ctrl+G / Ctrl+Shift+G', 'Group the picked pieces / ungroup them'],
  ['Click again / Alt+click', 'Pick one piece inside a group'],
  ['Alt+Shift+→ / Alt+Shift+←', 'Put the picked pieces in a group / take them out'],
  [LEVEL_KEY, LEVEL_KEY_HELP],
  ['Alt / F10', 'Open the menus with the keyboard'],
];

export function AboutDialog() {
  const close = useStore((s) => s.closeDialog);
  return (
    <Dialog
      title="How to make a card"
      icon="help"
      onClose={close}
      width={820}
      footer={
        <>
          <Button
            icon="book"
            onClick={() => {
              // the button says "Reference library": open the library itself, not only the side tab
              close();
              openReferenceLibrary();
            }}
          >
            Reference library
          </Button>
          <DialogCloseButton variant="primary">Let’s cut!</DialogCloseButton>
        </>
      }
    >
      <div className="pk-about-hero">
        <CutoutTitle text={APP_NAME} seed={APP_LOGO_SEED} size={34} />
        <p>Cards, invitations and collages that look printed, cut out by hand and glued together — imperfect on purpose.</p>
      </div>
      <ol className="pk-about-steps">
        {STEPS.map((s, i) => (
          <li key={s.title} className="pk-about-step" style={{ ['--i' as string]: i } as React.CSSProperties}>
            <span className="pk-about-num">{i + 1}</span>
            <Icon name={s.icon} className="pk-about-icon" />
            <div>
              <div className="pk-about-title">{s.title}</div>
              <div className="pk-about-text">{s.text}</div>
            </div>
          </li>
        ))}
      </ol>
      {/* help, not settings: this dialog is the same in Simple and in All settings (A14) */}
      <p className="pk-about-levels">
        <b>Simple and All settings:</b> the panels start out simple, with the settings that change the card most. A “more settings” button opens the rest of a section, and the All settings switch at the top shows
        everything. Nothing is lost when a setting is hidden: it keeps its value and still shapes the card.
      </p>
      <SoundCredits />
      {/* what the licence asks a program with a window to say (LICENSE, 5 d; NOTICE.md) */}
      <p className="pk-about-levels">
        <b>Licence:</b> Copyright © 2026–2027 Bjarnisan. {APP_NAME} is free software under the GNU Affero General Public License, version 3, and comes without any warranty. You may use, change and share it under that
        licence; its name and logo are not part of it. Source code and licence: github.com/Bjarnisan/Gluesday. The cards you make are yours.
      </p>
      <div className="pk-about-bottom">
        <div className="pk-about-keys">
          <div className="pk-field-label">Keyboard</div>
          <table>
            <tbody>
              {KEYS.map(([k, v]) => (
                <tr key={k}>
                  <td className="pk-about-kbd">
                    {k.split(' / ').map((part, i) => (
                      <span key={part}>
                        {i > 0 && ' / '}
                        <Kbd>{part}</Kbd>
                      </span>
                    ))}
                  </td>
                  <td>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <StickyNote seed="about-credits">
          Runs entirely on this computer — the AI models too. Fonts are open-licensed (OFL). Reference photos live in the <b>references</b> folder of the project, with their sources and licences.
        </StickyNote>
      </div>
    </Dialog>
  );
}
