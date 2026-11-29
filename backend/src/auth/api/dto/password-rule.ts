// Regla de contrasena compartida por el registro publico y el reset del panel root.
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/;
export const PASSWORD_MESSAGE =
    'La contraseña debe contener al menos una mayúscula, una minúscula, un número y un carácter especial';
