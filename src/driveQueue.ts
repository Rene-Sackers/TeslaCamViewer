/**
 * Browsers handle requests for files and folders one at a time, and a single listing can take many
 * seconds on a phone. This lets the search for clips wait for the clip the user wants to see.
 */

/** Long enough for a clip that was just found to appear on screen and start opening. */
const HEAD_START_MS = 100;

const urgent = new Set<Promise<unknown>>();

/** Marks a task the user is waiting for. */
export function asUrgent<T>(task: Promise<T>): Promise<T> {
  urgent.add(task);
  const settle = () => urgent.delete(task);
  task.then(settle, settle);
  return task;
}

/** Waits until nothing urgent is going on. */
export async function afterUrgent(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, HEAD_START_MS));
  while (urgent.size > 0) await Promise.allSettled(urgent);
}
