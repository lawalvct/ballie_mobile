import { useMemo } from 'react';
import {
  Alert,
  type AlertButton,
  type AlertOptions,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { create } from 'zustand';

import { type ThemeColors, radius, shadow } from '@/theme/tokens';
import { useThemedStyles } from '@/theme/use-theme';

/*
 * React Native Web implements Alert.alert as an empty function, so in a browser
 * every success message, error and confirmation the app shows through Alert
 * silently disappears (and confirmations awaiting a button never answer).
 * On web only, this routes Alert.alert to an in-app dialog with the same title,
 * message, buttons and callbacks. Android and iOS keep their native alerts.
 */

type QueuedAlert = {
  id: number;
  title: string;
  message?: string;
  buttons: AlertButton[];
  options?: AlertOptions;
};

type WebAlertState = {
  queue: QueuedAlert[];
  push: (alert: QueuedAlert) => void;
  shift: () => void;
};

const useWebAlerts = create<WebAlertState>((set) => ({
  queue: [],
  push: (alert) => set((state) => ({ queue: [...state.queue, alert] })),
  shift: () => set((state) => ({ queue: state.queue.slice(1) })),
}));

let nextAlertId = 1;
let installed = false;

export function installWebAlert(): void {
  if (Platform.OS !== 'web' || installed) return;
  installed = true;
  Alert.alert = (title, message, buttons, options) => {
    useWebAlerts.getState().push({
      id: nextAlertId++,
      title,
      message,
      buttons: buttons?.length ? buttons : [{ text: 'OK' }],
      options,
    });
  };
}

export function WebAlertHost() {
  const { styles } = useThemedStyles(createStyles);
  const current = useWebAlerts((state) => state.queue[0]);
  const shift = useWebAlerts((state) => state.shift);
  const cancelButton = useMemo(
    () => current?.buttons.find((button) => button.style === 'cancel'),
    [current],
  );

  if (Platform.OS !== 'web' || !current) return null;

  // Close first, then run the callback: it may open the next alert or navigate.
  const choose = (button?: AlertButton) => {
    shift();
    button?.onPress?.();
  };

  const dismiss = () => {
    if (cancelButton) {
      choose(cancelButton);
      return;
    }
    if (current.options?.cancelable) {
      shift();
      current.options.onDismiss?.();
    }
  };

  return (
    <Modal transparent visible animationType="fade" onRequestClose={dismiss}>
      <Pressable accessibilityLabel="Dismiss" onPress={dismiss} style={styles.backdrop}>
        <Pressable accessibilityRole="alert" onPress={() => {}} style={styles.dialog}>
          <Text style={styles.title}>{current.title}</Text>
          {current.message ? <Text style={styles.message}>{current.message}</Text> : null}
          <View style={styles.actions}>
            {current.buttons.map((button, index) => {
              const isCancel = button.style === 'cancel';
              const isDestructive = button.style === 'destructive';
              const isPrimary = !isCancel && index === current.buttons.length - 1;
              return (
                <Pressable
                  key={`${current.id}-${index}`}
                  accessibilityRole="button"
                  onPress={() => choose(button)}
                  style={({ pressed }) => [
                    styles.action,
                    isPrimary && !isDestructive ? styles.actionPrimary : styles.actionQuiet,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.actionText,
                      isPrimary && !isDestructive && styles.actionTextPrimary,
                      isDestructive && styles.actionTextDestructive,
                    ]}
                  >
                    {button.text ?? 'OK'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: 24,
      backgroundColor: 'rgba(9, 13, 22, 0.55)',
    },
    dialog: {
      width: '100%',
      maxWidth: 360,
      padding: 20,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      ...shadow.card,
    },
    title: { color: colors.ink, fontSize: 17, fontWeight: '800' },
    message: { color: colors.inkMuted, fontSize: 14, lineHeight: 20, marginTop: 8 },
    actions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'flex-end',
      gap: 8,
      marginTop: 18,
    },
    action: {
      minHeight: 40,
      justifyContent: 'center',
      paddingHorizontal: 18,
      borderRadius: radius.pill,
    },
    actionQuiet: { backgroundColor: colors.canvas },
    actionPrimary: { backgroundColor: colors.primary },
    pressed: { opacity: 0.82 },
    actionText: { color: colors.primary, fontSize: 14, fontWeight: '800' },
    actionTextPrimary: { color: colors.white },
    actionTextDestructive: { color: colors.danger },
  });
