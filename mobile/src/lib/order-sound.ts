import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

import type { SoundPlayer, SoundState } from '@/lib/sound-rules';

const BEEP = require('@/assets/sounds/beep.wav');

/** Aviso sonoro en Android/iOS con expo-audio: un wav corto de dos tonos. */
export function createSoundPlayer(): SoundPlayer {
  let player: AudioPlayer | null = null;
  let enabled = true;
  let disposed = false;

  // Si el modo de audio no se puede configurar, el aviso simplemente no suena.
  void setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  try {
    player = createAudioPlayer(BEEP);
  } catch {
    player = null;
  }

  const state = (): SoundState => (enabled && player && !disposed ? 'on' : 'off');

  const beep = () => {
    if (!player) return;
    try {
      void player
        .seekTo(0)
        .then(() => player?.play())
        .catch(() => {});
    } catch {
      // Reproducir nunca rompe la pantalla.
    }
  };

  return {
    state,
    async toggle() {
      if (disposed || !player) return 'off';
      if (enabled) {
        enabled = false;
        try {
          player.pause();
        } catch {
          // Ya estaba detenido.
        }
        return 'off';
      }
      enabled = true;
      beep();
      return 'on';
    },
    async play() {
      if (disposed || !enabled) return;
      beep();
    },
    subscribe() {
      // En nativo el estado solo cambia por acciones propias.
      return () => {};
    },
    dispose() {
      disposed = true;
      const current = player;
      player = null;
      try {
        current?.release();
      } catch {
        // Ya liberado.
      }
    },
  };
}
