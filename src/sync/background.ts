import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';

import { runFullSync } from '@/sync/engine';

const SYNC_TASK = 'ballie-background-sync';

TaskManager.defineTask(SYNC_TASK, async () => {
  try {
    await runFullSync();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

export async function registerBackgroundSync(): Promise<void> {
  const registered = await TaskManager.isTaskRegisteredAsync(SYNC_TASK);
  if (!registered) await BackgroundTask.registerTaskAsync(SYNC_TASK, { minimumInterval: 30 });
}

export async function unregisterBackgroundSync(): Promise<void> {
  if (await TaskManager.isTaskRegisteredAsync(SYNC_TASK)) {
    await BackgroundTask.unregisterTaskAsync(SYNC_TASK);
  }
}
