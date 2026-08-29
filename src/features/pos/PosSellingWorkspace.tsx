import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  ArrowLeft,
  Barcode,
  Check,
  ChevronRight,
  CircleDollarSign,
  Clock3,
  CreditCard,
  History,
  LockKeyhole,
  LogOut,
  Minus,
  Package,
  Plus,
  Search,
  Settings2,
  ShoppingCart,
  Store,
  Tag,
  Trash2,
  UserRound,
  X,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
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
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { PosSession } from '@/api/pos';
import { env } from '@/config/env';
import type { LocalRecord } from '@/database/repository';
import { PosBarcodeScannerModal } from '@/features/pos/PosBarcodeScannerModal';
import { hapticPosChargePressed } from '@/features/pos/pos-haptics';
import {
  filterPosProducts,
  posCartQuantity,
  posCategoryRecordId,
  posProductImageUris,
  posProductPrice,
  posProductStock,
  type PosProductFilter,
  type PosStockTone,
} from '@/features/pos/pos-selling';
import { recordName } from '@/features/records/record-config';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';
import { formatAmountInput, normalizeAmountInput } from '@/utils/amount-input';

export type PosCartLine = {
  product: LocalRecord;
  quantity: number;
  discount: number;
};

type Props = {
  session: PosSession;
  currency: string;
  products: LocalRecord[];
  categories: LocalRecord[];
  customers: LocalRecord[];
  methods: LocalRecord[];
  queuedImageUris: Record<string, string>;
  cart: PosCartLine[];
  search: string;
  customerUuid: string;
  selectedMethods: string[];
  paymentAmounts: Record<string, string>;
  note: string;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  total: number;
  loading: boolean;
  onSearchChange: (value: string) => void;
  onAddProduct: (product: LocalRecord) => void;
  onChangeQuantity: (syncUuid: string, delta: number) => void;
  onRemoveProduct: (syncUuid: string) => void;
  onClearCart: () => void;
  onLineDiscountChange: (syncUuid: string, value: string) => void;
  onCustomerChange: (syncUuid: string) => void;
  onToggleMethod: (syncUuid: string) => void;
  onPaymentAmountChange: (syncUuid: string, value: string) => void;
  onNoteChange: (value: string) => void;
  onCheckout: () => void;
  onCloseSession: () => void;
  onLock: () => void;
  onShowRecentSales: () => void;
};

type ProductCardProps = {
  product: LocalRecord;
  currency: string;
  imageUri?: string;
  quantityInCart: number;
  cardWidth: number;
  compact: boolean;
  onPress: () => void;
};

