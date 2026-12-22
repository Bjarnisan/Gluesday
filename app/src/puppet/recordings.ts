/**
 * Recorded animal voices that come with the program, and what their licences ask to be said. EMPTY: none is included yet.
 * A recording may only be added if it is public domain (CC0) or CC BY, checked on its own page; never share-alike,
 * non-commercial or "free for personal use". The files go in app/public/sounds/ with a line in its SOURCES.md, and here.
 */
export interface Recording {
  id: string;
  animal: 'dog' | 'cat';
  /** Under /sounds/. */
  file: string;
  title: string;
  author: string;
  /** e.g. "CC0 1.0" or "CC BY 4.0". */
  licence: string;
  licenceUrl: string;
  /** The page of the recording. */
  page: string;
}

export const RECORDINGS: readonly Recording[] = [];
