import { BadGatewayException, BadRequestException, ConflictException, ServiceUnavailableException } from "@nestjs/common";

export const mercadopagoNotConfigured = () =>
    new ServiceUnavailableException({
        statusCode: 503,
        message: "Mercado Pago no está configurado en el servidor",
        error: "Service Unavailable",
        code: "MERCADOPAGO_NOT_CONFIGURED",
    });

export const mercadopagoUnavailable = () =>
    new BadGatewayException({
        statusCode: 502,
        message: "Mercado Pago no está disponible en este momento",
        error: "Bad Gateway",
        code: "MERCADOPAGO_UNAVAILABLE",
    });

export const mpAccountAlreadyLinked = () =>
    new ConflictException({
        statusCode: 409,
        message: "Esa cuenta de Mercado Pago ya está conectada a otro comercio",
        error: "Conflict",
        code: "MP_ACCOUNT_ALREADY_LINKED",
    });

// El token se valida al guardarlo: un 401 de users/me significa credencial invalida o revocada.
export const mpInvalidCredentials = () =>
    new BadRequestException({
        statusCode: 400,
        message: "Mercado Pago rechazó el token. Verificá que sea el correcto y esté activo",
        error: "Bad Request",
        code: "MP_INVALID_CREDENTIALS",
    });

// Activar Mercado Pago sin credenciales no tiene sentido: solo se activa cargandolas.
export const mercadopagoRequiresCredentials = () =>
    new BadRequestException({
        statusCode: 400,
        message: "Mercado Pago se activa cargando las credenciales de la cuenta",
        error: "Bad Request",
        code: "MERCADOPAGO_REQUIRES_CREDENTIALS",
    });

export const mercadopagoNotConnected = () =>
    new ConflictException({
        statusCode: 409,
        message: "El comercio no tiene una cuenta de Mercado Pago conectada",
        error: "Conflict",
        code: "MERCADOPAGO_NOT_CONNECTED",
    });

// La conexion existia pero Mercado Pago revoco el token: hay que recargar las credenciales desde el backoffice.
export const mercadopagoDisconnected = () =>
    new ConflictException({
        statusCode: 409,
        message: "La conexión con Mercado Pago se perdió; hay que recargar las credenciales",
        error: "Conflict",
        code: "MP_DISCONNECTED",
    });
