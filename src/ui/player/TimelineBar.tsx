import { useRef, useState, type PointerEvent } from 'react';
import type { Timeline } from '../../domain/timeline.ts';
import { formatDuration, formatTime } from '../../domain/wallTime.ts';
import type { PlaybackEngine } from '../../player/PlaybackEngine.ts';
import { usePlaybackTime } from '../../player/usePlayback.ts';
import styles from './TimelineBar.module.css';

interface TimelineBarProps {
  engine: PlaybackEngine;
  eventLabel: string;
}

/** The whole clip on one bar, with missing footage and the event marked. */
export function TimelineBar({ engine, eventLabel }: TimelineBarProps) {
  const { timeline } = engine;
  const time = usePlaybackTime(engine);
  const bar = useRef<HTMLDivElement>(null);
  const [hoverTime, setHoverTime] = useState<number>();
  const resumeAfterDrag = useRef(false);

  const percent = (seconds: number) => `${(seconds / timeline.duration) * 100}%`;

  const timeAt = (event: PointerEvent): number => {
    const { left, width } = bar.current!.getBoundingClientRect();
    const fraction = Math.min(Math.max((event.clientX - left) / width, 0), 1);
    return fraction * timeline.duration;
  };

  const startDrag = (event: PointerEvent) => {
    if (event.button !== 0) return;
    bar.current!.setPointerCapture(event.pointerId);
    resumeAfterDrag.current = engine.getState().playing;
    engine.pause();
    engine.seek(timeAt(event));
  };

  const movePointer = (event: PointerEvent) => {
    setHoverTime(timeAt(event));
    if (bar.current!.hasPointerCapture(event.pointerId)) engine.seek(timeAt(event));
  };

  const endDrag = () => {
    if (resumeAfterDrag.current) engine.play();
    resumeAfterDrag.current = false;
  };

  return (
    <div className={styles.container}>
      <time className={styles.time}>{formatTime(timeline.startTime + time * 1000)}</time>
      <div
        ref={bar}
        className={styles.bar}
        role="slider"
        tabIndex={0}
        aria-label="Position in clip"
        aria-valuemin={0}
        aria-valuemax={Math.round(timeline.duration)}
        aria-valuenow={Math.round(time)}
        aria-valuetext={formatTime(timeline.startTime + time * 1000)}
        onPointerDown={startDrag}
        onPointerMove={movePointer}
        onPointerLeave={() => setHoverTime(undefined)}
        onLostPointerCapture={endDrag}
      >
        <div className={styles.track}>
          <div className={styles.played} style={{ width: percent(time) }} />
          {timeline.gaps.map((gap) => (
            <div
              key={gap.start}
              className={styles.gap}
              style={{ left: percent(gap.start), width: percent(gap.end - gap.start) }}
            />
          ))}
        </div>
        {timeline.eventAt !== undefined && (
          <div
            className={styles.event}
            style={{ left: percent(timeline.eventAt) }}
            title={eventLabel}
          />
        )}
        <div className={styles.playhead} style={{ left: percent(time) }} />
        {hoverTime !== undefined && (
          <div className={styles.tooltip} style={{ left: percent(hoverTime) }}>
            {describeTime(timeline, hoverTime)}
          </div>
        )}
      </div>
      <span className={styles.time}>{formatDuration(timeline.duration - time)}</span>
    </div>
  );
}

function describeTime(timeline: Timeline, time: number): string {
  const missing = timeline.gaps.some((gap) => time >= gap.start && time < gap.end);
  const text = formatTime(timeline.startTime + time * 1000);
  return missing ? `${text} (not recorded)` : text;
}
