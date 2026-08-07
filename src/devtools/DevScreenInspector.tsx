import * as Clipboard from 'expo-clipboard';
import { useGlobalSearchParams, usePathname, useSegments } from 'expo-router';
import { Check, ClipboardCopy, Code2, Copy, X } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import {
  Animated,
  type LayoutChangeEvent,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  absoluteSourcePath,
  createAiScreenContext,
  resolveDevScreen,
  type DevRouteParams,
} from '@/devtools/screen-registry';
import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

type Point = { x: number; y: number };
type Size = { width: number; height: number };
type Bounds = { minX: number; maxX: number; minY: number; maxY: number };
type Insets = { top: number; bottom: number };

const GUTTER = 14;
const DRAG_DISTANCE = 6;

function clamp(point: Point, bounds: Bounds): Point {
  return {
    x: Math.min(bounds.maxX, Math.max(bounds.minX, point.x)),
    y: Math.min(bounds.maxY, Math.max(bounds.minY, point.y)),
  };
}

function createInspectorDragController() {
  const position = new Animated.ValueXY();
  const transform = position.getTranslateTransform();
  let current: Point = { x: 0, y: 0 };
  let start: Point = { x: 0, y: 0 };
  let bounds: Bounds = { minX: 0, maxX: 0, minY: 0, maxY: 0 };
  let container: Size | null = null;
  let content: Size | null = null;
  let insets: Insets = { top: 0, bottom: 0 };
  let initialized = false;

  const update = () => {
    if (!container || !content) return false;
    const minX = GUTTER;
    const maxX = Math.max(minX, container.width - content.width - GUTTER);
    const minY = insets.top + GUTTER;
    const maxY = Math.max(minY, container.height - content.height - insets.bottom - GUTTER);
    bounds = { minX, maxX, minY, maxY };
    current = initialized
      ? clamp(current, bounds)
      : { x: maxX, y: Math.min(maxY, minY + 76) };
    initialized = true;
    position.setValue(current);
    return true;
  };

  const responder = PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, gesture) => initialized
      && (Math.abs(gesture.dx) > DRAG_DISTANCE || Math.abs(gesture.dy) > DRAG_DISTANCE),
    onMoveShouldSetPanResponderCapture: (_, gesture) => initialized
      && (Math.abs(gesture.dx) > DRAG_DISTANCE || Math.abs(gesture.dy) > DRAG_DISTANCE),
    onPanResponderGrant: () => { start = current; },
    onPanResponderMove: (_, gesture) => {
      current = clamp({ x: start.x + gesture.dx, y: start.y + gesture.dy }, bounds);
      position.setValue(current);
    },
    onPanResponderTerminationRequest: () => true,
  });

  return {
    panHandlers: responder.panHandlers,
    transform,
    setContainer: (size: Size) => { container = size; return update(); },
    setContent: (size: Size) => { content = size; return update(); },
    setInsets: (nextInsets: Insets) => { insets = nextInsets; return update(); },
  };
}

