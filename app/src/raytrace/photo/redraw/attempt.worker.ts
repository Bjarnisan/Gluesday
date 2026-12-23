import { doAttempt, type Ask } from './attempt';

self.onmessage = ({ data }: MessageEvent<Ask>) => {
  doAttempt(data).then(
    (got) => self.postMessage({ got }, { transfer: [got.picture.data.buffer as ArrayBuffer] }),
    (e: unknown) => self.postMessage({ error: e instanceof Error ? e.message : String(e) }),
  );
};
