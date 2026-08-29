import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { PackageSearch, RotateCcw, ScanLine, X } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { LocalRecord } from '@/database/repository';
import { findPosProductByBarcode } from '@/features/pos/pos-selling';
import { type ThemeColors, radius } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type Props = {
  visible: boolean;
  products: LocalRecord[];
  onAddProduct: (product: LocalRecord) => void;
  onClose: () => void;
};

export function PosBarcodeScannerModal({ visible, products, onAddProduct, onClose }: Props) {
  const { colors, styles } = useThemedStyles(createStyles);
  const [permission, requestPermission] = useCameraPermissions();
  const [scanLocked, setScanLocked] = useState(false);
  const [notFound, setNotFound] = useState<string | null>(null);

  const close = () => {
    setScanLocked(false);
    setNotFound(null);
    onClose();
  };

  const handleScan = ({ data }: BarcodeScanningResult) => {
    if (scanLocked) return;
    setScanLocked(true);
    const product = findPosProductByBarcode(products, data);
    if (product) {
      onAddProduct(product);
      close();
      return;
    }
    setNotFound(data);
  };

  const scanAgain = () => {
    setNotFound(null);
    setScanLocked(false);
  };

  if (!visible) return null;

  return (
    <Modal
      animationType="slide"
      onRequestClose={close}
      presentationStyle="fullScreen"
      visible={visible}
    >
      <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={styles.safe}>
        <View style={styles.header}>
          <Pressable accessibilityLabel="Close barcode scanner" onPress={close} style={styles.close}>
            <X size={22} color={colors.ink} />
          </Pressable>
          <View style={styles.headerCopy}>
            <Text style={styles.title}>Scan a product</Text>
            <Text style={styles.subtitle}>Point the camera at its barcode</Text>
          </View>
          <View style={styles.livePill}>
            <View style={styles.liveDot} />
            <Text style={styles.liveText}>Live</Text>
          </View>
        </View>

        {!permission ? (
          <View style={styles.permissionState}>
            <ActivityIndicator color={colors.primary} size="large" />
          </View>
        ) : !permission.granted ? (
          <View style={styles.permissionState}>
            <View style={styles.permissionIcon}>
              <ScanLine size={34} color={colors.primary} />
            </View>
            <Text style={styles.permissionTitle}>Camera access is required</Text>
            <Text style={styles.permissionText}>
              Ballie uses the camera only while you scan a product barcode.
            </Text>
            <Pressable onPress={() => void requestPermission()} style={styles.permissionButton}>
              <Text style={styles.permissionButtonText}>Allow camera</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.cameraWrap}>
            <CameraView
              barcodeScannerSettings={{
                barcodeTypes: [
                  'ean13',
                  'ean8',
                  'upc_a',
                  'upc_e',
                  'code128',
                  'code39',
                  'code93',
                  'codabar',
                  'itf14',
                  'datamatrix',
                  'qr',
                ],
              }}
              facing="back"
              onBarcodeScanned={scanLocked ? undefined : handleScan}
              style={styles.camera}
            />
            <View pointerEvents="none" style={styles.scrim}>
              <View style={styles.scanWindow}>
                <View style={[styles.corner, styles.cornerTopLeft]} />
                <View style={[styles.corner, styles.cornerTopRight]} />
                <View style={[styles.corner, styles.cornerBottomLeft]} />
                <View style={[styles.corner, styles.cornerBottomRight]} />
                <View style={styles.scanLine} />
              </View>
              <Text style={styles.hint}>Barcode scanning works from cached products while offline.</Text>
            </View>

            {notFound ? (
              <View style={styles.notFoundCard}>
                <View style={styles.notFoundIcon}>
                  <PackageSearch size={22} color={colors.warningInk} />
                </View>
                <View style={styles.notFoundCopy}>
                  <Text style={styles.notFoundTitle}>Product not found</Text>
                  <Text numberOfLines={1} style={styles.notFoundValue}>
                    {notFound}
                  </Text>
                </View>
                <Pressable onPress={scanAgain} style={styles.scanAgain}>
                  <RotateCcw size={17} color={colors.primary} />
                  <Text style={styles.scanAgainText}>Scan again</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.black },
    header: {
      minHeight: 60,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 16,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      backgroundColor: colors.surface,
    },
    close: {
      width: 42,
      height: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
      backgroundColor: colors.canvas,
    },
    headerCopy: { flex: 1 },
    title: { color: colors.ink, fontSize: 18, fontWeight: '900' },
    subtitle: { color: colors.inkMuted, fontSize: 10, marginTop: 2 },
    livePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 11,
      paddingVertical: 7,
      borderRadius: radius.pill,
      backgroundColor: colors.secondarySoft,
    },
    liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.secondary },
    liveText: { color: colors.secondary, fontSize: 10, fontWeight: '900' },
    permissionState: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 28,
      backgroundColor: colors.canvas,
    },
    permissionIcon: {
      width: 72,
      height: 72,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 24,
      backgroundColor: colors.primarySoft,
    },
    permissionTitle: { color: colors.ink, fontSize: 18, fontWeight: '900', marginTop: 17 },
    permissionText: {
      maxWidth: 360,
      color: colors.inkMuted,
      fontSize: 12,
      lineHeight: 18,
      textAlign: 'center',
      marginTop: 7,
    },
    permissionButton: {
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 24,
      marginTop: 18,
      borderRadius: radius.md,
      backgroundColor: colors.primary,
    },
    permissionButtonText: { color: colors.white, fontSize: 13, fontWeight: '900' },
    cameraWrap: { flex: 1, overflow: 'hidden' },
    camera: { ...StyleSheet.absoluteFill },
    scrim: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
    scanWindow: {
      width: '54%',
      maxWidth: 500,
      height: '48%',
      maxHeight: 250,
      minHeight: 150,
      borderRadius: radius.lg,
      backgroundColor: 'rgba(255,255,255,0.06)',
    },
    corner: { position: 'absolute', width: 34, height: 34, borderColor: '#FFFFFF' },
    cornerTopLeft: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 18 },
    cornerTopRight: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 18 },
    cornerBottomLeft: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 18 },
    cornerBottomRight: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 18 },
    scanLine: {
      position: 'absolute',
      top: '50%',
      left: 18,
      right: 18,
      height: 2,
      borderRadius: 1,
      backgroundColor: '#A98EFF',
    },
    hint: {
      color: '#FFFFFF',
      fontSize: 11,
      fontWeight: '700',
      textAlign: 'center',
      marginTop: 16,
      paddingHorizontal: 18,
      paddingVertical: 8,
      borderRadius: radius.pill,
      backgroundColor: 'rgba(0,0,0,0.46)',
    },
    notFoundCard: {
      position: 'absolute',
      left: 18,
      right: 18,
      bottom: 16,
      minHeight: 68,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 11,
      padding: 12,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
    },
    notFoundIcon: {
      width: 42,
      height: 42,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 13,
      backgroundColor: colors.warningSoft,
    },
    notFoundCopy: { flex: 1, minWidth: 0 },
    notFoundTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' },
    notFoundValue: { color: colors.inkMuted, fontSize: 10, marginTop: 3 },
    scanAgain: {
      minHeight: 42,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingHorizontal: 13,
      borderRadius: 13,
      backgroundColor: colors.primarySoft,
    },
    scanAgainText: { color: colors.primary, fontSize: 10, fontWeight: '900' },
  });
