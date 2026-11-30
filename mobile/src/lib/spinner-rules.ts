/**
 * El spinner gira solo cuando se sabe que el usuario NO pidió reducir el
 * movimiento. Mientras la consulta no resolvió (null) queda estático.
 */
export const shouldAnimateSpinner = (reduceMotion: boolean | null): boolean => reduceMotion === false;
