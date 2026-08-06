import { Image } from 'expo-image';
import type { Href } from 'expo-router';
import { Building2, ClipboardCheck, FileBarChart, Headphones, Layers3, LogOut, Package, RefreshCw, Ruler, Settings, ShieldCheck, ShoppingCart, Tags, UserCheck, Users } from 'lucide-react-native';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { Screen } from '@/components/ui/Screen';
import { ActionGrid, type ActionItem } from '@/features/shared/ActionGrid';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { colors, radius, shadow } from '@/theme/tokens';

export function MoreScreen() {
  const session = useAuthStore((state) => state.session);
  const signOut = useAuthStore((state) => state.signOut);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const pullable = new Set(bootstrap?.sync.pullable_tables ?? []);
  const modules = new Set(bootstrap?.tenant.enabled_modules ?? []);
  const items: ActionItem[] = [
    ...(pullable.has('vendors') ? [{ label: 'Vendors', caption: 'Supplier records available offline', icon: Users, href: '/entities/vendors' as Href }] : []),
    ...(pullable.has('products') ? [{ label: 'Products & stock', caption: 'Catalogue, pricing and stock snapshots', icon: Package, href: '/entities/products' as Href, color: '#E8891C', soft: '#FFF6E9' }] : []),
    ...(pullable.has('product_categories') ? [{ label: 'Categories', caption: 'Organise products', icon: Tags, href: '/entities/product_categories' as Href }] : []),
    ...(pullable.has('units') ? [{ label: 'Units', caption: 'Measurement reference data', icon: Ruler, href: '/entities/units' as Href }] : []),
    ...(pullable.has('stock_journal_entries') ? [{ label: 'Stock journal', caption: 'Offline adjustment and transfer drafts', icon: Layers3, href: '/stock-journal' as Href, color: colors.secondary, soft: colors.secondarySoft }] : []),
    ...(pullable.has('physical_stock_vouchers') ? [{ label: 'Physical stock', caption: 'Count stock offline for web review', icon: ClipboardCheck, href: '/physical-stock' as Href, color: '#E8891C', soft: '#FFF6E9' }] : []),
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
        <View style={styles.avatar}>{bootstrap?.tenant.logo_url ? <Image source={bootstrap.tenant.logo_url} style={styles.logo} contentFit="contain" /> : <Text style={styles.initial}>{session?.tenant.name.charAt(0).toUpperCase() ?? 'C'}</Text>}</View>
        <View style={styles.profileCopy}><Text style={styles.company}>{session?.tenant.name}</Text><Text style={styles.name}>{session?.user.name} · {bootstrap?.user.role ?? session?.user.role ?? 'User'}</Text><Text style={styles.email}>{session?.user.email}</Text></View>
      </View>
      <ActionGrid items={items} />
      <Text style={styles.section}>Online help & settings</Text>
      <View style={styles.links}><Pressable onPress={() => void Linking.openURL(`https://ballie.co/${session?.tenant.slug}/settings/company`)} style={styles.link}><Building2 size={18} color={colors.primary} /><Text style={styles.linkText}>Company settings on web</Text></Pressable><Pressable onPress={() => void Linking.openURL(`https://ballie.co/${session?.tenant.slug}/support`)} style={styles.link}><Headphones size={18} color={colors.primary} /><Text style={styles.linkText}>Support centre</Text></Pressable><Pressable onPress={() => void Linking.openURL('https://doc.ballie.co')} style={styles.link}><Settings size={18} color={colors.primary} /><Text style={styles.linkText}>Help and documentation</Text></Pressable><Pressable onPress={() => void Linking.openURL('https://ballie.co/privacy')} style={styles.link}><ShieldCheck size={18} color={colors.primary} /><Text style={styles.linkText}>Privacy policy</Text></Pressable></View>
      <Pressable onPress={() => void signOut()} style={styles.signOut}><LogOut size={19} color={colors.danger} /><Text style={styles.signOutText}>Sign out</Text></Pressable>
      <Text style={styles.version}>App version 0.1.0</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.ink, fontSize: 27, fontWeight: '800', marginTop: 16 }, subtitle: { color: colors.inkMuted, fontSize: 14, marginTop: 5 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 13, backgroundColor: colors.surface, borderRadius: radius.lg, padding: 18, marginVertical: 20, ...shadow.card }, avatar: { width: 52, height: 52, borderRadius: 17, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, logo: { width: 44, height: 44 }, initial: { color: colors.primary, fontWeight: '900', fontSize: 21 }, profileCopy: { flex: 1 }, company: { color: colors.ink, fontSize: 16, fontWeight: '800' }, name: { color: colors.inkMuted, fontSize: 11, marginTop: 4, textTransform: 'capitalize' }, email: { color: colors.inkMuted, fontSize: 11, marginTop: 2 },
  section: { color: colors.ink, fontSize: 15, fontWeight: '800', marginTop: 24, marginBottom: 9 }, links: { backgroundColor: colors.surface, borderRadius: radius.md, paddingHorizontal: 14 }, link: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }, linkText: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  signOut: { flexDirection: 'row', minHeight: 54, alignItems: 'center', justifyContent: 'center', gap: 9, backgroundColor: colors.dangerSoft, borderRadius: radius.md, marginTop: 20 }, signOutText: { color: colors.danger, fontWeight: '700' }, version: { color: colors.inkMuted, fontSize: 11, textAlign: 'center', marginTop: 18 },
});
