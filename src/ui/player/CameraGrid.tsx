import { VideoOff } from 'lucide-react';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { cameraLabel, type CameraId } from '../../domain/cameras.ts';
import type { CameraPlayer } from '../../player/CameraPlayer.ts';
import type { SlotStatus } from '../../player/VideoSlot.ts';
import styles from './CameraGrid.module.css';

interface CameraGridProps {
  players: readonly CameraPlayer[];
  statuses: Readonly<Record<CameraId, SlotStatus>>;
  mainCamera: CameraId;
  /** The camera that saw what triggered the event. */
  triggerCamera?: CameraId;
  onMainCameraChange(camera: CameraId): void;
  /** Whether the other cameras are shown next to the main one. */
  showOthers: boolean;
  /** Shown on top of the main camera. */
  children?: ReactNode;
}

/** Small cameras from left to right, as they are placed around the car. */
const ROW_ORDER: readonly CameraId[] = [
  'left_pillar',
  'left_repeater',
  'front',
  'back',
  'right_repeater',
  'right_pillar',
];

function rowPosition(camera: CameraId): number {
  const index = ROW_ORDER.indexOf(camera);
  return index === -1 ? ROW_ORDER.length : index;
}

/** One large camera with the others in a row below it. */
export function CameraGrid({
  players,
  statuses,
  mainCamera,
  triggerCamera,
  onMainCameraChange,
  showOthers,
  children,
}: CameraGridProps) {
  return (
    <div
      className={styles.grid}
      data-single={!showOthers || undefined}
      style={{ '--small-cameras': players.length - 1 }}
    >
      {players.map((player) => (
        <CameraTile
          key={player.camera}
          player={player}
          status={statuses[player.camera] ?? 'loading'}
          isMain={player.camera === mainCamera}
          isTrigger={player.camera === triggerCamera}
          onSelect={() => onMainCameraChange(player.camera)}
        />
      ))}
      <div className={styles.overlay}>{children}</div>
    </div>
  );
}

interface CameraTileProps {
  player: CameraPlayer;
  status: SlotStatus;
  isMain: boolean;
  isTrigger: boolean;
  onSelect(): void;
}

function CameraTile({ player, status, isMain, isTrigger, onSelect }: CameraTileProps) {
  const videos = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    videos.current!.append(player.element);
  }, [player]);

  const label = cameraLabel(player.camera);
  const message = { empty: 'No recording', failed: 'Cannot be played', loading: '', ready: '' };

  return (
    <button
      type="button"
      className={styles.tile}
      data-main={isMain || undefined}
      style={{ order: rowPosition(player.camera) }}
      disabled={isMain}
      onClick={onSelect}
      aria-label={isMain ? `${label} camera, enlarged` : `Enlarge ${label} camera`}
    >
      <div ref={videos} className={styles.videos} hidden={message[status] !== ''} />
      {message[status] && (
        <span className={styles.message}>
          <VideoOff aria-hidden />
          {message[status]}
        </span>
      )}
      <span className={styles.label}>
        {isTrigger && (
          <span className={styles.trigger} role="img" aria-label="Triggered the event" />
        )}
        {label}
      </span>
    </button>
  );
}