export function DevScreenInspector() {
  const { colors, styles } = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const segments = useSegments();
  const params = useGlobalSearchParams() as DevRouteParams;
  const routeKey = segments.join('/');
  const screen = useMemo(() => resolveDevScreen(routeKey, pathname), [pathname, routeKey]);
  const aiContext = useMemo(
    () => createAiScreenContext(screen, pathname, params),
    [params, pathname, screen],
  );
  const [dragController] = useState(createInspectorDragController);
  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<'context' | 'file' | null>(null);
  const paramEntries = Object.entries(params).filter(([, value]) => value != null);

  useEffect(() => {
    dragController.setInsets({ top: insets.top, bottom: insets.bottom });
  }, [dragController, insets.bottom, insets.top]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 1_800);
    return () => clearTimeout(timer);
  }, [copied]);

  const handleContainerLayout = ({ nativeEvent }: LayoutChangeEvent) => {
    const { width, height } = nativeEvent.layout;
    if (dragController.setContainer({ width, height })) setReady(true);
  };
  const handleContentLayout = ({ nativeEvent }: LayoutChangeEvent) => {
    const { width, height } = nativeEvent.layout;
    if (dragController.setContent({ width, height })) setReady(true);
  };
  const copyContext = async () => {
    await Clipboard.setStringAsync(aiContext);
    setCopied('context');
  };
  const copyMainFile = async () => {
    await Clipboard.setStringAsync(absoluteSourcePath(screen.screen.file));
    setCopied('file');
  };

  return (
    <>
      <View
        pointerEvents="box-none"
        onLayout={handleContainerLayout}
        style={styles.overlay}>
        <Animated.View
          pointerEvents={ready ? 'auto' : 'none'}
          onLayout={handleContentLayout}
          {...dragController.panHandlers}
          style={[styles.floatingPosition, { opacity: ready ? 1 : 0, transform: dragController.transform }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open developer screen inspector for ${screen.name}`}
            accessibilityHint="Tap for source files or drag to reposition"
            onPress={() => setOpen(true)}
            style={({ pressed }) => [styles.floatingButton, pressed && styles.pressed]}>
            <View style={styles.devIcon}><Code2 size={18} color={colors.white} strokeWidth={2.5} /></View>
            <View style={styles.floatingCopy}>
              <Text style={styles.devLabel}>DEV SCREEN</Text>
              <Text numberOfLines={1} style={styles.screenName}>{screen.name}</Text>
            </View>
          </Pressable>
        </Animated.View>
      </View>

      <Modal
        animationType="fade"
        transparent
        statusBarTranslucent
        visible={open}
        onRequestClose={() => setOpen(false)}>
        <View style={styles.modalRoot}>
          <Pressable accessibilityLabel="Close developer inspector" onPress={() => setOpen(false)} style={styles.backdrop} />
          <SafeAreaView edges={['bottom']} style={styles.sheetSafe}>
            <View style={styles.sheet}>
              <View style={styles.sheetHeader}>
                <View style={styles.sheetTitleRow}>
                  <View style={styles.headerIcon}><Code2 size={20} color={colors.primary} /></View>
                  <View style={styles.headerCopy}>
                    <Text style={styles.sheetEyebrow}>DEVELOPER SCREEN INSPECTOR</Text>
                    <Text numberOfLines={1} style={styles.sheetTitle}>{screen.name}</Text>
                  </View>
                </View>
                <Pressable accessibilityLabel="Close" onPress={() => setOpen(false)} style={styles.closeButton}>
                  <X size={20} color={colors.ink} />
                </Pressable>
              </View>

              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sheetContent}>
                <View style={styles.routeCard}>
                  <Text style={styles.cardLabel}>CURRENT ROUTE</Text>
                  <Text selectable style={styles.routeText}>{pathname}</Text>
                  <Text selectable style={styles.segmentText}>{routeKey || '(root)'}</Text>
                  {paramEntries.length ? (
                    <View style={styles.params}>
                      {paramEntries.map(([key, value]) => (
                        <Text key={key} selectable style={styles.paramText}>
                          {key}: {Array.isArray(value) ? value.join(', ') : value}
                        </Text>
                      ))}
                    </View>
                  ) : null}
                </View>

                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>Main screen component</Text>
                  <Pressable onPress={() => void copyMainFile()} style={styles.smallCopyButton}>
                    {copied === 'file' ? <Check size={15} color={colors.secondary} /> : <Copy size={15} color={colors.primary} />}
                    <Text style={[styles.smallCopyText, copied === 'file' && styles.copiedText]}>
                      {copied === 'file' ? 'Copied' : 'Copy path'}
                    </Text>
                  </Pressable>
                </View>
                <View style={styles.fileCard}>
                  <Text style={styles.fileName}>{screen.screen.name}</Text>
                  <Text selectable style={styles.filePath}>{absoluteSourcePath(screen.screen.file)}</Text>
                </View>

                <Text style={styles.sectionTitle}>Route entry file</Text>
                <View style={styles.fileCard}>
                  <Text style={styles.fileName}>Expo Router entry</Text>
                  <Text selectable style={styles.filePath}>{absoluteSourcePath(screen.routeFile)}</Text>
                </View>

                <Text style={styles.sectionTitle}>Important components on this screen</Text>
                {screen.components.length ? screen.components.map((item) => (
                  <View key={`${item.name}-${item.file}`} style={styles.componentRow}>
                    <View style={styles.componentDot} />
                    <View style={styles.componentCopy}>
                      <Text style={styles.componentName}>{item.name}</Text>
                      <Text selectable style={styles.componentPath}>{absoluteSourcePath(item.file)}</Text>
                    </View>
                  </View>
                )) : (
                  <View style={styles.emptyComponents}>
                    <Text style={styles.emptyText}>No child component metadata is registered for this route yet.</Text>
                  </View>
                )}

                <View style={styles.tipCard}>
                  <Text style={styles.tipTitle}>How to use this with an AI agent</Text>
                  <Text style={styles.tipText}>Copy the screen context, paste it into your request, then write the change you want after “Requested change”.</Text>
                </View>
                <Pressable onPress={() => void copyContext()} style={({ pressed }) => [styles.copyButton, pressed && styles.pressed]}>
                  {copied === 'context'
                    ? <Check size={19} color={colors.white} />
                    : <ClipboardCopy size={19} color={colors.white} />}
                  <Text style={styles.copyButtonText}>{copied === 'context' ? 'Screen context copied' : 'Copy AI screen context'}</Text>
                </Pressable>
              </ScrollView>
            </View>
          </SafeAreaView>
        </View>
      </Modal>
    </>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  overlay: { position: 'absolute', inset: 0, zIndex: 900 },
  floatingPosition: { position: 'absolute', left: 0, top: 0, width: 172 },
  floatingButton: { minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 7, paddingRight: 13, borderWidth: 1, borderColor: colors.primary, borderRadius: radius.pill, backgroundColor: colors.surface, ...shadow.card },
  pressed: { opacity: 0.86, transform: [{ scale: 0.98 }] },
  devIcon: { width: 39, height: 39, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: colors.primary },
  floatingCopy: { flex: 1 },
  devLabel: { color: colors.primary, fontSize: 8, fontWeight: '900', letterSpacing: 0.8 },
  screenName: { color: colors.ink, fontSize: 12, fontWeight: '800', marginTop: 2 },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(5,9,20,0.58)' },
  sheetSafe: { maxHeight: '88%', backgroundColor: colors.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  sheet: { maxHeight: '100%', backgroundColor: colors.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: 'hidden' },
  sheetHeader: { minHeight: 78, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 18, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  sheetTitleRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 11 },
  headerIcon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.primarySoft },
  headerCopy: { flex: 1 },
  sheetEyebrow: { color: colors.primary, fontSize: 8, fontWeight: '900', letterSpacing: 0.8 },
  sheetTitle: { color: colors.ink, fontSize: 19, fontWeight: '900', marginTop: 3 },
  closeButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: colors.canvas },
  sheetContent: { padding: 18, paddingBottom: 28 },
  routeCard: { padding: 14, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.canvas },
  cardLabel: { color: colors.inkMuted, fontSize: 8, fontWeight: '900', letterSpacing: 0.8 },
  routeText: { color: colors.ink, fontSize: 15, fontWeight: '900', marginTop: 6 },
  segmentText: { color: colors.primary, fontSize: 10, fontWeight: '700', marginTop: 4 },
  params: { gap: 3, marginTop: 9, paddingTop: 9, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  paramText: { color: colors.inkMuted, fontSize: 10 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 20, marginBottom: 9 },
  sectionTitle: { color: colors.ink, fontSize: 13, fontWeight: '900', marginTop: 20, marginBottom: 9 },
  smallCopyButton: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 7, borderRadius: radius.pill, backgroundColor: colors.primarySoft },
  smallCopyText: { color: colors.primary, fontSize: 9, fontWeight: '800' },
  copiedText: { color: colors.secondary },
  fileCard: { padding: 13, borderLeftWidth: 3, borderLeftColor: colors.primary, borderRadius: radius.sm, backgroundColor: colors.canvas },
  fileName: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  filePath: { color: colors.inkMuted, fontSize: 9, lineHeight: 14, marginTop: 5 },
  componentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  componentDot: { width: 8, height: 8, marginTop: 4, borderRadius: 4, backgroundColor: colors.secondary },
  componentCopy: { flex: 1 },
  componentName: { color: colors.ink, fontSize: 11, fontWeight: '800' },
  componentPath: { color: colors.inkMuted, fontSize: 8, lineHeight: 12, marginTop: 3 },
  emptyComponents: { padding: 14, borderRadius: radius.sm, backgroundColor: colors.canvas },
  emptyText: { color: colors.inkMuted, fontSize: 10, lineHeight: 15 },
  tipCard: { padding: 14, marginTop: 20, borderRadius: radius.md, backgroundColor: colors.primarySoft },
  tipTitle: { color: colors.primary, fontSize: 12, fontWeight: '900' },
  tipText: { color: colors.inkMuted, fontSize: 10, lineHeight: 16, marginTop: 5 },
  copyButton: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 14, borderRadius: radius.md, backgroundColor: colors.primary },
  copyButtonText: { color: colors.white, fontSize: 12, fontWeight: '900' },
});
