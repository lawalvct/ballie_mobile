import { router, useSegments } from 'expo-router';
import { useEffect, useRef } from 'react';
import { BackHandler, Platform, ToastAndroid } from 'react-native';

import { decideAndroidBack } from '@/navigation/android-back-policy';

/**
 * The single owner of Android Back for the whole app (mounted at the root, so
 * it exists on every screen). See decideAndroidBack for the rules. Modals and
 * dialogs still receive Back first and close themselves.
 */
export function useAndroidBackPolicy(signedIn: boolean): void {
  const segments = useSegments();
  const lastExitPress = useRef(0);
  const isHome = segments.length === 1 && segments[0] === '(tabs)';
  const atExitPoint = isHome || !signedIn || segments[0] === '(auth)';
  const routeKey = segments.join('/');

  // A "press again" from another screen must not count towards exiting.
  useEffect(() => {
    lastExitPress.current = 0;
  }, [routeKey]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;

    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      const now = Date.now();
      const decision = decideAndroidBack({
        canGoBack: router.canGoBack(),
        atExitPoint,
        lastExitPressAt: lastExitPress.current,
        now,
      });

      switch (decision) {
        case 'go-back':
          router.back();
          break;
        case 'go-home':
          router.replace('/(tabs)');
          break;
        case 'confirm-exit':
          lastExitPress.current = now;
          ToastAndroid.show('Press back again to exit Ballie', ToastAndroid.SHORT);
          break;
        case 'exit':
          BackHandler.exitApp();
          break;
      }
      return true;
    });

    return () => subscription.remove();
  }, [atExitPoint]);
}
