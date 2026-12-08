import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";

// La uq_menu_stores_store es la garantia final: un choque residual entre dos menus se reporta como conflicto.
export class StoreHasMenuError extends Error {}

export const menuNotFound = () =>
    new NotFoundException({ statusCode: 404, message: 'Menu not found', error: 'Not Found', code: 'MENU_NOT_FOUND' });

// Producto de otro tenant o inexistente al reemplazar los items.
export const menuProductNotFound = () =>
    new NotFoundException({ statusCode: 404, message: 'Product not found', error: 'Not Found', code: 'PRODUCT_NOT_FOUND' });

// Categoria de otro tenant o inexistente al reemplazar los items.
export const menuCategoryNotFound = () =>
    new NotFoundException({ statusCode: 404, message: 'Category not found', error: 'Not Found', code: 'CATEGORY_NOT_FOUND' });

export const menuStoreNotFound = () =>
    new NotFoundException({ statusCode: 404, message: 'Store not found', error: 'Not Found', code: 'STORE_NOT_FOUND' });

export const storeHasMenu = () =>
    new ConflictException({ statusCode: 409, message: 'The store already belongs to another menu', error: 'Conflict', code: 'STORE_HAS_MENU' });

// Nombre efectivo (display_name o el del tenant) repetido dentro del menu.
export const menuCategoryNameTaken = () =>
    new ConflictException({ statusCode: 409, message: 'The category name is repeated within the menu', error: 'Conflict', code: 'MENU_CATEGORY_NAME_TAKEN' });

// Errores de forma del cuerpo: 400 sin code, como el resto de las validaciones del proyecto.
export const menuDuplicateCategory = () =>
    new BadRequestException({ statusCode: 400, message: 'A category is repeated in the menu', error: 'Bad Request' });

export const menuDuplicateProduct = () =>
    new BadRequestException({ statusCode: 400, message: 'A product is repeated in the menu', error: 'Bad Request' });

export const menuEmptyCategory = () =>
    new BadRequestException({ statusCode: 400, message: 'A category group has no products', error: 'Bad Request' });

export const menuCategoryMismatch = () =>
    new BadRequestException({ statusCode: 400, message: 'A product does not belong to its category group', error: 'Bad Request' });

export const menuItemLimitReached = () =>
    new BadRequestException({ statusCode: 400, message: 'A menu accepts at most 200 products', error: 'Bad Request' });
