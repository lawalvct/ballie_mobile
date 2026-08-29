import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';

import { getApiErrorMessage } from '@/api/client';
import {
  fetchCashRegisters,
  fetchPosSession,
  openPosSession,
  type CashRegister,
  type PosSession,
} from '@/api/pos';
import { listProductMediaOutbox } from '@/database/product-media-outbox';
import { listRecords, saveOfflineCreateOnlyRecord, type LocalRecord } from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import { PosRegisterOpeningScreen } from '@/features/pos/PosRegisterOpeningScreen';
import {
  PosSellingWorkspace,
  type PosCartLine,
} from '@/features/pos/PosSellingWorkspace';
import {
  preferredCashRegisterId,
  validateRegisterOpening,
} from '@/features/pos/pos-register-opening';
import { posProductPrice } from '@/features/pos/pos-selling';
import { recordName } from '@/features/records/record-config';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { lockAppOrientation } from '@/utils/screen-orientation';

export function PosScreen() {
  const auth = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const scopeKey = auth ? sessionScopeKey(auth) : null;
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? 'NGN ';

  const [session, setSession] = useState<PosSession | null>(null);
  const [registers, setRegisters] = useState<CashRegister[]>([]);
  const [selectedRegister, setSelectedRegister] = useState<number | null>(null);
  const [openingBalance, setOpeningBalance] = useState('0');
  const [openingNotes, setOpeningNotes] = useState('');
  const [registersLoading, setRegistersLoading] = useState(true);
  const [registersError, setRegistersError] = useState<string | null>(null);
  const [products, setProducts] = useState<LocalRecord[]>([]);
  const [categories, setCategories] = useState<LocalRecord[]>([]);
  const [queuedImageUris, setQueuedImageUris] = useState<Record<string, string>>({});
  const [customers, setCustomers] = useState<LocalRecord[]>([]);
  const [methods, setMethods] = useState<LocalRecord[]>([]);
  const [customerUuid, setCustomerUuid] = useState('');
  const [selectedMethods, setSelectedMethods] = useState<string[]>([]);
  const [paymentAmounts, setPaymentAmounts] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [cart, setCart] = useState<PosCartLine[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);

  const loadLocal = useCallback(async () => {
    if (!scopeKey) return;
    const [productRecords, customerRecords, methodRecords, categoryRecords, queuedMedia] =
      await Promise.all([
        listRecords(scopeKey, 'products', '', 1000),
        listRecords(scopeKey, 'customers', '', 300),
        listRecords(scopeKey, 'payment_methods', '', 50),
        listRecords(scopeKey, 'product_categories', '', 300),
        listProductMediaOutbox(scopeKey).catch(() => []),
      ]);

    setProducts(
      productRecords.filter(
        (item) => item.data.is_saleable !== false && item.data.is_active !== false,
      ),
    );
    setCustomers(customerRecords);
    setMethods(methodRecords);
    setCategories(categoryRecords);
    setQueuedImageUris(
      Object.fromEntries(
        queuedMedia
          .filter((item) => item.role === 'primary')
          .map((item) => [item.productSyncUuid, item.localUri]),
      ),
    );
    setSelectedMethods((current) =>
      current.length || !methodRecords[0] ? current : [methodRecords[0].syncUuid],
    );
  }, [scopeKey]);

  const loadRegisterState = useCallback(async () => {
    if (!auth) return;
    setRegistersLoading(true);
    setRegistersError(null);
    try {
      const active = await fetchPosSession(auth.tenant.slug);
      setSession(active);
      if (active) return;
      const freshRegisters = await fetchCashRegisters(auth.tenant.slug);
      setRegisters(freshRegisters);
      setSelectedRegister((current) => preferredCashRegisterId(freshRegisters, current));
    } catch (error) {
      setRegistersError(getApiErrorMessage(error));
    } finally {
      setRegistersLoading(false);
    }
  }, [auth]);

  useEffect(() => {
    if (!scopeKey) return;
    const localLoadTimer = setTimeout(() => void loadLocal(), 0);
    const registerLoadTimer = setTimeout(() => void loadRegisterState(), 0);
    return () => {
      clearTimeout(localLoadTimer);
      clearTimeout(registerLoadTimer);
    };
  }, [loadLocal, loadRegisterState, scopeKey]);

  useFocusEffect(
    useCallback(() => {
      void lockAppOrientation(session ? 'landscape' : 'portrait');
      return () => {
        void lockAppOrientation('portrait');
      };
    }, [session]),
  );

  const subtotal = useMemo(
    () => cart.reduce((sum, line) => sum + posProductPrice(line.product) * line.quantity, 0),
    [cart],
  );
  const discountTotal = useMemo(
    () =>
      cart.reduce(
        (sum, line) =>
          sum +
          Math.min(
            Math.max(line.discount, 0),
            posProductPrice(line.product) * line.quantity,
          ),
        0,
      ),
    [cart],
  );
  const taxTotal = useMemo(
    () =>
      cart.reduce((sum, line) => {
        const afterDiscount = Math.max(
          0,
          posProductPrice(line.product) * line.quantity - line.discount,
        );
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

  const addProduct = (product: LocalRecord) =>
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

  const openRegister = async () => {
    if (!auth) return;
    const validationMessage = validateRegisterOpening(registers, selectedRegister, openingBalance);
    if (validationMessage) {
      Alert.alert('Check the register', validationMessage);
      return;
    }
    setLoading(true);
    try {
      const active = await openPosSession(
        auth.tenant.slug,
        selectedRegister!,
        Number(openingBalance || 0),
        openingNotes,
      );
      setSession(active);
      setOpeningNotes('');
      try {
        await sync();
        await loadLocal();
      } catch {
        // The register is open; cached POS records remain usable if refresh fails.
      }
    } catch (error) {
      Alert.alert('Could not open register', getApiErrorMessage(error));
      void loadRegisterState();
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
        unit_price: posProductPrice(line.product),
        discount_amount: Math.min(
          line.discount,
          posProductPrice(line.product) * line.quantity,
        ),
        product_name: recordName('products', line.product.data),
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

  if (!session) {
    return (
      <PosRegisterOpeningScreen
        currency={currency}
        error={registersError}
        loadingRegisters={registersLoading}
        onOpen={() => void openRegister()}
        onOpeningBalanceChange={setOpeningBalance}
        onOpeningNotesChange={setOpeningNotes}
        onRefresh={() => void loadRegisterState()}
        onSelectRegister={setSelectedRegister}
        opening={loading}
        openingBalance={openingBalance}
        openingNotes={openingNotes}
        registers={registers}
        selectedRegisterId={selectedRegister}
      />
    );
  }

  return (
    <PosSellingWorkspace
      cart={cart}
      categories={categories}
      currency={currency}
      customerUuid={customerUuid}
      customers={customers}
      discountTotal={discountTotal}
      loading={loading}
      methods={methods}
      note={note}
      onAddProduct={addProduct}
      onChangeQuantity={changeQuantity}
      onCheckout={() => void checkout()}
      onClearCart={() => setCart([])}
      onCustomerChange={setCustomerUuid}
      onLineDiscountChange={setLineDiscount}
      onNoteChange={setNote}
      onPaymentAmountChange={(syncUuid, value) =>
        setPaymentAmounts((current) => ({ ...current, [syncUuid]: value }))
      }
      onRemoveProduct={(syncUuid) =>
        setCart((current) =>
          current.filter((line) => line.product.syncUuid !== syncUuid),
        )
      }
      onSearchChange={setSearch}
      onToggleMethod={toggleMethod}
      paymentAmounts={paymentAmounts}
      products={products}
      queuedImageUris={queuedImageUris}
      search={search}
      selectedMethods={selectedMethods}
      session={session}
      subtotal={subtotal}
      taxTotal={taxTotal}
      total={total}
    />
  );
}
