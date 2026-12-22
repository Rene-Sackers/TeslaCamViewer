const WIDTH = 160;
/** The first frames after the car wakes up can be dark. */
const CAPTURE_AT_SECONDS = 1;
const TIMEOUT_MS = 10_000;

/** Makes a small picture from the start of a video. */
export async function captureFrame(file: File): Promise<Blob | undefined> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  try {
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => {
        video.currentTime = Math.min(CAPTURE_AT_SECONDS, video.duration / 2);
      };
      video.onseeked = () => resolve();
      video.onerror = () => reject(new Error(`${file.name} cannot be played`));
      setTimeout(() => reject(new Error(`${file.name} took too long to load`)), TIMEOUT_MS);
      video.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = Math.round((WIDTH * video.videoHeight) / video.videoWidth);
    canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve) =>
      canvas.toBlob((blob) => resolve(blob ?? undefined), 'image/jpeg', 0.8),
    );
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}
