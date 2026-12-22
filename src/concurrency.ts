/** Runs `task` for every item, with at most `limit` running at the same time. */
export async function forEachLimited<T>(
  items: Iterable<T>,
  limit: number,
  task: (item: T) => Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  // Workers share one iterator, so each item is taken once.
  const queue = items[Symbol.iterator]();
  const worker = async () => {
    for (let next = queue.next(); !next.done; next = queue.next()) {
      if (signal?.aborted) return;
      await task(next.value);
    }
  };
  await Promise.all(Array.from({ length: limit }, worker));
}
