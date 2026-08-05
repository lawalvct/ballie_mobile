export const TAB_BAR_CONTENT_HEIGHT = 60;
export const TAB_BAR_MIN_BOTTOM_PADDING = 8;

export type TabBarMetrics = {
  height: number;
  paddingBottom: number;
};

export function getTabBarMetrics(bottomInset: number): TabBarMetrics {
  const safeBottomInset = Number.isFinite(bottomInset) ? Math.max(0, bottomInset) : 0;

  return {
    height: TAB_BAR_CONTENT_HEIGHT + safeBottomInset,
    paddingBottom: Math.max(TAB_BAR_MIN_BOTTOM_PADDING, safeBottomInset),
  };
}
