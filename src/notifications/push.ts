import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { router, type Href } from 'expo-router';
import { Platform } from 'react-native';

import { getDeviceUuid, registerDevice, savePushToken } from '@/sync/service';

const allowedRoutes = new Set([
  '/(tabs)',
  '/(tabs)/crm',
  '/(tabs)/accounting',
  '/(tabs)/more',
  '/sync-center',
  '/reports',
  '/attendance',
  '/pos',
  '/physical-stock',
  '/inventory/physical-stock',
  '/inventory/reports',
]);

type NotificationsModule = typeof import('expo-notifications');

const isExpoGo = Constants.executionEnvironment === 'storeClient';
let notificationsModulePromise: Promise<NotificationsModule> | null = null;

async function getNotificationsModule(): Promise<NotificationsModule | null> {
  if (isExpoGo) return null;
  notificationsModulePromise ??= import('expo-notifications');
  return notificationsModulePromise;
}

export async function initializeNotifications(): Promise<void> {
  const Notifications = await getNotificationsModule();
  if (!Notifications) return;

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('business-alerts', {
      name: 'Business alerts',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 180, 250],
      lightColor: '#6D3BF5',
    });
  }
}

export function subscribeToNotificationResponses(): () => void {
  let cancelled = false;
  let removeSubscription: (() => void) | null = null;

  void getNotificationsModule().then((Notifications) => {
    if (!Notifications || cancelled) return;
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      const route = response.notification.request.content.data?.route;
      const normalizedRoute = route === '/(tabs)/sales' ? '/(tabs)/crm' : route;
      if (typeof normalizedRoute === 'string' && allowedRoutes.has(normalizedRoute))
        router.push(normalizedRoute as Href);
    });
    removeSubscription = () => subscription.remove();
  });

  return () => {
    cancelled = true;
    removeSubscription?.();
  };
}

export async function enablePushNotifications(input: {
  scopeKey: string;
  tenantSlug: string;
}): Promise<string> {
  if (isExpoGo)
    throw new Error(
      'Push notifications require a development build and are unavailable in Expo Go.',
    );
  if (!Device.isDevice)
    throw new Error('Push notifications require a physical Android or iPhone device.');
  const Notifications = await getNotificationsModule();
  if (!Notifications)
    throw new Error('Push notifications are unavailable in this app environment.');
  const current = await Notifications.getPermissionsAsync();
  const permission =
    current.status === 'granted' ? current : await Notifications.requestPermissionsAsync();
  if (permission.status !== 'granted')
    throw new Error(
      'Notification permission was not granted. You can enable it later in device settings.',
    );
  const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
  if (!projectId) throw new Error('The notification project is not configured for this build.');
  const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  await savePushToken(input.scopeKey, token);
  const deviceUuid = await getDeviceUuid(input.scopeKey);
  await registerDevice(input.tenantSlug, deviceUuid, input.scopeKey, token);
  return token;
}

export async function disablePushNotifications(input: {
  scopeKey: string;
  tenantSlug: string;
}): Promise<void> {
  await savePushToken(input.scopeKey, null);
  const deviceUuid = await getDeviceUuid(input.scopeKey);
  await registerDevice(input.tenantSlug, deviceUuid, input.scopeKey, null);
}
