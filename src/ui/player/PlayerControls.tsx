import {
  GalleryThumbnails,
  Gauge,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  SkipBack,
  SkipForward,
  StepBack,
  StepForward,
  Target,
} from 'lucide-react';
import type { PlaybackEngine } from '../../player/PlaybackEngine.ts';
import { usePlaybackState } from '../../player/usePlayback.ts';
import { IconButton } from '../common/IconButton.tsx';
import styles from './PlayerControls.module.css';

const PLAYBACK_RATES = [0.25, 0.5, 1, 1.5, 2, 4];

interface PlayerControlsProps {
  engine: PlaybackEngine;
  /** Undefined when there is no older or newer clip. */
  onOlderClip?: () => void;
  onNewerClip?: () => void;
  /** Undefined for clips without an event. */
  onJumpToEvent?: () => void;
  showOtherCameras: boolean;
  /** Undefined when there is only one camera. */
  onToggleOtherCameras?: () => void;
  showTelemetry: boolean;
  onToggleTelemetry(): void;
  /** Whether a section of the clip is being chosen for export. */
  isExporting: boolean;
  onToggleExport(): void;
  isFullscreen: boolean;
  /** Undefined where the browser does not support it, such as on iPhones. */
  onToggleFullscreen?: () => void;
}

export function PlayerControls({
  engine,
  onOlderClip,
  onNewerClip,
  onJumpToEvent,
  showOtherCameras,
  onToggleOtherCameras,
  showTelemetry,
  onToggleTelemetry,
  isExporting,
  onToggleExport,
  isFullscreen,
  onToggleFullscreen,
}: PlayerControlsProps) {
  const { playing, rate } = usePlaybackState(engine);

  return (
    <div className={styles.container}>
      <div className={styles.controls}>
        <div className={styles.group}>
          {onJumpToEvent && (
            <button
              type="button"
              className={styles.event}
              onClick={onJumpToEvent}
              title="Event (E)"
              aria-label="Event"
            >
              <Target aria-hidden size={18} />
              <span>Event</span>
            </button>
          )}
        </div>

        <div className={styles.group}>
          <IconButton
            icon={SkipBack}
            label="Older clip (P)"
            disabled={!onOlderClip}
            onClick={onOlderClip}
          />
          <IconButton icon={RotateCcw} label="Back 5 seconds (←)" onClick={() => engine.skip(-5)} />
          <IconButton
            icon={StepBack}
            label="Previous frame (,)"
            className={styles.wideOnly}
            onClick={() => engine.step(-1)}
          />
          <IconButton
            icon={playing ? Pause : Play}
            label={playing ? 'Pause (space)' : 'Play (space)'}
            size="large"
            onClick={() => engine.toggle()}
          />
          <IconButton
            icon={StepForward}
            label="Next frame (.)"
            className={styles.wideOnly}
            onClick={() => engine.step(1)}
          />
          <IconButton
            icon={SkipForward}
            label="Newer clip (N)"
            disabled={!onNewerClip}
            onClick={onNewerClip}
          />
        </div>

        <div className={styles.group}>
          <select
            className={styles.rate}
            aria-label="Playback speed"
            value={rate}
            onChange={(event) => engine.setRate(Number(event.target.value))}
          >
            {PLAYBACK_RATES.map((option) => (
              <option key={option} value={option}>
                {option}×
              </option>
            ))}
          </select>
          {onToggleOtherCameras && (
            <IconButton
              icon={GalleryThumbnails}
              label="Other cameras (C)"
              active={showOtherCameras}
              onClick={onToggleOtherCameras}
            />
          )}
          <IconButton
            icon={Gauge}
            label="Driving data (T)"
            active={showTelemetry}
            onClick={onToggleTelemetry}
          />
          <IconButton
            icon={Scissors}
            label="Export a section (X)"
            active={isExporting}
            onClick={onToggleExport}
          />
          {onToggleFullscreen && (
            <IconButton
              icon={isFullscreen ? Minimize : Maximize}
              label="Full screen (F)"
              onClick={onToggleFullscreen}
            />
          )}
        </div>
      </div>
    </div>
  );
}
