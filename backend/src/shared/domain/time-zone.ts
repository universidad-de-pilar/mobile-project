// Intl rechaza zonas desconocidas al construir el formateador; acepta alias IANA validos.
export const isValidTimeZone = (tz: string): boolean => {
    try {
        new Intl.DateTimeFormat('en-US', { timeZone: tz });
        return true;
    } catch {
        return false;
    }
};