function money(currency: string, value: number): string {
  const hasFraction = Math.abs(value % 1) > 0.0001;
  return `${currency}${value.toLocaleString(undefined, {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

function paymentMethodName(method: LocalRecord | undefined): string {
  return String(method?.data.name ?? method?.data.code ?? 'Payment');
}

function stockColor(colors: ThemeColors, tone: PosStockTone): string {
  if (tone === 'healthy') return colors.secondary;
  if (tone === 'low') return colors.warning;
  if (tone === 'empty') return colors.danger;
  return colors.inkMuted;
}

function ProductCard({
  product,
  currency,
  imageUri,
  quantityInCart,
  cardWidth,
  compact,
  onPress,
}: ProductCardProps) {
  const { colors, styles } = useThemedStyles(createStyles);
  const stock = posProductStock(product);
  const imageUris = posProductImageUris(product, imageUri, env.apiUrl);
  const [failedUris, setFailedUris] = useState<string[]>([]);
  const uri = imageUris.find((candidate) => !failedUris.includes(candidate)) ?? null;
  const name = recordName('products', product.data);

  return (
    <Pressable
      accessibilityHint="Adds one to the cart"
      accessibilityLabel={`${name}, ${money(currency, posProductPrice(product))}`}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.productCard,
        { width: cardWidth },
        compact && styles.productCardCompact,
        pressed && styles.productCardPressed,
      ]}
    >
      <View style={[styles.productMedia, compact && styles.productMediaCompact]}>
        {uri ? (
          <Image
            accessibilityLabel={`${name} image`}
            cachePolicy="memory-disk"
            contentFit="cover"
            onError={(event) => {
              if (__DEV__) {
                console.warn('[POS product image] request failed', { uri, error: event.error });
              }
              setFailedUris((current) => (current.includes(uri) ? current : [...current, uri]));
            }}
            recyclingKey={uri}
            source={uri}
            style={styles.productImage}
            transition={140}
          />
        ) : (
          <View style={styles.productPlaceholder}>
            <Package size={27} color={colors.primary} />
          </View>
        )}
        {quantityInCart > 0 ? (
          <View style={styles.inCartBadge}>
            <ShoppingCart size={11} color={colors.white} />
            <Text style={styles.inCartText}>{quantityInCart}</Text>
          </View>
        ) : null}
      </View>
      <Text numberOfLines={1} style={styles.productName}>
        {name}
      </Text>
      <Text style={styles.productPrice}>{money(currency, posProductPrice(product))}</Text>
      <View style={styles.stockRow}>
        <View style={[styles.stockDot, { backgroundColor: stockColor(colors, stock.tone) }]} />
        <Text numberOfLines={1} style={styles.stockText}>
          {stock.label}
        </Text>
        <View style={styles.addProduct}>
          <Plus size={18} strokeWidth={2.7} color={colors.white} />
        </View>
      </View>
    </Pressable>
  );
}

type CartRowProps = {
  line: PosCartLine;
  currency: string;
  imageUri?: string;
  compact: boolean;
  expanded: boolean;
  onToggleDiscount: () => void;
  onChangeQuantity: (delta: number) => void;
  onRemove: () => void;
  onDiscountChange: (value: string) => void;
};

function CartRow({
  line,
  currency,
  imageUri,
  compact,
  expanded,
  onToggleDiscount,
  onChangeQuantity,
  onRemove,
  onDiscountChange,
}: CartRowProps) {
  const { colors, styles } = useThemedStyles(createStyles);
  const imageUris = posProductImageUris(line.product, imageUri, env.apiUrl);
  const [failedUris, setFailedUris] = useState<string[]>([]);
  const uri = imageUris.find((candidate) => !failedUris.includes(candidate)) ?? null;
  const lineAmount = posProductPrice(line.product) * line.quantity;

  return (
    <View style={[styles.cartRow, compact && styles.cartRowCompact]}>
      <View style={styles.cartRowTop}>
        <View style={[styles.cartThumb, compact && styles.cartThumbCompact]}>
          {uri ? (
            <Image
              accessibilityLabel={`${recordName('products', line.product.data)} image`}
              cachePolicy="memory-disk"
              contentFit="cover"
              onError={() =>
                setFailedUris((current) => (current.includes(uri) ? current : [...current, uri]))
              }
              recyclingKey={uri}
              source={uri}
              style={styles.cartThumbImage}
              transition={120}
            />
          ) : (
            <Package size={19} color={colors.primary} />
          )}
        </View>
        <View style={styles.cartLineCopy}>
          <Text numberOfLines={1} style={styles.cartLineName}>
            {recordName('products', line.product.data)}
          </Text>
          <Text style={styles.cartUnitPrice}>
            {money(currency, posProductPrice(line.product))} each
          </Text>
        </View>
        <Text style={styles.cartLineTotal}>{money(currency, lineAmount)}</Text>
        <Pressable accessibilityLabel="Remove product" hitSlop={8} onPress={onRemove}>
          <Trash2 size={17} color={colors.danger} />
        </Pressable>
      </View>
      <View style={[styles.cartActions, compact && styles.cartActionsCompact]}>
        <View style={[styles.quantityControl, compact && styles.quantityControlCompact]}>
          <Pressable
            accessibilityLabel="Decrease quantity"
            onPress={() => onChangeQuantity(-1)}
            style={[styles.quantityButton, compact && styles.quantityButtonCompact]}
          >
            <Minus size={15} color={colors.ink} />
          </Pressable>
          <Text style={styles.quantityText}>{line.quantity}</Text>
          <Pressable
            accessibilityLabel="Increase quantity"
            onPress={() => onChangeQuantity(1)}
            style={[styles.quantityButton, compact && styles.quantityButtonCompact]}
          >
            <Plus size={15} color={colors.primary} />
          </Pressable>
        </View>
        <Pressable
          onPress={onToggleDiscount}
          style={[styles.discountPill, compact && styles.discountPillCompact]}
        >
          <Tag size={13} color={line.discount > 0 ? colors.primary : colors.inkMuted} />
          <Text style={[styles.discountPillText, line.discount > 0 && styles.discountPillActive]}>
            {line.discount > 0 ? `-${money(currency, line.discount)}` : 'Discount'}
          </Text>
        </Pressable>
      </View>
      {expanded ? (
        <View style={styles.discountEditor}>
          <Text style={styles.discountEditorLabel}>Line discount</Text>
          <TextInput
            accessibilityLabel="Line discount amount"
            keyboardType="decimal-pad"
            onChangeText={(value) => onDiscountChange(normalizeAmountInput(value))}
            placeholder="0.00"
            placeholderTextColor={colors.inkMuted}
            selectTextOnFocus
            style={styles.discountInput}
            value={formatAmountInput(line.discount ? String(line.discount) : '')}
          />
        </View>
      ) : null}
    </View>
  );
}

type DetailsModalProps = Pick<
  Props,
  | 'currency'
  | 'customers'
  | 'methods'
  | 'customerUuid'
  | 'selectedMethods'
  | 'paymentAmounts'
  | 'note'
  | 'total'
  | 'onCustomerChange'
  | 'onToggleMethod'
  | 'onPaymentAmountChange'
  | 'onNoteChange'
> & {
  visible: boolean;
  onClose: () => void;
};

function SaleDetailsModal({
  visible,
  currency,
  customers,
  methods,
  customerUuid,
  selectedMethods,
  paymentAmounts,
  note,
  total,
  onCustomerChange,
  onToggleMethod,
  onPaymentAmountChange,
  onNoteChange,
  onClose,
}: DetailsModalProps) {
  const { colors, styles } = useThemedStyles(createStyles);
  const [customerSearch, setCustomerSearch] = useState('');
  const filteredCustomers = useMemo(() => {
    const query = customerSearch.trim().toLocaleLowerCase();
    return query
      ? customers.filter((customer) =>
          `${recordName('customers', customer.data)} ${customer.data.phone ?? ''} ${customer.data.email ?? ''}`
            .toLocaleLowerCase()
            .includes(query),
        )
      : customers;
  }, [customerSearch, customers]);
  const paid = selectedMethods.reduce((sum, syncUuid) => {
    const raw = paymentAmounts[syncUuid];
    if (selectedMethods.length === 1 && !raw) return sum + total;
    const value = Number(raw || 0);
    return sum + (Number.isFinite(value) ? value : 0);
  }, 0);
  const outstanding = Math.max(0, total - paid);
  const change = Math.max(0, paid - total);

  return (
    <Modal
      animationType="slide"
      onRequestClose={onClose}
      presentationStyle="fullScreen"
      visible={visible}
    >
      <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={styles.detailsSafe}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.detailsKeyboard}
        >
          <View style={styles.detailsHeader}>
            <Pressable
              accessibilityLabel="Close sale details"
              onPress={onClose}
              style={styles.detailsClose}
            >
              <X size={21} color={colors.ink} />
            </Pressable>
            <View style={styles.detailsHeaderCopy}>
              <Text style={styles.detailsTitle}>Sale details</Text>
              <Text style={styles.detailsSubtitle}>Customer, payment and optional note</Text>
            </View>
            <Pressable onPress={onClose} style={styles.detailsDone}>
              <Check size={16} color={colors.white} />
              <Text style={styles.detailsDoneText}>Done</Text>
            </Pressable>
          </View>

          <View style={styles.detailsBody}>
            <View style={styles.customerPane}>
              <View style={styles.detailsSectionHeading}>
                <View style={styles.detailsSectionIcon}>
                  <UserRound size={17} color={colors.primary} />
                </View>
                <View>
                  <Text style={styles.detailsSectionTitle}>Customer</Text>
                  <Text style={styles.detailsSectionHint}>Optional for walk-in sales</Text>
                </View>
              </View>
              <View style={styles.customerSearch}>
                <Search size={16} color={colors.inkMuted} />
                <TextInput
                  onChangeText={setCustomerSearch}
                  placeholder="Search customer"
                  placeholderTextColor={colors.inkMuted}
                  style={styles.customerSearchInput}
                  value={customerSearch}
                />
              </View>
              <FlatList
                contentContainerStyle={styles.customerList}
                data={filteredCustomers}
                extraData={customerUuid}
                keyboardShouldPersistTaps="handled"
                keyExtractor={(item) => item.syncUuid}
                ListHeaderComponent={
                  <Pressable
                    onPress={() => onCustomerChange('')}
                    style={[styles.customerRow, !customerUuid && styles.customerRowSelected]}
                  >
                    <View style={styles.customerAvatar}>
                      <UserRound size={17} color={colors.primary} />
                    </View>
                    <View style={styles.customerCopy}>
                      <Text style={styles.customerName}>Walk-in customer</Text>
                      <Text style={styles.customerMeta}>No customer account</Text>
                    </View>
                    {!customerUuid ? <Check size={18} color={colors.primary} /> : null}
                  </Pressable>
                }
                ListEmptyComponent={
                  customerSearch ? (
                    <Text style={styles.customerEmpty}>No customer found.</Text>
                  ) : null
                }
                renderItem={({ item }) => {
                  const selected = customerUuid === item.syncUuid;
                  const name = recordName('customers', item.data);
                  return (
                    <Pressable
                      onPress={() => onCustomerChange(item.syncUuid)}
                      style={[styles.customerRow, selected && styles.customerRowSelected]}
                    >
                      <View style={styles.customerAvatar}>
                        <Text style={styles.customerInitial}>
                          {name.charAt(0).toLocaleUpperCase()}
                        </Text>
                      </View>
                      <View style={styles.customerCopy}>
                        <Text numberOfLines={1} style={styles.customerName}>
                          {name}
                        </Text>
                        <Text numberOfLines={1} style={styles.customerMeta}>
                          {String(item.data.phone ?? item.data.email ?? 'Customer account')}
                        </Text>
                      </View>
                      {selected ? <Check size={18} color={colors.primary} /> : null}
                    </Pressable>
                  );
                }}
                showsVerticalScrollIndicator={false}
              />
            </View>

            <ScrollView
              contentContainerStyle={styles.paymentPaneContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              style={styles.paymentPane}
            >
              <View style={styles.detailsSectionHeading}>
                <View style={styles.detailsSectionIcon}>
                  <CreditCard size={17} color={colors.primary} />
                </View>
                <View>
                  <Text style={styles.detailsSectionTitle}>Payment</Text>
                  <Text style={styles.detailsSectionHint}>
                    Choose multiple methods to split payment
                  </Text>
                </View>
              </View>
              <View style={styles.methodChoices}>
                {methods.map((method) => {
                  const selected = selectedMethods.includes(method.syncUuid);
                  return (
                    <Pressable
                      key={method.syncUuid}
                      onPress={() => onToggleMethod(method.syncUuid)}
                      style={[styles.methodChoice, selected && styles.methodChoiceSelected]}
                    >
                      {selected ? (
                        <Check size={14} color={colors.primary} />
                      ) : (
                        <CircleDollarSign size={14} color={colors.inkMuted} />
                      )}
                      <Text
                        style={[
                          styles.methodChoiceText,
                          selected && styles.methodChoiceTextSelected,
                        ]}
                      >
                        {paymentMethodName(method)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {!methods.length ? (
                <Text style={styles.paymentEmpty}>
                  Sync a payment method before completing a sale.
                </Text>
              ) : null}
              {selectedMethods.map((syncUuid) => {
                const method = methods.find((item) => item.syncUuid === syncUuid);
                return (
                  <View key={syncUuid} style={styles.paymentAmountRow}>
                    <View style={styles.paymentAmountCopy}>
                      <Text numberOfLines={1} style={styles.paymentAmountName}>
                        {paymentMethodName(method)}
                      </Text>
                      <Text style={styles.paymentAmountHint}>Amount received</Text>
                    </View>
                    <TextInput
                      keyboardType="decimal-pad"
                      onChangeText={(value) =>
                        onPaymentAmountChange(syncUuid, normalizeAmountInput(value))
                      }
                      placeholder={
                        selectedMethods.length === 1 ? formatAmountInput(total.toFixed(2)) : '0.00'
                      }
                      placeholderTextColor={colors.inkMuted}
                      selectTextOnFocus
                      style={styles.paymentAmountInput}
                      value={formatAmountInput(paymentAmounts[syncUuid] ?? '')}
                    />
                  </View>
                );
              })}
              <View style={styles.paymentSummary}>
                <View style={styles.paymentSummaryRow}>
                  <Text style={styles.paymentSummaryLabel}>Sale total</Text>
                  <Text style={styles.paymentSummaryValue}>{money(currency, total)}</Text>
                </View>
                <View style={styles.paymentSummaryRow}>
                  <Text style={styles.paymentSummaryLabel}>Received</Text>
                  <Text style={styles.paymentSummaryValue}>{money(currency, paid)}</Text>
                </View>
                {outstanding > 0 ? (
                  <View style={styles.paymentSummaryRow}>
                    <Text style={styles.outstandingLabel}>Outstanding</Text>
                    <Text style={styles.outstandingValue}>{money(currency, outstanding)}</Text>
                  </View>
                ) : change > 0 ? (
                  <View style={styles.paymentSummaryRow}>
                    <Text style={styles.changeLabel}>Change</Text>
                    <Text style={styles.changeValue}>{money(currency, change)}</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.noteLabel}>Sale note (optional)</Text>
              <TextInput
                maxLength={1000}
                multiline
                onChangeText={onNoteChange}
                placeholder="Add a short note"
                placeholderTextColor={colors.inkMuted}
                style={styles.noteInput}
                textAlignVertical="top"
                value={note}
              />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

export function PosSellingWorkspace(props: Props) {
  const { colors, styles } = useThemedStyles(createStyles);
  const { width, height } = useWindowDimensions();
  const [filter, setFilter] = useState<PosProductFilter>('all');
  const [detailsVisible, setDetailsVisible] = useState(false);
  const [scannerVisible, setScannerVisible] = useState(false);
  const [expandedDiscounts, setExpandedDiscounts] = useState<Set<string>>(() => new Set());
  const [measuredCatalogWidth, setMeasuredCatalogWidth] = useState<number | null>(null);

  const cartWidth = Math.min(390, Math.max(width < 720 ? 270 : 300, width * 0.38));
  const catalogWidth = measuredCatalogWidth ?? width - cartWidth;
  const columns = catalogWidth >= 760 ? 4 : catalogWidth >= 500 ? 3 : 2;
  const compactHeight = height < 500;
  const productCardWidth = Math.max(130, (catalogWidth - 22 - (columns - 1) * 9) / columns);
  const visibleProducts = useMemo(
    () => filterPosProducts(props.products, props.search, filter),
    [filter, props.products, props.search],
  );
  const cartQuantities = useMemo(
    () =>
      Object.fromEntries(
        props.cart.map((line) => [line.product.syncUuid, line.quantity]),
      ) as Record<string, number>,
    [props.cart],
  );
  const selectedCustomer = props.customers.find(
    (customer) => customer.syncUuid === props.customerUuid,
  );
  const methodNames = props.selectedMethods.map((syncUuid) =>
    paymentMethodName(props.methods.find((method) => method.syncUuid === syncUuid)),
  );
  const cartCount = posCartQuantity(props.cart);
  const availableCategories = useMemo(
    () =>
      props.categories
        .filter((category) => category.data.is_active !== false)
        .sort((left, right) =>
          recordName('product_categories', left.data).localeCompare(
            recordName('product_categories', right.data),
          ),
        ),
    [props.categories],
  );
  const hasFeatured = props.products.some(
    (product) =>
      product.data.is_featured === true ||
      product.data.is_featured === 1 ||
      product.data.is_featured === '1' ||
      product.data.is_featured === 'true',
  );

  const clearCart = () => {
    if (!props.cart.length) return;
    Alert.alert('Clear cart?', 'All products and line discounts will be removed.', [
      { text: 'Keep cart', style: 'cancel' },
      {
        text: 'Clear cart',
        style: 'destructive',
        onPress: () => {
          props.onClearCart();
          setExpandedDiscounts(new Set());
        },
      },
    ]);
  };

  const toggleDiscount = (syncUuid: string) => {
    setExpandedDiscounts((current) => {
      const next = new Set(current);
      if (next.has(syncUuid)) next.delete(syncUuid);
      else next.add(syncUuid);
      return next;
    });
  };

  const charge = () => {
    if (!props.cart.length) return;
    hapticPosChargePressed();
    if (!props.selectedMethods.length) {
      setDetailsVisible(true);
      return;
    }
    props.onCheckout();
  };

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.safe}>
      <StatusBar animated hidden />
      <View style={[styles.toolbar, compactHeight && styles.toolbarCompact]}>
        <Pressable
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <ArrowLeft size={21} color={colors.ink} />
        </Pressable>
        <View style={styles.titleGroup}>
          <View style={styles.posMark}>
            <Store size={18} color={colors.white} />
          </View>
          <View>
            <Text style={styles.screenTitle}>Point of sale</Text>
            {width >= 720 ? (
              <Text style={styles.screenSubtitle}>Fast, offline-ready checkout</Text>
            ) : null}
          </View>
        </View>
        <View style={styles.toolbarDivider} />
        <View style={styles.sessionGroup}>
          <View style={styles.sessionDot} />
          <View style={styles.sessionCopy}>
            <Text numberOfLines={1} style={styles.registerName}>
              {props.session.cash_register?.name ?? 'Main Register'}
            </Text>
            <Text style={styles.sessionText}>Session active</Text>
          </View>
        </View>
        {width >= 900 ? (
          <View style={styles.openedPill}>
            <Clock3 size={13} color={colors.inkMuted} />
            <Text style={styles.openedText}>
              Opened{' '}
              {new Date(props.session.opened_at).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </Text>
          </View>
        ) : null}
        <View style={styles.toolbarActions}>
          <Pressable
            accessibilityHint="Shows sales from this open register session"
            accessibilityLabel="View recent sales"
            accessibilityRole="button"
            onPress={props.onShowRecentSales}
            style={({ pressed }) => [
              styles.toolbarAction,
              compactHeight && styles.toolbarActionCompact,
              pressed && styles.controlPressed,
            ]}
          >
            <History size={17} color={colors.primary} />
          </Pressable>
          <Pressable
            accessibilityHint="Protects the register with this device's security"
            accessibilityLabel="Lock POS"
            accessibilityRole="button"
            onPress={props.onLock}
            style={({ pressed }) => [
              styles.toolbarAction,
              compactHeight && styles.toolbarActionCompact,
              pressed && styles.controlPressed,
            ]}
          >
            <LockKeyhole size={17} color={colors.ink} />
          </Pressable>
          <Pressable
            accessibilityHint="Counts the drawer and closes the register session"
            accessibilityLabel="Close session"
            accessibilityRole="button"
            onPress={props.onCloseSession}
            style={({ pressed }) => [
              styles.toolbarAction,
              styles.toolbarActionDanger,
              compactHeight && styles.toolbarActionCompact,
              pressed && styles.controlPressed,
            ]}
          >
            <LogOut size={17} color={colors.danger} />
          </Pressable>
        </View>
      </View>

      <View style={styles.workspace}>
        <View
          onLayout={(event) => {
            const nextWidth = Math.round(event.nativeEvent.layout.width);
            setMeasuredCatalogWidth((current) => (current === nextWidth ? current : nextWidth));
          }}
          style={[styles.catalogPane, compactHeight && styles.catalogPaneCompact]}
        >
          <View style={[styles.searchRow, compactHeight && styles.searchRowCompact]}>
            <View style={[styles.searchBox, compactHeight && styles.searchBoxCompact]}>
              <Search size={19} color={colors.inkMuted} />
              <TextInput
                autoCapitalize="none"
                autoCorrect={false}
                onChangeText={props.onSearchChange}
                placeholder="Search products, SKU or barcode"
                placeholderTextColor={colors.inkMuted}
                returnKeyType="search"
                style={styles.searchInput}
                value={props.search}
              />
              {props.search ? (
                <Pressable
                  accessibilityLabel="Clear search"
                  onPress={() => props.onSearchChange('')}
                >
                  <X size={17} color={colors.inkMuted} />
                </Pressable>
              ) : null}
            </View>
            <Pressable
              accessibilityLabel="Scan product barcode"
              onPress={() => setScannerVisible(true)}
              style={({ pressed }) => [
                styles.scanButton,
                compactHeight && styles.scanButtonCompact,
                pressed && styles.controlPressed,
              ]}
            >
              <Barcode size={21} color={colors.primary} />
            </Pressable>
          </View>

          <FlatList
            contentContainerStyle={styles.filters}
            data={[
              { key: 'all' as PosProductFilter, label: 'All' },
              ...(hasFeatured ? [{ key: 'featured' as PosProductFilter, label: 'Popular' }] : []),
              ...availableCategories.map((category) => ({
                key: `category:${posCategoryRecordId(category)}` as PosProductFilter,
                label: recordName('product_categories', category.data),
              })),
            ]}
            horizontal
            keyExtractor={(item) => item.key}
            renderItem={({ item }) => {
              const active = filter === item.key;
              return (
                <Pressable
                  onPress={() => setFilter(item.key)}
                  style={[
                    styles.filterChip,
                    compactHeight && styles.filterChipCompact,
                    active && styles.filterChipActive,
                  ]}
                >
                  <Text style={[styles.filterText, active && styles.filterTextActive]}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            }}
            showsHorizontalScrollIndicator={false}
            style={[styles.filterList, compactHeight && styles.filterListCompact]}
          />

          <FlatList
            key={`products-${columns}`}
            columnWrapperStyle={styles.productRow}
            contentContainerStyle={styles.productGrid}
            data={visibleProducts}
            initialNumToRender={columns * 3}
            keyboardShouldPersistTaps="handled"
            keyExtractor={(item) => item.syncUuid}
            ListEmptyComponent={
              <View style={styles.catalogEmpty}>
                <View style={styles.catalogEmptyIcon}>
                  <Package size={27} color={colors.primary} />
                </View>
                <Text style={styles.catalogEmptyTitle}>No products found</Text>
                <Text style={styles.catalogEmptyText}>Try another search or product category.</Text>
              </View>
            }
            numColumns={columns}
            renderItem={({ item }) => (
              <ProductCard
                cardWidth={productCardWidth}
                compact={compactHeight}
                currency={props.currency}
                imageUri={props.queuedImageUris[item.syncUuid]}
                onPress={() => props.onAddProduct(item)}
                product={item}
                quantityInCart={cartQuantities[item.syncUuid] ?? 0}
              />
            )}
            showsVerticalScrollIndicator={false}
            style={styles.productList}
            windowSize={7}
          />
        </View>

        <View style={[styles.cartPane, { width: cartWidth }]}>
          <View style={[styles.cartHeader, compactHeight && styles.cartHeaderCompact]}>
            <View style={styles.cartHeaderIcon}>
              <ShoppingCart size={20} color={colors.primary} />
            </View>
            <View style={styles.cartHeaderCopy}>
              <Text style={styles.cartTitle}>Cart</Text>
              <Text style={styles.cartCount}>
                {cartCount} {cartCount === 1 ? 'item' : 'items'}
              </Text>
            </View>
            {props.cart.length ? (
              <Pressable
                accessibilityLabel="Clear cart"
                onPress={clearCart}
                style={styles.clearCart}
              >
                <Trash2 size={15} color={colors.primary} />
                <Text style={styles.clearCartText}>Clear</Text>
              </Pressable>
            ) : null}
          </View>

          <FlatList
            contentContainerStyle={
              props.cart.length
                ? [styles.cartList, compactHeight && styles.cartListCompact]
                : styles.cartListEmpty
            }
            data={props.cart}
            keyboardShouldPersistTaps="handled"
            keyExtractor={(line) => line.product.syncUuid}
            ListEmptyComponent={
              <View style={styles.emptyCart}>
                <View style={styles.emptyCartIcon}>
                  <ShoppingCart size={26} color={colors.primary} />
                </View>
                <Text style={styles.emptyCartTitle}>Your cart is ready</Text>
                <Text style={styles.emptyCartText}>
                  Tap a product or scan its barcode to begin.
                </Text>
              </View>
            }
            renderItem={({ item }) => (
              <CartRow
                currency={props.currency}
                compact={compactHeight}
                expanded={expandedDiscounts.has(item.product.syncUuid)}
                imageUri={props.queuedImageUris[item.product.syncUuid]}
                line={item}
                onChangeQuantity={(delta) => props.onChangeQuantity(item.product.syncUuid, delta)}
                onDiscountChange={(value) =>
                  props.onLineDiscountChange(item.product.syncUuid, value)
                }
                onRemove={() => props.onRemoveProduct(item.product.syncUuid)}
                onToggleDiscount={() => toggleDiscount(item.product.syncUuid)}
              />
            )}
            showsVerticalScrollIndicator={false}
            style={styles.cartListView}
          />

          <View style={[styles.cartFooter, compactHeight && styles.cartFooterCompact]}>
            <Pressable
              onPress={() => setDetailsVisible(true)}
              style={[styles.saleOptions, compactHeight && styles.saleOptionsCompact]}
            >
              <View style={styles.saleOptionsIcon}>
                <UserRound size={17} color={colors.primary} />
              </View>
              <View style={styles.saleOptionsCopy}>
                <Text numberOfLines={1} style={styles.saleOptionsTitle}>
                  {selectedCustomer
                    ? recordName('customers', selectedCustomer.data)
                    : 'Walk-in customer'}
                </Text>
                <Text numberOfLines={1} style={styles.saleOptionsMeta}>
                  {methodNames.length ? methodNames.join(' + ') : 'Choose payment method'}
                  {props.note.trim() ? ' · Note added' : ''}
                </Text>
              </View>
              <Settings2 size={16} color={colors.inkMuted} />
              <ChevronRight size={17} color={colors.inkMuted} />
            </Pressable>

            <View style={[styles.totals, compactHeight && styles.totalsCompact]}>
              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>Subtotal</Text>
                <Text style={styles.totalAmount}>{money(props.currency, props.subtotal)}</Text>
              </View>
              {props.discountTotal > 0 ? (
                <View style={styles.totalRow}>
                  <Text style={styles.totalLabel}>Discount</Text>
                  <Text style={styles.discountAmount}>
                    -{money(props.currency, props.discountTotal)}
                  </Text>
                </View>
              ) : null}
              {props.taxTotal > 0 ? (
                <View style={styles.totalRow}>
                  <Text style={styles.totalLabel}>Tax</Text>
                  <Text style={styles.totalAmount}>{money(props.currency, props.taxTotal)}</Text>
                </View>
              ) : null}
              <View style={styles.grandTotalRow}>
                <Text style={styles.grandTotalLabel}>Total</Text>
                <Text style={styles.grandTotalAmount}>{money(props.currency, props.total)}</Text>
              </View>
            </View>

            <Pressable
              accessibilityRole="button"
              disabled={!props.cart.length || props.loading}
              onPress={charge}
              style={({ pressed }) => [
                styles.chargeButton,
                compactHeight && styles.chargeButtonCompact,
                pressed && styles.chargePressed,
                (!props.cart.length || props.loading) && styles.chargeDisabled,
              ]}
            >
              <LinearGradient
                colors={[colors.primary, colors.primaryDark]}
                end={{ x: 1, y: 1 }}
                start={{ x: 0, y: 0 }}
                style={[styles.chargeGradient, compactHeight && styles.chargeGradientCompact]}
              >
                {props.loading ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <>
                    <CreditCard size={19} color={colors.white} />
                    <Text style={styles.chargeText}>
                      Charge {money(props.currency, props.total)}
                    </Text>
                    <ChevronRight size={18} color={colors.white} />
                  </>
                )}
              </LinearGradient>
            </Pressable>
          </View>
        </View>
      </View>

      <SaleDetailsModal
        currency={props.currency}
        customerUuid={props.customerUuid}
        customers={props.customers}
        methods={props.methods}
        note={props.note}
        onClose={() => setDetailsVisible(false)}
        onCustomerChange={props.onCustomerChange}
        onNoteChange={props.onNoteChange}
        onPaymentAmountChange={props.onPaymentAmountChange}
        onToggleMethod={props.onToggleMethod}
        paymentAmounts={props.paymentAmounts}
        selectedMethods={props.selectedMethods}
        total={props.total}
        visible={detailsVisible}
      />
      <PosBarcodeScannerModal
        onAddProduct={props.onAddProduct}
        onClose={() => setScannerVisible(false)}
        products={props.products}
        visible={scannerVisible}
      />
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.canvas },
    toolbar: {
      minHeight: 58,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      paddingHorizontal: 14,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      backgroundColor: colors.surface,
    },
    toolbarCompact: { minHeight: 46 },
    backButton: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.canvas,
    },
    titleGroup: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    posMark: {
      width: 37,
      height: 37,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.primaryDark,
      ...shadow.card,
    },
    screenTitle: { color: colors.ink, fontSize: 16, fontWeight: '900' },
    screenSubtitle: { color: colors.inkMuted, fontSize: 9, marginTop: 2 },
    toolbarDivider: { width: StyleSheet.hairlineWidth, height: 32, backgroundColor: colors.border },
    sessionGroup: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
    sessionDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.secondary },
    sessionCopy: { minWidth: 0 },
    registerName: { color: colors.ink, fontSize: 11, fontWeight: '900' },
    sessionText: { color: colors.secondary, fontSize: 9, fontWeight: '800', marginTop: 2 },
    openedPill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: radius.pill,
      backgroundColor: colors.canvas,
    },
    openedText: { color: colors.inkMuted, fontSize: 9, fontWeight: '700' },
    toolbarActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    toolbarAction: {
      width: 38,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.canvas,
    },
    toolbarActionCompact: { width: 34, height: 34, borderRadius: 11 },
    toolbarActionDanger: { borderColor: colors.dangerSoft, backgroundColor: colors.dangerSoft },
    workspace: { flex: 1, minHeight: 0, flexDirection: 'row' },
    catalogPane: { flex: 1, minWidth: 0, padding: 12, paddingRight: 10 },
    catalogPaneCompact: { padding: 8, paddingRight: 8 },
    searchRow: { height: 46, flexDirection: 'row', gap: 9 },
    searchRowCompact: { height: 40, gap: 7 },
    searchBox: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      paddingHorizontal: 13,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 14,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    searchBoxCompact: { paddingHorizontal: 11, borderRadius: 12 },
    searchInput: { flex: 1, minWidth: 0, color: colors.ink, fontSize: 12, paddingVertical: 0 },
    scanButton: {
      width: 46,
      height: 46,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 14,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    scanButtonCompact: { width: 40, height: 40, borderRadius: 12 },
    controlPressed: { opacity: 0.75, transform: [{ scale: 0.97 }] },
    filterList: { flexGrow: 0, marginTop: 9, marginBottom: 9 },
    filterListCompact: { marginTop: 6, marginBottom: 6 },
    filters: { gap: 7, paddingRight: 12 },
    filterChip: {
      minHeight: 34,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 15,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
    },
    filterChipCompact: { minHeight: 30, paddingHorizontal: 13 },
    filterChipActive: { borderColor: colors.primary, backgroundColor: colors.primary },
    filterText: { color: colors.ink, fontSize: 10, fontWeight: '800' },
    filterTextActive: { color: colors.white },
    productList: { flex: 1, minHeight: 0 },
    productGrid: { paddingBottom: 16 },
    productRow: { gap: 9, marginBottom: 9 },
    productCard: {
      flexGrow: 0,
      flexShrink: 0,
      minWidth: 0,
      height: 166,
      padding: 9,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    productCardCompact: { height: 130, padding: 7 },
    productCardPressed: { opacity: 0.85, transform: [{ scale: 0.985 }] },
    productMedia: {
      height: 82,
      overflow: 'hidden',
      borderRadius: 12,
      backgroundColor: colors.primarySoft,
    },
    productMediaCompact: { height: 52 },
    productImage: { width: '100%', height: '100%' },
    productPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    inCartBadge: {
      position: 'absolute',
      top: 6,
      right: 6,
      minWidth: 29,
      height: 24,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 3,
      paddingHorizontal: 7,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
    },
    inCartText: { color: colors.white, fontSize: 9, fontWeight: '900' },
    productName: { color: colors.ink, fontSize: 10, fontWeight: '900', marginTop: 7 },
    productPrice: { color: colors.ink, fontSize: 13, fontWeight: '900', marginTop: 2 },
    stockRow: { minHeight: 24, flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
    stockDot: { width: 6, height: 6, borderRadius: 3 },
    stockText: { flex: 1, minWidth: 0, color: colors.inkMuted, fontSize: 8, fontWeight: '700' },
    addProduct: {
      width: 27,
      height: 27,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 10,
      backgroundColor: colors.primary,
      shadowColor: colors.primary,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.24,
      shadowRadius: 7,
      elevation: 3,
    },
    catalogEmpty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 42 },
    catalogEmptyIcon: {
      width: 58,
      height: 58,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 20,
      backgroundColor: colors.primarySoft,
    },
    catalogEmptyTitle: { color: colors.ink, fontSize: 13, fontWeight: '900', marginTop: 12 },
    catalogEmptyText: { color: colors.inkMuted, fontSize: 9, marginTop: 4 },
    cartPane: {
      minWidth: 0,
      borderLeftWidth: 1,
      borderLeftColor: colors.border,
      backgroundColor: colors.surface,
      shadowColor: colors.black,
      shadowOffset: { width: -8, height: 0 },
      shadowOpacity: 0.05,
      shadowRadius: 18,
      elevation: 5,
    },
    cartHeader: {
      minHeight: 62,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 13,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      backgroundColor: colors.primarySoft,
    },
    cartHeaderCompact: { minHeight: 48 },
    cartHeaderIcon: {
      width: 38,
      height: 38,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.surface,
    },
    cartHeaderCopy: { flex: 1 },
    cartTitle: { color: colors.primaryDark, fontSize: 17, fontWeight: '900' },
    cartCount: { color: colors.primary, fontSize: 9, fontWeight: '800', marginTop: 2 },
    clearCart: {
      minHeight: 40,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 9,
      borderRadius: 12,
      backgroundColor: colors.surface,
    },
    clearCartText: { color: colors.primary, fontSize: 9, fontWeight: '900' },
    cartListView: { flex: 1, minHeight: 0 },
    cartList: { padding: 10, gap: 8 },
    cartListCompact: { padding: 6, gap: 5 },
    cartListEmpty: { flexGrow: 1 },
    emptyCart: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 22 },
    emptyCartIcon: {
      width: 58,
      height: 58,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 20,
      backgroundColor: colors.primarySoft,
    },
    emptyCartTitle: { color: colors.ink, fontSize: 13, fontWeight: '900', marginTop: 12 },
    emptyCartText: {
      maxWidth: 220,
      color: colors.inkMuted,
      fontSize: 9,
      lineHeight: 14,
      textAlign: 'center',
      marginTop: 4,
    },
    cartRow: {
      padding: 10,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 14,
      backgroundColor: colors.surface,
    },
    cartRowCompact: { padding: 6, borderRadius: 12 },
    cartRowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    cartThumb: {
      width: 42,
      height: 42,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 11,
      backgroundColor: colors.primarySoft,
    },
    cartThumbCompact: { width: 34, height: 34, borderRadius: 9 },
    cartThumbImage: { width: '100%', height: '100%' },
    cartLineCopy: { flex: 1, minWidth: 0 },
    cartLineName: { color: colors.ink, fontSize: 10, fontWeight: '900' },
    cartUnitPrice: { color: colors.inkMuted, fontSize: 8, marginTop: 3 },
    cartLineTotal: { color: colors.ink, fontSize: 11, fontWeight: '900' },
    cartActions: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 8,
      marginLeft: 50,
    },
    cartActionsCompact: { marginTop: 4, marginLeft: 42 },
    quantityControl: {
      height: 34,
      flexDirection: 'row',
      alignItems: 'center',
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 11,
      backgroundColor: colors.canvas,
    },
    quantityControlCompact: { height: 28, borderRadius: 9 },
    quantityButton: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
    quantityButtonCompact: { width: 28, height: 28 },
    quantityText: {
      minWidth: 26,
      color: colors.ink,
      fontSize: 11,
      fontWeight: '900',
      textAlign: 'center',
    },
    discountPill: {
      minHeight: 34,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 9,
      borderRadius: 11,
      backgroundColor: colors.canvas,
    },
    discountPillCompact: { minHeight: 28, paddingHorizontal: 7, borderRadius: 9 },
    discountPillText: { color: colors.inkMuted, fontSize: 8, fontWeight: '800' },
    discountPillActive: { color: colors.primary },
    discountEditor: {
      minHeight: 43,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 9,
      paddingTop: 8,
      marginTop: 8,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    discountEditorLabel: { color: colors.inkMuted, fontSize: 9, fontWeight: '700' },
    discountInput: {
      width: 102,
      minHeight: 36,
      paddingHorizontal: 10,
      paddingVertical: 0,
      color: colors.ink,
      fontSize: 10,
      fontWeight: '800',
      textAlign: 'right',
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      backgroundColor: colors.canvas,
    },
    cartFooter: {
      padding: 11,
      paddingTop: 9,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      backgroundColor: colors.surface,
    },
    cartFooterCompact: { padding: 5, paddingTop: 5 },
    saleOptions: {
      minHeight: 47,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 10,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 13,
      backgroundColor: colors.canvas,
    },
    saleOptionsCompact: { minHeight: 38 },
    saleOptionsIcon: {
      width: 31,
      height: 31,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 10,
      backgroundColor: colors.primarySoft,
    },
    saleOptionsCopy: { flex: 1, minWidth: 0 },
    saleOptionsTitle: { color: colors.ink, fontSize: 9, fontWeight: '900' },
    saleOptionsMeta: { color: colors.inkMuted, fontSize: 8, marginTop: 2 },
    totals: { paddingHorizontal: 2, paddingTop: 8 },
    totalsCompact: { paddingTop: 4 },
    totalRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 4,
    },
    totalLabel: { color: colors.inkMuted, fontSize: 9 },
    totalAmount: { color: colors.ink, fontSize: 9, fontWeight: '800' },
    discountAmount: { color: colors.secondary, fontSize: 9, fontWeight: '800' },
    grandTotalRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: 6,
      marginTop: 2,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    grandTotalLabel: { color: colors.ink, fontSize: 13, fontWeight: '900' },
    grandTotalAmount: { color: colors.primary, fontSize: 18, fontWeight: '900' },
    chargeButton: { overflow: 'hidden', minHeight: 49, marginTop: 8, borderRadius: 14 },
    chargeButtonCompact: { minHeight: 44, marginTop: 5, borderRadius: 12 },
    chargeGradient: {
      flex: 1,
      minHeight: 49,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 9,
      paddingHorizontal: 14,
    },
    chargeGradientCompact: { minHeight: 44 },
    chargePressed: { opacity: 0.88, transform: [{ scale: 0.99 }] },
    chargeDisabled: { opacity: 0.45 },
    chargeText: {
      flex: 1,
      color: colors.white,
      fontSize: 13,
      fontWeight: '900',
      textAlign: 'center',
    },
    detailsSafe: { flex: 1, backgroundColor: colors.canvas },
    detailsKeyboard: { flex: 1 },
    detailsHeader: {
      minHeight: 62,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      paddingHorizontal: 15,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      backgroundColor: colors.surface,
    },
    detailsClose: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.canvas,
    },
    detailsHeaderCopy: { flex: 1 },
    detailsTitle: { color: colors.ink, fontSize: 17, fontWeight: '900' },
    detailsSubtitle: { color: colors.inkMuted, fontSize: 9, marginTop: 2 },
    detailsDone: {
      minHeight: 42,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingHorizontal: 15,
      borderRadius: 13,
      backgroundColor: colors.primary,
    },
    detailsDoneText: { color: colors.white, fontSize: 10, fontWeight: '900' },
    detailsBody: { flex: 1, minHeight: 0, flexDirection: 'row', gap: 12, padding: 12 },
    customerPane: {
      flex: 1,
      minWidth: 0,
      overflow: 'hidden',
      padding: 12,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    paymentPane: {
      flex: 1,
      minWidth: 0,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    paymentPaneContent: { padding: 12, paddingBottom: 22 },
    detailsSectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 10 },
    detailsSectionIcon: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 11,
      backgroundColor: colors.primarySoft,
    },
    detailsSectionTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' },
    detailsSectionHint: { color: colors.inkMuted, fontSize: 8, marginTop: 2 },
    customerSearch: {
      minHeight: 43,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 11,
      marginBottom: 8,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.canvas,
    },
    customerSearchInput: { flex: 1, color: colors.ink, fontSize: 10, paddingVertical: 0 },
    customerList: { gap: 6, paddingBottom: 12 },
    customerRow: {
      minHeight: 50,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      paddingHorizontal: 9,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.canvas,
    },
    customerRowSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    customerAvatar: {
      width: 34,
      height: 34,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 11,
      backgroundColor: colors.surface,
    },
    customerInitial: { color: colors.primary, fontSize: 12, fontWeight: '900' },
    customerCopy: { flex: 1, minWidth: 0 },
    customerName: { color: colors.ink, fontSize: 10, fontWeight: '900' },
    customerMeta: { color: colors.inkMuted, fontSize: 8, marginTop: 2 },
    customerEmpty: { color: colors.inkMuted, fontSize: 9, textAlign: 'center', padding: 20 },
    methodChoices: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 9 },
    methodChoice: {
      minHeight: 38,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 11,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.canvas,
    },
    methodChoiceSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    methodChoiceText: { color: colors.inkMuted, fontSize: 9, fontWeight: '800' },
    methodChoiceTextSelected: { color: colors.primary },
    paymentEmpty: { color: colors.warningInk, fontSize: 9, lineHeight: 14, marginBottom: 8 },
    paymentAmountRow: {
      minHeight: 50,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 10,
      marginBottom: 7,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.canvas,
    },
    paymentAmountCopy: { flex: 1, minWidth: 0 },
    paymentAmountName: { color: colors.ink, fontSize: 10, fontWeight: '900' },
    paymentAmountHint: { color: colors.inkMuted, fontSize: 8, marginTop: 2 },
    paymentAmountInput: {
      width: 118,
      minHeight: 38,
      paddingHorizontal: 9,
      paddingVertical: 0,
      color: colors.ink,
      fontSize: 10,
      fontWeight: '900',
      textAlign: 'right',
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      backgroundColor: colors.surface,
    },
    paymentSummary: {
      padding: 11,
      marginTop: 2,
      borderRadius: 12,
      backgroundColor: colors.primarySoft,
    },
    paymentSummaryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: 5,
    },
    paymentSummaryLabel: { color: colors.inkMuted, fontSize: 9 },
    paymentSummaryValue: { color: colors.ink, fontSize: 10, fontWeight: '900' },
    outstandingLabel: { color: colors.danger, fontSize: 9, fontWeight: '800' },
    outstandingValue: { color: colors.danger, fontSize: 10, fontWeight: '900' },
    changeLabel: { color: colors.secondary, fontSize: 9, fontWeight: '800' },
    changeValue: { color: colors.secondary, fontSize: 10, fontWeight: '900' },
    noteLabel: {
      color: colors.ink,
      fontSize: 10,
      fontWeight: '900',
      marginTop: 11,
      marginBottom: 6,
    },
    noteInput: {
      height: 64,
      padding: 10,
      color: colors.ink,
      fontSize: 10,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      backgroundColor: colors.canvas,
    },
  });
