import * as Application from 'expo-application';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import * as Updates from 'expo-updates';
import { Download, RefreshCw, Sparkles } from 'lucide-react-native';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  BackHandler,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { apiClient } from '@/api/client';
import {
  type AppVersionPolicy,
  evaluateAppUpdate,
  parseAppVersionPolicy,
  parseBuildNumber,
} from '@/features/app-update/app-version-policy';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';
import type { ApiEnvelope } from '@/types/api';

/** Ask the server again at most this often when the app is reopened. */
const POLICY_RECHECK_MS = 60 * 60_000;
/** Look for EAS (over-the-air) updates at most this often when reopened. */
const OTA_RECHECK_MS = 30 * 60_000;
const DISMISSED_BUILD_KEY = 'ballie.app-update.dismissed-build';

const DEFAULT_FORCE_MESSAGE =
  'This version of Ballie is no longer supported. Update the app to keep working.';
const DEFAULT_UPDATE_MESSAGE = 'A new version of Ballie is available with the latest improvements.';

async function fetchAppVersionPolicy(): Promise<AppVersionPolicy | null> {
  try {
    const response = await apiClient.get<ApiEnvelope<unknown>>('public/app-version', {
      params: { platform: Platform.OS === 'ios' ? 'ios' : 'android' },
      timeout: 10_000,
    });
    return parseAppVersionPolicy(response.data?.data);
  } catch {
    return null; // Offline or server unavailable: never block on this.
  }
}

function storeUrlFor(policy: AppVersionPolicy | null): string | null {
  if (policy?.storeUrl) return policy.storeUrl;
  if (Platform.OS === 'android') return Constants.expoConfig?.android?.playStoreUrl ?? null;
  return null;
}

/**
 * App-wide update prompts, mounted once in the root layout:
 * - Store builds: compares this build with the Super Admin's minimum / latest
 *   build. Below the minimum it blocks the app; below the latest it reminds.
 * - EAS Update: when a JS update has downloaded in the background, offers to
 *   restart now; otherwise it applies on the next launch.
 *
 * Release builds only: development builds and the web preview skip it.
 */
export function AppUpdateHost() {
  if (Platform.OS === 'web' || __DEV__) return null;
  return <NativeAppUpdateHost />;
}

