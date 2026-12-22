import { useRef, useState } from 'react';
import { describeClip } from '../../domain/categories.ts';
import { cameraFromCode, type CameraId } from '../../domain/cameras.ts';
import type { Clip } from '../../domain/clip.ts';
import { moveEnd, moveStart } from '../../domain/selection.ts';
import { eventLeadIn, type TimeRange, type Timeline } from '../../domain/timeline.ts';
import { planDuration, planExport } from '../../export/exportPlan.ts';
import { canCombineCameras, useExport } from '../../export/useExport.ts';
import type { PlaybackEngine } from '../../player/PlaybackEngine.ts';
import { usePlaybackEngine, usePlaybackState, usePlaybackTime } from '../../player/usePlayback.ts';
import { useTelemetry, type ClipTelemetry } from '../../player/useTelemetry.ts';
import type { Settings } from '../../settings.ts';
import { RouteSketch } from '../telemetry/RouteSketch.tsx';
import { TelemetryOverlay } from '../telemetry/TelemetryOverlay.tsx';
import { CameraGrid } from './CameraGrid.tsx';
import styles from './ClipPlayer.module.css';
import { ExportDialog } from './ExportDialog.tsx';
import { ExportPanel } from './ExportPanel.tsx';
import { PlayerControls } from './PlayerControls.tsx';
import { TimelineBar } from './TimelineBar.tsx';
import { useFullscreen } from './useFullscreen.ts';
import { usePlayerShortcuts } from './usePlayerShortcuts.ts';

/** A clip opens this long before its event. */
const OPEN_LEAD_SECONDS = 3;
/** Lead-in when jumping to the event, so the viewer sees what led up to it. */
const JUMP_LEAD_SECONDS = 5;

interface ClipPlayerProps {
  clip: Clip;
  timeline: Timeline;
  settings: Settings;
  onSettingsChange(changes: Partial<Settings>): void;
  onOlderClip?: () => void;
  onNewerClip?: () => void;
  onDelete(): void;
}

export function ClipPlayer(props: ClipPlayerProps) {
  const { timeline, clip } = props;
  const startAt = eventLeadIn(timeline, OPEN_LEAD_SECONDS);
  const engine = usePlaybackEngine(timeline, clip.cameras, startAt);
  return engine ? <PlayerView {...props} engine={engine} /> : null;
}

