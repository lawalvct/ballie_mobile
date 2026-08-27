import { router } from 'expo-router';
import { Minus, Plus, Search, ShoppingBag, Trash2 } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { getApiErrorMessage } from '@/api/client';
import {
  fetchCashRegisters,
  fetchPosSession,
  openPosSession,
  type CashRegister,
  type PosSession,
} from '@/api/pos';
import { AppHeader } from '@/components/ui/AppHeader';
import { AmountField } from '@/components/ui/AmountField';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { listRecords, saveOfflineCreateOnlyRecord, type LocalRecord } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import { entityName } from '@/features/entities/entity-config';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';
import { formatAmountInput, normalizeAmountInput } from '@/utils/amount-input';

type CartLine = { product: LocalRecord; quantity: number; discount: number };

export function PosScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const auth = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const scopeKey = auth ? sessionScopeKey(auth) : null;
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? 'NGN ';
  const [session, setSession] = useState<PosSession | null>(null);
  const [registers, setRegisters] = useState<CashRegister[]>([]);
  const [selectedRegister, setSelectedRegister] = useState<number | null>(null);
  const [openingBalance, setOpeningBalance] = useState('0');
  const [products, setProducts] = useState<LocalRecord[]>([]);
  const [customers, setCustomers] = useState<LocalRecord[]>([]);
  const [methods, setMethods] = useState<LocalRecord[]>([]);
  const [customerUuid, setCustomerUuid] = useState('');
  const [selectedMethods, setSelectedMethods] = useState<string[]>([]);
  const [paymentAmounts, setPaymentAmounts] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const loadLocal = async () => {
    if (!scopeKey) return;
    const [p, c, m] = await Promise.all([
      listRecords(scopeKey, 'products', '', 1000),
      listRecords(scopeKey, 'customers', '', 300),
      listRecords(scopeKey, 'payment_methods', '', 50),
    ]);
    setProducts(
      p.filter((item) => item.data.is_saleable !== false && item.data.is_active !== false),
    );
    setCustomers(c);
    setMethods(m);
    setSelectedMethods((current) => (current.length || !m[0] ? current : [m[0].syncUuid]));
  };
  useEffect(() => {
    if (!scopeKey) return;
    void Promise.all([
      listRecords(scopeKey, 'products', '', 1000),
      listRecords(scopeKey, 'customers', '', 300),
      listRecords(scopeKey, 'payment_methods', '', 50),
    ]).then(([p, c, m]) => {
      setProducts(
        p.filter((item) => item.data.is_saleable !== false && item.data.is_active !== false),
      );
      setCustomers(c);
      setMethods(m);
      setSelectedMethods((current) => (current.length || !m[0] ? current : [m[0].syncUuid]));
    });
    if (!auth) return;
    void fetchPosSession(auth.tenant.slug)
      .then(async (active) => {
        setSession(active);
        if (!active) setRegisters(await fetchCashRegisters(auth.tenant.slug));
      })
      .catch(() => undefined);
  }, [auth, scopeKey]);
  const visibleProducts = products.filter((product) =>
    `${entityName('products', product.data)} ${product.data.sku ?? ''} ${product.data.barcode ?? ''}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  const price = (product: LocalRecord) =>
    Number(product.data.sales_rate ?? product.data.selling_price ?? product.data.mrp ?? 0);
  const subtotal = useMemo(
    () => cart.reduce((sum, line) => sum + price(line.product) * line.quantity, 0),
    [cart],
  );
  const discountTotal = useMemo(
    () =>
      cart.reduce(
        (sum, line) =>
          sum + Math.min(Math.max(line.discount, 0), price(line.product) * line.quantity),
        0,
      ),
    [cart],
  );
  const taxTotal = useMemo(
    () =>
      cart.reduce((sum, line) => {
        const afterDiscount = Math.max(0, price(line.product) * line.quantity - line.discount);
        return sum + (afterDiscount * Number(line.product.data.tax_rate ?? 0)) / 100;
      }, 0),
    [cart],
  );
  const total = subtotal - discountTotal + taxTotal;
  const changeQuantity = (syncUuid: string, delta: number) =>
    setCart((current) =>
      current
        .map((line) =>
          line.product.syncUuid === syncUuid
            ? { ...line, quantity: Math.max(0, line.quantity + delta) }
            : line,
        )
        .filter((line) => line.quantity > 0),
    );
  const add = (product: LocalRecord) =>
    setCart((current) =>
      current.some((line) => line.product.syncUuid === product.syncUuid)
        ? current.map((line) =>
            line.product.syncUuid === product.syncUuid
              ? { ...line, quantity: line.quantity + 1 }
              : line,
          )
        : [...current, { product, quantity: 1, discount: 0 }],
    );
  const setLineDiscount = (syncUuid: string, value: string) =>
    setCart((current) =>
      current.map((line) =>
        line.product.syncUuid === syncUuid
          ? { ...line, discount: Math.max(0, Number(value || 0)) }
          : line,
      ),
    );
  const toggleMethod = (syncUuid: string) =>
    setSelectedMethods((current) =>
      current.includes(syncUuid)
        ? current.filter((item) => item !== syncUuid)
        : [...current, syncUuid],
    );
  const open = async () => {
    if (!auth || !selectedRegister) return;
    setLoading(true);
    try {
      const active = await openPosSession(
        auth.tenant.slug,
        selectedRegister,
        Number(openingBalance || 0),
      );
      setSession(active);
      await sync();
      await loadLocal();
    } catch (error) {
      Alert.alert('Could not open register', getApiErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };
  const checkout = async () => {
    if (!scopeKey || !session?.sync_uuid) {
      Alert.alert('Register required', 'Open a register online before making sales.');
      return;
    }
    if (!cart.length || !selectedMethods.length) {
      Alert.alert('Complete the sale', 'Add an item and choose at least one payment method.');
      return;
    }
    const payments = selectedMethods.map((syncUuid) => {
      const method = methods.find((item) => item.syncUuid === syncUuid);
      const amount =
        selectedMethods.length === 1 && !paymentAmounts[syncUuid]
          ? total
          : Number(paymentAmounts[syncUuid] || 0);
      return {
        payment_method_sync_uuid: syncUuid,
        amount,
        reference: null,
        method_name: String(method?.data.name ?? method?.data.code ?? 'Payment'),
      };
    });
    const paid = payments.reduce((sum, payment) => sum + payment.amount, 0);
    if (
      payments.some((payment) => !Number.isFinite(payment.amount) || payment.amount <= 0) ||
      paid + 0.005 < total
    ) {
      Alert.alert(
        'Check payment',
        `Payment must cover ${currency}${total.toLocaleString(undefined, { minimumFractionDigits: 2 })}.`,
      );
      return;
    }
    const payload = {
      sale_date: new Date().toISOString(),
      customer_sync_uuid: customerUuid || null,
      cash_register_session_sync_uuid: session.sync_uuid,
      client_sale_number: `POS-${Date.now().toString(36).toUpperCase()}`,
      notes: note.trim() || null,
      items: cart.map((line) => ({
        product_sync_uuid: line.product.syncUuid,
        quantity: line.quantity,
        unit_price: price(line.product),
        discount_amount: Math.min(line.discount, price(line.product) * line.quantity),
        product_name: entityName('products', line.product.data),
        sku: line.product.data.sku ?? null,
        tax_rate: Number(line.product.data.tax_rate ?? 0),
      })),
      payments,
      totals: {
        subtotal,
        discount: discountTotal,
        tax: taxTotal,
        total,
        paid,
        change: Math.max(0, paid - total),
      },
    };
    setLoading(true);
    try {
      const syncUuid = await saveOfflineCreateOnlyRecord({
        scopeKey,
        table: 'sales',
        data: payload,
      });
      setCart([]);
      setCustomerUuid('');
      setNote('');
      setPaymentAmounts({});
      router.push({ pathname: '/pos-receipt', params: { syncUuid } });
      void sync();
    } catch (error) {
      Alert.alert(
        'Could not save sale',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  if (!session)
    return (
      <Screen>
        <AppHeader back title="Point of sale" subtitle="Open a register to begin" />
        <View style={styles.notice}>
          <Text style={styles.noticeText}>
            Opening a register requires internet. Once open, supported sales can be captured during
            connectivity interruptions.
          </Text>
        </View>
        <Text style={styles.section}>Cash register</Text>
        {registers.map((register) => (
          <Pressable
            key={register.id}
            disabled={Boolean(register.active_session)}
            onPress={() => setSelectedRegister(register.id)}
            style={[styles.register, selectedRegister === register.id && styles.selected]}
          >
            <View>
              <Text style={styles.itemTitle}>{register.name}</Text>
              <Text style={styles.itemMeta}>
                {register.location ||
                  (register.active_session
                    ? `In use by ${register.active_session.user.name}`
                    : 'Available')}
              </Text>
            </View>
            {selectedRegister === register.id ? <View style={styles.dot} /> : null}
          </Pressable>
        ))}
        <AmountField
          label="Opening cash balance"
          value={openingBalance}
          onChangeText={setOpeningBalance}
        />
        <Button
          label="Open register"
          loading={loading}
          disabled={!selectedRegister}
          onPress={() => void open()}
        />
      </Screen>
    );

  return (
    <Screen>
      <AppHeader
        back
        title="Point of sale"
        subtitle={`${session.cash_register?.name ?? 'Register'} · opened ${new Date(session.opened_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}
      />
      <View style={styles.search}>
        <Search size={18} color={colors.inkMuted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search products, SKU or barcode"
          placeholderTextColor="#9AA1B3"
          style={styles.searchInput}
        />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.productStrip}
      >
        {visibleProducts.slice(0, 100).map((product) => (
          <Pressable key={product.syncUuid} onPress={() => add(product)} style={styles.product}>
            <ShoppingBag size={20} color={colors.primary} />
            <Text numberOfLines={2} style={styles.productName}>
              {entityName('products', product.data)}
            </Text>
            <Text style={styles.productPrice}>
              {currency}
              {price(product).toLocaleString()}
            </Text>
            <Text style={styles.stockText}>
              {product.data.maintain_stock === false
                ? 'Stock not tracked'
                : `${Number(product.data.current_stock ?? product.data.stock_quantity ?? 0).toLocaleString()} available`}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <Text style={styles.section}>
        Cart · {cart.reduce((sum, line) => sum + line.quantity, 0)} items
      </Text>
      {cart.length ? (
        cart.map((line) => (
          <View key={line.product.syncUuid} style={styles.cartLineWrap}>
            <View style={styles.cartLine}>
              <View style={styles.cartCopy}>
                <Text numberOfLines={1} style={styles.itemTitle}>
                  {entityName('products', line.product.data)}
                </Text>
                <Text style={styles.itemMeta}>
                  {currency}
                  {(price(line.product) * line.quantity).toLocaleString()}
                </Text>
              </View>
              <Pressable
                onPress={() => changeQuantity(line.product.syncUuid, -1)}
                style={styles.qty}
              >
                <Minus size={16} color={colors.ink} />
              </Pressable>
              <Text style={styles.qtyText}>{line.quantity}</Text>
              <Pressable
                onPress={() => changeQuantity(line.product.syncUuid, 1)}
                style={styles.qty}
              >
                <Plus size={16} color={colors.ink} />
              </Pressable>
              <Pressable
                onPress={() =>
                  setCart((current) =>
                    current.filter((item) => item.product.syncUuid !== line.product.syncUuid),
                  )
                }
                hitSlop={8}
              >
                <Trash2 size={18} color={colors.danger} />
              </Pressable>
            </View>
            <View style={styles.discountRow}>
              <Text style={styles.discountLabel}>Line discount</Text>
              <TextInput
                value={formatAmountInput(line.discount ? String(line.discount) : '')}
                onChangeText={(value) => setLineDiscount(line.product.syncUuid, normalizeAmountInput(value))}
                keyboardType="decimal-pad"
                placeholder="0.00"
                placeholderTextColor="#9AA1B3"
                style={styles.amountInput}
              />
            </View>
          </View>
        ))
      ) : (
        <Text style={styles.empty}>Tap a product to add it to this sale.</Text>
      )}
      <Text style={styles.section}>Customer (optional)</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
      >
        <Pressable
          onPress={() => setCustomerUuid('')}
          style={[styles.chip, !customerUuid && styles.chipSelected]}
        >
          <Text style={styles.chipText}>Walk-in</Text>
        </Pressable>
        {customers.map((customer) => (
          <Pressable
            key={customer.syncUuid}
            onPress={() => setCustomerUuid(customer.syncUuid)}
            style={[styles.chip, customerUuid === customer.syncUuid && styles.chipSelected]}
          >
            <Text numberOfLines={1} style={styles.chipText}>
              {entityName('customers', customer.data)}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <Text style={styles.section}>Payment</Text>
      <Text style={styles.helper}>Select more than one method to split payment.</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
      >
        {methods.map((method) => (
          <Pressable
            key={method.syncUuid}
            onPress={() => toggleMethod(method.syncUuid)}
            style={[styles.chip, selectedMethods.includes(method.syncUuid) && styles.chipSelected]}
          >
            <Text style={styles.chipText}>
              {String(method.data.name ?? method.data.code ?? 'Payment')}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      {selectedMethods.map((syncUuid) => {
        const method = methods.find((item) => item.syncUuid === syncUuid);
        return (
          <View key={syncUuid} style={styles.paymentRow}>
            <Text numberOfLines={1} style={styles.paymentName}>
              {String(method?.data.name ?? method?.data.code ?? 'Payment')}
            </Text>
            <TextInput
              value={formatAmountInput(paymentAmounts[syncUuid] ?? '')}
              onChangeText={(value) =>
                setPaymentAmounts((current) => ({ ...current, [syncUuid]: normalizeAmountInput(value) }))
              }
              keyboardType="decimal-pad"
              placeholder={selectedMethods.length === 1 ? formatAmountInput(total.toFixed(2)) : 'Amount'}
              placeholderTextColor="#9AA1B3"
              style={styles.amountInput}
            />
          </View>
        );
      })}
      <Text style={styles.section}>Sale note (optional)</Text>
      <TextInput
        value={note}
        onChangeText={setNote}
        multiline
        maxLength={1000}
        placeholder="Add a short note"
        placeholderTextColor="#9AA1B3"
        style={styles.noteInput}
      />
      <View style={styles.total}>
        <View style={styles.totalRows}>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Subtotal</Text>
            <Text style={styles.summaryValue}>
              {currency}
              {subtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </Text>
          </View>
          {discountTotal > 0 ? (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Discount</Text>
              <Text style={styles.summaryValue}>
                -{currency}
                {discountTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </Text>
            </View>
          ) : null}
          {taxTotal > 0 ? (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Tax</Text>
              <Text style={styles.summaryValue}>
                {currency}
                {taxTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </Text>
            </View>
          ) : null}
          <View style={styles.summaryRow}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalValue}>
              {currency}
              {total.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </Text>
          </View>
        </View>
      </View>
      <Button
        label="Complete sale"
        loading={loading}
        disabled={!cart.length || !selectedMethods.length}
        onPress={() => void checkout()}
      />
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  notice: {
    padding: 13,
    marginVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.warningSoft,
  },
  noticeText: { color: colors.warningInk, fontSize: 12, lineHeight: 18 },
  section: { color: colors.ink, fontSize: 15, fontWeight: '800', marginTop: 20, marginBottom: 9 },
  register: {
    minHeight: 68,
    padding: 14,
    marginBottom: 9,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  dot: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.primary },
  itemTitle: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  itemMeta: { color: colors.inkMuted, fontSize: 11, marginTop: 3 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minHeight: 50,
    marginVertical: 10,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  searchInput: { flex: 1, color: colors.ink },
  productStrip: { gap: 10, paddingBottom: 5 },
  product: {
    width: 135,
    minHeight: 120,
    padding: 13,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    ...shadow.card,
  },
  productName: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: '800',
    lineHeight: 16,
    marginTop: 10,
  },
  productPrice: { color: colors.primary, fontSize: 12, fontWeight: '800', marginTop: 5 },
  stockText: { color: colors.inkMuted, fontSize: 10, marginTop: 5 },
  cartLineWrap: {
    marginBottom: 8,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  cartLine: {
    minHeight: 66,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  discountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 12,
    paddingBottom: 12,
  },
  discountLabel: { color: colors.inkMuted, fontSize: 11, fontWeight: '700' },
  cartCopy: { flex: 1 },
  qty: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.canvas,
  },
  qtyText: { minWidth: 20, textAlign: 'center', color: colors.ink, fontWeight: '800' },
  empty: {
    color: colors.inkMuted,
    fontSize: 12,
    padding: 16,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  chips: { gap: 8, paddingBottom: 4 },
  chip: {
    maxWidth: 160,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  chipText: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  helper: { color: colors.inkMuted, fontSize: 11, marginTop: -4, marginBottom: 10 },
  paymentRow: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 8,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  paymentName: { flex: 1, color: colors.ink, fontSize: 12, fontWeight: '800' },
  amountInput: {
    minWidth: 110,
    minHeight: 40,
    paddingHorizontal: 11,
    textAlign: 'right',
    color: colors.ink,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.canvas,
  },
  noteInput: {
    minHeight: 84,
    padding: 12,
    textAlignVertical: 'top',
    color: colors.ink,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  total: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 18,
    marginVertical: 18,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
  },
  totalRows: { flex: 1, gap: 8 },
  summaryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  summaryLabel: { color: colors.primaryDark, fontSize: 12 },
  summaryValue: { color: colors.primaryDark, fontSize: 12, fontWeight: '700' },
  totalLabel: { color: colors.primaryDark, fontWeight: '800' },
  totalValue: { color: colors.primaryDark, fontSize: 22, fontWeight: '900' },
});
