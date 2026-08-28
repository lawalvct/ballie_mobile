import { LinearGradient } from 'expo-linear-gradient';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient as SvgLinearGradient,
  Path,
  Stop,
} from 'react-native-svg';

import type { DashboardDailyRevenue, DashboardSummary } from '@/api/dashboard';
import { radius, type ThemeColors } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

import {
  buildRevenueChartGeometry,
  compactAmount,
  dashboardMonthKey,
  nearestRevenuePointIndex,
  revenueForMonth,
} from './monthly-revenue-chart';

const CHART_HEIGHT = 96;
const TOOLTIP_HEIGHT = 36;
const TOOLTIP_WIDTH = 124;

type Props = {
  currency: string;
  dailyRevenue?: DashboardDailyRevenue[];
  generatedAt?: string;
  summary?: DashboardSummary;
};

function monthName(monthKey: string): string {
  const [year, month] = monthKey.split('-').map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString(undefined, { month: 'long' });
}

function dayLabel(dateIso?: string): string {
  if (!dateIso) return '';
  const [, month, day] = dateIso.slice(0, 10).split('-').map(Number);
  return new Date(2024, month - 1, day).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

function formatCurrency(currency: string, value?: number): string {
  if (value == null) return '—';
  return `${currency}${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

function formatUpdatedAt(generatedAt?: string): string {
  if (!generatedAt) return 'Waiting for your first dashboard sync';
  const timestamp = new Date(generatedAt);
  if (Number.isNaN(timestamp.getTime())) return 'Updated from your dashboard';
  return `Updated ${timestamp.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })}`;
}

export function MonthlyRevenueChartCard({ currency, dailyRevenue, generatedAt, summary }: Props) {
  const { styles } = useThemedStyles(createStyles);
  const [chartWidth, setChartWidth] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const monthKey = dashboardMonthKey(generatedAt);
  const isCurrentMonth = monthKey === dashboardMonthKey();
  const monthRevenue = useMemo(
    () => revenueForMonth(dailyRevenue, monthKey),
    [dailyRevenue, monthKey],
  );
  const chart = useMemo(
    () => buildRevenueChartGeometry(monthRevenue, chartWidth, CHART_HEIGHT),
    [chartWidth, monthRevenue],
  );
  const hasRevenue = monthRevenue.some((point) => point.amount > 0);
  const growth = summary?.revenue_growth;
  const growthLabel =
    growth == null
      ? null
      : `${growth >= 0 ? '+' : ''}${growth.toLocaleString(undefined, { maximumFractionDigits: 1 })}%`;
  const firstDate = monthRevenue.at(0)?.date_iso;
  const lastDate = monthRevenue.at(-1)?.date_iso;
  const selectedCoordinate = selectedIndex == null ? undefined : chart.coordinates[selectedIndex];
  const selectedRevenue = selectedIndex == null ? undefined : monthRevenue[selectedIndex];
  const tooltipLeft = selectedCoordinate
    ? Math.min(
        Math.max(selectedCoordinate.x - TOOLTIP_WIDTH / 2, 0),
        Math.max(0, chartWidth - TOOLTIP_WIDTH),
      )
    : 0;
  const tooltipTop = selectedCoordinate
    ? selectedCoordinate.y <= TOOLTIP_HEIGHT + 7
      ? Math.min(CHART_HEIGHT - TOOLTIP_HEIGHT, selectedCoordinate.y + 9)
      : Math.max(0, selectedCoordinate.y - TOOLTIP_HEIGHT - 7)
    : 0;

  const selectNearestPoint = (locationX: number) => {
    const nearestIndex = nearestRevenuePointIndex(chart.coordinates, locationX);
    if (nearestIndex != null) setSelectedIndex(nearestIndex);
  };

  const moveAccessibleSelection = (direction: -1 | 1) => {
    if (monthRevenue.length === 0) return;
    const currentIndex =
      selectedIndex == null || selectedIndex >= monthRevenue.length
        ? direction > 0
          ? -1
          : monthRevenue.length
        : selectedIndex;
    setSelectedIndex(Math.min(Math.max(currentIndex + direction, 0), monthRevenue.length - 1));
  };

  return (
    <LinearGradient
      colors={['#7445F8', '#5428D6', '#4520B8']}
      end={{ x: 1, y: 1 }}
      start={{ x: 0, y: 0 }}
      style={styles.card}
    >
      <View pointerEvents="none" style={styles.glow} />
      <View style={styles.header}>
        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>{isCurrentMonth ? 'THIS MONTH' : 'LAST SYNCED MONTH'}</Text>
          <Text style={styles.title}>{monthName(monthKey)} revenue</Text>
        </View>
        {growthLabel ? (
          <View style={[styles.growthBadge, growth != null && growth < 0 && styles.negativeBadge]}>
            <Text style={styles.growthText}>{growthLabel}</Text>
            <Text style={styles.growthCaption}>vs last month</Text>
          </View>
        ) : null}
      </View>

      <Text adjustsFontSizeToFit numberOfLines={1} style={styles.total}>
        {formatCurrency(currency, summary?.monthly_revenue)}
      </Text>
      <View style={styles.updatedRow}>
        <Text style={styles.updated}>{formatUpdatedAt(generatedAt)}</Text>
        {hasRevenue ? <Text style={styles.interactionHint}>Tap or drag chart</Text> : null}
      </View>

      <View style={styles.chartPanel}>
        <View
          onLayout={(event) => setChartWidth(event.nativeEvent.layout.width)}
          style={styles.chartCanvas}
        >
          {dailyRevenue === undefined ? (
            <View style={styles.emptyChart}>
              <Text style={styles.emptyTitle}>Daily trend will appear after your next sync</Text>
              <Text style={styles.emptyText}>The monthly total above is still up to date.</Text>
            </View>
          ) : !hasRevenue ? (
            <View style={styles.emptyChart}>
              <Text style={styles.emptyTitle}>No posted revenue this month yet</Text>
              <Text style={styles.emptyText}>
                Posted sales will build this chart automatically.
              </Text>
            </View>
          ) : chartWidth > 0 ? (
            <Svg height={CHART_HEIGHT} pointerEvents="none" width={chartWidth}>
              <Defs>
                <SvgLinearGradient id="revenueArea" x1="0" x2="0" y1="0" y2="1">
                  <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.36} />
                  <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0.02} />
                </SvgLinearGradient>
              </Defs>
              {[0.25, 0.5, 0.75].map((position) => (
                <Line
                  key={position}
                  stroke="#FFFFFF"
                  strokeDasharray="3 7"
                  strokeOpacity={0.16}
                  x1={0}
                  x2={chartWidth}
                  y1={CHART_HEIGHT * position}
                  y2={CHART_HEIGHT * position}
                />
              ))}
              {chart.areaPath ? <Path d={chart.areaPath} fill="url(#revenueArea)" /> : null}
              <Path
                d={chart.linePath}
                fill="none"
                stroke="#FFFFFF"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={3}
              />
              {selectedCoordinate ? (
                <>
                  <Line
                    stroke="#FFFFFF"
                    strokeDasharray="3 4"
                    strokeOpacity={0.5}
                    strokeWidth={1}
                    x1={selectedCoordinate.x}
                    x2={selectedCoordinate.x}
                    y1={0}
                    y2={CHART_HEIGHT}
                  />
                  <Circle
                    cx={selectedCoordinate.x}
                    cy={selectedCoordinate.y}
                    fill="#6D3BF5"
                    r={7}
                    stroke="#FFFFFF"
                    strokeWidth={3}
                  />
                  <Circle
                    cx={selectedCoordinate.x}
                    cy={selectedCoordinate.y}
                    fill="#FFFFFF"
                    r={2.5}
                  />
                </>
              ) : chart.coordinates.length === 1 ? (
                <Circle
                  cx={chart.coordinates[0].x}
                  cy={chart.coordinates[0].y}
                  fill="#FFFFFF"
                  r={4}
                />
              ) : null}
              {!selectedCoordinate && chart.coordinates.length > 1 ? (
                <>
                  <Circle
                    cx={chart.coordinates.at(-1)?.x ?? 0}
                    cy={chart.coordinates.at(-1)?.y ?? 0}
                    fill="#6D3BF5"
                    r={6}
                    stroke="#FFFFFF"
                    strokeWidth={3}
                  />
                </>
              ) : null}
            </Svg>
          ) : null}

          {hasRevenue && chartWidth > 0 ? (
            <View
              accessible
              accessibilityActions={[
                { name: 'increment', label: 'Next day' },
                { name: 'decrement', label: 'Previous day' },
              ]}
              accessibilityHint="Tap or drag across the chart. Swipe up or down with a screen reader to review days."
              accessibilityLabel={`${monthName(monthKey)} daily revenue chart`}
              accessibilityRole="adjustable"
              accessibilityValue={{
                text: selectedRevenue
                  ? `${dayLabel(selectedRevenue.date_iso)}, ${formatCurrency(currency, selectedRevenue.amount)}`
                  : `${monthRevenue.length} daily values. No day selected.`,
              }}
              onAccessibilityAction={(event) => {
                if (event.nativeEvent.actionName === 'increment') moveAccessibleSelection(1);
                if (event.nativeEvent.actionName === 'decrement') moveAccessibleSelection(-1);
              }}
              onResponderGrant={(event) => selectNearestPoint(event.nativeEvent.locationX)}
              onResponderMove={(event) => selectNearestPoint(event.nativeEvent.locationX)}
              onResponderTerminationRequest={() => true}
              onStartShouldSetResponder={() => true}
              style={styles.touchOverlay}
            />
          ) : null}

          {selectedCoordinate && selectedRevenue ? (
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              pointerEvents="none"
              style={[styles.tooltip, { left: tooltipLeft, top: tooltipTop }]}
            >
              <Text style={styles.tooltipDate}>{dayLabel(selectedRevenue.date_iso)}</Text>
              <Text
                adjustsFontSizeToFit
                minimumFontScale={0.72}
                numberOfLines={1}
                style={styles.tooltipAmount}
              >
                {formatCurrency(currency, selectedRevenue.amount)}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.chartFooter}>
          <Text style={styles.axisLabel}>{dayLabel(firstDate)}</Text>
          {hasRevenue ? (
            <Text style={styles.peakLabel}>
              Peak {currency}
              {compactAmount(chart.peak)}
            </Text>
          ) : null}
          <Text style={styles.axisLabel}>{dayLabel(lastDate)}</Text>
        </View>
      </View>
    </LinearGradient>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      marginTop: 18,
      borderRadius: radius.lg,
      padding: 18,
      overflow: 'hidden',
    },
    glow: {
      position: 'absolute',
      right: -54,
      top: -62,
      width: 170,
      height: 170,
      borderRadius: 85,
      backgroundColor: 'rgba(255,255,255,0.09)',
    },
    header: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: 12,
    },
    headerCopy: { flex: 1 },
    eyebrow: {
      color: '#DCD2FF',
      fontSize: 10,
      fontWeight: '800',
      letterSpacing: 1.2,
    },
    title: { color: colors.white, fontSize: 15, fontWeight: '800', marginTop: 4 },
    growthBadge: {
      minWidth: 82,
      alignItems: 'flex-end',
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 12,
      backgroundColor: 'rgba(73, 230, 171, 0.18)',
      borderWidth: 1,
      borderColor: 'rgba(132, 255, 211, 0.28)',
    },
    negativeBadge: {
      backgroundColor: 'rgba(255, 136, 153, 0.18)',
      borderColor: 'rgba(255, 184, 194, 0.28)',
    },
    growthText: { color: colors.white, fontSize: 13, fontWeight: '900' },
    growthCaption: { color: '#DDD3FF', fontSize: 8, fontWeight: '600', marginTop: 1 },
    total: { color: colors.white, fontSize: 29, fontWeight: '900', marginTop: 8 },
    updatedRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    updated: { color: '#DCD2FF', fontSize: 10, marginTop: 2 },
    interactionHint: { color: '#EEE9FF', fontSize: 9, fontWeight: '700', marginTop: 2 },
    chartPanel: {
      marginTop: 10,
      paddingHorizontal: 12,
      paddingTop: 6,
      paddingBottom: 6,
      borderRadius: 18,
      backgroundColor: 'rgba(255,255,255,0.10)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.12)',
    },
    chartCanvas: { height: CHART_HEIGHT, position: 'relative' },
    touchOverlay: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      zIndex: 2,
    },
    tooltip: {
      position: 'absolute',
      zIndex: 3,
      width: TOOLTIP_WIDTH,
      height: TOOLTIP_HEIGHT,
      justifyContent: 'center',
      paddingHorizontal: 9,
      borderRadius: 10,
      backgroundColor: colors.white,
      shadowColor: '#20105B',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.2,
      shadowRadius: 8,
      elevation: 5,
    },
    tooltipDate: { color: '#6E638A', fontSize: 8, fontWeight: '700' },
    tooltipAmount: { color: '#35178E', fontSize: 11, fontWeight: '900', marginTop: 1 },
    emptyChart: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 12,
    },
    emptyTitle: { color: colors.white, fontSize: 11, fontWeight: '800', textAlign: 'center' },
    emptyText: { color: '#DCD2FF', fontSize: 9, lineHeight: 14, marginTop: 4, textAlign: 'center' },
    chartFooter: {
      minHeight: 15,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 2,
    },
    axisLabel: { minWidth: 42, color: '#DCD2FF', fontSize: 9, fontWeight: '600' },
    peakLabel: { color: colors.white, fontSize: 9, fontWeight: '800' },
  });
