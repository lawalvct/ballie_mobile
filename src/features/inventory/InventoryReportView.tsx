import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Boxes,
  PackageSearch,
  Scale,
  ChevronRight,
} from 'lucide-react-native';
import { router, type Href } from 'expo-router';
import type { ComponentType } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  INVENTORY_REPORT_KEYS,
  asObject,
  inventoryBinCardHref,
  normalizeInventoryReportData,
  numberValue,
  textValue,
} from '@/features/inventory/inventory-report-model';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';
import { toCalendarDate } from '@/utils/calendar-date';

type IconComponent = ComponentType<{ size?: number; color?: string }>;
type Metric = {
  label: string;
  value: string;
  icon: IconComponent;
  tone?: 'normal' | 'good' | 'warn';
  fullWidth?: boolean;
};

function quantity(value: unknown): string {
  return numberValue(value).toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function money(value: unknown, currency: string): string {
  return `${currency}${numberValue(value).toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function readableDate(value: unknown): string {
  const text = textValue(value);
  if (!/^\d{4}-\d{2}-\d{2}/.test(text)) return text || 'No date';
  const [year, month, day] = toCalendarDate(text).split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function summaryMetrics(key: string, summary: Record<string, unknown>, currency: string): Metric[] {
  if (key === INVENTORY_REPORT_KEYS.stockSummary) {
    return [
      { label: 'Products', value: quantity(summary.total_products), icon: PackageSearch },
      { label: 'Total quantity', value: quantity(summary.total_stock_quantity), icon: Boxes },
      {
        label: 'Low stock',
        value: quantity(summary.low_stock_count),
        icon: AlertTriangle,
        tone: 'warn',
      },
      {
        label: 'Out of stock',
        value: quantity(summary.out_of_stock_count),
        icon: AlertTriangle,
        tone: 'warn',
      },
      {
        label: 'Stock value',
        value: money(summary.total_stock_value, currency),
        icon: Banknote,
        fullWidth: true,
      },
    ];
  }
  if (key === INVENTORY_REPORT_KEYS.lowStock) {
    return [
      {
        label: 'Total alerts',
        value: quantity(summary.total_alerts),
        icon: AlertTriangle,
        tone: 'warn',
      },
      {
        label: 'Critical',
        value: quantity(summary.critical_alerts),
        icon: AlertTriangle,
        tone: 'warn',
      },
      { label: 'Warnings', value: quantity(summary.warning_alerts), icon: AlertTriangle },
      {
        label: 'Out of stock',
        value: quantity(summary.out_of_stock_count),
        icon: Boxes,
        tone: 'warn',
      },
      {
        label: 'Reorder value',
        value: money(summary.estimated_reorder_value, currency),
        icon: Banknote,
      },
    ];
  }
  if (key === INVENTORY_REPORT_KEYS.stockValuation) {
    return [
      { label: 'Products valued', value: quantity(summary.total_products), icon: PackageSearch },
      {
        label: 'Stock value',
        value: money(summary.total_stock_value, currency),
        icon: Banknote,
        tone: 'good',
      },
      { label: 'Total quantity', value: quantity(summary.total_quantity), icon: Boxes },
      { label: 'Average value', value: money(summary.average_value, currency), icon: Scale },
    ];
  }
  if (key === INVENTORY_REPORT_KEYS.stockMovement) {
    return [
      { label: 'Stock in', value: quantity(summary.total_in), icon: ArrowDownRight, tone: 'good' },
      { label: 'Stock out', value: quantity(summary.total_out), icon: ArrowUpRight, tone: 'warn' },
      { label: 'Net movement', value: quantity(summary.net_movement), icon: Scale },
      {
        label: 'In value',
        value: money(summary.total_in_value, currency),
        icon: Banknote,
        tone: 'good',
      },
      {
        label: 'Out value',
        value: money(summary.total_out_value, currency),
        icon: Banknote,
        tone: 'warn',
      },
      { label: 'Transactions', value: quantity(summary.transaction_count), icon: PackageSearch },
    ];
  }
  return [
    { label: 'Opening quantity', value: quantity(summary.opening_qty), icon: Boxes },
    { label: 'Opening value', value: money(summary.opening_value, currency), icon: Banknote },
    {
      label: 'Stock in',
      value: quantity(summary.total_in_qty),
      icon: ArrowDownRight,
      tone: 'good',
    },
    {
      label: 'Stock out',
      value: quantity(summary.total_out_qty),
      icon: ArrowUpRight,
      tone: 'warn',
    },
    {
      label: 'In value',
      value: money(summary.total_in_value, currency),
      icon: Banknote,
      tone: 'good',
    },
    {
      label: 'Out value',
      value: money(summary.total_out_value, currency),
      icon: Banknote,
      tone: 'warn',
    },
  ];
}

function statusLabel(value: unknown): string {
  const status = textValue(value).replaceAll('_', ' ');
  return status ? status.replace(/^./, (letter) => letter.toUpperCase()) : 'In stock';
}

type RecordCardProps = {
  reportKey: string;
  record: Record<string, unknown>;
  currency: string;
  onOpenBinCard?: () => void;
};

function RecordCard({ reportKey, record, currency, onOpenBinCard }: RecordCardProps) {
  const { colors, styles } = useThemedStyles(createStyles);
  if (reportKey === INVENTORY_REPORT_KEYS.stockSummary) {
    const category = asObject(record.category);
    const unit = asObject(record.primary_unit);
    const status = textValue(record.status_flag, 'in_stock');
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`View ${textValue(record.name, 'product')} bin card`}
        disabled={!onOpenBinCard}
        onPress={onOpenBinCard}
        style={({ pressed }) => [styles.recordCard, pressed && styles.recordCardPressed]}
      >
        <View style={styles.recordHeader}>
          <View style={styles.recordCopy}>
            <Text style={styles.recordTitle}>{textValue(record.name, 'Unnamed product')}</Text>
            <Text style={styles.recordMeta}>
              {[textValue(record.sku), textValue(category.name, 'Uncategorized')]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
          <View style={[styles.badge, status !== 'in_stock' && styles.badgeWarn]}>
            <Text style={[styles.badgeText, status !== 'in_stock' && styles.badgeTextWarn]}>
              {statusLabel(status)}
            </Text>
          </View>
        </View>
        <View style={styles.valueRow}>
          <RecordValue
            label="Current stock"
            value={`${quantity(record.calculated_stock)} ${textValue(unit.abbreviation)}`}
          />
          <RecordValue label="Average rate" value={money(record.average_rate, currency)} />
          <RecordValue
            label="Stock value"
            value={money(record.calculated_value, currency)}
            strong
          />
        </View>
        <View style={styles.binCardLink}>
          <Text style={styles.binCardLinkText}>View bin card</Text>
          <ChevronRight size={14} color={colors.primary} />
        </View>
      </Pressable>
    );
  }

  if (reportKey === INVENTORY_REPORT_KEYS.lowStock) {
    const category = asObject(record.category);
    const unit = textValue(asObject(record.primary_unit).abbreviation);
    const critical = textValue(record.alert_level) === 'critical';
    return (
      <View style={styles.recordCard}>
        <View style={styles.recordHeader}>
          <View style={styles.recordCopy}>
            <Text style={styles.recordTitle}>{textValue(record.name, 'Unnamed product')}</Text>
            <Text style={styles.recordMeta}>{textValue(category.name, 'Uncategorized')}</Text>
          </View>
          <View style={[styles.badge, styles.badgeWarn]}>
            <Text style={[styles.badgeText, styles.badgeTextWarn]}>
              {critical ? 'Critical' : 'Low stock'}
            </Text>
          </View>
        </View>
        <View style={styles.valueRow}>
          <RecordValue label="Available" value={`${quantity(record.calculated_stock)} ${unit}`} />
          <RecordValue label="Reorder at" value={`${quantity(record.reorder_level)} ${unit}`} />
          <RecordValue
            label="Shortage"
            value={`${quantity(record.shortage_quantity)} ${unit}`}
            strong
          />
        </View>
      </View>
    );
  }

  if (reportKey === INVENTORY_REPORT_KEYS.stockValuation) {
    if ('category_name' in record && 'products' in record) {
      return (
        <View style={styles.recordCard}>
          <Text style={styles.recordTitle}>{textValue(record.category_name, 'Uncategorized')}</Text>
          <Text style={styles.recordMeta}>
            {quantity(record.product_count)} products in this group
          </Text>
          <View style={styles.valueRow}>
            <RecordValue label="Quantity" value={quantity(record.total_quantity)} />
            <RecordValue label="Total value" value={money(record.total_value, currency)} strong />
          </View>
        </View>
      );
    }
    const product = asObject(record.product);
    return (
      <View style={styles.recordCard}>
        <Text style={styles.recordTitle}>{textValue(product.name, 'Unnamed product')}</Text>
        <Text style={styles.recordMeta}>
          {[textValue(product.sku), textValue(record.category_name, 'Uncategorized')]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        <View style={styles.valueRow}>
          <RecordValue
            label="Quantity"
            value={`${quantity(record.quantity)} ${textValue(product.unit)}`}
          />
          <RecordValue label="Average rate" value={money(record.average_rate, currency)} />
          <RecordValue label="Value" value={money(record.value, currency)} strong />
        </View>
      </View>
    );
  }

  if (reportKey === INVENTORY_REPORT_KEYS.stockMovement) {
    const product = asObject(record.product);
    const category = asObject(product.category);
    const creator = asObject(record.creator);
    const movement = numberValue(record.quantity);
    const incoming = movement >= 0;
    return (
      <View style={styles.recordCard}>
        <View style={styles.recordHeader}>
          <View style={styles.recordCopy}>
            <Text style={styles.recordTitle}>{textValue(product.name, 'Stock movement')}</Text>
            <Text style={styles.recordMeta}>
              {[
                readableDate(record.transaction_date),
                textValue(category.name),
                textValue(record.reference),
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </View>
          <View style={[styles.badge, incoming ? styles.badgeGood : styles.badgeWarn]}>
            <Text
              style={[styles.badgeText, incoming ? styles.badgeTextGood : styles.badgeTextWarn]}
            >
              {incoming ? 'Stock in' : 'Stock out'}
            </Text>
          </View>
        </View>
        <View style={styles.valueRow}>
          <RecordValue
            label="Quantity"
            value={`${incoming ? '+' : '−'}${quantity(Math.abs(movement))}`}
            strong
          />
          <RecordValue label="Rate" value={money(record.rate, currency)} />
          <RecordValue
            label="Value"
            value={money(Math.abs(movement) * numberValue(record.rate), currency)}
          />
        </View>
        {textValue(creator.name) ? (
          <Text style={styles.footerMeta}>Recorded by {textValue(creator.name)}</Text>
        ) : null}
      </View>
    );
  }

  return (
    <View style={styles.recordCard}>
      <View style={styles.recordHeader}>
        <View style={styles.recordCopy}>
          <Text style={styles.recordTitle}>{textValue(record.particulars, 'Stock movement')}</Text>
          <Text style={styles.recordMeta}>
            {[readableDate(record.date), textValue(record.vch_type), textValue(record.vch_no)]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
        <Text style={styles.closingQty}>Balance {quantity(record.closing_qty)}</Text>
      </View>
      <View style={styles.valueRow}>
        <RecordValue label="Stock in" value={quantity(record.in_qty)} />
        <RecordValue label="Stock out" value={quantity(record.out_qty)} />
        <RecordValue label="Closing value" value={money(record.closing_value, currency)} strong />
      </View>
      {textValue(record.created_by) ? (
        <Text style={styles.footerMeta}>Recorded by {textValue(record.created_by)}</Text>
      ) : null}
    </View>
  );
}

function RecordValue({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  const { styles } = useThemedStyles(createStyles);
  return (
    <View style={styles.recordValue}>
      <Text style={styles.recordValueLabel}>{label}</Text>
      <Text numberOfLines={1} style={[styles.recordValueText, strong && styles.recordValueStrong]}>
        {value || '—'}
      </Text>
    </View>
  );
}

export function InventoryReportView({
  reportKey,
  data,
  currency,
}: {
  reportKey: string;
  data: unknown;
  currency: string;
}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const report = normalizeInventoryReportData(data);
  const metrics = summaryMetrics(reportKey, report.summary, currency);
  const activeProductId = textValue(asObject(report.root.filters).product_id);
  const activeProduct = report.products.find((product) => product.id === activeProductId);
  return (
    <>
      <Text style={styles.sectionEyebrow}>REPORT OVERVIEW</Text>
      <View style={styles.metricsGrid}>
        {metrics.map((metric) => {
          const Icon = metric.icon;
          return (
            <View
              key={metric.label}
              style={[styles.metricCard, metric.fullWidth && styles.metricCardFullWidth]}
            >
              <View
                style={[
                  styles.metricIcon,
                  metric.tone === 'good' && styles.metricIconGood,
                  metric.tone === 'warn' && styles.metricIconWarn,
                ]}
              >
                <Icon
                  size={17}
                  color={
                    metric.tone === 'good'
                      ? colors.secondary
                      : metric.tone === 'warn'
                        ? colors.warning
                        : colors.primary
                  }
                />
              </View>
              <Text numberOfLines={1} adjustsFontSizeToFit style={styles.metricValue}>
                {metric.value}
              </Text>
              <Text style={styles.metricLabel}>{metric.label}</Text>
            </View>
          );
        })}
      </View>

      {reportKey === INVENTORY_REPORT_KEYS.stockValuation && report.topValueProducts.length ? (
        <View style={styles.topCard}>
          <Text style={styles.topTitle}>Highest-value stock</Text>
          {report.topValueProducts.slice(0, 5).map((item, index) => {
            const product = asObject(item.product);
            return (
              <View key={`${textValue(product.id)}-${index}`} style={styles.topRow}>
                <Text style={styles.topRank}>{index + 1}</Text>
                <View style={styles.recordCopy}>
                  <Text style={styles.topName}>{textValue(product.name, 'Unnamed product')}</Text>
                  <Text style={styles.recordMeta}>
                    {quantity(item.quantity)} {textValue(product.unit)}
                  </Text>
                </View>
                <Text style={styles.topValue}>{money(item.value, currency)}</Text>
              </View>
            );
          })}
        </View>
      ) : null}

      <View style={styles.sectionHeader}>
        <View>
          <Text style={styles.sectionTitle}>
            {reportKey === INVENTORY_REPORT_KEYS.binCard ? 'Movement ledger' : 'Report details'}
          </Text>
          <Text style={styles.sectionHint}>
            {reportKey === INVENTORY_REPORT_KEYS.binCard && activeProduct
              ? `${activeProduct.name} · `
              : ''}
            {report.pagination.total.toLocaleString()} record
            {report.pagination.total === 1 ? '' : 's'}
          </Text>
        </View>
      </View>
      {report.records.length ? (
        report.records.map((record, index) => (
          <RecordCard
            key={`${textValue(record.id, textValue(record.vch_no, 'row'))}-${index}`}
            reportKey={reportKey}
            record={record}
            currency={currency}
            onOpenBinCard={
              reportKey === INVENTORY_REPORT_KEYS.stockSummary && textValue(record.id)
                ? () => router.push(inventoryBinCardHref(textValue(record.id)) as Href)
                : undefined
            }
          />
        ))
      ) : (
        <View style={styles.empty}>
          <PackageSearch size={26} color={colors.inkMuted} />
          <Text style={styles.emptyTitle}>No matching inventory records</Text>
          <Text style={styles.emptyText}>
            Change the report filters or refresh after stock activity is posted.
          </Text>
        </View>
      )}
    </>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    sectionEyebrow: {
      color: colors.inkMuted,
      fontSize: 9,
      fontWeight: '900',
      letterSpacing: 1,
      marginBottom: 9,
    },
    metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    metricCard: {
      width: '48%',
      minHeight: 116,
      padding: 13,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    metricCardFullWidth: { width: '100%' },
    metricIcon: {
      width: 33,
      height: 33,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 11,
      backgroundColor: colors.primarySoft,
    },
    metricIconGood: { backgroundColor: colors.secondarySoft },
    metricIconWarn: { backgroundColor: colors.warningSoft },
    metricValue: { color: colors.ink, fontSize: 17, fontWeight: '900', marginTop: 11 },
    metricLabel: { color: colors.inkMuted, fontSize: 10, fontWeight: '700', marginTop: 3 },
    topCard: {
      padding: 14,
      marginTop: 14,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    topTitle: { color: colors.ink, fontSize: 13, fontWeight: '900', marginBottom: 5 },
    topRow: {
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    topRank: { width: 24, color: colors.primary, fontSize: 12, fontWeight: '900' },
    topName: { color: colors.ink, fontSize: 12, fontWeight: '800' },
    topValue: { color: colors.ink, fontSize: 11, fontWeight: '900' },
    sectionHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 22,
      marginBottom: 10,
    },
    sectionTitle: { color: colors.ink, fontSize: 17, fontWeight: '900' },
    sectionHint: { color: colors.inkMuted, fontSize: 10, marginTop: 2 },
    recordCard: {
      padding: 14,
      marginBottom: 10,
      borderRadius: radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    recordCardPressed: { opacity: 0.84, transform: [{ scale: 0.995 }] },
    recordHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
    recordCopy: { flex: 1 },
    recordTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' },
    recordMeta: { color: colors.inkMuted, fontSize: 9, lineHeight: 14, marginTop: 3 },
    badge: {
      paddingHorizontal: 8,
      paddingVertical: 5,
      borderRadius: radius.pill,
      backgroundColor: colors.secondarySoft,
    },
    badgeGood: { backgroundColor: colors.secondarySoft },
    badgeWarn: { backgroundColor: colors.warningSoft },
    badgeText: {
      color: colors.secondary,
      fontSize: 8,
      fontWeight: '900',
      textTransform: 'uppercase',
    },
    badgeTextGood: { color: colors.secondary },
    badgeTextWarn: { color: colors.warningInk },
    valueRow: { flexDirection: 'row', gap: 7, marginTop: 13 },
    recordValue: { flex: 1, minWidth: 0 },
    recordValueLabel: { color: colors.inkMuted, fontSize: 8, fontWeight: '700' },
    recordValueText: { color: colors.ink, fontSize: 10, fontWeight: '700', marginTop: 3 },
    recordValueStrong: { color: colors.primary, fontWeight: '900' },
    footerMeta: { color: colors.inkMuted, fontSize: 8, marginTop: 10 },
    binCardLink: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
      gap: 3,
      marginTop: 12,
      paddingTop: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    binCardLinkText: { color: colors.primary, fontSize: 9, fontWeight: '900' },
    closingQty: { color: colors.primary, fontSize: 10, fontWeight: '900' },
    empty: {
      alignItems: 'center',
      padding: 28,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    emptyTitle: { color: colors.ink, fontSize: 13, fontWeight: '900', marginTop: 10 },
    emptyText: {
      color: colors.inkMuted,
      fontSize: 10,
      lineHeight: 16,
      marginTop: 4,
      textAlign: 'center',
    },
  });
