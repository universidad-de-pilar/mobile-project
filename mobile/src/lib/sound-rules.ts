/** Estado visible del botón de sonido del tablero y de cocina. */
export type SoundState = 'on' | 'off' | 'blocked';

/** Reproductor del aviso sonoro; cada plataforma lo implementa (Web Audio o expo-audio). */
export type SoundPlayer = {
  state: () => SoundState;
  /** Apaga o enciende el sonido; al encender suena una vez como confirmación. */
  toggle: () => Promise<SoundState>;
  /** Suena si está encendido y el audio está habilitado por el navegador/sistema. */
  play: () => Promise<void>;
  /** Avisa cuando el estado de audio cambia por fuera (p. ej. `statechange` del AudioContext). */
  subscribe: (listener: () => void) => () => void;
  /** Libera los recursos de audio al salir de la pantalla. */
  dispose: () => void;
};

export const SOUND_PREF_KEY = 'mostrador.tablero.sonido';

/** Preferencia web guardada; sin valor o desconocida queda encendida (el navegador decide si bloquea). */
export function parseSoundPref(raw: string | null | undefined): 'on' | 'off' {
  return raw === 'off' ? 'off' : 'on';
}

export const serializeSoundPref = (on: boolean): 'on' | 'off' => (on ? 'on' : 'off');

/** Etiqueta del botón: encendido, apagado o pendiente de un toque para habilitar el audio. */
export function soundButtonLabel(state: SoundState): string {
  if (state === 'on') return 'Sonido activado';
  if (state === 'off') return 'Sonido apagado';
  return 'Activar sonido';
}
