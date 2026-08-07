import { FileText, ReceiptText, ShoppingCart, Users } from 'lucide-react-native';
import type { Href } from 'expo-router';
import { StyleSheet, Text } from 'react-native';

import { Screen } from '@/components/ui/Screen';
import { ActionGrid, type ActionItem } from '@/features/shared/ActionGrid';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

export function SalesScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const available = new Set(bootstrap?.sync.pullable_tables ?? []);
  const items: ActionItem[] = [
    ...(available.has('customers') ? [{ label: 'Customers', caption: 'Search, add and edit offline', icon: Users, href: '/entities/customers' as Href, color: colors.pink, soft: colors.pinkSoft }] : []),
    ...(available.has('quotations') ? [{ label: 'Quotations', caption: 'Prepare quotes and sync them safely', icon: FileText, href: '/documents/quotations' as Href }] : []),
    ...(available.has('vouchers') ? [{ label: 'Invoices', caption: 'Create sales invoices and track sync', icon: ReceiptText, href: '/documents/invoices' as Href, color: colors.orange, soft: colors.orangeSoft }] : []),
    ...(available.has('sales') ? [{ label: 'Point of sale', caption: 'Fast cart and offline-safe sales', icon: ShoppingCart, href: '/pos' as Href, color: colors.secondary, soft: colors.secondarySoft }] : []),
  ];
  return <Screen><Text style={styles.title}>CRM</Text><Text style={styles.subtitle}>Customers, relationships and sales activity</Text><ActionGrid items={items} /></Screen>;
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({ title: { color: colors.ink, fontSize: 27, fontWeight: '800', marginTop: 16 }, subtitle: { color: colors.inkMuted, fontSize: 14, marginTop: 5, marginBottom: 24 } });
