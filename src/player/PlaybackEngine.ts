import type { CameraId } from '../domain/cameras.ts';
import { locate, type Timeline, type TimelineSegment } from '../domain/timeline.ts';
import { CameraPlayer } from './CameraPlayer.ts';
import type { SlotStatus, VideoSlot } from './VideoSlot.ts';

export interface PlaybackState {
  playing: boolean;
  /** Waiting for video data. */
  loading: boolean;
  rate: number;
  segmentIndex: number;
  cameras: Readonly<Record<CameraId, SlotStatus>>;
}

/** Cameras further apart than this jump back in sync. Smaller differences are corrected by speed. */
const MAX_DRIFT = 0.3;
/** About half a frame. */
const DRIFT_TOLERANCE = 0.015;
const MAX_SPEED_CORRECTION = 0.1;
/** The next segment is loaded this many seconds of viewing time in advance. */
const PREPARE_AHEAD = 10;
/** The last frame starts a little before the end of the file. */
const END_MARGIN = 0.02;
const FRAME_SECONDS = 1 / 30;

/**
 * Plays all cameras of a clip in sync on one timeline.
 *
 * One camera leads: the timeline follows its video, and the other cameras follow the timeline.
 * While videos load or seek, the timeline stands still at `target`.
 */
export class PlaybackEngine {
  readonly timeline: Timeline;
  readonly players: readonly CameraPlayer[];

  private state: PlaybackState;
  private currentTime = 0;
  private target: number | undefined;
  private frameRequest: number;
  private readonly stateListeners = new Set<() => void>();
  private readonly timeListeners = new Set<() => void>();

  constructor(timeline: Timeline, cameras: readonly CameraId[], startAt = 0) {
    this.timeline = timeline;
    this.players = cameras.map((camera) => new CameraPlayer(camera));
    this.state = { playing: false, loading: true, rate: 1, segmentIndex: 0, cameras: {} };
    this.seek(startAt);
    this.frameRequest = requestAnimationFrame(this.tick);
  }

  /** Seconds since the start of the timeline. */
  get time(): number {
    return this.currentTime;
  }

