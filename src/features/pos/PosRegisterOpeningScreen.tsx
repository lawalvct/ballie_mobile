import { LinearGradient } from 'expo-linear-gradient';
import {
  AlertCircle,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  MapPin,
  Package,
  RefreshCw,
  ShieldCheck,
  Store,
  UserRound,
  Wifi,
} from 'lucide-react-native';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { CashRegister } from '@/api/pos';
import { AppHeader } from '@/components/ui/AppHeader';
import { AmountField } from '@/components/ui/AmountField';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { QUICK_OPENING_AMOUNTS } from '@/features/pos/pos-register-opening';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type Props = {
  currency: string;
  registers: CashRegister[];
  selectedRegisterId: number | null;
  openingBalance: string;
  openingNotes: string;
  loadingRegisters: boolean;
  opening: boolean;
  error: string | null;
  onSelectRegister: (id: number) => void;
  onOpeningBalanceChange: (value: string) => void;
  onOpeningNotesChange: (value: string) => void;
  onRefresh: () => void;
  onOpen: () => void;
};

function money(currency: string, amount: number): string {
  return `${currency}${amount.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

function openedLabel(value?: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function PosRegisterOpeningScreen({
  currency,
  registers,
  selectedRegisterId,
  openingBalance,
  openingNotes,
  loadingRegisters,
  opening,
  error,
  onSelectRegister,
  onOpeningBalanceChange,
  onOpeningNotesChange,
  onRefresh,
  onOpen,
}: Props) {
  const { colors, styles } = useThemedStyles(createStyles);
  const selectedRegister = registers.find((register) => register.id === selectedRegisterId) ?? null;
  const availableCount = registers.filter((register) => !register.active_session).length;
  const amount = Number(openingBalance || 0);

  return (
    <Screen>
      <AppHeader
        back
        title="Open POS register"
        subtitle="Prepare the cash drawer for a new shift"
        action={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Refresh cash registers"
            disabled={loadingRegisters || opening}
            onPress={onRefresh}
            style={styles.headerAction}
          >
            <RefreshCw size={18} color={colors.primary} />
          </Pressable>
        }
      />

      <LinearGradient
        colors={[colors.primary, colors.primaryDark]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}
      >
        <View style={styles.heroTop}>
          <View style={styles.heroIcon}>
            <Store size={25} color={colors.white} />
          </View>
          <View style={styles.onlinePill}>
            <Wifi size={12} color={colors.white} />
            <Text style={styles.onlineText}>Online required</Text>
          </View>
        </View>
        <Text style={styles.heroEyebrow}>SHIFT SETUP</Text>
        <Text style={styles.heroTitle}>Start with an accurate drawer</Text>
        <Text style={styles.heroText}>
          Choose the till you are using and enter the cash physically counted before the first sale.
        </Text>
        <View style={styles.steps}>
          {['Choose till', 'Count cash', 'Open shift'].map((step, index) => (
            <View key={step} style={styles.step}>
              <View style={styles.stepNumber}>
                <Text style={styles.stepNumberText}>{index + 1}</Text>
              </View>
              <Text style={styles.stepText}>{step}</Text>
            </View>
          ))}
        </View>
      </LinearGradient>

      {error ? (
        <View style={styles.errorCard}>
          <AlertCircle size={18} color={colors.danger} />
          <View style={styles.errorCopy}>
            <Text style={styles.errorTitle}>Registers could not be refreshed</Text>
            <Text style={styles.errorText}>{error}</Text>
          </View>
          <Pressable accessibilityRole="button" onPress={onRefresh} style={styles.retryButton}>
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.sectionHeader}>
        <View>
          <Text style={styles.sectionTitle}>Choose cash register</Text>
          <Text style={styles.sectionSubtitle}>
            {loadingRegisters
              ? 'Checking register availability…'
              : `${availableCount} of ${registers.length} available`}
          </Text>
        </View>
        {availableCount > 0 ? (
          <View style={styles.availableBadge}>
            <View style={styles.availableDot} />
            <Text style={styles.availableText}>Available</Text>
          </View>
        ) : null}
      </View>

      {loadingRegisters && registers.length === 0 ? (
        <View style={styles.loadingCard}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.loadingText}>Loading your cash registers…</Text>
        </View>
      ) : registers.length ? (
        registers.map((register) => {
          const inUse = Boolean(register.active_session);
          const selected = register.id === selectedRegisterId;
          const openedAt = openedLabel(register.active_session?.opened_at);
          return (
            <Pressable
              key={register.id}
              accessibilityRole="radio"
              accessibilityState={{ selected, disabled: inUse }}
              accessibilityLabel={`${register.name}, ${inUse ? 'in use' : 'available'}`}
              disabled={inUse || opening}
              onPress={() => onSelectRegister(register.id)}
              style={({ pressed }) => [
                styles.registerCard,
                selected && styles.registerCardSelected,
                inUse && styles.registerCardDisabled,
                pressed && !inUse && styles.pressed,
              ]}
            >
              <View
                style={[
                  styles.registerIcon,
                  selected && styles.registerIconSelected,
                  inUse && styles.registerIconDisabled,
                ]}
              >
                <Store
                  size={20}
                  color={inUse ? colors.inkMuted : selected ? colors.white : colors.primary}
                />
              </View>
              <View style={styles.registerCopy}>
                <View style={styles.registerTitleRow}>
                  <Text numberOfLines={1} style={styles.registerName}>
                    {register.name}
                  </Text>
                  <View style={[styles.statusBadge, inUse && styles.statusBadgeBusy]}>
                    <Text style={[styles.statusText, inUse && styles.statusTextBusy]}>
                      {inUse ? 'In use' : selected ? 'Selected' : 'Ready'}
                    </Text>
                  </View>
                </View>
                {register.location ? (
                  <View style={styles.metaRow}>
                    <MapPin size={12} color={colors.inkMuted} />
                    <Text numberOfLines={1} style={styles.metaText}>
                      {register.location}
                    </Text>
                  </View>
                ) : null}
                {register.stock_location?.name ? (
                  <View style={styles.metaRow}>
                    <Package size={12} color={colors.inkMuted} />
                    <Text numberOfLines={1} style={styles.metaText}>
                      Stock: {register.stock_location.name}
                    </Text>
                  </View>
                ) : null}
                {inUse ? (
                  <View style={styles.busyRow}>
                    <UserRound size={12} color={colors.warning} />
                    <Text style={styles.busyText}>
                      {register.active_session?.user.name}
                      {openedAt ? ` · since ${openedAt}` : ''}
                    </Text>
                  </View>
                ) : null}
              </View>
              {selected ? <CheckCircle2 size={22} color={colors.primary} /> : null}
            </Pressable>
          );
        })
      ) : (
        <View style={styles.emptyCard}>
          <Store size={27} color={colors.inkMuted} />
          <Text style={styles.emptyTitle}>No cash register is available</Text>
          <Text style={styles.emptyText}>
            Add a register from the web settings, or close the active shift before trying again.
          </Text>
          <Button
            label="Refresh registers"
            variant="secondary"
            onPress={onRefresh}
            style={styles.emptyButton}
          />
        </View>
      )}

      <View style={styles.cashCard}>
        <View style={styles.cashHeading}>
          <View style={styles.cashIcon}>
            <CircleDollarSign size={20} color={colors.secondary} />
          </View>
          <View style={styles.cashCopy}>
            <Text style={styles.cashTitle}>Opening cash</Text>
            <Text style={styles.cashSubtitle}>
              Enter the amount physically counted in the drawer.
            </Text>
          </View>
        </View>
        <AmountField
          label={`Cash counted (${currency.trim()})`}
          value={openingBalance}
          onChangeText={onOpeningBalanceChange}
          placeholder="0.00"
        />
        <Text style={styles.quickLabel}>Quick amounts</Text>
        <View style={styles.quickGrid}>
          {QUICK_OPENING_AMOUNTS.map((quickAmount) => {
            const selected = Number.isFinite(amount) && amount === quickAmount;
            return (
              <Pressable
                key={quickAmount}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => onOpeningBalanceChange(String(quickAmount))}
                style={[styles.quickAmount, selected && styles.quickAmountSelected]}
              >
                <Text style={[styles.quickAmountText, selected && styles.quickAmountTextSelected]}>
                  {money(currency, quickAmount)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.noteLabel}>Opening note (optional)</Text>
        <TextInput
          value={openingNotes}
          onChangeText={onOpeningNotesChange}
          multiline
          numberOfLines={2}
          maxLength={1000}
          textAlignVertical="top"
          placeholder="For example: Float counted and handed over by Amina"
          placeholderTextColor={colors.inkMuted}
          style={styles.noteInput}
        />

        {selectedRegister ? (
          <View style={styles.shiftSummary}>
            <View style={styles.shiftSummaryTop}>
              <Text style={styles.shiftSummaryLabel}>READY TO OPEN</Text>
              <Text style={styles.shiftSummaryAmount}>{money(currency, amount || 0)}</Text>
            </View>
            <Text style={styles.shiftSummaryRegister}>{selectedRegister.name}</Text>
            <Text style={styles.shiftSummaryMeta}>
              All POS sales will use this register
              {selectedRegister.stock_location?.name
                ? ` and ${selectedRegister.stock_location.name} stock`
                : ''}
              {' until the shift is closed.'}
            </Text>
          </View>
        ) : null}

        <Button
          label={opening ? 'Opening shift…' : 'Open register and start selling'}
          loading={opening}
          disabled={!selectedRegisterId || loadingRegisters}
          onPress={onOpen}
          style={styles.openButton}
        />
      </View>

      <View style={styles.guidanceCard}>
        <View style={styles.guidanceTitleRow}>
          <ShieldCheck size={18} color={colors.primary} />
          <Text style={styles.guidanceTitle}>Before you open</Text>
        </View>
        <View style={styles.guidanceRow}>
          <CheckCircle2 size={14} color={colors.secondary} />
          <Text style={styles.guidanceText}>
            Count the drawer instead of copying its previous balance.
          </Text>
        </View>
        <View style={styles.guidanceRow}>
          <Package size={14} color={colors.secondary} />
          <Text style={styles.guidanceText}>
            The register’s stock location stays fixed for this shift.
          </Text>
        </View>
        <View style={styles.guidanceRow}>
          <Clock3 size={14} color={colors.secondary} />
          <Text style={styles.guidanceText}>
            Close the register after the cashier’s shift ends.
          </Text>
        </View>
      </View>
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    pressed: { opacity: 0.86, transform: [{ scale: 0.995 }] },
    headerAction: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.primarySoft,
    },
    hero: {
      marginTop: 10,
      padding: 18,
      borderRadius: radius.lg,
      overflow: 'hidden',
      ...shadow.card,
    },
    heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    heroIcon: {
      width: 48,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 16,
      backgroundColor: 'rgba(255,255,255,0.18)',
    },
    onlinePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: radius.pill,
      backgroundColor: 'rgba(255,255,255,0.16)',
    },
    onlineText: { color: colors.white, fontSize: 9, fontWeight: '900' },
    heroEyebrow: {
      color: 'rgba(255,255,255,0.72)',
      fontSize: 9,
      fontWeight: '900',
      letterSpacing: 1.2,
      marginTop: 17,
    },
    heroTitle: { color: colors.white, fontSize: 22, fontWeight: '900', marginTop: 5 },
    heroText: { color: 'rgba(255,255,255,0.8)', fontSize: 11, lineHeight: 17, marginTop: 7 },
    steps: { flexDirection: 'row', gap: 8, marginTop: 17 },
    step: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 5 },
    stepNumber: {
      width: 20,
      height: 20,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 10,
      backgroundColor: 'rgba(255,255,255,0.2)',
    },
    stepNumberText: { color: colors.white, fontSize: 8, fontWeight: '900' },
    stepText: { flex: 1, color: colors.white, fontSize: 8, fontWeight: '800' },
    errorCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginTop: 12,
      padding: 12,
      borderRadius: radius.md,
      backgroundColor: colors.dangerSoft,
    },
    errorCopy: { flex: 1 },
    errorTitle: { color: colors.danger, fontSize: 11, fontWeight: '900' },
    errorText: { color: colors.danger, fontSize: 9, lineHeight: 14, marginTop: 2 },
    retryButton: {
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
    },
    retryText: { color: colors.danger, fontSize: 9, fontWeight: '900' },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 22,
      marginBottom: 10,
    },
    sectionTitle: { color: colors.ink, fontSize: 17, fontWeight: '900' },
    sectionSubtitle: { color: colors.inkMuted, fontSize: 10, marginTop: 3 },
    availableBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 9,
      paddingVertical: 6,
      borderRadius: radius.pill,
      backgroundColor: colors.secondarySoft,
    },
    availableDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.secondary },
    availableText: { color: colors.secondary, fontSize: 8, fontWeight: '900' },
    loadingCard: {
      minHeight: 110,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 9,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    loadingText: { color: colors.inkMuted, fontSize: 11 },
    registerCard: {
      minHeight: 92,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      padding: 13,
      marginBottom: 9,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    registerCardSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    registerCardDisabled: { opacity: 0.68, backgroundColor: colors.canvas },
    registerIcon: {
      width: 43,
      height: 43,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
      backgroundColor: colors.primarySoft,
    },
    registerIconSelected: { backgroundColor: colors.primary },
    registerIconDisabled: { backgroundColor: colors.border },
    registerCopy: { flex: 1, minWidth: 0 },
    registerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
    registerName: { flex: 1, color: colors.ink, fontSize: 13, fontWeight: '900' },
    statusBadge: {
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: radius.pill,
      backgroundColor: colors.secondarySoft,
    },
    statusBadgeBusy: { backgroundColor: colors.warningSoft },
    statusText: {
      color: colors.secondary,
      fontSize: 7,
      fontWeight: '900',
      textTransform: 'uppercase',
    },
    statusTextBusy: { color: colors.warningInk },
    metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 5 },
    metaText: { flex: 1, color: colors.inkMuted, fontSize: 9 },
    busyRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 7 },
    busyText: { color: colors.warningInk, fontSize: 9, fontWeight: '700' },
    emptyCard: {
      alignItems: 'center',
      padding: 24,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    emptyTitle: { color: colors.ink, fontSize: 14, fontWeight: '900', marginTop: 10 },
    emptyText: {
      color: colors.inkMuted,
      fontSize: 10,
      lineHeight: 16,
      textAlign: 'center',
      marginTop: 5,
    },
    emptyButton: { minHeight: 44, marginTop: 14 },
    cashCard: {
      padding: 15,
      marginTop: 18,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    cashHeading: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
    cashIcon: {
      width: 41,
      height: 41,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
      backgroundColor: colors.secondarySoft,
    },
    cashCopy: { flex: 1 },
    cashTitle: { color: colors.ink, fontSize: 15, fontWeight: '900' },
    cashSubtitle: { color: colors.inkMuted, fontSize: 9, lineHeight: 14, marginTop: 3 },
    quickLabel: {
      color: colors.inkMuted,
      fontSize: 9,
      fontWeight: '800',
      marginTop: -3,
      marginBottom: 7,
    },
    quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    quickAmount: {
      width: '48%',
      minHeight: 39,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.sm,
      backgroundColor: colors.canvas,
    },
    quickAmountSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    quickAmountText: { color: colors.inkMuted, fontSize: 10, fontWeight: '800' },
    quickAmountTextSelected: { color: colors.primary, fontWeight: '900' },
    noteLabel: {
      color: colors.ink,
      fontSize: 11,
      fontWeight: '800',
      marginTop: 16,
      marginBottom: 7,
    },
    noteInput: {
      minHeight: 76,
      paddingHorizontal: 12,
      paddingTop: 11,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.sm,
      backgroundColor: colors.canvas,
      color: colors.ink,
      fontSize: 11,
      lineHeight: 16,
    },
    shiftSummary: {
      padding: 12,
      marginTop: 14,
      borderRadius: radius.md,
      backgroundColor: colors.primarySoft,
    },
    shiftSummaryTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    shiftSummaryLabel: {
      color: colors.primary,
      fontSize: 8,
      fontWeight: '900',
      letterSpacing: 0.8,
    },
    shiftSummaryAmount: { color: colors.primary, fontSize: 15, fontWeight: '900' },
    shiftSummaryRegister: { color: colors.ink, fontSize: 12, fontWeight: '900', marginTop: 5 },
    shiftSummaryMeta: { color: colors.inkMuted, fontSize: 9, lineHeight: 14, marginTop: 3 },
    openButton: { marginTop: 15 },
    guidanceCard: {
      padding: 14,
      marginTop: 14,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    guidanceTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 10 },
    guidanceTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' },
    guidanceRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, marginTop: 7 },
    guidanceText: { flex: 1, color: colors.inkMuted, fontSize: 9, lineHeight: 14 },
  });
