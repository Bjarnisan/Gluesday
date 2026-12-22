/** Where the licences and credits of the animal voices are said (the film window and Help). */
import { SCISSORS_CREDIT as S } from '../../sound/scissors';
import { RECORDINGS } from '../recordings';

export function SoundCredits() {
  return (
    <div className="puppet-credits">
      <p className="pk-field-label">About the recorded sounds</p>
      <p className="pk-dlg-hint">The barks and meows are recordings, cut short and tuned to the song. “Other animal” is made by the computer. Your own recordings stay on this computer, in your card. The scissors in the films are a recording of real blades, with the paper made by the computer.</p>
      {/* words, not links: the addresses are in public/sounds/SOURCES.md, and About holds no more controls than it may */}
      <ul>
        <li>
          “{S.title}” by {S.author}, {S.source}, {S.licence}
        </li>
        {RECORDINGS.map((r) => (
          <li key={r.id}>
            “{r.title}” by {r.author}, {r.source}, {r.licence}
          </li>
        ))}
      </ul>
    </div>
  );
}
