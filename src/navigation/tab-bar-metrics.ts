export const TAB_BAR_DOCK_HEIGHT = 68;
export const TAB_BAR_TOP_GUTTER = 12;
export const TAB_BAR_MIN_BOTTOM_PADDING = 15;

export type TabBarMetrics = {
  height: number;
  paddingBottom: number;
};

export function getTabBarMetrics(bottomInset: number): TabBarMetrics {
  const safeBottomInset = Number.isFinite(bottomInset) ? Math.max(0, bottomInset) : 0;

  return {
    height:
      TAB_BAR_DOCK_HEIGHT +
      TAB_BAR_TOP_GUTTER +
      Math.max(TAB_BAR_MIN_BOTTOM_PADDING, safeBottomInset),
    paddingBottom: Math.max(TAB_BAR_MIN_BOTTOM_PADDING, safeBottomInset),
  };
}
