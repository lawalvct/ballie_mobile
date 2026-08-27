import { StyleSheet, Text, View } from 'react-native';

import {
  buildFinancialReportModel,
  type FinancialMetric,
  type FinancialValueTone,
} from '@/features/reports/financial-report-model';
import { type ThemeColors, radius } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type Props = {
  reportKey: string;
  data: unknown;
  currency: string;
};

function money(value: number, currency: string): string {
  const sign = value < 0 ? '-' : '';
  return `${sign}${currency}${Math.abs(value).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function metricValue(metric: FinancialMetric, currency: string): string {
  if (metric.format === 'money') return money(Number(metric.value), currency);
  if (metric.format === 'percent')
    return `${Number(metric.value).toLocaleString(undefined, { maximumFractionDigits: 2 })}%`;
  return String(metric.value);
}

export function FinancialReportView({ reportKey, data, currency }: Props) {
  const { styles } = useThemedStyles(createStyles);
  const model = buildFinancialReportModel(reportKey, data);
  if (!model) return null;

  const toneStyle = (tone: FinancialValueTone | undefined) => {
    if (tone === 'positive' || tone === 'success') return styles.positive;
    if (tone === 'negative') return styles.negative;
    if (tone === 'warning') return styles.warning;
    return undefined;
  };

  return (
    <View>
      {model.period ? <Text style={styles.period}>{model.period}</Text> : null}

      <View style={styles.metrics}>
        {model.metrics.map((metric) => (
          <View key={metric.key} style={styles.metric}>
            <Text style={styles.metricLabel}>{metric.label}</Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[styles.metricValue, toneStyle(metric.tone)]}
            >
              {metricValue(metric, currency)}
            </Text>
          </View>
        ))}
      </View>

      {model.sections.map((section) => (
        <View key={section.key} style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            {section.total != null ? (
              <Text style={styles.sectionTotal}>{money(section.total, currency)}</Text>
            ) : null}
          </View>

          {section.rows.length ? (
            section.rows.map((row) => (
              <View key={row.key} style={styles.reportRow}>
                <View style={styles.rowCopy}>
                  <Text style={styles.rowTitle}>{row.title}</Text>
                  {row.subtitle ? <Text style={styles.rowSubtitle}>{row.subtitle}</Text> : null}
                </View>
                <View style={styles.amounts}>
                  {row.amounts.map((amount, index) => (
                    <View key={`${row.key}-${amount.label ?? index}`} style={styles.amountColumn}>
                      {amount.label ? <Text style={styles.amountLabel}>{amount.label}</Text> : null}
                      <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        style={[styles.amount, amount.value < 0 && styles.negative]}
                      >
                        {amount.value === 0 && amount.label ? '—' : money(amount.value, currency)}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            ))
          ) : (
            <Text style={styles.empty}>No activity for this period.</Text>
          )}

          {section.totalLabel ? (
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>{section.totalLabel}</Text>
              {section.total != null ? (
                <Text style={styles.totalValue}>{money(section.total, currency)}</Text>
              ) : section.totalAmounts ? (
                <View style={styles.amounts}>
                  {section.totalAmounts.map((amount) => (
                    <View key={amount.label} style={styles.amountColumn}>
                      <Text style={styles.amountLabel}>{amount.label}</Text>
                      <Text numberOfLines={1} adjustsFontSizeToFit style={styles.totalValue}>
                        {money(amount.value, currency)}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    period: { color: colors.inkMuted, fontSize: 12, fontWeight: '700', marginBottom: 10 },
    metrics: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      gap: 10,
      marginBottom: 14,
    },
    metric: {
      width: '48%',
      minHeight: 82,
      justifyContent: 'center',
      padding: 13,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    metricLabel: { color: colors.inkMuted, fontSize: 10, fontWeight: '800' },
    metricValue: { color: colors.ink, fontSize: 16, fontWeight: '900', marginTop: 6 },
    positive: { color: colors.secondary },
    negative: { color: colors.danger },
    warning: { color: colors.warningInk },
    section: {
      marginBottom: 14,
      overflow: 'hidden',
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    sectionHeader: {
      minHeight: 50,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      paddingHorizontal: 14,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      backgroundColor: colors.primarySoft,
    },
    sectionTitle: { flex: 1, color: colors.primary, fontSize: 14, fontWeight: '900' },
    sectionTotal: { color: colors.primary, fontSize: 13, fontWeight: '900' },
    reportRow: {
      minHeight: 62,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 14,
      paddingVertical: 10,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    rowCopy: { flex: 1, minWidth: 0 },
    rowTitle: { color: colors.ink, fontSize: 12, fontWeight: '800' },
    rowSubtitle: { color: colors.inkMuted, fontSize: 9, marginTop: 3, textTransform: 'capitalize' },
    amounts: { minWidth: 100, flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
    amountColumn: { minWidth: 66, maxWidth: 92, alignItems: 'flex-end' },
    amountLabel: {
      color: colors.inkMuted,
      fontSize: 8,
      fontWeight: '800',
      textTransform: 'uppercase',
    },
    amount: { color: colors.ink, fontSize: 11, fontWeight: '900', marginTop: 2 },
    empty: { color: colors.inkMuted, fontSize: 12, padding: 18, textAlign: 'center' },
    totalRow: {
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      paddingHorizontal: 14,
      backgroundColor: colors.canvas,
    },
    totalLabel: { color: colors.ink, fontSize: 12, fontWeight: '900' },
    totalValue: { color: colors.ink, fontSize: 13, fontWeight: '900' },
  });
