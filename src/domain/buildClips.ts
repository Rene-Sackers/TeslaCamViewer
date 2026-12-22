import { compareCameras, type CameraId } from './cameras.ts';
import type { Clip, ClipSegment, ClipType, SourceFile } from './clip.ts';
import type { ClipEvent } from './event.ts';
import { parseWallTime, type WallTime } from './wallTime.ts';

const VIDEO_NAME = /^(\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2})-([a-z0-9_]+)\.mp4$/i;
const EVENT_FOLDER_NAME = /^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}$/;
const EVENT_FILE_NAMES = ['event.json', 'events.json'];
const THUMBNAIL_NAME = 'thumb.png';

/** Segments start about a minute apart. A longer pause means the car stopped recording. */
const MAX_START_DISTANCE_MS = 90_000;
/** Keeps hours of uninterrupted recent footage in clips of a practical length. */
const MAX_RECENT_SEGMENTS = 60;

const TYPE_FOLDERS: Record<string, ClipType> = {
  savedclips: 'saved',
  sentryclips: 'sentry',
  recentclips: 'recent',
};

/** The files of one folder that contains videos. */
export interface ClipFolder {
  path: string;
  type: ClipType | undefined;
  segments: ClipSegment[];
  eventFile?: SourceFile;
  thumbnail?: SourceFile;
  files: SourceFile[];
}

export function splitPath(path: string): { folder: string; name: string } {
  const slash = path.lastIndexOf('/');
  return { folder: path.slice(0, Math.max(slash, 0)), name: path.slice(slash + 1) };
}

export function isRelevantFile(name: string): boolean {
  const lower = name.toLowerCase();
  return VIDEO_NAME.test(name) || EVENT_FILE_NAMES.includes(lower) || lower === THUMBNAIL_NAME;
}

/** Whether the car makes a folder with this name for a single event. */
export function isEventFolderName(name: string): boolean {
  return EVENT_FOLDER_NAME.test(name);
}

function folderType(path: string): ClipType | undefined {
  const parts = path.toLowerCase().split('/');
  return parts.map((part) => TYPE_FOLDERS[part]).findLast((type) => type !== undefined);
}

function groupSegments(videos: Map<WallTime, Map<CameraId, SourceFile>>): ClipSegment[] {
  return [...videos]
    .map(([namedStart, cameras]) => ({ namedStart, cameras }))
    .toSorted((a, b) => a.namedStart - b.namedStart);
}

/** Groups the files of the chosen folder by the folder they are in. */
export function groupFolders(files: Iterable<SourceFile>): ClipFolder[] {
  const byFolder = new Map<string, SourceFile[]>();
  for (const file of files) {
    const { folder } = splitPath(file.path);
    const list = byFolder.get(folder);
    if (list) list.push(file);
    else byFolder.set(folder, [file]);
  }

  const folders: ClipFolder[] = [];
  for (const [path, folderFiles] of byFolder) {
    const videos = new Map<WallTime, Map<CameraId, SourceFile>>();
    let eventFile: SourceFile | undefined;
    let thumbnail: SourceFile | undefined;

    for (const file of folderFiles) {
      const { name } = splitPath(file.path);
      const [, stamp, camera] = VIDEO_NAME.exec(name) ?? [];
      const start = stamp ? parseWallTime(stamp) : undefined;
      if (start !== undefined && camera) {
        const cameras = videos.get(start) ?? new Map<CameraId, SourceFile>();
        cameras.set(camera.toLowerCase(), file);
        videos.set(start, cameras);
      } else if (EVENT_FILE_NAMES.includes(name.toLowerCase())) {
        eventFile = file;
      } else if (name.toLowerCase() === THUMBNAIL_NAME) {
        thumbnail = file;
      }
    }

    if (videos.size > 0) {
      const segments = groupSegments(videos);
      folders.push({
        path,
        type: folderType(path),
        segments,
        eventFile,
        thumbnail,
        files: folderFiles,
      });
    }
  }
  return folders;
}

function splitContinuous(segments: readonly ClipSegment[]): ClipSegment[][] {
  const runs: ClipSegment[][] = [];
  for (const segment of segments) {
    const run = runs.at(-1);
    const previous = run?.at(-1);
    const continues =
      run !== undefined &&
      previous !== undefined &&
      run.length < MAX_RECENT_SEGMENTS &&
      segment.namedStart - previous.namedStart <= MAX_START_DISTANCE_MS;
    if (continues) run.push(segment);
    else runs.push([segment]);
  }
  return runs;
}

function listCameras(segments: readonly ClipSegment[]): CameraId[] {
  const cameras = new Set(segments.flatMap((segment) => [...segment.cameras.keys()]));
  return [...cameras].toSorted(compareCameras);
}

/** For folders opened outside the usual TeslaCam structure, such as a single event folder. */
function guessType(folder: ClipFolder, event: ClipEvent | undefined): ClipType {
  if (event?.reason?.startsWith('sentry')) return 'sentry';
  const { name } = splitPath(folder.path);
  return event || isEventFolderName(name) ? 'saved' : 'recent';
}

/** What the name of an event folder tells about its clip. Undefined for other folders. */
export function pendingClip(
  path: string,
  readDetails: () => Promise<Clip | undefined>,
): Clip | undefined {
  const type = folderType(path);
  const { name } = splitPath(path);
  const time = isEventFolderName(name) ? parseWallTime(name) : undefined;
  if (time === undefined || type === undefined || type === 'recent') return undefined;
  return { id: path, type, time, segments: [], cameras: [], files: [], readDetails };
}

/** Turns one folder into clips: one per event folder, or one per uninterrupted recent drive. */
export function clipsFromFolder(folder: ClipFolder, event?: ClipEvent): Clip[] {
  const type = folder.type ?? guessType(folder, event);
  const runs = type === 'recent' ? splitContinuous(folder.segments) : [folder.segments];

  return runs.map((segments) => {
    const start = segments[0]!.namedStart;
    return {
      id: type === 'recent' ? `${folder.path}/${start}` : folder.path,
      type,
      time: event?.time ?? start,
      segments,
      cameras: listCameras(segments),
      event,
      // RecentClips holds a single thumbnail for the whole folder, so it fits none of the clips.
      thumbnail: type === 'recent' ? undefined : folder.thumbnail,
      files:
        type === 'recent'
          ? segments.flatMap((segment) => [...segment.cameras.values()])
          : folder.files,
    };
  });
}
