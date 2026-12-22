/** Where the licences and credits of the animal voices are said (the film window and Help). */
import { RECORDINGS } from '../recordings';

export function SoundCredits() {
  return (
    <div className="puppet-credits">
      <p className="pk-field-label">About the animal sounds</p>
      {RECORDINGS.length === 0 ? (
        <p className="pk-dlg-hint">The dog and cat voices are made by the computer. No recordings of real animals come with the program. Your own recordings stay on this computer, in your card.</p>
      ) : (
        <ul>
          {RECORDINGS.map((r) => (
            <li key={r.id}>
              “{r.title}” by {r.author},{' '}
              <a href={r.licenceUrl} target="_blank" rel="noreferrer">
                {r.licence}
              </a>{' '}
              (
              <a href={r.page} target="_blank" rel="noreferrer">
                source
              </a>
              ). Cut and tuned to the song.
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
