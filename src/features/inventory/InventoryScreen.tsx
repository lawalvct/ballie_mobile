import type { Href } from 'expo-router';
import { Boxes, ClipboardCheck, Layers3, Package, Ruler, Tags } from 'lucide-react-native';
import { Alert, Linking, StyleSheet, Text, View } from 'react-native';

import { AppHeader } from '@/components/ui/AppHeader';
import { Screen } from '@/components/ui/Screen';
import { ActionGrid, type ActionItem } from '@/features/shared/ActionGrid';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

export function InventoryScreen({ inTab = false }: { inTab?: boolean }) {
  const { colors, styles } = useThemedStyles(createStyles);
  const session = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const pullable = new Set(bootstrap?.sync.pullable_tables ?? []);
  const tools: ActionItem[] = [];

  if (pullable.has('products')) {
    tools.push({
      label: 'Products & stock',
      caption: 'Catalogue, pricing and stock snapshots',
      icon: Package,
      href: '/entities/products' as Href,
      color: colors.orange,
      soft: colors.orangeSoft,
    });
  }
  if (pullable.has('product_categories')) {
    tools.push({
      label: 'Categories',
      caption: 'Organise products and services',
      icon: Tags,
      href: '/entities/product_categories' as Href,
    });
  }
  if (pullable.has('units')) {
    tools.push({
      label: 'Units',
      caption: 'Measurement reference data',
      icon: Ruler,
      href: '/entities/units' as Href,
    });
  }
  if (pullable.has('stock_journal_entries')) {
    tools.push({
      label: 'Stock journal',
      caption: 'Offline adjustments and transfer drafts',
      icon: Layers3,
      href: '/stock-journal' as Href,
      color: colors.secondary,
      soft: colors.secondarySoft,
    });
  }
  if (pullable.has('physical_stock_vouchers')) {
    tools.push({
      label: 'Physical stock',
      caption: 'Count stock offline for web review',
      icon: ClipboardCheck,
      href: '/physical-stock' as Href,
      color: colors.orange,
      soft: colors.orangeSoft,
    });
  }

  tools.push({
    label: 'Inventory on web',
    caption: 'Open complete inventory management',
    icon: Boxes,
    external: true,
    onPress: () => {
      const slug = session?.tenant.slug;
      if (!slug) {
        Alert.alert('Company unavailable', 'Sign in again before opening inventory on the web.');
        return;
      }
      void Linking.openURL(
        `https://ballie.co/${encodeURIComponent(slug)}/inventory/products`,
      ).catch(() =>
        Alert.alert('Could not open inventory', 'Please check your connection and try again.'),
      );
    },
    color: colors.primary,
    soft: colors.primarySoft,
  });

  const mobileToolCount = tools.length - 1;

  return (
    <Screen>
      <AppHeader back={!inTab} title="Inventory" subtitle="Products, counts and stock movements" />

      <View style={styles.overview}>
        <View style={styles.overviewIcon}>
          <Boxes size={27} color={colors.orange} />
        </View>
        <View style={styles.overviewCopy}>
          <Text style={styles.eyebrow}>AVAILABLE ON THIS DEVICE</Text>
          <Text style={styles.overviewTitle}>
            {mobileToolCount} mobile tool{mobileToolCount === 1 ? '' : 's'}
          </Text>
          <Text style={styles.overviewText}>
            Your permitted stock tools remain available offline.
          </Text>
        </View>
      </View>

      <Text style={styles.section}>Inventory tools</Text>
      <ActionGrid items={tools} />
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    overview: {
      minHeight: 116,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      padding: 18,
      marginTop: 8,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    overviewIcon: {
      width: 56,
      height: 56,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 18,
      backgroundColor: colors.orangeSoft,
    },
    overviewCopy: { flex: 1 },
    eyebrow: { color: colors.orange, fontSize: 8, fontWeight: '900', letterSpacing: 0.7 },
    overviewTitle: { color: colors.ink, fontSize: 18, fontWeight: '900', marginTop: 5 },
    overviewText: { color: colors.inkMuted, fontSize: 11, lineHeight: 16, marginTop: 4 },
    section: { color: colors.ink, fontSize: 15, fontWeight: '900', marginTop: 24, marginBottom: 9 },
  });
