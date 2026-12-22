/** Camera name as used in the file names, e.g. `left_repeater`. Unknown names are kept as they are. */
export type CameraId = string;

/** Known cameras in display order. */
const CAMERA_LABELS = new Map<CameraId, string>([
  ['front', 'Front'],
  ['left_pillar', 'Left pillar'],
  ['right_pillar', 'Right pillar'],
  ['left_repeater', 'Left repeater'],
  ['back', 'Back'],
  ['right_repeater', 'Right repeater'],
]);

const CAMERA_ORDER = [...CAMERA_LABELS.keys()];

/**
 * Cameras by the code in `event.json`. Other codes are left out, because sources disagree on them
 * and the car also writes 0 for events that no camera triggered.
 */
const CAMERA_CODES = new Map<string, CameraId>([
  ['5', 'left_repeater'],
  ['6', 'right_repeater'],
]);

export function cameraFromCode(code: string | undefined): CameraId | undefined {
  return code === undefined ? undefined : CAMERA_CODES.get(code);
}

export function cameraLabel(camera: CameraId): string {
  const known = CAMERA_LABELS.get(camera);
  if (known) return known;
  const words = camera.replaceAll('_', ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function rank(camera: CameraId): number {
  const index = CAMERA_ORDER.indexOf(camera);
  return index === -1 ? CAMERA_ORDER.length : index;
}

export function compareCameras(a: CameraId, b: CameraId): number {
  return rank(a) - rank(b) || a.localeCompare(b);
}