function NativeAppUpdateHost() {
  const { colors, styles } = useThemedStyles(createStyles);
  const installedBuild = useMemo(() => parseBuildNumber(Application.nativeBuildVersion), []);
  const [policy, setPolicy] = useState<AppVersionPolicy | null>(null);
  const [dismissedBuild, setDismissedBuild] = useState(0);
  const [restartDismissed, setRestartDismissed] = useState(false);
  const [checking, setChecking] = useState(false);
  const lastPolicyCheck = useRef(0);
  const lastOtaCheck = useRef(0);
  const { isUpdatePending } = Updates.useUpdates();

  const refresh = useCallback(
    async (force = false) => {
      const now = Date.now();
      if (installedBuild !== null && (force || now - lastPolicyCheck.current > POLICY_RECHECK_MS)) {
        lastPolicyCheck.current = now;
        const next = await fetchAppVersionPolicy();
        if (next) setPolicy(next);
      }
      if (Updates.isEnabled && now - lastOtaCheck.current > OTA_RECHECK_MS) {
        lastOtaCheck.current = now;
        try {
          const result = await Updates.checkForUpdateAsync();
          if (result.isAvailable) await Updates.fetchUpdateAsync();
        } catch {
          // Offline or no update service: try again next time.
        }
      }
    },
    [installedBuild],
  );

  useEffect(() => {
    let active = true;
    // expo-updates already checks for a JS update on launch (checkAutomatically:
    // ON_LOAD), so the next manual check waits for OTA_RECHECK_MS.
    lastOtaCheck.current = Date.now();

    void SecureStore.getItemAsync(DISMISSED_BUILD_KEY)
      .then((value) => {
        if (active) setDismissedBuild(parseBuildNumber(value) ?? 0);
      })
      .catch(() => undefined);

    if (installedBuild !== null) {
      lastPolicyCheck.current = Date.now();
      void fetchAppVersionPolicy().then((next) => {
        if (active && next) setPolicy(next);
      });
    }

    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [installedBuild, refresh]);

  const status = evaluateAppUpdate(installedBuild, policy);
  const storeUrl = storeUrlFor(policy);

  const openStore = () => {
    if (storeUrl) void Linking.openURL(storeUrl).catch(() => undefined);
  };

  const checkAgain = async () => {
    setChecking(true);
    await refresh(true);
    setChecking(false);
  };

  const remindLater = () => {
    if (!policy) return;
    setDismissedBuild(policy.latestBuild);
    void SecureStore.setItemAsync(DISMISSED_BUILD_KEY, String(policy.latestBuild)).catch(
      () => undefined,
    );
  };

  if (status === 'required') {
    return (
      <Modal visible animationType="fade" onRequestClose={() => BackHandler.exitApp()}>
        <View style={styles.blocking}>
          <View style={styles.blockingIcon}>
            <Download size={30} color={colors.primary} strokeWidth={2.2} />
          </View>
          <Text accessibilityRole="header" style={styles.blockingTitle}>
            Update required
          </Text>
          <Text style={styles.blockingMessage}>
            {policy?.forceUpdateMessage || DEFAULT_FORCE_MESSAGE}
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={!storeUrl}
            onPress={openStore}
            style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
          >
            <Text style={styles.primaryButtonText}>Update Ballie</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={checking}
            onPress={() => void checkAgain()}
            style={({ pressed }) => [styles.textButton, pressed && styles.pressed]}
          >
            <Text style={styles.textButtonText}>{checking ? 'Checking…' : 'I have updated'}</Text>
          </Pressable>
        </View>
      </Modal>
    );
  }

  // A downloaded JS update applies instantly, so offer it before a store reminder.
  if (isUpdatePending && !restartDismissed) {
    return (
      <UpdateSheet
        icon={<RefreshCw size={22} color={colors.primary} strokeWidth={2.2} />}
        title="Update ready"
        message="Restart Ballie to use the latest version. Your work is saved on this device."
        primaryLabel="Restart now"
        onPrimary={() => void Updates.reloadAsync().catch(() => undefined)}
        secondaryLabel="Later"
        onSecondary={() => setRestartDismissed(true)}
        styles={styles}
      />
    );
  }

  if (status === 'recommended' && policy && policy.latestBuild > dismissedBuild) {
    return (
      <UpdateSheet
        icon={<Sparkles size={22} color={colors.primary} strokeWidth={2.2} />}
        title="New version available"
        message={policy.updateMessage || DEFAULT_UPDATE_MESSAGE}
        primaryLabel="Update"
        onPrimary={() => {
          openStore();
          remindLater();
        }}
        secondaryLabel="Later"
        onSecondary={remindLater}
        styles={styles}
      />
    );
  }

  return null;
}

type Styles = ReturnType<typeof createStyles>;

function UpdateSheet({
  icon,
  title,
  message,
  primaryLabel,
  onPrimary,
  secondaryLabel,
  onSecondary,
  styles,
}: {
  icon: ReactNode;
  title: string;
  message: string;
  primaryLabel: string;
  onPrimary: () => void;
  secondaryLabel: string;
  onSecondary: () => void;
  styles: Styles;
}) {
  return (
    <Modal transparent visible animationType="slide" onRequestClose={onSecondary}>
      <View style={styles.sheetBackdrop}>
        <View accessibilityRole="alert" style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <View style={styles.sheetIcon}>{icon}</View>
            <Text style={styles.sheetTitle}>{title}</Text>
          </View>
          <Text style={styles.sheetMessage}>{message}</Text>
          <View style={styles.sheetActions}>
            <Pressable
              accessibilityRole="button"
              onPress={onSecondary}
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryButtonText}>{secondaryLabel}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={onPrimary}
              style={({ pressed }) => [styles.primaryButton, styles.sheetPrimary, pressed && styles.pressed]}
            >
              <Text style={styles.primaryButtonText}>{primaryLabel}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    pressed: { opacity: 0.85 },
    blocking: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 32,
      backgroundColor: colors.canvas,
    },
    blockingIcon: {
      width: 72,
      height: 72,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 24,
      backgroundColor: colors.primarySoft,
    },
    blockingTitle: { marginTop: 22, color: colors.ink, fontSize: 24, fontWeight: '800' },
    blockingMessage: {
      maxWidth: 320,
      marginTop: 10,
      marginBottom: 28,
      color: colors.inkMuted,
      fontSize: 15,
      lineHeight: 22,
      textAlign: 'center',
    },
    primaryButton: {
      minHeight: 50,
      minWidth: 220,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 22,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
    },
    primaryButtonText: { color: colors.white, fontSize: 15, fontWeight: '800' },
    textButton: { marginTop: 14, padding: 10 },
    textButtonText: { color: colors.primary, fontSize: 14, fontWeight: '700' },
    sheetBackdrop: {
      flex: 1,
      justifyContent: 'flex-end',
      padding: 16,
      backgroundColor: 'rgba(9, 13, 22, 0.45)',
    },
    sheet: {
      padding: 20,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    sheetIcon: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
      backgroundColor: colors.primarySoft,
    },
    sheetTitle: { flex: 1, color: colors.ink, fontSize: 17, fontWeight: '800' },
    sheetMessage: { marginTop: 12, color: colors.inkMuted, fontSize: 14, lineHeight: 20 },
    sheetActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 18 },
    secondaryButton: {
      minHeight: 46,
      justifyContent: 'center',
      paddingHorizontal: 18,
      borderRadius: radius.pill,
      backgroundColor: colors.canvas,
    },
    secondaryButtonText: { color: colors.ink, fontSize: 14, fontWeight: '700' },
    sheetPrimary: { minWidth: 0, minHeight: 46 },
  });
