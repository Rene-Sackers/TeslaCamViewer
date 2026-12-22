/**
 * Keeps a short log of what the app did and how long that took, to find out what goes wrong on
 * devices that are hard to test on. It stays on the device unless the user copies it, and must not
 * contain names of files or places.
 */

const MAX_LINES = 200;
/** How a folder was opened matters most, so the first lines are always kept. */
const KEPT_LINES = 100;
const lines: string[] = [];

export function logStep(text: string): void {
  lines.push(`${(performance.now() / 1000).toFixed(2)}s ${text}`);
  if (lines.length > MAX_LINES) lines.splice(KEPT_LINES, 1);
}

export function describeError(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

/** Logs when a task starts and how it ends. A task that hangs only leaves the first line. */
export async function logged<T>(
  name: string,
  task: Promise<T>,
  describe?: (result: T) => string,
): Promise<T> {
  const start = performance.now();
  const passed = () => `${Math.round(performance.now() - start)} ms`;
  logStep(`${name}: started`);
  try {
    const result = await task;
    logStep(`${name}: ${passed()}${describe ? `, ${describe(result)}` : ''}`);
    return result;
  } catch (error) {
    logStep(`${name}: failed after ${passed()}, ${describeError(error)}`);
    throw error;
  }
}

export function createReport(): string {
  // The build puts a hash of the contents in the file name.
  const build = new URL(import.meta.url).pathname.split('/').at(-1);
  return [`Build: ${build}`, `Browser: ${navigator.userAgent}`, ...lines].join('\n');
}
