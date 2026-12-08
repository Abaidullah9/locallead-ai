/** Run async work with a fixed concurrency limit. */
export async function runConcurrent<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
  deadline?: number
): Promise<R[]> {
  const results: R[] = [];
  let cursor = 0;

  async function runner(): Promise<void> {
    while (true) {
      if (deadline && Date.now() > deadline) return;
      const index = cursor++;
      if (index >= items.length) return;
      try {
        results[index] = await worker(items[index], index);
      } catch {
        // Individual failures are handled inside the worker.
      }
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => runner());
  await Promise.all(workers);
  return results;
}