function PlayerView({
  clip,
  timeline,
  settings,
  onSettingsChange,
  onOlderClip,
  onNewerClip,
  onDelete,
  engine,
}: ClipPlayerProps & { engine: PlaybackEngine }) {
  const view = useRef<HTMLElement>(null);
  const { cameras, loading, segmentIndex } = usePlaybackState(engine);
  const triggerCamera = cameraFromCode(clip.event?.cameraCode);
  const [mainCamera, setMainCamera] = useState<CameraId>(
    () => clip.cameras.find((camera) => camera === triggerCamera) ?? clip.cameras[0]!,
  );
  const { isFullscreen, toggleFullscreen } = useFullscreen(view);
  const telemetry = useTelemetry(timeline, segmentIndex);
  /** Only set while the user chooses what to export. */
  const [section, setSection] = useState<TimeRange>();
  const [exportedCameras, setExportedCameras] = useState<ReadonlySet<CameraId>>(
    () => new Set(canCombineCameras ? clip.cameras : clip.cameras.slice(0, 1)),
  );
  const exporter = useExport();

  const eventStart = eventLeadIn(timeline, JUMP_LEAD_SECONDS);
  const jumpToEvent =
    eventStart === undefined
      ? undefined
      : () => {
          engine.seek(eventStart);
          engine.play();
        };
  const toggleTelemetry = () => onSettingsChange({ showTelemetry: !settings.showTelemetry });

  const toggleOtherCameras = () =>
    onSettingsChange({ showOtherCameras: !settings.showOtherCameras });

  const wholeClip: TimeRange = { start: 0, end: timeline.duration };
  const toggleExport = () => setSection(section ? undefined : wholeClip);
  // Setting an edge beyond the other one starts a new section, up to that end of the clip.
  const setSectionStart = () => {
    const isBeyondEnd = engine.time >= section!.end;
    setSection(moveStart(isBeyondEnd ? wholeClip : section!, engine.time));
  };
  const setSectionEnd = () => {
    const isBeforeStart = engine.time <= section!.start;
    setSection(moveEnd(isBeforeStart ? wholeClip : section!, engine.time, timeline.duration));
  };
  const chosenCameras = clip.cameras.filter((camera) => exportedCameras.has(camera));
  const startExport = () => {
    engine.pause();
    void exporter.start(timeline, section!, chosenCameras);
  };

  usePlayerShortcuts({
    ' ': () => engine.toggle(),
    ArrowLeft: () => engine.skip(-5),
    ArrowRight: () => engine.skip(5),
    ',': () => engine.step(-1),
    '.': () => engine.step(1),
    e: jumpToEvent,
    p: onOlderClip,
    n: onNewerClip,
    t: toggleTelemetry,
    c: toggleOtherCameras,
    l: () => onSettingsChange({ showSidebar: !settings.showSidebar }),
    Delete: onDelete,
    f: toggleFullscreen,
    x: toggleExport,
    i: section && setSectionStart,
    o: section && setSectionEnd,
    ...Object.fromEntries(
      clip.cameras.map((camera, index) => [String(index + 1), () => setMainCamera(camera)]),
    ),
  });

  return (
    <section
      ref={view}
      className={styles.player}
      data-wide={!settings.showSidebar || undefined}
      aria-label="Player"
    >
      <div className={styles.cameras}>
        <CameraGrid
          players={engine.players}
          statuses={cameras}
          mainCamera={mainCamera}
          triggerCamera={triggerCamera}
          onMainCameraChange={setMainCamera}
          showOthers={settings.showOtherCameras}
        >
          {loading && <div className={styles.spinner} role="status" aria-label="Loading video" />}
          {settings.showTelemetry && (
            <DrivingData
              engine={engine}
              segmentIndex={segmentIndex}
              telemetry={telemetry}
              clip={clip}
              settings={settings}
              onSettingsChange={onSettingsChange}
            />
          )}
        </CameraGrid>
      </div>
      <div className={styles.bottom}>
        <TimelineBar
          engine={engine}
          eventLabel={describeClip(clip)}
          selection={section}
          onSelectionChange={setSection}
        />
        <PlayerControls
          engine={engine}
          onOlderClip={onOlderClip}
          onNewerClip={onNewerClip}
          onJumpToEvent={jumpToEvent}
          showOtherCameras={settings.showOtherCameras}
          onToggleOtherCameras={clip.cameras.length > 1 ? toggleOtherCameras : undefined}
          showTelemetry={settings.showTelemetry}
          onToggleTelemetry={toggleTelemetry}
          isExporting={section !== undefined}
          onToggleExport={toggleExport}
          isFullscreen={isFullscreen}
          onToggleFullscreen={toggleFullscreen}
        />
        {section && (
          <ExportPanel
            startTime={timeline.startTime + section.start * 1000}
            endTime={timeline.startTime + section.end * 1000}
            duration={planDuration(planExport(timeline, section, chosenCameras))}
            cameras={clip.cameras}
            selectedCameras={exportedCameras}
            onSelectedCamerasChange={setExportedCameras}
            canCombine={canCombineCameras}
            onSetStart={setSectionStart}
            onSetEnd={setSectionEnd}
            onExport={startExport}
            onClose={() => setSection(undefined)}
          />
        )}
      </div>
      {exporter.state && (
        <ExportDialog state={exporter.state} onCancel={exporter.cancel} onClose={exporter.close} />
      )}
    </section>
  );
}

interface DrivingDataProps {
  engine: PlaybackEngine;
  segmentIndex: number;
  telemetry: ClipTelemetry;
  clip: Clip;
  settings: Settings;
  onSettingsChange(changes: Partial<Settings>): void;
}

/** Separate component, so that only this part renders while the video plays. */
function DrivingData({
  engine,
  segmentIndex,
  telemetry,
  clip,
  settings,
  onSettingsChange,
}: DrivingDataProps) {
  usePlaybackTime(engine);
  const sample = telemetry.sampleAt(segmentIndex, engine.time);
  return (
    <>
      <div className={styles.route}>
        <RouteSketch route={telemetry.route} position={sample} event={clip.event?.position} />
      </div>
      <div className={styles.telemetry}>
        <TelemetryOverlay
          sample={sample}
          unit={settings.speedUnit}
          onUnitChange={(speedUnit) => onSettingsChange({ speedUnit })}
        />
      </div>
    </>
  );
}
