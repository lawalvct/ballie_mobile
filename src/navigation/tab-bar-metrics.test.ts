import {
  getTabBarMetrics,
  TAB_BAR_CONTENT_HEIGHT,
  TAB_BAR_MIN_BOTTOM_PADDING,
} from './tab-bar-metrics';

describe('getTabBarMetrics', () => {
  it('keeps a usable minimum padding when there is no system inset', () => {
    expect(getTabBarMetrics(0)).toEqual({
      height: TAB_BAR_CONTENT_HEIGHT,
      paddingBottom: TAB_BAR_MIN_BOTTOM_PADDING,
    });
  });

  it('adds the gesture navigation inset below the tab content', () => {
    expect(getTabBarMetrics(24)).toEqual({
      height: TAB_BAR_CONTENT_HEIGHT + 24,
      paddingBottom: 24,
    });
  });

  it('adds the larger Android three-button navigation inset', () => {
    expect(getTabBarMetrics(48)).toEqual({
      height: TAB_BAR_CONTENT_HEIGHT + 48,
      paddingBottom: 48,
    });
  });

  it('normalizes invalid or negative inset values', () => {
    expect(getTabBarMetrics(Number.NaN)).toEqual({
      height: TAB_BAR_CONTENT_HEIGHT,
      paddingBottom: TAB_BAR_MIN_BOTTOM_PADDING,
    });
    expect(getTabBarMetrics(-20)).toEqual({
      height: TAB_BAR_CONTENT_HEIGHT,
      paddingBottom: TAB_BAR_MIN_BOTTOM_PADDING,
    });
  });
});
