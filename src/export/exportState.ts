/** What the user sees of an export that was started. */
export type ExportState =
  /** `progress` runs from 0 to 1. */
  | { status: 'running'; progress: number }
  /** `download` is set in browsers that cannot write to a chosen file: the user still has to save. */
  | { status: 'done'; download?: { url: string; name: string } }
  | { status: 'failed'; message: string };
