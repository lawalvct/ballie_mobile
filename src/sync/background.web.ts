// Web preview only: browsers have no OS background-task scheduler, so these
// are no-ops. Android and iOS load ./background.ts instead. Sync still runs on
// sign-in, on app focus and when the network comes back (see AppProviders).
export async function registerBackgroundSync(): Promise<void> {}

export async function unregisterBackgroundSync(): Promise<void> {}
