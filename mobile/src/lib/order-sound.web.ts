import {
  SOUND_PREF_KEY,
  parseSoundPref,
  serializeSoundPref,
  type SoundPlayer,
  type SoundState,
} from '@/lib/sound-rules';

type AudioContextCtor = typeof AudioContext;

function audioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null;
  const scope = window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

function readPref(): boolean {
  try {
    return parseSoundPref(window.localStorage.getItem(SOUND_PREF_KEY)) === 'on';
  } catch {
    return true;
  }
}

function writePref(on: boolean) {
  try {
    window.localStorage.setItem(SOUND_PREF_KEY, serializeSoundPref(on));
  } catch {
    // Sin almacenamiento la preferencia dura lo que la pantalla.
  }
}

/**
 * Aviso sonoro del tablero en web con Web Audio (sin archivos): dos tonos breves.
 * El navegador puede bloquear el audio hasta un toque; el estado queda `blocked`.
 */
export function createSoundPlayer(): SoundPlayer {
  let ctx: AudioContext | null = null;
  let enabled: boolean = readPref();
  let disposed = false;
  const Ctor = audioContextCtor();
  const listeners = new Set<() => void>();

  const notify = () => {
    for (const listener of [...listeners]) {
      try {
        listener();
      } catch {
        // Un suscriptor roto no afecta al audio.
      }
    }
  };

  const onStateChange = () => notify();

  const build = (): AudioContext | null => {
    if (ctx || !Ctor) return ctx;
    try {
      ctx = new Ctor();
      ctx.addEventListener?.('statechange', onStateChange);
    } catch {
      ctx = null;
    }
    return ctx;
  };

  // Se crea al montar para conocer enseguida si el navegador bloquea el audio.
  if (enabled) build();

  const state = (): SoundState => {
    if (disposed || !enabled || !Ctor) return 'off';
    const audio = build();
    if (!audio) return 'off';
    return audio.state === 'running' ? 'on' : 'blocked';
  };

  const beep = (audio: AudioContext) => {
    const start = audio.currentTime + 0.01;
    const master = audio.createGain();
    master.gain.value = 0.3;
    master.connect(audio.destination);
    const tones: [number, number, number][] = [
      [880, 0, 0.12],
      [1175, 0.18, 0.18],
    ];
    let last: OscillatorNode | null = null;
    for (const [freq, offset, duration] of tones) {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start + offset);
      gain.gain.setValueAtTime(0.0001, start + offset);
      gain.gain.exponentialRampToValueAtTime(1, start + offset + 0.01);
      gain.gain.setValueAtTime(1, start + offset + duration - 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + duration);
      osc.connect(gain);
      gain.connect(master);
      osc.start(start + offset);
      osc.stop(start + offset + duration + 0.01);
      last = osc;
    }
    if (last) last.onended = () => master.disconnect();
  };

  return {
    state,
    async toggle() {
      if (disposed) return state();
      if (state() === 'on') {
        enabled = false;
        writePref(false);
        try {
          await ctx?.suspend();
        } catch {
          // Suspender es opcional; el estado ya quedó apagado.
        }
        return 'off';
      }
      enabled = true;
      writePref(true);
      const audio = Ctor ? build() : null;
      if (!audio) return 'off';
      let running = audio.state === 'running';
      if (!running) {
        try {
          await audio.resume();
          running = audio.state === 'running';
        } catch {
          running = false;
        }
      }
      if (!running) return 'blocked';
      try {
        beep(audio);
      } catch {
        return 'blocked';
      }
      return 'on';
    },
    async play() {
      if (disposed || !enabled) return;
      const audio = ctx;
      if (!audio || audio.state !== 'running') return;
      try {
        beep(audio);
      } catch {
        // Un fallo al sonar no interrumpe el tablero.
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose() {
      disposed = true;
      listeners.clear();
      const audio = ctx;
      ctx = null;
      if (audio) {
        try {
          audio.removeEventListener?.('statechange', onStateChange);
          void audio.close().catch(() => {});
        } catch {
          // Ya cerrado.
        }
      }
    },
  };
}
