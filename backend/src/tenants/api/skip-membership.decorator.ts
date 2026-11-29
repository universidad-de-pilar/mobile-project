import { SetMetadata } from '@nestjs/common';

// Omite la validacion de membresia: la ruta opera solo con el usuario del token, sin tenant.
export const SKIP_MEMBERSHIP_KEY = 'skipMembership';
export const SkipMembership = () => SetMetadata(SKIP_MEMBERSHIP_KEY, true);
