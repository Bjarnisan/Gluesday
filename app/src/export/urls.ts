/**
 * The object URLs a dialog makes (a finished file, a preview). Closing the dialog revokes them all; a file that is finished
 * after that (an export that was still running when the dialog was closed) gets no URL and is not downloaded.
 */
import { useEffect, useRef } from 'react';

export interface UrlList {
  /** A URL for the blob, or null once closed: then nothing is made, so nothing is left behind and nothing downloads. */
  add(blob: Blob): string | null;
  open(): void;
  close(): void;
}

export function urlList(): UrlList {
  const live: string[] = [];
  let closed = false;
  return {
    add(blob) {
      if (closed) return null;
      const url = URL.createObjectURL(blob);
      live.push(url);
      return url;
    },
    open() {
      closed = false;
    },
    close() {
      closed = true;
      for (const url of live.splice(0)) URL.revokeObjectURL(url);
    },
  };
}

/** A list that is open while the component is mounted (React's development double mount opens it again). */
export function useUrlList(): UrlList {
  const ref = useRef<UrlList | null>(null);
  ref.current ??= urlList();
  const list = ref.current;
  useEffect(() => {
    list.open();
    return () => list.close();
  }, [list]);
  return list;
}
