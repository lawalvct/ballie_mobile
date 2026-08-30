import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';

import { getApiErrorMessage } from '@/api/client';
import {
  closePosSession,
  fetchAllPosProductStock,
  fetchCashRegisters,
  fetchRecentPosSales,
  fetchPosSession,
  openPosSession,
  type CashRegister,
  type PosSaleSummary,
  type PosSession,
} from '@/api/pos';
import { listProductMediaOutbox } from '@/database/product-media-outbox';
import {
  listRecords,
  retryFailedOutboxRecord,
  saveOfflineCreateOnlyRecord,
  type LocalRecord,
} from '@/database/repository';
import { sessionScopeKey } from '@/database/scope';
import { PosRegisterOpeningScreen } from '@/features/pos/PosRegisterOpeningScreen';
import {
  PosCloseSessionModal,
  PosLockedScreen,
  PosRecentSalesModal,
} from '@/features/pos/PosSessionTools';
import { PosSellingWorkspace, type PosCartLine } from '@/features/pos/PosSellingWorkspace';
import {
  preferredCashRegisterId,
  validateRegisterOpening,
} from '@/features/pos/pos-register-opening';
import {
  applyPosCartStock,
  mergePosStockSnapshot,
  posProductPrice,
} from '@/features/pos/pos-selling';
import { usePosFeedback } from '@/features/pos/use-pos-feedback';
import { recordName } from '@/features/records/record-config';
import { authenticateApp, canUseAppLock } from '@/security/app-lock';
import { useAuthStore } from '@/stores/auth-store';
import { useSyncStore } from '@/stores/sync-store';
import { lockAppOrientation } from '@/utils/screen-orientation';

