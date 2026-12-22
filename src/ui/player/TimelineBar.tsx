import { useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import { moveEnd, moveStart } from '../../domain/selection.ts';
import type { TimeRange, Timeline } from '../../domain/timeline.ts';
import { formatDuration, formatTime } from '../../domain/wallTime.ts';
import type { PlaybackEngine } from '../../player/PlaybackEngine.ts';
import { usePlaybackTime } from '../../player/usePlayback.ts';
import styles from './TimelineBar.module.css';

interface TimelineBarProps {
  engine: PlaybackEngine;
  eventLabel: string;
  /** Section of the clip being picked. Without it the bar only shows and changes the position. */
  selection?: TimeRange;
  onSelectionChange?(selection: TimeRange): void;
}

type Edge = keyof TimeRange;

const EDGES: readonly Edge[] = ['start', 'end'];

/** The whole clip on one bar, with missing footage and the event marked. */
export function TimelineBar({
  engine,
  eventLabel,
  selection,
  onSelectionChange,
}: TimelineBarProps) {
  const { timeline } = engine;
  const time = usePlaybackTime(engine);
  const bar = useRef<HTMLDivElement>(null);
  const [hoverTime, setHoverTime] = useState<number>();
  const [draggedEdge, setDraggedEdge] = useState<Edge>();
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

  // While an edge is dragged, the tooltip belongs to the edge and not to the pointer.
  const tooltipTime = selection && draggedEdge ? selection[draggedEdge] : hoverTime;

  return (
    <div className={styles.container}>
      <time className={styles.time}>{formatTime(timeline.startTime + time * 1000)}</time>
      <div className={selection ? `${styles.rail} ${styles.selecting}` : styles.rail}>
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
            {selection && (
              <>
                <div
                  className={styles.excluded}
                  style={{ left: 0, width: percent(selection.start) }}
                />
                <div
                  className={styles.excluded}
                  style={{ left: percent(selection.end), right: 0 }}
                />
              </>
            )}
          </div>
          {timeline.eventAt !== undefined && (
            <div
              className={styles.event}
              style={{ left: percent(timeline.eventAt) }}
              title={eventLabel}
            />
          )}
          {selection && (
            <div
              className={styles.selection}
              style={{
                left: percent(selection.start),
                width: percent(selection.end - selection.start),
              }}
            />
          )}
          <div className={styles.playhead} style={{ left: percent(time) }} />
          {tooltipTime !== undefined && (
            <div className={styles.tooltip} style={{ left: percent(tooltipTime) }}>
              {describeTime(timeline, tooltipTime)}
            </div>
          )}
        </div>
        {selection &&
          EDGES.map((edge) => (
            <SelectionHandle
              key={edge}
              edge={edge}
              engine={engine}
              bar={bar}
              selection={selection}
              onSelectionChange={onSelectionChange}
              onDragChange={(dragging) => setDraggedEdge(dragging ? edge : undefined)}
            />
          ))}
      </div>
      <span className={styles.time}>{formatDuration(timeline.duration - time)}</span>
    </div>
  );
}

interface SelectionHandleProps {
  edge: Edge;
  engine: PlaybackEngine;
  bar: RefObject<HTMLDivElement | null>;
  selection: TimeRange;
  onSelectionChange?(selection: TimeRange): void;
  onDragChange(dragging: boolean): void;
}

/**
 * One end of the selected section. Moving it also moves the playback position, so the frame at the
 * cut is on screen.
 */
function SelectionHandle({
  edge,
  engine,
  bar,
  selection,
  onSelectionChange,
  onDragChange,
}: SelectionHandleProps) {
  const { timeline } = engine;
  const value = selection[edge];
  /** Seconds between the pointer and the edge, so a handle grabbed off-centre does not jump. */
  const grabOffset = useRef(0);

  // Not limited to the bar: at its ends the handles reach beyond it.
  const pointerTime = (event: PointerEvent): number => {
    const { left, width } = bar.current!.getBoundingClientRect();
    return ((event.clientX - left) / width) * timeline.duration;
  };

  const move = (time: number) => {
    const next =
      edge === 'start' ? moveStart(selection, time) : moveEnd(selection, time, timeline.duration);
    onSelectionChange?.(next);
    engine.seek(next[edge]);
  };

  const startDrag = (event: PointerEvent) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    grabOffset.current = pointerTime(event) - value;
    onDragChange(true);
    engine.pause();
    engine.seek(value);
  };

  const drag = (event: PointerEvent) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    move(pointerTime(event) - grabOffset.current);
  };

  const handleKey = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    // The player shortcuts would otherwise jump through the clip on the same key.
    event.preventDefault();
    event.stopPropagation();
    const step = event.shiftKey ? 0.1 : 1;
    engine.pause();
    move(value + (event.key === 'ArrowLeft' ? -step : step));
  };

  // The limits are whatever moving as far as possible gives.
  const min = edge === 'start' ? 0 : moveEnd(selection, 0, timeline.duration).end;
  const max = edge === 'start' ? moveStart(selection, timeline.duration).start : timeline.duration;

  return (
    <div
      className={`${styles.handle} ${edge === 'start' ? styles.startHandle : styles.endHandle}`}
      style={{ left: `${(value / timeline.duration) * 100}%` }}
      role="slider"
      tabIndex={0}
      aria-label={edge === 'start' ? 'Start of section' : 'End of section'}
      aria-valuemin={Math.round(min)}
      aria-valuemax={Math.round(max)}
      aria-valuenow={Math.round(value)}
      aria-valuetext={formatTime(timeline.startTime + value * 1000)}
      onPointerDown={startDrag}
      onPointerMove={drag}
      onLostPointerCapture={() => onDragChange(false)}
      onKeyDown={handleKey}
    />
  );
}

function describeTime(timeline: Timeline, time: number): string {
  const missing = timeline.gaps.some((gap) => time >= gap.start && time < gap.end);
  const text = formatTime(timeline.startTime + time * 1000);
  return missing ? `${text} (not recorded)` : text;
}
