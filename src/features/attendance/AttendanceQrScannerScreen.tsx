import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { ScanLine } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { scanAttendanceQr } from '@/api/attendance';
import { getApiErrorMessage } from '@/api/client';
import { AppHeader } from '@/components/ui/AppHeader';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { useAuthStore } from '@/stores/auth-store';
import { type ThemeColors, radius } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

export function AttendanceQrScannerScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const session = useAuthStore((state) => state.session);
  const [permission, requestPermission] = useCameraPermissions();
  const [locked, setLocked] = useState(false);

  const scan = async (data: string) => {
    if (locked || !session) return;
    setLocked(true);
    try {
      const result = await scanAttendanceQr(session.tenant.slug, data);
      Alert.alert('Attendance recorded', result.message, [{ text: 'Done', onPress: () => router.back() }]);
    } catch (error) {
      Alert.alert('QR not accepted', getApiErrorMessage(error), [{ text: 'Scan again', onPress: () => setLocked(false) }]);
    }
  };

  if (!permission) return <Screen><AppHeader back title="Attendance QR" subtitle="Checking camera permission" /></Screen>;
  if (!permission.granted) return <Screen><AppHeader back title="Attendance QR" subtitle="Camera permission required" /><View style={styles.permission}><ScanLine size={34} color={colors.primary} /><Text style={styles.permissionTitle}>Scan the workplace QR</Text><Text style={styles.permissionText}>The camera is used only while this screen is open. Ballie does not save the camera image.</Text><Button label="Allow camera" onPress={() => void requestPermission()} /></View></Screen>;

  return <View style={styles.root}><CameraView style={StyleSheet.absoluteFill} barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={locked ? undefined : ({ data }) => void scan(data)} /><View style={styles.overlay}><AppHeader back title="Attendance QR" subtitle="Point the camera at today&apos;s code" /><View style={styles.frame}><View style={styles.corner} /></View><Text style={styles.guide}>{locked ? 'Checking securely…' : 'Keep the QR code inside the frame'}</Text></View></View>;
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.black }, overlay: { flex: 1, justifyContent: 'space-between', paddingHorizontal: 20, paddingBottom: 80, backgroundColor: 'rgba(7, 10, 20, 0.38)' }, frame: { alignSelf: 'center', width: 250, height: 250, borderWidth: 2, borderColor: colors.white, borderRadius: radius.lg }, corner: { width: 52, height: 52, borderTopWidth: 7, borderLeftWidth: 7, borderColor: colors.primary, borderTopLeftRadius: radius.md }, guide: { alignSelf: 'center', color: colors.white, fontSize: 13, fontWeight: '800', paddingHorizontal: 18, paddingVertical: 11, borderRadius: radius.pill, backgroundColor: 'rgba(0,0,0,0.55)' },
  permission: { alignItems: 'center', gap: 12, padding: 22, marginTop: 18, borderRadius: radius.lg, backgroundColor: colors.surface }, permissionTitle: { color: colors.ink, fontSize: 18, fontWeight: '900' }, permissionText: { color: colors.inkMuted, fontSize: 12, lineHeight: 18, textAlign: 'center', marginBottom: 8 },
});
