import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { newOrdersToSound } from '@/lib/board-rules';
import { createSoundPlayer } from '@/lib/order-sound';
import { ownOrderIds } from '@/lib/own-orders';
import { soundButtonLabel, type SoundPlayer, type SoundState } from '@/lib/sound-rules';

export type SoundControl = {
  state: SoundState;
  label: string;
  toggle: () => void;
  play: () => void;
};

/**
 * Reproductor del aviso sonoro: vive mientras la pantalla está enfocada (aunque la
 * pestaña quede oculta) y se libera al salir. Escucha `statechange` para reflejar
 * cambios de estado del AudioContext sin depender de un toque.
 */
export function useSoundPlayer(active: boolean): SoundControl {
  const player = useMemo<SoundPlayer | null>(() => (active ? createSoundPlayer() : null), [active]);
  const [, setTick] = useState(0);
  const rerender = useCallback(() => setTick((tick) => tick + 1), []);

  useEffect(() => () => player?.dispose(), [player]);

  useEffect(() => {
    if (!player) return;
    return player.subscribe(rerender);
  }, [player, rerender]);

  const toggle = useCallback(() => {
    if (player) void player.toggle().then(rerender);
  }, [player, rerender]);

  const play = useCallback(() => {
    if (player) void player.play().then(rerender);
  }, [player, rerender]);

  const state: SoundState = player ? player.state() : 'off';
  return { state, label: soundButtonLabel(state), toggle, play };
}

type NewOrderSoundOptions = {
  sound: SoundControl;
  /** Pantalla enfocada: fuera de foco no se decide ni suena nada. */
  active: boolean;
  storeId: string | undefined;
  /** Órdenes de la última carga exitosa; null mientras no hay datos del local. */
  orders: readonly { order_id: string; status: string }[] | null;
  /** Sube en cada carga exitosa; 0 = todavía no cargó. */
  loadSeq: number;
};

/**
 * Aviso sonoro de pedidos nuevos compartido por el tablero y cocina.
 * La primera carga de un local nunca suena; cambiar de local vuelve a sembrar.
 */
export function useNewOrderSound({ sound, active, storeId, orders, loadSeq }: NewOrderSoundOptions) {
  const { play } = sound;
  const seenRef = useRef<{ storeId: string | undefined; seen: Set<string> | null }>({ storeId: undefined, seen: null });

  // Cambiar de local reinicia lo visto: la primera carga del nuevo local no suena.
  useEffect(() => {
    if (seenRef.current.storeId !== storeId) seenRef.current = { storeId, seen: null };
  }, [storeId]);

  useEffect(() => {
    if (!active || !storeId || !orders || loadSeq === 0) return;
    if (seenRef.current.storeId !== storeId) seenRef.current = { storeId, seen: null };
    const decision = newOrdersToSound({ seen: seenRef.current.seen, orders, ownIds: ownOrderIds() });
    seenRef.current.seen = decision.seen;
    if (decision.sound) play();
  }, [active, storeId, orders, loadSeq, play]);
}
