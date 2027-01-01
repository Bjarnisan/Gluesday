/** Listens to the page's pulse and writes down when it stands still (diag/still.ts). */
import { stillDb, type StillWord } from './stillDb';

/** No pulse for so long: the page stands still. (One pulse may be late, and the note must be there before a closed tab is ended.) */
const STILL_MS = 300;

const db = stillDb();
let timer: ReturnType<typeof setTimeout> | undefined, written = false;

const put = (id: string, at: number | null): void => {
  written = at !== null;
  void db.then((d) => {
    const s = d.transaction('still', 'readwrite').objectStore('still');
    if (at === null) s.delete(id);
    else s.put(at, id);
  }).catch(() => {});
};

self.onmessage = (e: MessageEvent<StillWord>): void => {
  const word = e.data, id = 'pulse' in word ? word.pulse : word.rest;
  clearTimeout(timer);
  if (written) put(id, null);
  if ('pulse' in word) timer = setTimeout(() => put(id, Date.now()), STILL_MS);
};
