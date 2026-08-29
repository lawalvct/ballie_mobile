import * as Haptics from 'expo-haptics';

function safelyTrigger(action: () => Promise<void>): void {
  try {
    void action().catch(() => undefined);
  } catch {
    // Haptics are optional feedback and must never interrupt POS actions.
  }
}

export function hapticPosItemAdded(): void {
  safelyTrigger(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
}

export function hapticPosQuantityChanged(): void {
  safelyTrigger(() => Haptics.selectionAsync());
}

export function hapticPosChargePressed(): void {
  safelyTrigger(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
}
