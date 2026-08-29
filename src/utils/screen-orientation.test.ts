import * as ScreenOrientation from 'expo-screen-orientation';

import { isPosOrientationRoute, lockAppOrientation } from '@/utils/screen-orientation';

jest.mock('expo-screen-orientation', () => ({
  OrientationLock: {
    PORTRAIT_UP: 3,
    LANDSCAPE: 5,
  },
  lockAsync: jest.fn(),
}));

const lockAsync = ScreenOrientation.lockAsync as jest.MockedFunction<
  typeof ScreenOrientation.lockAsync
>;

describe('screen orientation', () => {
  beforeEach(() => {
    lockAsync.mockReset();
    lockAsync.mockResolvedValue(undefined);
  });

  it('locks the selling workspace to landscape', async () => {
    await expect(lockAppOrientation('landscape')).resolves.toBe(true);
    expect(lockAsync).toHaveBeenCalledWith(ScreenOrientation.OrientationLock.LANDSCAPE);
  });

  it('locks register opening and other screens to upright portrait', async () => {
    await expect(lockAppOrientation('portrait')).resolves.toBe(true);
    expect(lockAsync).toHaveBeenCalledWith(ScreenOrientation.OrientationLock.PORTRAIT_UP);
  });

  it('does not crash the screen when a device rejects an orientation lock', async () => {
    lockAsync.mockRejectedValueOnce(new Error('Orientation is unavailable'));
    await expect(lockAppOrientation('landscape')).resolves.toBe(false);
  });

  it('keeps the POS workspace and receipt out of the root portrait fallback', () => {
    expect(isPosOrientationRoute('pos')).toBe(true);
    expect(isPosOrientationRoute('pos-receipt')).toBe(true);
    expect(isPosOrientationRoute('(tabs)')).toBe(false);
    expect(isPosOrientationRoute(undefined)).toBe(false);
  });
});
