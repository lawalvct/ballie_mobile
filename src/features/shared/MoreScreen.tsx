import type { Href } from 'expo-router';
import { Building2, ClipboardCheck, FileBarChart, Headphones, Layers3, LogOut, Package, RefreshCw, Ruler, Settings, ShieldCheck, ShoppingCart, Tags, UserCheck, Users } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/ui/Screen';
import { ConnectedCompanyLogo } from '@/components/company/ConnectedCompanyLogo';
import { ActionGrid, type ActionItem } from '@/features/shared/ActionGrid';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

export function MoreScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const session = useAuthStore((state) => state.session);
  const signOut = useAuthStore((state) => state.signOut);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const [signingOut, setSigningOut] = useState(false);
  const confirmSignOut = () => {
    if (signingOut) return;
    Alert.alert('Sign out', `Sign out of ${session?.tenant.name ?? 'Ballie'}? Unsynced work stays on this device until you sign back in.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: () => {
          setSigningOut(true);
          void signOut().finally(() => setSigningOut(false));
        },
      },
    ]);
  };
  const pullable = new Set(bootstrap?.sync.pullable_tables ?? []);
  const modules = new Set(bootstrap?.tenant.enabled_modules ?? []);
  const items: ActionItem[] = [
    ...(pullable.has('vendors') ? [{ label: 'Vendors', caption: 'Supplier records available offline', icon: Users, href: '/entities/vendors' as Href }] : []),
    ...(pullable.has('products') ? [{ label: 'Products & stock', caption: 'Catalogue, pricing and stock snapshots', icon: Package, href: '/entities/products' as Href, color: colors.orange, soft: colors.orangeSoft }] : []),
    ...(pullable.has('product_categories') ? [{ label: 'Categories', caption: 'Organise products', icon: Tags, href: '/entities/product_categories' as Href }] : []),
    ...(pullable.has('units') ? [{ label: 'Units', caption: 'Measurement reference data', icon: Ruler, href: '/entities/units' as Href }] : []),
    ...(pullable.has('stock_journal_entries') ? [{ label: 'Stock journal', caption: 'Offline adjustment and transfer drafts', icon: Layers3, href: '/stock-journal' as Href, color: colors.secondary, soft: colors.secondarySoft }] : []),
    ...(pullable.has('physical_stock_vouchers') ? [{ label: 'Physical stock', caption: 'Count stock offline for web review', icon: ClipboardCheck, href: '/physical-stock' as Href, color: colors.orange, soft: colors.orangeSoft }] : []),
    ...(modules.has('pos') && pullable.has('sales') ? [{ label: 'Point of sale', caption: 'Sell from an open register session', icon: ShoppingCart, href: '/pos' as Href }] : []),
    ...(modules.has('payroll') ? [{ label: 'My attendance', caption: 'Secure clock-in and clock-out', icon: UserCheck, href: '/attendance' as Href, color: colors.secondary, soft: colors.secondarySoft }] : []),
    { label: 'Reports', caption: 'Cached, read-only business snapshots', icon: FileBarChart, href: '/reports' as Href },
    { label: 'Sync centre', caption: 'Pending work, failures and conflicts', icon: RefreshCw, href: '/sync-center' as Href, color: colors.warning, soft: colors.warningSoft },
    { label: 'App preferences', caption: 'Device lock and local security', icon: Settings, href: '/preferences' as Href },
  ];
  return (
    <Screen>
      <Text style={styles.title}>More</Text><Text style={styles.subtitle}>Company tools and preferences</Text>
      <View style={styles.profile}>
        <ConnectedCompanyLogo size={52} radius={17} />
        <View style={styles.profileCopy}><Text style={styles.company}>{session?.tenant.name}</Text><Text style={styles.name}>{session?.user.name} · {bootstrap?.user.role ?? session?.user.role ?? 'User'}</Text><Text style={styles.email}>{session?.user.email}</Text></View>
        <Pressable onPress={confirmSignOut} disabled={signingOut} hitSlop={10} accessibilityRole="button" accessibilityLabel="Sign out" style={styles.profileSignOut}><LogOut size={18} color={colors.danger} /></Pressable>
      </View>
      <ActionGrid items={items} />
      <Text style={styles.section}>Online help & settings</Text>
      <View style={styles.links}><Pressable onPress={() => void Linking.openURL(`https://ballie.co/${session?.tenant.slug}/settings/company`)} style={styles.link}><Building2 size={18} color={colors.primary} /><Text style={styles.linkText}>Company settings on web</Text></Pressable><Pressable onPress={() => void Linking.openURL(`https://ballie.co/${session?.tenant.slug}/support`)} style={styles.link}><Headphones size={18} color={colors.primary} /><Text style={styles.linkText}>Support centre</Text></Pressable><Pressable onPress={() => void Linking.openURL('https://doc.ballie.co')} style={styles.link}><Settings size={18} color={colors.primary} /><Text style={styles.linkText}>Help and documentation</Text></Pressable><Pressable onPress={() => void Linking.openURL('https://ballie.co/privacy')} style={styles.link}><ShieldCheck size={18} color={colors.primary} /><Text style={styles.linkText}>Privacy policy</Text></Pressable></View>
      <Pressable onPress={confirmSignOut} disabled={signingOut} accessibilityRole="button" style={[styles.signOut, signingOut && styles.signOutBusy]}>{signingOut ? <ActivityIndicator size="small" color={colors.danger} /> : <LogOut size={19} color={colors.danger} />}<Text style={styles.signOutText}>{signingOut ? 'Signing out…' : 'Sign out'}</Text></Pressable>
      <Text style={styles.version}>App version 0.1.0</Text>
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  title: { color: colors.ink, fontSize: 27, fontWeight: '800', marginTop: 16 }, subtitle: { color: colors.inkMuted, fontSize: 14, marginTop: 5 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 13, backgroundColor: colors.surface, borderRadius: radius.lg, padding: 18, marginVertical: 20, ...shadow.card }, profileCopy: { flex: 1 }, company: { color: colors.ink, fontSize: 16, fontWeight: '800' }, name: { color: colors.inkMuted, fontSize: 11, marginTop: 4, textTransform: 'capitalize' }, email: { color: colors.inkMuted, fontSize: 11, marginTop: 2 }, profileSignOut: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.dangerSoft },
  section: { color: colors.ink, fontSize: 15, fontWeight: '800', marginTop: 24, marginBottom: 9 }, links: { backgroundColor: colors.surface, borderRadius: radius.md, paddingHorizontal: 14 }, link: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }, linkText: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  signOut: { flexDirection: 'row', minHeight: 54, alignItems: 'center', justifyContent: 'center', gap: 9, backgroundColor: colors.dangerSoft, borderRadius: radius.md, marginTop: 20 }, signOutBusy: { opacity: 0.6 }, signOutText: { color: colors.danger, fontWeight: '700' }, version: { color: colors.inkMuted, fontSize: 11, textAlign: 'center', marginTop: 18 },
});
