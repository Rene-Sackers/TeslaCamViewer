import type { CameraId } from '../domain/cameras.ts';
import type { CameraTrack } from '../domain/timeline.ts';
import { VideoSlot } from './VideoSlot.ts';

/**
 * Shows one camera across segments. While one element plays, the other loads the next segment, so
 * switching between files is not visible.
 */
export class CameraPlayer {
  readonly camera: CameraId;
  /** Both video elements, stacked. The page puts this wherever the camera should appear. */
  readonly element: HTMLElement;

  private readonly slots: readonly [VideoSlot, VideoSlot];
  /** The slot that belongs to the current segment. */
  private current: VideoSlot;
  /** The slot on screen, which lags behind `current` until that has a picture. */
  private displayed: VideoSlot;

  constructor(camera: CameraId) {
    this.camera = camera;
    this.slots = [new VideoSlot(), new VideoSlot()];
    this.current = this.displayed = this.slots[0];
    this.element = document.createElement('div');
    this.element.className = 'camera-videos';
    this.element.append(this.slots[0].video, this.slots[1].video);
    this.markDisplayed();
  }

  get active(): VideoSlot {
    return this.current;
  }

  /** Switches to a segment, using the prepared element when there is one. */
  activate(segmentIndex: number, track: CameraTrack | undefined): void {
    const loaded = this.slots.find((slot) => slot.segmentIndex === segmentIndex);
    if (this.current !== loaded) this.current.pause();
    this.current = loaded ?? this.hidden;
    if (!loaded) void this.current.load(segmentIndex, track);
  }

  /** Loads a segment in the background. */
  prepare(segmentIndex: number, track: CameraTrack | undefined): void {
    if (this.current !== this.displayed) return;
    if (this.hidden.segmentIndex !== segmentIndex) void this.hidden.load(segmentIndex, track);
  }

  /** Puts the current segment on screen once it has a picture. */
  updateDisplay(): void {
    if (this.current === this.displayed || this.current.status === 'loading') return;
    const previous = this.displayed;
    this.displayed = this.current;
    this.markDisplayed();
    previous.release();
  }

  dispose(): void {
    for (const slot of this.slots) slot.release();
    this.element.remove();
  }

  private get hidden(): VideoSlot {
    return this.displayed === this.slots[0] ? this.slots[1] : this.slots[0];
  }

  private markDisplayed(): void {
    for (const slot of this.slots) {
      slot.video.toggleAttribute('data-displayed', slot === this.displayed);
    }
  }
}
