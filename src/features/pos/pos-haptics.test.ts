import * as Haptics from 'expo-haptics';

import {
  hapticPosChargePressed,
  hapticPosItemAdded,
  hapticPosQuantityChanged,
} from '@/features/pos/pos-haptics';

jest.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
  impactAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(() => Promise.resolve()),
}));

describe('POS haptics', () => {
  beforeEach(() => jest.clearAllMocks());

  it('uses light, selection, and medium feedback for the intended POS actions', () => {
    hapticPosItemAdded();
    hapticPosQuantityChanged();
    hapticPosChargePressed();

    expect(Haptics.impactAsync).toHaveBeenNthCalledWith(1, 'light');
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenNthCalledWith(2, 'medium');
  });

  it('does not throw when a device rejects haptic feedback', () => {
    jest.mocked(Haptics.selectionAsync).mockRejectedValueOnce(new Error('Unavailable'));
    expect(() => hapticPosQuantityChanged()).not.toThrow();
  });
});
