import type { CameraTrack } from '../domain/timeline.ts';

export type SlotStatus = 'empty' | 'loading' | 'ready' | 'failed';

/** Offsets this small are not worth a seek. */
const SEEK_TOLERANCE = 0.005;

/** A video element that holds the recording of one camera in one segment. */
export class VideoSlot {
  readonly video: HTMLVideoElement;
  segmentIndex: number | undefined;
  track: CameraTrack | undefined;

  private url: string | undefined;
  private failed = false;
  /** Position to go to as soon as the element can. Newer requests replace older ones. */
  private wantedPosition: number | undefined;

  constructor() {
    this.video = document.createElement('video');
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.preload = 'auto';
    this.video.disablePictureInPicture = true;
    this.video.disableRemotePlayback = true;
    this.video.addEventListener('loadedmetadata', this.applyWantedPosition);
    this.video.addEventListener('seeked', this.applyWantedPosition);
    this.video.addEventListener('error', () => {
      if (this.url) this.failed = true;
    });
  }

  get status(): SlotStatus {
    if (!this.track) return 'empty';
    if (this.failed) return 'failed';
    const settled =
      this.wantedPosition === undefined &&
      !this.video.seeking &&
      this.video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
    return settled ? 'ready' : 'loading';
  }

  async load(segmentIndex: number, track: CameraTrack | undefined): Promise<void> {
    this.release();
    this.segmentIndex = segmentIndex;
    this.track = track;
    if (!track) return;

    try {
      const file = await track.source.open();
      if (this.track !== track) return;
      this.url = URL.createObjectURL(file);
      this.video.src = this.url;
    } catch (error) {
      if (this.track !== track) return;
      console.warn(`Could not open ${track.source.path}`, error);
      this.failed = true;
    }
  }

  seek(position: number): void {
    if (!this.track) return;
    this.wantedPosition = Math.min(Math.max(position, 0), this.track.duration);
    this.applyWantedPosition();
  }

  play(): void {
    if (this.video.paused && !this.video.ended) {
      // Rejected when a pause or a new source follows quickly, which is harmless.
      this.video.play().catch(() => undefined);
    }
  }

  pause(): void {
    if (!this.video.paused) this.video.pause();
  }

  /** Frees the decoder. Phones only have a few of those. */
  release(): void {
    this.pause();
    this.segmentIndex = undefined;
    this.track = undefined;
    this.wantedPosition = undefined;
    this.failed = false;
    if (this.url) {
      URL.revokeObjectURL(this.url);
      this.url = undefined;
      this.video.removeAttribute('src');
      this.video.load();
    }
  }

  private readonly applyWantedPosition = () => {
    const { video, wantedPosition } = this;
    if (wantedPosition === undefined || video.seeking) return;
    if (!this.url || video.readyState < HTMLMediaElement.HAVE_METADATA) return;
    this.wantedPosition = undefined;
    if (Math.abs(video.currentTime - wantedPosition) > SEEK_TOLERANCE) {
      video.currentTime = wantedPosition;
    }
  };
}
