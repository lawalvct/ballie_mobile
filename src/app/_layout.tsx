import 'react-native-gesture-handler';

import { Redirect, Stack, useSegments, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { AppProviders } from '@/providers/AppProviders';
import { useAuthStore } from '@/stores/auth-store';
import { colors, radius } from '@/theme/tokens';

function ProtectedNavigator() {
  const status = useAuthStore((state) => state.status);
  const segments = useSegments();
  const inAuth = segments[0] === '(auth)';
  if (status === 'hydrating') return <View style={styles.loading}><ActivityIndicator size="large" color={colors.primary} /></View>;
  if (status === 'signed-out' && !inAuth) return <Redirect href="/(auth)/login" />;
  if (status === 'signed-in' && inAuth) return <Redirect href="/(tabs)" />;
  return <><StatusBar style="dark" /><Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas }, animation: 'slide_from_right' }} /></>;
}

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return <View style={styles.error}><Text style={styles.errorTitle}>The app could not open this screen</Text><Text selectable style={styles.errorText}>{error.message}</Text><Pressable onPress={retry} style={styles.retry}><Text style={styles.retryText}>Try again</Text></Pressable></View>;
}

export default function RootLayout() {
  return <AppProviders><ProtectedNavigator /></AppProviders>;
}

const styles = StyleSheet.create({ loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.canvas }, error: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, backgroundColor: colors.canvas }, errorTitle: { color: colors.ink, fontSize: 20, fontWeight: '800', textAlign: 'center' }, errorText: { color: colors.inkMuted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 9 }, retry: { minHeight: 50, minWidth: 150, alignItems: 'center', justifyContent: 'center', marginTop: 20, borderRadius: radius.md, backgroundColor: colors.primary }, retryText: { color: colors.white, fontWeight: '800' } });
