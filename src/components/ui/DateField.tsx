import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

import {
  buildMonthGrid,
  isDateDisabled,
  monthLabel,
  monthOf,
  readableDate,
  shiftMonth,
  toIsoDate,
  weekdayLabels,
} from './calendar';

type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  minimumDate?: string;
  maximumDate?: string;
  clearable?: boolean;
  title?: string;
  /** `form` matches FormField sizing for use inside data-entry forms. */
  variant?: 'compact' | 'form';
  disabled?: boolean;
  /** Validation message shown under the field, as in FormField. */
  error?: string;
  /** Screen-reader name when the visible label is short (e.g. "From"). */
  accessibilityLabel?: string;
};

export function DateField({
  label,
  value,
  onChange,
  placeholder = 'Any date',
  minimumDate,
  maximumDate,
  clearable = true,
  title,
  variant = 'compact',
  disabled = false,
  error,
  accessibilityLabel,
}: Props) {
  const { colors, styles } = useThemedStyles(createStyles);
  const [open, setOpen] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState(() => monthOf(value));
  const today = useMemo(() => toIsoDate(new Date()), []);

  const cells = useMemo(() => buildMonthGrid(visibleMonth), [visibleMonth]);
  const form = variant === 'form';

  const openPicker = () => {
    setVisibleMonth(monthOf(value));
    setOpen(true);
  };

  const choose = (date: string) => {
    onChange(date);
    setOpen(false);
  };

  return (
    <View style={form ? styles.formGroup : styles.group}>
      <Text style={form ? styles.formLabel : styles.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${accessibilityLabel ?? label}: ${value ? readableDate(value) : placeholder}`}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={openPicker}
        style={({ pressed }) => [
          form ? styles.formField : styles.field,
          error ? styles.fieldError : null,
          pressed && styles.pressed,
        ]}
      >
        <CalendarDays
          size={form ? 18 : 16}
          color={form && !disabled ? colors.primary : colors.inkMuted}
        />
        <Text
          numberOfLines={1}
          style={[
            form ? styles.formFieldValue : styles.fieldValue,
            !value && (form ? styles.formFieldPlaceholder : styles.fieldPlaceholder),
          ]}
        >
          {value ? readableDate(value) : placeholder}
        </Text>
      </Pressable>
      {error ? (
        <Text accessibilityRole="alert" style={styles.errorText}>
          {error}
        </Text>
      ) : null}

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable
          accessibilityLabel="Close date picker"
          onPress={() => setOpen(false)}
          style={styles.backdrop}
        >
          <Pressable onPress={() => {}} style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{title ?? `Choose ${label.toLowerCase()} date`}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close date picker"
                onPress={() => setOpen(false)}
                style={styles.close}
              >
                <X size={18} color={colors.ink} />
              </Pressable>
            </View>

            <View style={styles.monthRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Previous month"
                onPress={() => setVisibleMonth((month) => shiftMonth(month, -1))}
                style={({ pressed }) => [styles.monthNav, pressed && styles.pressed]}
              >
                <ChevronLeft size={18} color={colors.ink} />
              </Pressable>
              <Text style={styles.monthLabel}>{monthLabel(visibleMonth)}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Next month"
                onPress={() => setVisibleMonth((month) => shiftMonth(month, 1))}
                style={({ pressed }) => [styles.monthNav, pressed && styles.pressed]}
              >
                <ChevronRight size={18} color={colors.ink} />
              </Pressable>
            </View>

            <View style={styles.weekRow}>
              {weekdayLabels.map((day, index) => (
                <Text key={`${day}-${index}`} style={styles.weekday}>
                  {day}
                </Text>
              ))}
            </View>

            <View style={styles.grid}>
              {cells.map((cell) => {
                if (!cell.date) return <View key={cell.key} style={styles.day} />;
                const date = cell.date;
                const disabled = isDateDisabled(date, minimumDate, maximumDate);
                const selected = date === value;
                return (
                  <Pressable
                    key={cell.key}
                    accessibilityRole="button"
                    accessibilityState={{ selected, disabled }}
                    accessibilityLabel={readableDate(date)}
                    disabled={disabled}
                    onPress={() => choose(date)}
                    style={({ pressed }) => [
                      styles.day,
                      selected && styles.daySelected,
                      !selected && date === today && styles.dayToday,
                      pressed && !disabled && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayText,
                        selected && styles.dayTextSelected,
                        disabled && styles.dayTextDisabled,
                      ]}
                    >
                      {Number(date.slice(8, 10))}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.footer}>
              {clearable ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => choose('')}
                  style={({ pressed }) => [styles.footerButton, pressed && styles.pressed]}
                >
                  <Text style={styles.footerText}>Clear</Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                disabled={isDateDisabled(today, minimumDate, maximumDate)}
                onPress={() => choose(today)}
                style={({ pressed }) => [styles.footerButton, pressed && styles.pressed]}
              >
                <Text style={styles.footerText}>Today</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    group: { flex: 1 },
    pressed: { opacity: 0.82 },
    label: { color: colors.inkMuted, fontSize: 9, fontWeight: '800', marginBottom: 6 },
    field: {
      minHeight: 45,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 12,
      borderRadius: radius.sm,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.canvas,
    },
    fieldValue: { flex: 1, color: colors.ink, fontSize: 12, fontWeight: '700' },
    fieldPlaceholder: { color: colors.inkMuted, fontWeight: '500' },
    formGroup: { marginBottom: 16 },
    formLabel: { color: colors.ink, fontSize: 13, fontWeight: '700', marginBottom: 7 },
    formField: {
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 14,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    formFieldValue: { flex: 1, color: colors.ink, fontSize: 16 },
    formFieldPlaceholder: { color: '#9AA1B3' },
    fieldError: { borderColor: colors.danger },
    errorText: { color: colors.danger, fontSize: 12, marginTop: 5 },
    backdrop: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 22,
      backgroundColor: 'rgba(9,13,22,0.55)',
    },
    sheet: {
      width: '100%',
      maxWidth: 380,
      padding: 16,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    sheetTitle: { flex: 1, color: colors.ink, fontSize: 15, fontWeight: '900' },
    close: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.canvas,
    },
    monthRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 14,
    },
    monthNav: {
      width: 38,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
      backgroundColor: colors.canvas,
    },
    monthLabel: { color: colors.ink, fontSize: 13, fontWeight: '900' },
    weekRow: { flexDirection: 'row', marginTop: 14 },
    weekday: {
      width: `${100 / 7}%`,
      color: colors.inkMuted,
      fontSize: 9,
      fontWeight: '800',
      textAlign: 'center',
    },
    grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 },
    day: {
      width: `${100 / 7}%`,
      height: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.sm,
    },
    daySelected: { backgroundColor: colors.primary },
    dayToday: { backgroundColor: colors.primarySoft },
    dayText: { color: colors.ink, fontSize: 12, fontWeight: '700' },
    dayTextSelected: { color: colors.white, fontWeight: '900' },
    dayTextDisabled: { color: colors.inkMuted, opacity: 0.4 },
    footer: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 8,
      marginTop: 12,
      paddingTop: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    footerButton: {
      minHeight: 38,
      justifyContent: 'center',
      paddingHorizontal: 14,
      borderRadius: radius.pill,
      backgroundColor: colors.canvas,
    },
    footerText: { color: colors.primary, fontSize: 11, fontWeight: '900' },
  });