  readonly getState = (): PlaybackState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.stateListeners.add(listener);
    return () => this.stateListeners.delete(listener);
  };

  /** Notifies on every change of `time`, up to once per screen refresh. */
  readonly subscribeTime = (listener: () => void): (() => void) => {
    this.timeListeners.add(listener);
    return () => this.timeListeners.delete(listener);
  };

  play(): void {
    if (this.currentTime >= this.timeline.duration - END_MARGIN) this.seek(0);
    this.update({ playing: true });
  }

  pause(): void {
    this.update({ playing: false });
    this.pauseVideos();
  }

  toggle(): void {
    if (this.state.playing) this.pause();
    else this.play();
  }

  setRate(rate: number): void {
    this.update({ rate });
  }

  /** Goes to a time, or to the next footage if there is none at that time. */
  seek(time: number): void {
    this.goTo(locate(this.timeline, time));
  }

  /** Moves by a number of seconds. Moving back into a gap ends up before the gap. */
  skip(seconds: number): void {
    this.goTo(locate(this.timeline, this.currentTime + seconds, seconds < 0 ? 'before' : 'after'));
  }

  step(frames: number): void {
    this.pause();
    this.skip(frames * FRAME_SECONDS);
  }

  dispose(): void {
    cancelAnimationFrame(this.frameRequest);
    this.stateListeners.clear();
    this.timeListeners.clear();
    for (const player of this.players) player.dispose();
  }

  private get segment(): TimelineSegment {
    return this.timeline.segments[this.state.segmentIndex]!;
  }

  private goTo({ time, segmentIndex }: { time: number; segmentIndex: number }): void {
    this.update({ segmentIndex });
    this.pauseVideos();
    this.target = time;
    for (const player of this.players) {
      const track = this.segment.tracks.get(player.camera);
      player.activate(segmentIndex, track);
      player.active.seek(time - this.segment.start - (track?.offset ?? 0));
    }
    this.setTime(time);
  }

  private readonly tick = () => {
    this.frameRequest = requestAnimationFrame(this.tick);

    for (const player of this.players) player.updateDisplay();
    const slots = this.players.map((player) => player.active);
    const loading = slots.some((slot) => slot.status === 'loading');
    this.update({
      loading,
      cameras: Object.fromEntries(
        this.players.map((player) => [player.camera, player.active.status]),
      ),
    });

    if (this.target !== undefined) {
      if (loading) return;
      this.target = undefined;
    }
    if (this.state.playing) this.advance(slots);
    this.prepareNextSegment();
  };

  /** Moves the timeline along with the leading video and keeps the other cameras in step. */
  private advance(slots: readonly VideoSlot[]): void {
    const leader = this.findLeader(slots);
    if (!leader?.track || leader.video.currentTime >= leader.track.duration - END_MARGIN) {
      this.finishSegment();
      return;
    }

    const segmentTime = leader.track.offset + leader.video.currentTime;
    leader.video.playbackRate = this.state.rate;
    leader.play();
    for (const slot of slots) {
      if (slot !== leader) this.follow(slot, segmentTime);
    }
    this.setTime(this.segment.start + segmentTime);
  }

  /** The camera with the longest recording covers the whole segment. */
  private findLeader(slots: readonly VideoSlot[]): VideoSlot | undefined {
    let leader: VideoSlot | undefined;
    for (const slot of slots) {
      if (!slot.track || slot.status === 'failed') continue;
      if (!leader || slot.track.duration > leader.track!.duration) leader = slot;
    }
    return leader;
  }

  private follow(slot: VideoSlot, segmentTime: number): void {
    if (!slot.track || slot.status !== 'ready') return;
    const position = segmentTime - slot.track.offset;
    if (position < 0 || position >= slot.track.duration) {
      slot.pause();
      return;
    }

    const drift = slot.video.currentTime - position;
    if (Math.abs(drift) > MAX_DRIFT * Math.max(1, this.state.rate)) {
      slot.seek(position);
      return;
    }
    const correction =
      Math.abs(drift) < DRIFT_TOLERANCE
        ? 0
        : Math.min(Math.max(drift, -MAX_SPEED_CORRECTION), MAX_SPEED_CORRECTION);
    slot.video.playbackRate = this.state.rate * (1 - correction);
    slot.play();
  }

  private finishSegment(): void {
    const segmentIndex = this.state.segmentIndex + 1;
    const next = this.timeline.segments[segmentIndex];
    if (next) {
      this.goTo({ time: next.start, segmentIndex });
    } else {
      this.pause();
      this.setTime(this.timeline.duration);
    }
  }

  private prepareNextSegment(): void {
    const remaining = this.segment.start + this.segment.duration - this.currentTime;
    if (!this.state.playing || remaining > PREPARE_AHEAD * Math.max(1, this.state.rate)) return;
    const segmentIndex = this.state.segmentIndex + 1;
    const next = this.timeline.segments[segmentIndex];
    if (!next) return;
    for (const player of this.players) {
      player.prepare(segmentIndex, next.tracks.get(player.camera));
    }
  }

  private pauseVideos(): void {
    for (const player of this.players) player.active.pause();
  }

  private setTime(time: number): void {
    if (time === this.currentTime) return;
    this.currentTime = time;
    for (const listener of this.timeListeners) listener();
  }

  /** Listeners are only called when something changed, because this runs on every frame. */
  private update(changes: Partial<PlaybackState>): void {
    const next = { ...this.state, ...changes };
    if (changes.cameras && isSame(changes.cameras, this.state.cameras)) {
      next.cameras = this.state.cameras;
    }
    if (isSame(next, this.state)) return;
    this.state = next;
    for (const listener of this.stateListeners) listener();
  }
}

function isSame<T extends object>(a: T, b: T): boolean {
  const keys = Object.keys(a) as (keyof T)[];
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
}
