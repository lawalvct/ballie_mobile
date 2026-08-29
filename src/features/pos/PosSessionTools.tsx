import { StatusBar } from 'expo-status-bar';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  ChevronRight,
  Clock3,
  LockKeyhole,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  X,
} from 'lucide-react-native';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { PosSaleSummary, PosSession } from '@/api/pos';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';
import { formatAmountInput, normalizeAmountInput } from '@/utils/amount-input';

function money(currency: string, value: number): string {
  const amount = Number(value || 0);
  const hasFraction = Math.abs(amount % 1) > 0.0001;
  return `${currency}${amount.toLocaleString(undefined, {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

function saleTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

type RecentSalesProps = {
  visible: boolean;
  currency: string;
  sales: PosSaleSummary[];
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onRefresh: () => void;
  onSelectSale: (sale: PosSaleSummary) => void;
};

export function PosRecentSalesModal({
  visible,
  currency,
  sales,
  loading,
  error,
  onClose,
  onRefresh,
  onSelectSale,
}: RecentSalesProps) {
  const { colors, styles } = useThemedStyles(createStyles);

  return (
    <Modal
      animationType="slide"
      onRequestClose={onClose}
      presentationStyle="fullScreen"
      visible={visible}
    >
      <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.screen}>
        <StatusBar animated hidden />
        <View style={styles.modalHeader}>
          <View style={styles.headerIcon}>
            <ReceiptText size={20} color={colors.primary} />
          </View>
          <View style={styles.headerCopy}>
            <Text style={styles.headerTitle}>Recent sales</Text>
            <Text style={styles.headerSubtitle}>Sales recorded in this register session</Text>
          </View>
          <Pressable
            accessibilityLabel="Refresh recent sales"
            accessibilityRole="button"
            disabled={loading}
            onPress={onRefresh}
            style={({ pressed }) => [styles.headerAction, pressed && styles.pressed]}
          >
            {loading ? (
              <ActivityIndicator color={colors.primary} size="small" />
            ) : (
              <RefreshCw size={18} color={colors.primary} />
            )}
          </Pressable>
          <Pressable
            accessibilityLabel="Close recent sales"
            accessibilityRole="button"
            onPress={onClose}
            style={({ pressed }) => [styles.headerAction, pressed && styles.pressed]}
          >
            <X size={20} color={colors.ink} />
          </Pressable>
        </View>

        {error ? (
          <View style={styles.errorBanner}>
            <AlertTriangle size={17} color={colors.danger} />
            <Text style={styles.errorText}>{error}</Text>
            <Pressable accessibilityRole="button" onPress={onRefresh}>
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </View>
        ) : null}

        <FlatList
          contentContainerStyle={[styles.salesList, !sales.length && styles.salesListEmpty]}
          data={sales}
          keyExtractor={(sale) => String(sale.id)}
          ListEmptyComponent={
            loading ? (
              <View style={styles.emptyState}>
                <ActivityIndicator color={colors.primary} />
                <Text style={styles.emptyTitle}>Loading session sales</Text>
              </View>
            ) : (
              <View style={styles.emptyState}>
                <View style={styles.emptyIcon}>
                  <ShoppingBag size={27} color={colors.primary} />
                </View>
                <Text style={styles.emptyTitle}>No completed sales yet</Text>
                <Text style={styles.emptyText}>
                  Sales from this open register will appear here.
                </Text>
              </View>
            )
          }
          renderItem={({ item }) => (
            <Pressable
              accessibilityHint="Opens the full receipt"
              accessibilityLabel={`View receipt ${item.sale_number}`}
              accessibilityRole="button"
              onPress={() => onSelectSale(item)}
              style={({ pressed }) => [styles.saleRow, pressed && styles.saleRowPressed]}
            >
              <View style={styles.saleIcon}>
                <ReceiptText size={18} color={colors.primary} />
              </View>
              <View style={styles.saleCopy}>
                <Text numberOfLines={1} style={styles.saleNumber}>
                  {item.sale_number}
                </Text>
                <View style={styles.saleMetaRow}>
                  <Clock3 size={12} color={colors.inkMuted} />
                  <Text numberOfLines={1} style={styles.saleMeta}>
                    {saleTime(item.sale_date)} · {item.items_count.toLocaleString()} item
                    {item.items_count === 1 ? '' : 's'}
                  </Text>
                </View>
              </View>
              <View style={styles.customerCopy}>
                <Text numberOfLines={1} style={styles.customerName}>
                  {item.customer?.full_name ?? 'Walk-in customer'}
                </Text>
                <Text numberOfLines={1} style={styles.cashierName}>
                  {item.user?.name ? `Cashier: ${item.user.name}` : 'POS sale'}
                </Text>
              </View>
              <View style={styles.saleTotalCopy}>
                <Text style={styles.saleTotal}>{money(currency, item.total_amount)}</Text>
                <View style={styles.statusPill}>
                  <CheckCircle2 size={11} color={colors.secondary} />
                  <Text style={styles.statusText}>{item.status || 'Completed'}</Text>
                </View>
              </View>
              <ChevronRight size={17} color={colors.inkMuted} />
            </Pressable>
          )}
        />
      </SafeAreaView>
    </Modal>
  );
}

type CloseSessionProps = {
  visible: boolean;
  session: PosSession;
  currency: string;
  closingBalance: string;
  closingNotes: string;
  busy: boolean;
  onBalanceChange: (value: string) => void;
  onNotesChange: (value: string) => void;
  onClose: () => void;
  onConfirm: () => void;
};

export function PosCloseSessionModal({
  visible,
  session,
  currency,
  closingBalance,
  closingNotes,
  busy,
  onBalanceChange,
  onNotesChange,
  onClose,
  onConfirm,
}: CloseSessionProps) {
  const { colors, styles } = useThemedStyles(createStyles);
  const expected = Number(session.opening_balance || 0) + Number(session.total_cash_sales || 0);
  const counted = Number(closingBalance || 0);
  const difference = counted - expected;

  return (
    <Modal
      animationType="fade"
      onRequestClose={busy ? undefined : onClose}
      transparent
      visible={visible}
    >
      <StatusBar animated hidden />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.closeBackdrop}
      >
        <View style={styles.closeCard}>
          <View style={styles.closeHeader}>
            <View style={styles.closeIcon}>
              <Banknote size={22} color={colors.danger} />
            </View>
            <View style={styles.headerCopy}>
              <Text style={styles.closeTitle}>Close register session</Text>
              <Text style={styles.headerSubtitle}>Count the cash drawer before closing</Text>
            </View>
            <Pressable
              accessibilityLabel="Cancel closing session"
              disabled={busy}
              onPress={onClose}
              style={styles.headerAction}
            >
              <X size={20} color={colors.ink} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.closeBody} keyboardShouldPersistTaps="handled">
            <View style={styles.closeStats}>
              <View style={styles.closeStat}>
                <Text style={styles.closeStatLabel}>Opening float</Text>
                <Text style={styles.closeStatValue}>
                  {money(currency, session.opening_balance)}
                </Text>
              </View>
              <View style={styles.closeStat}>
                <Text style={styles.closeStatLabel}>Cash sales</Text>
                <Text style={styles.closeStatValue}>
                  {money(currency, session.total_cash_sales)}
                </Text>
              </View>
              <View style={[styles.closeStat, styles.closeStatExpected]}>
                <Text style={styles.closeStatLabel}>Expected cash</Text>
                <Text style={styles.expectedValue}>{money(currency, expected)}</Text>
              </View>
            </View>

            <View style={styles.closeFields}>
              <View style={styles.closeFieldColumn}>
                <Text style={styles.fieldLabel}>Counted closing balance</Text>
                <View style={styles.amountField}>
                  <Text style={styles.currencyLabel}>{currency.trim()}</Text>
                  <TextInput
                    autoFocus
                    editable={!busy}
                    keyboardType="decimal-pad"
                    onChangeText={(value) => onBalanceChange(normalizeAmountInput(value))}
                    placeholder="0.00"
                    placeholderTextColor={colors.inkMuted}
                    selectTextOnFocus
                    style={styles.amountInput}
                    value={formatAmountInput(closingBalance)}
                  />
                </View>
                <View
                  style={[
                    styles.differenceRow,
                    difference === 0
                      ? styles.differenceBallie
                      : difference > 0
                        ? styles.differenceOver
                        : styles.differenceShort,
                  ]}
                >
                  <Text style={styles.differenceLabel}>
                    {difference === 0 ? 'Drawer is Ballie' : difference > 0 ? 'Over' : 'Short'}
                  </Text>
                  <Text style={styles.differenceValue}>
                    {money(currency, Math.abs(difference))}
                  </Text>
                </View>
              </View>
              <View style={styles.closeFieldColumn}>
                <Text style={styles.fieldLabel}>Closing note (optional)</Text>
                <TextInput
                  editable={!busy}
                  maxLength={1000}
                  multiline
                  onChangeText={onNotesChange}
                  placeholder="Add a short note about the cash count"
                  placeholderTextColor={colors.inkMuted}
                  style={styles.closingNotes}
                  textAlignVertical="top"
                  value={closingNotes}
                />
              </View>
            </View>

            <View style={styles.onlineNotice}>
              <ShieldCheck size={15} color={colors.primary} />
              <Text style={styles.onlineNoticeText}>
                Closing requires a connection so pending sales can reach the server first.
              </Text>
            </View>
          </ScrollView>

          <View style={styles.closeFooter}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={onClose}
              style={({ pressed }) => [styles.cancelButton, pressed && styles.pressed]}
            >
              <Text style={styles.cancelText}>Keep session open</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy || !closingBalance}
              onPress={onConfirm}
              style={({ pressed }) => [
                styles.closeButton,
                (busy || !closingBalance) && styles.disabled,
                pressed && styles.pressed,
              ]}
            >
              {busy ? <ActivityIndicator color={colors.white} size="small" /> : null}
              <Text style={styles.closeButtonText}>{busy ? 'Closing…' : 'Close session'}</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

type LockedProps = {
  visible: boolean;
  registerName: string;
  unlocking: boolean;
  onUnlock: () => void;
};

export function PosLockedScreen({ visible, registerName, unlocking, onUnlock }: LockedProps) {
  const { colors, styles } = useThemedStyles(createStyles);

  return (
    <Modal
      animationType="fade"
      onRequestClose={() => {}}
      presentationStyle="fullScreen"
      visible={visible}
    >
      <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.lockScreen}>
        <StatusBar animated hidden />
        <View style={styles.lockGlow} />
        <View style={styles.lockCard}>
          <View style={styles.lockIcon}>
            <LockKeyhole size={31} color={colors.primary} />
          </View>
          <Text style={styles.lockTitle}>POS locked</Text>
          <Text style={styles.lockRegister}>{registerName}</Text>
          <Text style={styles.lockText}>
            The register session remains open. Use this device’s security to return to selling.
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={unlocking}
            onPress={onUnlock}
            style={({ pressed }) => [styles.unlockButton, pressed && styles.pressed]}
          >
            {unlocking ? (
              <ActivityIndicator color={colors.white} size="small" />
            ) : (
              <ShieldCheck size={19} color={colors.white} />
            )}
            <Text style={styles.unlockText}>{unlocking ? 'Checking…' : 'Unlock POS'}</Text>
          </Pressable>
          <Text style={styles.lockHint}>Works with fingerprint, face unlock, or device PIN.</Text>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.canvas },
    modalHeader: {
      minHeight: 58,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 14,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      backgroundColor: colors.surface,
    },
    headerIcon: {
      width: 38,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.primarySoft,
    },
    headerCopy: { flex: 1, minWidth: 0 },
    headerTitle: { color: colors.ink, fontSize: 16, fontWeight: '900' },
    headerSubtitle: { color: colors.inkMuted, fontSize: 9, marginTop: 2 },
    headerAction: {
      width: 39,
      height: 39,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.canvas,
    },
    errorBanner: {
      minHeight: 40,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 14,
      backgroundColor: colors.dangerSoft,
    },
    errorText: { flex: 1, color: colors.danger, fontSize: 10, fontWeight: '700' },
    retryText: { color: colors.danger, fontSize: 10, fontWeight: '900' },
    salesList: { gap: 8, padding: 12, paddingBottom: 24 },
    salesListEmpty: { flexGrow: 1 },
    saleRow: {
      minHeight: 66,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      paddingHorizontal: 13,
      paddingVertical: 9,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 15,
      backgroundColor: colors.surface,
    },
    saleRowPressed: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    saleIcon: {
      width: 38,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 12,
      backgroundColor: colors.primarySoft,
    },
    saleCopy: { flex: 1.1, minWidth: 0 },
    saleNumber: { color: colors.ink, fontSize: 11, fontWeight: '900' },
    saleMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
    saleMeta: { flex: 1, color: colors.inkMuted, fontSize: 8 },
    customerCopy: { flex: 1, minWidth: 0 },
    customerName: { color: colors.ink, fontSize: 10, fontWeight: '800' },
    cashierName: { color: colors.inkMuted, fontSize: 8, marginTop: 3 },
    saleTotalCopy: { minWidth: 120, alignItems: 'flex-end' },
    saleTotal: { color: colors.primary, fontSize: 13, fontWeight: '900' },
    statusPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 7,
      paddingVertical: 3,
      marginTop: 4,
      borderRadius: radius.pill,
      backgroundColor: colors.secondarySoft,
    },
    statusText: {
      color: colors.secondary,
      fontSize: 7,
      fontWeight: '900',
      textTransform: 'capitalize',
    },
    emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 },
    emptyIcon: {
      width: 62,
      height: 62,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 21,
      backgroundColor: colors.primarySoft,
    },
    emptyTitle: { color: colors.ink, fontSize: 14, fontWeight: '900', marginTop: 13 },
    emptyText: { color: colors.inkMuted, fontSize: 10, marginTop: 5 },
    closeBackdrop: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 18,
      backgroundColor: 'rgba(10, 14, 25, 0.68)',
    },
    closeCard: {
      width: '100%',
      maxWidth: 690,
      maxHeight: '94%',
      overflow: 'hidden',
      borderRadius: 22,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    closeHeader: {
      minHeight: 62,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 15,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    closeIcon: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.dangerSoft,
    },
    closeTitle: { color: colors.ink, fontSize: 16, fontWeight: '900' },
    closeBody: { padding: 14 },
    closeStats: { flexDirection: 'row', gap: 8 },
    closeStat: { flex: 1, padding: 10, borderRadius: 12, backgroundColor: colors.canvas },
    closeStatExpected: { backgroundColor: colors.primarySoft },
    closeStatLabel: { color: colors.inkMuted, fontSize: 8, fontWeight: '700' },
    closeStatValue: { color: colors.ink, fontSize: 12, fontWeight: '900', marginTop: 4 },
    expectedValue: { color: colors.primary, fontSize: 12, fontWeight: '900', marginTop: 4 },
    closeFields: { flexDirection: 'row', gap: 10, marginTop: 11 },
    closeFieldColumn: { flex: 1, minWidth: 0 },
    fieldLabel: { color: colors.ink, fontSize: 9, fontWeight: '900', marginBottom: 6 },
    amountField: {
      minHeight: 47,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 11,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.canvas,
    },
    currencyLabel: { color: colors.inkMuted, fontSize: 10, fontWeight: '800', marginRight: 6 },
    amountInput: {
      flex: 1,
      color: colors.ink,
      fontSize: 15,
      fontWeight: '900',
      paddingVertical: 0,
    },
    differenceRow: {
      minHeight: 30,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 10,
      marginTop: 6,
      borderRadius: 9,
    },
    differenceBallie: { backgroundColor: colors.secondarySoft },
    differenceOver: { backgroundColor: colors.warningSoft },
    differenceShort: { backgroundColor: colors.dangerSoft },
    differenceLabel: { color: colors.inkMuted, fontSize: 8, fontWeight: '800' },
    differenceValue: { color: colors.ink, fontSize: 9, fontWeight: '900' },
    closingNotes: {
      minHeight: 83,
      paddingHorizontal: 11,
      paddingVertical: 9,
      color: colors.ink,
      fontSize: 10,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.canvas,
    },
    onlineNotice: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
      padding: 9,
      marginTop: 10,
      borderRadius: 10,
      backgroundColor: colors.primarySoft,
    },
    onlineNoticeText: { flex: 1, color: colors.primary, fontSize: 8, lineHeight: 12 },
    closeFooter: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 8,
      padding: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    cancelButton: {
      minHeight: 42,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 15,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
    },
    cancelText: { color: colors.ink, fontSize: 10, fontWeight: '900' },
    closeButton: {
      minWidth: 145,
      minHeight: 42,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 7,
      paddingHorizontal: 16,
      borderRadius: 12,
      backgroundColor: colors.danger,
    },
    closeButtonText: { color: colors.white, fontSize: 10, fontWeight: '900' },
    disabled: { opacity: 0.5 },
    pressed: { opacity: 0.72, transform: [{ scale: 0.98 }] },
    lockScreen: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      padding: 24,
      backgroundColor: colors.canvas,
    },
    lockGlow: {
      position: 'absolute',
      width: 420,
      height: 420,
      borderRadius: 210,
      backgroundColor: colors.primarySoft,
      opacity: 0.75,
    },
    lockCard: {
      width: '100%',
      maxWidth: 430,
      alignItems: 'center',
      paddingHorizontal: 35,
      paddingVertical: 28,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 24,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    lockIcon: {
      width: 66,
      height: 66,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 22,
      backgroundColor: colors.primarySoft,
    },
    lockTitle: { color: colors.ink, fontSize: 21, fontWeight: '900', marginTop: 14 },
    lockRegister: { color: colors.primary, fontSize: 11, fontWeight: '900', marginTop: 4 },
    lockText: {
      maxWidth: 330,
      color: colors.inkMuted,
      fontSize: 10,
      lineHeight: 15,
      textAlign: 'center',
      marginTop: 8,
    },
    unlockButton: {
      minWidth: 180,
      minHeight: 46,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingHorizontal: 18,
      marginTop: 18,
      borderRadius: 14,
      backgroundColor: colors.primary,
    },
    unlockText: { color: colors.white, fontSize: 11, fontWeight: '900' },
    lockHint: { color: colors.inkMuted, fontSize: 8, marginTop: 9 },
  });
