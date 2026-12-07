import { ConflictException, NotFoundException } from "@nestjs/common";

// La uq_menu_stores_store es la garantia final: un choque residual entre dos menus se reporta como conflicto.
export class StoreHasMenuError extends Error {}

export const menuNotFound = () =>
    new NotFoundException({ statusCode: 404, message: 'Menu not found', error: 'Not Found', code: 'MENU_NOT_FOUND' });

// Producto de otro tenant o inexistente al reemplazar los items.
export const menuProductNotFound = () =>
    new NotFoundException({ statusCode: 404, message: 'Product not found', error: 'Not Found', code: 'PRODUCT_NOT_FOUND' });

export const menuStoreNotFound = () =>
    new NotFoundException({ statusCode: 404, message: 'Store not found', error: 'Not Found', code: 'STORE_NOT_FOUND' });

export const storeHasMenu = () =>
    new ConflictException({ statusCode: 409, message: 'The store already belongs to another menu', error: 'Conflict', code: 'STORE_HAS_MENU' });
