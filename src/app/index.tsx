import { Redirect } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useAuthStore } from '@/stores/auth-store';
import { type ThemeColors } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

export default function Index() {
  const { colors, styles } = useThemedStyles(createStyles);
  const status = useAuthStore((state) => state.status);
  if (status === 'hydrating') return <View style={styles.loading}><ActivityIndicator size="large" color={colors.primary} /></View>;
  return <Redirect href={status === 'signed-in' ? '/(tabs)' : '/(auth)/login'} />;
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({ loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.canvas } });
