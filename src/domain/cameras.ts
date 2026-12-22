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
