import { useMemo } from 'react';

import { darkColors, lightColors, type ThemeColors } from '@/theme/tokens';
import { useThemeStore } from '@/theme/theme-store';

export function useAppTheme() {
  const mode = useThemeStore((state) => state.mode);
  const colors = mode === 'dark' ? darkColors : lightColors;

  return { mode, isDark: mode === 'dark', colors } as const;
}

export function useThemedStyles<T>(factory: (colors: ThemeColors) => T) {
  const theme = useAppTheme();
  const styles = useMemo(() => factory(theme.colors), [factory, theme.colors]);

  return { ...theme, styles };
}
