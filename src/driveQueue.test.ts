import { describe, expect, it } from 'vitest';
import { afterUrgent, asUrgent } from './driveQueue.ts';

describe('waiting for urgent tasks', () => {
  it('waits for a task that starts right after', async () => {
    const steps: string[] = [];
    const waiting = afterUrgent().then(() => steps.push('search'));
    const { promise, resolve } = Promise.withResolvers<void>();
    void asUrgent(promise.then(() => steps.push('clip')));
    await new Promise((done) => setTimeout(done, 150));
    expect(steps).toEqual([]);
    resolve();
    await waiting;
    expect(steps).toEqual(['clip', 'search']);
  });

  it('goes on after a task that failed', async () => {
    const task = asUrgent(Promise.reject(new Error('unplugged')));
    await expect(task).rejects.toThrow('unplugged');
    await afterUrgent();
  });
});
