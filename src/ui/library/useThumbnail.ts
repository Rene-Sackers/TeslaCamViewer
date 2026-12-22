import { useEffect, useState } from 'react';
import type { Clip } from '../../domain/clip.ts';
import { captureFrame } from '../../media/captureFrame.ts';

/** Captured pictures, kept because making them is slow. */
const captured = new WeakMap<Clip, Blob>();
/** Captures run one after the other, to leave the video decoders to the player. */
let captureQueue: Promise<unknown> = Promise.resolve();

async function capture(clip: Clip, signal: AbortSignal): Promise<Blob | undefined> {
  const cameras = clip.segments[0]?.cameras;
  const source = cameras?.get('front') ?? cameras?.values().next().value;
  if (!source || signal.aborted) return undefined;
  const picture = captured.get(clip) ?? (await captureFrame(await source.open()));
  if (picture) captured.set(clip, picture);
  return picture;
}

function loadPicture(clip: Clip, signal: AbortSignal): Promise<Blob | undefined> {
  if (clip.thumbnail) return clip.thumbnail.open();
  const result = captureQueue.then(() => capture(clip, signal));
  captureQueue = result.catch(() => undefined);
  return result;
}

/** URL of the picture from the car, or of a frame of the video if the car made none. */
export function useThumbnail(clip: Clip): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const loading = new AbortController();
    let created: string | undefined;
    loadPicture(clip, loading.signal)
      .then((picture) => {
        if (!picture || loading.signal.aborted) return;
        created = URL.createObjectURL(picture);
        setUrl(created);
      })
      // Encrypted and damaged clips have no picture. The list shows an icon instead.
      .catch(() => undefined);
    return () => {
      loading.abort();
      if (created) URL.revokeObjectURL(created);
      setUrl(undefined);
    };
  }, [clip]);
  return url;
}
