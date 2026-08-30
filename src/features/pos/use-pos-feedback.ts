import { useAudioPlayer } from 'expo-audio';
import { useCallback } from 'react';

import {
  hapticPosChargePressed,
  hapticPosItemAdded,
  hapticPosQuantityChanged,
} from '@/features/pos/pos-haptics';

type AudioPlayer = ReturnType<typeof useAudioPlayer>;

function replay(player: AudioPlayer): void {
  try {
    void player
      .seekTo(0)
      .then(() => player.play())
      .catch(() => {
        try {
          player.play();
        } catch {
          // Sound feedback is optional and must never interrupt checkout.
        }
      });
  } catch {
    // Sound feedback is optional and must never interrupt checkout.
  }
}

export function usePosFeedback() {
  const addPlayer = useAudioPlayer(require('../../../assets/sounds/pos-add.wav'));
  const minusPlayer = useAudioPlayer(require('../../../assets/sounds/pos-minus.wav'));
  const chargePlayer = useAudioPlayer(require('../../../assets/sounds/pos-charge.wav'));

  const itemAdded = useCallback(() => {
    hapticPosItemAdded();
    replay(addPlayer);
  }, [addPlayer]);

  const quantityChanged = useCallback(
    (delta: number) => {
      hapticPosQuantityChanged();
      replay(delta < 0 ? minusPlayer : addPlayer);
    },
    [addPlayer, minusPlayer],
  );

  const chargePressed = useCallback(() => {
    hapticPosChargePressed();
    replay(chargePlayer);
  }, [chargePlayer]);

  return { itemAdded, quantityChanged, chargePressed };
}
