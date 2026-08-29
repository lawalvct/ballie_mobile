import { createSyncCoordinator } from '@/sync/sync-coordinator';

function deferred<Value>() {
  let resolve!: (value: Value) => void;
  const promise = new Promise<Value>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

describe('sync coordinator', () => {
  it('runs again when a sync is requested after the active run started', async () => {
    const first = deferred<number>();
    const second = deferred<number>();
    const task = jest
      .fn<Promise<number>, []>()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const sync = createSyncCoordinator(task);

    const initialSync = sync();
    const saveTriggeredSync = sync();
    expect(task).toHaveBeenCalledTimes(1);

    first.resolve(1);
    await Promise.resolve();
    await Promise.resolve();
    expect(task).toHaveBeenCalledTimes(2);

    second.resolve(2);
    await expect(Promise.all([initialSync, saveTriggeredSync])).resolves.toEqual([2, 2]);
  });
});
