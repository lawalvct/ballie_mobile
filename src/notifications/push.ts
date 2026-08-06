import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router, type Href } from 'expo-router';
import { Platform } from 'react-native';

import { getDeviceUuid, registerDevice, savePushToken } from '@/sync/service';

const allowedRoutes = new Set([
  '/(tabs)', '/(tabs)/sales', '/(tabs)/money', '/(tabs)/more',
  '/sync-center', '/reports', '/attendance', '/pos', '/physical-stock',
]);

export async function initializeNotifications(): Promise<void> {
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
  const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
    const route = response.notification.request.content.data?.route;
    if (typeof route === 'string' && allowedRoutes.has(route)) router.push(route as Href);
  });
  return () => subscription.remove();
}

export async function enablePushNotifications(input: { scopeKey: string; tenantSlug: string }): Promise<string> {
  if (!Device.isDevice) throw new Error('Push notifications require a physical Android or iPhone device.');
  const current = await Notifications.getPermissionsAsync();
  const permission = current.status === 'granted' ? current : await Notifications.requestPermissionsAsync();
  if (permission.status !== 'granted') throw new Error('Notification permission was not granted. You can enable it later in device settings.');
  const projectId = Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId;
  if (!projectId) throw new Error('The notification project is not configured for this build.');
  const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  await savePushToken(input.scopeKey, token);
  const deviceUuid = await getDeviceUuid(input.scopeKey);
  await registerDevice(input.tenantSlug, deviceUuid, input.scopeKey, token);
  return token;
}

export async function disablePushNotifications(input: { scopeKey: string; tenantSlug: string }): Promise<void> {
  await savePushToken(input.scopeKey, null);
  const deviceUuid = await getDeviceUuid(input.scopeKey);
  await registerDevice(input.tenantSlug, deviceUuid, input.scopeKey, null);
}
