/** Where the licences and credits of the animal voices are said (the film window and Help). */
import { RECORDINGS } from '../recordings';

export function SoundCredits() {
  return (
    <div className="puppet-credits">
      <p className="pk-field-label">About the animal sounds</p>
      <p className="pk-dlg-hint">The barks and meows are recordings, cut short and tuned to the song. “Other animal” is made by the computer. Your own recordings stay on this computer, in your card.</p>
      {/* words, not links: the addresses are in public/sounds/SOURCES.md, and About holds no more controls than it may */}
      <ul>
        {RECORDINGS.map((r) => (
          <li key={r.id}>
            “{r.title}” by {r.author}, {r.source}, {r.licence}
          </li>
        ))}
      </ul>
    </div>
  );
}