export function PosScreen() {
  const auth = useAuthStore((state) => state.session);
  const bootstrap = useSyncStore((state) => state.bootstrap);
  const sync = useSyncStore((state) => state.sync);
  const scopeKey = auth ? sessionScopeKey(auth) : null;
  const currency = bootstrap?.tenant.currency?.symbol ?? bootstrap?.tenant.currency?.code ?? 'NGN ';
  const posFeedback = usePosFeedback();

  const [session, setSession] = useState<PosSession | null>();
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
  const [recentSalesVisible, setRecentSalesVisible] = useState(false);
  const [recentSales, setRecentSales] = useState<PosSaleSummary[]>([]);
  const [recentSalesLoading, setRecentSalesLoading] = useState(false);
  const [recentSalesError, setRecentSalesError] = useState<string | null>(null);
  const [closeSessionVisible, setCloseSessionVisible] = useState(false);
  const [closingBalance, setClosingBalance] = useState('');
  const [closingNotes, setClosingNotes] = useState('');
  const [closingSession, setClosingSession] = useState(false);
  const [posLocked, setPosLocked] = useState(false);
  const [unlocking, setUnlocking] = useState(false);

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

  const refreshPosStock = useCallback(async () => {
    if (!auth) return;
    const snapshot = await fetchAllPosProductStock(auth.tenant.slug);
    setProducts((current) => mergePosStockSnapshot(current, snapshot));
  }, [auth]);

  const loadRegisterState = useCallback(async () => {
    if (!auth) return;
    setRegistersLoading(true);
    setRegistersError(null);
    try {
      const active = await fetchPosSession(auth.tenant.slug);
      setSession(active);
      if (active) {
        await loadLocal();
        await refreshPosStock().catch(() => null);
        return;
      }
      const freshRegisters = await fetchCashRegisters(auth.tenant.slug);
      setRegisters(freshRegisters);
      setSelectedRegister((current) => preferredCashRegisterId(freshRegisters, current));
    } catch (error) {
      setRegistersError(getApiErrorMessage(error));
    } finally {
      setRegistersLoading(false);
    }
  }, [auth, loadLocal, refreshPosStock]);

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
      // Keep the orientation lock while moving to the landscape receipt.
      // The root navigator restores portrait only after leaving the POS route family.
      if (session === undefined) return;
      void lockAppOrientation(session ? 'landscape' : 'portrait');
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
          sum + Math.min(Math.max(line.discount, 0), posProductPrice(line.product) * line.quantity),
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

  const changeQuantity = (syncUuid: string, delta: number) => {
    posFeedback.quantityChanged(delta);
    setCart((current) =>
      current
        .map((item) =>
          item.product.syncUuid === syncUuid
            ? { ...item, quantity: Math.max(0, item.quantity + delta) }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
  };

  const addProduct = (product: LocalRecord) => {
    posFeedback.itemAdded();
    setCart((current) =>
      current.some((line) => line.product.syncUuid === product.syncUuid)
        ? current.map((line) =>
            line.product.syncUuid === product.syncUuid
              ? { ...line, quantity: line.quantity + 1 }
              : line,
          )
        : [...current, { product, quantity: 1, discount: 0 }],
    );
  };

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
        await refreshPosStock();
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
        discount_amount: Math.min(line.discount, posProductPrice(line.product) * line.quantity),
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
      setProducts((current) => applyPosCartStock(current, cart));
      setCart([]);
      setCustomerUuid('');
      setNote('');
      setPaymentAmounts({});
      router.push({ pathname: '/pos-receipt', params: { syncUuid } });
      void (async () => {
        await sync();
        await refreshPosStock().catch(() => null);
      })();
    } catch (error) {
      Alert.alert(
        'Could not save sale',
        error instanceof Error ? error.message : 'Please try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  const localSessionSales = useCallback(async (): Promise<PosSaleSummary[]> => {
    if (!scopeKey || !session) return [];
    const records = await listRecords(scopeKey, 'sales', '', 20);

    return records
      .filter((record) => record.data.cash_register_session_sync_uuid === session.sync_uuid)
      .map((record, index) => {
        const totals =
          record.data.totals && typeof record.data.totals === 'object'
            ? (record.data.totals as Record<string, unknown>)
            : {};
        const items = Array.isArray(record.data.items) ? record.data.items : [];
        const customer = customers.find((item) => item.syncUuid === record.data.customer_sync_uuid);
        const syncLabel =
          record.syncStatus === 'synced'
            ? String(record.data.status ?? 'Completed')
            : record.syncStatus === 'failed' || record.syncStatus === 'conflict'
              ? 'Needs sync'
              : 'Queued';

        return {
          id: Number(record.serverId) || -(index + 1),
          sync_uuid: record.syncUuid,
          sale_number: String(
            record.data.sale_number ?? record.data.client_sale_number ?? `POS-${index + 1}`,
          ),
          customer: customer
            ? {
                id: Number(customer.serverId) || 0,
                full_name: recordName('customers', customer.data),
              }
            : null,
          user: null,
          subtotal: Number(totals.subtotal ?? 0),
          tax_amount: Number(totals.tax ?? 0),
          discount_amount: Number(totals.discount ?? 0),
          total_amount: Number(totals.total ?? 0),
          paid_amount: Number(totals.paid ?? 0),
          change_amount: Number(totals.change ?? 0),
          status: syncLabel,
          sale_date: String(record.data.sale_date ?? record.updatedAt ?? ''),
          items_count: items.length,
          notes: typeof record.data.notes === 'string' ? record.data.notes : null,
        };
      });
  }, [customers, scopeKey, session]);

  const loadRecentSales = useCallback(async () => {
    if (!auth || !session) return;
    setRecentSalesLoading(true);
    setRecentSalesError(null);
    try {
      await sync();
      const sales = await fetchRecentPosSales(auth.tenant.slug, session.id);
      setRecentSales(sales);
    } catch (error) {
      const localSales = await localSessionSales().catch(() => []);
      setRecentSales(localSales);
      if (!localSales.length) setRecentSalesError(getApiErrorMessage(error));
    } finally {
      setRecentSalesLoading(false);
    }
  }, [auth, localSessionSales, session, sync]);

  const showRecentSales = () => {
    setRecentSalesVisible(true);
    void loadRecentSales();
  };

  const openRecentSale = async (sale: PosSaleSummary) => {
    let localSyncUuid = sale.sync_uuid ?? null;
    if (!localSyncUuid && scopeKey) {
      const localSales = await listRecords(scopeKey, 'sales', '', 1000).catch(() => []);
      const localSale = localSales.find(
        (record) =>
          Number(record.serverId) === sale.id ||
          record.data.sale_number === sale.sale_number ||
          record.data.client_sale_number === sale.sale_number,
      );
      localSyncUuid = localSale?.syncUuid ?? null;
    }

    setRecentSalesVisible(false);
    router.push({
      pathname: '/pos-receipt',
      params: localSyncUuid ? { syncUuid: localSyncUuid } : { saleId: String(sale.id) },
    });
  };

  const syncOpenSessionSales = useCallback(async () => {
    if (!scopeKey || !session) return [];
    const beforeSync = await listRecords(scopeKey, 'sales', '', 1000);
    const failedSessionSales = beforeSync.filter(
      (record) =>
        record.data.cash_register_session_sync_uuid === session.sync_uuid &&
        record.syncStatus === 'failed',
    );
    for (const record of failedSessionSales) {
      await retryFailedOutboxRecord(scopeKey, 'sales', record.syncUuid);
    }

    await sync();
    const afterSync = await listRecords(scopeKey, 'sales', '', 1000);
    return afterSync.filter(
      (record) =>
        record.data.cash_register_session_sync_uuid === session.sync_uuid &&
        record.syncStatus !== 'synced',
    );
  }, [scopeKey, session, sync]);

  const showCloseSession = async () => {
    if (cart.length) {
      Alert.alert(
        'Current cart is not empty',
        'Complete or clear the current cart before closing this register session.',
      );
      return;
    }
    if (!auth || !scopeKey || !session) return;

    setClosingSession(true);
    try {
      const unsyncedSessionSales = await syncOpenSessionSales();
      if (unsyncedSessionSales.length) {
        throw new Error(
          `${unsyncedSessionSales.length.toLocaleString()} sale${unsyncedSessionSales.length === 1 ? '' : 's'} still need to sync. Keep the session open and try again when connected.`,
        );
      }

      const currentSession = await fetchPosSession(auth.tenant.slug);
      if (!currentSession) throw new Error('This register session is no longer active.');
      const expected =
        Number(currentSession.opening_balance || 0) + Number(currentSession.total_cash_sales || 0);
      setSession(currentSession);
      setClosingBalance(String(expected));
      setClosingNotes('');
      setCloseSessionVisible(true);
    } catch (error) {
      Alert.alert('Could not prepare session close', getApiErrorMessage(error));
    } finally {
      setClosingSession(false);
    }
  };

  const confirmCloseSession = async () => {
    if (!auth || !scopeKey || !session) return;
    const countedBalance = Number(closingBalance);
    if (!Number.isFinite(countedBalance) || countedBalance < 0) {
      Alert.alert('Check closing balance', 'Enter a valid counted cash balance.');
      return;
    }

    setClosingSession(true);
    try {
      const unsyncedSessionSales = await syncOpenSessionSales();
      if (unsyncedSessionSales.length) {
        throw new Error(
          `${unsyncedSessionSales.length.toLocaleString()} sale${unsyncedSessionSales.length === 1 ? '' : 's'} still need to sync. Keep the session open and try again when connected.`,
        );
      }

      const summary = await closePosSession(auth.tenant.slug, countedBalance, closingNotes);
      setCloseSessionVisible(false);
      setClosingBalance('');
      setClosingNotes('');
      setCart([]);
      setCustomerUuid('');
      setNote('');
      setPaymentAmounts({});
      setSession(null);
      await loadRegisterState();
      Alert.alert(
        'Session closed',
        summary.difference === 0
          ? 'The counted drawer is Ballie with the expected cash.'
          : `Cash difference: ${currency}${Number(summary.difference).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}.`,
      );
    } catch (error) {
      Alert.alert('Could not close session', getApiErrorMessage(error));
    } finally {
      setClosingSession(false);
    }
  };

  const lockPos = async () => {
    try {
      if (!(await canUseAppLock())) {
        Alert.alert(
          'Device security unavailable',
          'Set up fingerprint or face unlock in this device’s settings before locking the POS.',
        );
        return;
      }
      setPosLocked(true);
    } catch {
      Alert.alert('Could not lock POS', 'Device security could not be checked.');
    }
  };

  const unlockPos = async () => {
    setUnlocking(true);
    try {
      if (await authenticateApp()) setPosLocked(false);
    } finally {
      setUnlocking(false);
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
    <>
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
        onChargeFeedback={posFeedback.chargePressed}
        onChangeQuantity={changeQuantity}
        onCheckout={() => void checkout()}
        onClearCart={() => setCart([])}
        onCloseSession={() => void showCloseSession()}
        onCustomerChange={setCustomerUuid}
        onLineDiscountChange={setLineDiscount}
        onNoteChange={setNote}
        onPaymentAmountChange={(syncUuid, value) =>
          setPaymentAmounts((current) => ({ ...current, [syncUuid]: value }))
        }
        onRemoveProduct={(syncUuid) =>
          setCart((current) => current.filter((line) => line.product.syncUuid !== syncUuid))
        }
        onSearchChange={setSearch}
        onShowRecentSales={showRecentSales}
        onToggleMethod={toggleMethod}
        onLock={() => void lockPos()}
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
      <PosRecentSalesModal
        currency={currency}
        error={recentSalesError}
        loading={recentSalesLoading}
        onClose={() => setRecentSalesVisible(false)}
        onRefresh={() => void loadRecentSales()}
        onSelectSale={(sale) => void openRecentSale(sale)}
        sales={recentSales}
        visible={recentSalesVisible}
      />
      <PosCloseSessionModal
        busy={closingSession}
        closingBalance={closingBalance}
        closingNotes={closingNotes}
        currency={currency}
        onBalanceChange={setClosingBalance}
        onClose={() => setCloseSessionVisible(false)}
        onConfirm={() => void confirmCloseSession()}
        onNotesChange={setClosingNotes}
        session={session}
        visible={closeSessionVisible}
      />
      <PosLockedScreen
        onUnlock={() => void unlockPos()}
        registerName={session.cash_register?.name ?? 'Main Register'}
        unlocking={unlocking}
        visible={posLocked}
      />
    </>
  );
}
