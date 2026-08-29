/**
 * Coalesce simultaneous sync requests while guaranteeing one trailing run.
 *
 * A mutation can be saved after an active sync has already pushed its outbox.
 * Incrementing the requested generation makes the worker run again before it
 * resolves, so that new mutation is not stranded until manual refresh.
 */
export function createSyncCoordinator<Result>(task: () => Promise<Result>) {
  let requestedGeneration = 0;
  let completedGeneration = 0;
  let active: Promise<Result> | null = null;

  const drain = async (): Promise<Result> => {
    let latest: Result | undefined;
    while (completedGeneration < requestedGeneration) {
      const generation = requestedGeneration;
      latest = await task();
      completedGeneration = generation;
    }
    return latest as Result;
  };

  return (): Promise<Result> => {
    requestedGeneration += 1;
    if (!active) {
      const running = drain();
      const tracked = running.finally(() => {
        if (active === tracked) active = null;
      });
      active = tracked;
    }
    return active;
  };
}
