import 'react-native-gesture-handler';

import Constants from 'expo-constants';
import { Redirect, Stack, useSegments, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Appearance,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { installWebAlert, WebAlertHost } from '@/components/ui/WebAlertHost';
import { AppUpdateHost } from '@/features/app-update/AppUpdateHost';
import { DevScreenInspector } from '@/devtools/DevScreenInspector';
import { useAndroidBackPolicy } from '@/navigation/useAndroidBackPolicy';
import { AppProviders } from '@/providers/AppProviders';
import { useAuthStore } from '@/stores/auth-store';
import { type ThemeColors, radius } from '@/theme/tokens';
import { useThemeStore } from '@/theme/theme-store';
import { useThemedStyles } from '@/theme/use-theme';
import { isPosOrientationRoute, lockAppOrientation } from '@/utils/screen-orientation';

// Browser preview: show Alert.alert messages as in-app dialogs (no-op on Android/iOS).
installWebAlert();

function ProtectedNavigator() {
  const { colors, mode, styles } = useThemedStyles(createStyles);
  const status = useAuthStore((state) => state.status);
  const themeHydrated = useThemeStore((state) => state.hydrated);
  const segments = useSegments();
  const rootSegment = segments[0];
  const inAuth = rootSegment === '(auth)';

  useAndroidBackPolicy(status === 'signed-in');

  useEffect(() => {
    if (!isPosOrientationRoute(rootSegment)) {
      void lockAppOrientation('portrait');
    }
  }, [rootSegment]);

  if (status === 'hydrating' || !themeHydrated)
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  if (status === 'signed-out' && !inAuth) return <Redirect href="/(auth)/login" />;
  if (status === 'signed-in' && inAuth) return <Redirect href="/(tabs)" />;
  return (
    <>
      <StatusBar
        animated
        hidden={false}
        style={mode === 'dark' ? 'light' : 'dark'}
      />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.canvas },
          animation: 'slide_from_right',
        }}
      />
    </>
  );
}

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const { styles } = useThemedStyles(createStyles);
  return (
    <View style={styles.error}>
      <Text style={styles.errorTitle}>The app could not open this screen</Text>
      <Text selectable style={styles.errorText}>
        {error.message}
      </Text>
      <Pressable onPress={retry} style={styles.retry}>
        <Text style={styles.retryText}>Try again</Text>
      </Pressable>
    </View>
  );
}

export default function RootLayout() {
  const { colors, mode, styles } = useThemedStyles(createStyles);
  const isExpoGo = Constants.executionEnvironment === 'storeClient';
  const [showExpoGoSplash, setShowExpoGoSplash] = useState(isExpoGo);
  const [splashOpacity] = useState(() => new Animated.Value(isExpoGo ? 1 : 0));

  useEffect(() => {
    if (!isExpoGo) return;
    const timer = setTimeout(() => {
      Animated.timing(splashOpacity, {
        toValue: 0,
        duration: 350,
        useNativeDriver: true,
      }).start(() => setShowExpoGoSplash(false));
    }, 1100);

    return () => clearTimeout(timer);
  }, [isExpoGo, splashOpacity]);

  useEffect(() => {
    // react-native-web has no setColorScheme; native behaviour is unchanged.
    Appearance.setColorScheme?.(mode);
    void SystemUI.setBackgroundColorAsync(colors.canvas);
  }, [colors.canvas, mode]);

  return (
    <View style={styles.root}>
      <AppProviders>
        <ProtectedNavigator />
      </AppProviders>
      {__DEV__ ? <DevScreenInspector /> : null}
      <WebAlertHost />
      <AppUpdateHost />
      {showExpoGoSplash ? (
        <>
          <StatusBar animated={false} hidden={false} style="dark" />
          <Animated.View
            pointerEvents="none"
            style={[styles.expoGoSplash, { opacity: splashOpacity }]}
          >
            <Image
              accessibilityLabel="Ballie"
              resizeMode="contain"
              source={require('../../assets/images/splash-icon.png')}
              style={styles.splashLogo}
            />
          </Animated.View>
        </>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.canvas },
    expoGoSplash: {
      position: 'absolute',
      inset: 0,
      zIndex: 1000,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#FFFFFF',
    },
    splashLogo: { width: 230, height: 230 },
    loading: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.canvas,
    },
    error: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 28,
      backgroundColor: colors.canvas,
    },
    errorTitle: { color: colors.ink, fontSize: 20, fontWeight: '800', textAlign: 'center' },
    errorText: {
      color: colors.inkMuted,
      fontSize: 12,
      lineHeight: 18,
      textAlign: 'center',
      marginTop: 9,
    },
    retry: {
      minHeight: 50,
      minWidth: 150,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: 20,
      borderRadius: radius.md,
      backgroundColor: colors.primary,
    },
    retryText: { color: colors.white, fontWeight: '800' },
  });
