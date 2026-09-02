import type { Href } from 'expo-router';
import {
  Boxes,
  Building2,
  ClipboardCheck,
  FileBarChart,
  FolderKanban,
  Headphones,
  Landmark,
  LogOut,
  ReceiptText,
  RefreshCw,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  UserCheck,
} from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/ui/Screen';
import { ActionGrid, type ActionItem } from '@/features/shared/ActionGrid';
import { isModuleEnabled, showInventoryInMore } from '@/features/shared/module-visibility';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

export function MoreScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const session = useAuthStore((state) => state.session);
  const signOut = useAuthStore((state) => state.signOut);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const [signingOut, setSigningOut] = useState(false);
  const enabledModules = bootstrap?.tenant.enabled_modules;

  const openUrl = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Could not open link', 'Please check your connection and try again.');
    }
  };

  const openTenantWeb = (path: string) => {
    const slug = session?.tenant.slug;
    if (!slug) {
      Alert.alert('Company unavailable', 'Sign in again before opening this company on the web.');
      return;
    }
    void openUrl(`https://ballie.co/${encodeURIComponent(slug)}/${path}`);
  };

  const confirmSignOut = () => {
    if (signingOut) return;
    Alert.alert(
      'Sign out',
      `Sign out of ${session?.tenant.name ?? 'Ballie'}? Unsynced work stays on this device until you sign back in.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign out',
          style: 'destructive',
          onPress: () => {
            setSigningOut(true);
            void signOut().finally(() => setSigningOut(false));
          },
        },
      ],
    );
  };

  const moduleItems: ActionItem[] = [];

  if (isModuleEnabled(enabledModules, 'pos')) {
    moduleItems.push({
      label: 'POS',
      caption: 'Sell, receive payment and issue receipts',
      icon: ShoppingBag,
      href: '/pos' as Href,
      color: colors.primary,
      soft: colors.primarySoft,
    });
  }
  if (showInventoryInMore(enabledModules)) {
    moduleItems.push({
      label: 'Inventory',
      caption: 'Products, stock counts and movements',
      icon: Boxes,
      href: '/inventory-tools' as Href,
      color: colors.orange,
      soft: colors.orangeSoft,
    });
  }
  if (isModuleEnabled(enabledModules, 'payroll')) {
    moduleItems.push({
      label: 'Payroll',
      caption: 'Employees, attendance and payroll overview',
      icon: UserCheck,
      href: '/payroll' as Href,
      color: colors.secondary,
      soft: colors.secondarySoft,
    });
  }
  if (isModuleEnabled(enabledModules, 'projects')) {
    moduleItems.push({
      label: 'Projects',
      caption: 'Projects, tasks and milestones on web',
      icon: FolderKanban,
      external: true,
      onPress: () => openTenantWeb('projects'),
      color: colors.primary,
      soft: colors.primarySoft,
    });
  }
  if (isModuleEnabled(enabledModules, 'banking')) {
    moduleItems.push({
      label: 'Banking',
      caption: 'Bank accounts and reconciliation on web',
      icon: Landmark,
      external: true,
      onPress: () => openTenantWeb('banking/banks'),
      color: colors.secondary,
      soft: colors.secondarySoft,
    });
  }
  if (isModuleEnabled(enabledModules, 'ecommerce')) {
    moduleItems.push({
      label: 'E-commerce',
      caption: 'Storefront, orders and fulfilment on web',
      icon: ShoppingCart,
      external: true,
      onPress: () => openTenantWeb('ecommerce/settings'),
      color: colors.pink,
      soft: colors.pinkSoft,
    });
  }
  if (isModuleEnabled(enabledModules, 'statutory')) {
    moduleItems.push({
      label: 'Tax',
      caption: 'Tax setup and statutory compliance on web',
      icon: ReceiptText,
      external: true,
      onPress: () => openTenantWeb('statutory'),
      color: colors.orange,
      soft: colors.orangeSoft,
    });
  }
  if (isModuleEnabled(enabledModules, 'audit')) {
    moduleItems.push({
      label: 'Audit',
      caption: 'Activity history and audit trail on web',
      icon: ClipboardCheck,
      external: true,
      onPress: () => openTenantWeb('audit'),
      color: colors.warning,
      soft: colors.warningSoft,
    });
  }

  const appItems: ActionItem[] = [
    {
      label: 'Reports',
      caption: 'Cached, read-only business snapshots',
      icon: FileBarChart,
      href: '/reports' as Href,
    },
    {
      label: 'Sync centre',
      caption: 'Pending work, failures and conflicts',
      icon: RefreshCw,
      href: '/sync-center' as Href,
      color: colors.warning,
      soft: colors.warningSoft,
    },
    {
      label: 'App preferences',
      caption: 'Device lock and local security',
      icon: Settings,
      href: '/preferences' as Href,
    },
  ];

  return (
    <Screen>
      <Text style={styles.title}>More</Text>
      <Text style={styles.subtitle}>Enabled modules and app tools</Text>

      {moduleItems.length ? (
        <>
          <Text style={styles.section}>Business modules</Text>
          <ActionGrid items={moduleItems} />
        </>
      ) : null}

      <Text style={styles.section}>App tools</Text>
      <ActionGrid items={appItems} />

      <Text style={styles.section}>Online help & settings</Text>
      <View style={styles.links}>
        <Pressable
          accessibilityRole="link"
          onPress={() => openTenantWeb('settings/company')}
          style={({ pressed }) => [styles.link, pressed && styles.pressed]}
        >
          <Building2 size={18} color={colors.primary} />
          <Text style={styles.linkText}>Company settings on web</Text>
        </Pressable>
        <Pressable
          accessibilityRole="link"
          onPress={() => openTenantWeb('support')}
          style={({ pressed }) => [styles.link, pressed && styles.pressed]}
        >
          <Headphones size={18} color={colors.primary} />
          <Text style={styles.linkText}>Support centre</Text>
        </Pressable>
        <Pressable
          accessibilityRole="link"
          onPress={() => void openUrl('https://doc.ballie.co')}
          style={({ pressed }) => [styles.link, pressed && styles.pressed]}
        >
          <Settings size={18} color={colors.primary} />
          <Text style={styles.linkText}>Help and documentation</Text>
        </Pressable>
        <Pressable
          accessibilityRole="link"
          onPress={() => void openUrl('https://ballie.co/privacy')}
          style={({ pressed }) => [styles.link, styles.lastLink, pressed && styles.pressed]}
        >
          <ShieldCheck size={18} color={colors.primary} />
          <Text style={styles.linkText}>Privacy policy</Text>
        </Pressable>
      </View>

      <Pressable
        accessibilityLabel="Sign out"
        accessibilityRole="button"
        disabled={signingOut}
        onPress={confirmSignOut}
        style={({ pressed }) => [
          styles.signOut,
          signingOut && styles.signOutBusy,
          pressed && styles.pressed,
        ]}
      >
        {signingOut ? (
          <ActivityIndicator size="small" color={colors.danger} />
        ) : (
          <LogOut size={19} color={colors.danger} />
        )}
        <Text style={styles.signOutText}>{signingOut ? 'Signing out…' : 'Sign out'}</Text>
      </Pressable>
      <Text style={styles.version}>App version 0.1.0</Text>
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    title: { color: colors.ink, fontSize: 27, fontWeight: '900', marginTop: 16 },
    subtitle: { color: colors.inkMuted, fontSize: 14, marginTop: 5, marginBottom: 3 },
    section: {
      color: colors.ink,
      fontSize: 15,
      fontWeight: '900',
      marginTop: 24,
      marginBottom: 9,
    },
    links: {
      overflow: 'hidden',
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      paddingHorizontal: 14,
    },
    link: {
      minHeight: 56,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    lastLink: { borderBottomWidth: 0 },
    linkText: { color: colors.ink, fontSize: 13, fontWeight: '700' },
    pressed: { opacity: 0.72 },
    signOut: {
      minHeight: 54,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 9,
      backgroundColor: colors.dangerSoft,
      borderRadius: radius.md,
      marginTop: 20,
    },
    signOutBusy: { opacity: 0.6 },
    signOutText: { color: colors.danger, fontWeight: '800' },
    version: { color: colors.inkMuted, fontSize: 11, textAlign: 'center', marginTop: 18 },
  });
