import * as ScreenOrientation from 'expo-screen-orientation';

export type AppOrientation = 'portrait' | 'landscape';

export function isPosOrientationRoute(rootSegment: string | undefined): boolean {
  return rootSegment === 'pos' || rootSegment === 'pos-receipt';
}

const orientationLocks: Record<AppOrientation, ScreenOrientation.OrientationLock> = {
  portrait: ScreenOrientation.OrientationLock.PORTRAIT_UP,
  landscape: ScreenOrientation.OrientationLock.LANDSCAPE,
};

export async function lockAppOrientation(orientation: AppOrientation): Promise<boolean> {
  try {
    await ScreenOrientation.lockAsync(orientationLocks[orientation]);
    return true;
  } catch {
    // Browsers and a few device modes can reject orientation locks. The screen
    // remains usable in its current orientation when that happens.
    return false;
  }
}
