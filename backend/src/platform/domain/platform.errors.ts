import { ForbiddenException, NotFoundException } from "@nestjs/common";

export const platformUserNotFound = () =>
    new NotFoundException({ statusCode: 404, message: 'User not found', error: 'Not Found', code: 'USER_NOT_FOUND' });

export const userIsRoot = () =>
    new ForbiddenException({
        statusCode: 403,
        message: 'The password of a platform root cannot be reset from the panel',
        error: 'Forbidden',
        code: 'USER_IS_ROOT',
    });
