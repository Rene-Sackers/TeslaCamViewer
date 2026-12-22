import { X } from 'lucide-react';
import { useId } from 'react';
import { cameraLabel, type CameraId } from '../../domain/cameras.ts';
import { formatDuration, formatTime, type WallTime } from '../../domain/wallTime.ts';
import { IconButton } from '../common/IconButton.tsx';
import styles from './ExportPanel.module.css';

interface ExportPanelProps {
  /** Wall-clock times of the edges. */
  startTime: WallTime;
  endTime: WallTime;
  /** Length of the resulting video in seconds, without the parts that were not recorded. */
  duration: number;
  /** All cameras of the clip. */
  cameras: readonly CameraId[];
  selectedCameras: ReadonlySet<CameraId>;
  onSelectedCamerasChange(cameras: ReadonlySet<CameraId>): void;
  /** Whether this browser can combine several cameras into one picture. */
  canCombine: boolean;
  /** Moves the start of the section to the playback position. */
  onSetStart(): void;
  onSetEnd(): void;
  onExport(): void;
  onClose(): void;
}

/** Chooses what to export. Not modal, so the clip can still be played and scrubbed. */
export function ExportPanel({
  startTime,
  endTime,
  duration,
  cameras,
  selectedCameras,
  onSelectedCamerasChange,
  canCombine,
  onSetStart,
  onSetEnd,
  onExport,
  onClose,
}: ExportPanelProps) {
  const radioName = useId();
  const count = selectedCameras.size;

  const choose = (camera: CameraId, checked: boolean) => {
    if (!canCombine) {
      onSelectedCamerasChange(new Set([camera]));
      return;
    }
    const next = new Set(selectedCameras);
    if (checked) next.add(camera);
    else next.delete(camera);
    onSelectedCamerasChange(next);
  };

  return (
    <section className={styles.panel} aria-label="Export a section">
      <div className={styles.row}>
        <Edge label="Start" time={startTime} shortcut="I" onSet={onSetStart} />
        <Edge label="End" time={endTime} shortcut="O" onSet={onSetEnd} />
        <span className={styles.length}>
          Length <strong>{formatDuration(duration)}</strong>
        </span>
        <fieldset className={styles.cameras}>
          <legend className={styles.legend}>Cameras</legend>
          {cameras.map((camera) => (
            <label key={camera} className={styles.camera}>
              <input
                type={canCombine ? 'checkbox' : 'radio'}
                name={canCombine ? undefined : radioName}
                checked={selectedCameras.has(camera)}
                onChange={(event) => choose(camera, event.target.checked)}
              />
              {cameraLabel(camera)}
            </label>
          ))}
        </fieldset>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.export}
            disabled={count === 0 || duration <= 0}
            onClick={onExport}
          >
            Export
          </button>
          <IconButton icon={X} label="Close export" onClick={onClose} />
        </div>
      </div>
      <p className={styles.hint}>
        {!canCombine && 'This browser cannot combine cameras, so choose one. '}
        {describeResult(count)} Location and driving data are left out.
      </p>
    </section>
  );
}

function describeResult(cameraCount: number): string {
  if (cameraCount === 0) return 'Choose at least one camera.';
  if (cameraCount === 1) return 'Copied without loss of quality.';
  return 'Combined into one picture. This can take a while.';
}

interface EdgeProps {
  label: string;
  time: WallTime;
  /** Key that does the same as the button. */
  shortcut: string;
  onSet(): void;
}

/** The start or the end of the section. */
function Edge({ label, time, shortcut, onSet }: EdgeProps) {
  return (
    <div className={styles.edge}>
      <span>{label}</span>
      <strong>{formatTime(time)}</strong>
      <button
        type="button"
        className={styles.set}
        title={`Set the ${label.toLowerCase()} to the current position (${shortcut})`}
        onClick={onSet}
      >
        Set to current position
      </button>
    </div>
  );
}
