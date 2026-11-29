import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { CurrentUserId } from 'src/auth/api/current-user.decorator';
import { RequirePermissions } from 'src/roles/api/require-permissions.decorator';
import { ListPlatformUsersUseCase } from '../application/list-users.use-case';
import { ResetUserPasswordUseCase } from '../application/reset-user-password.use-case';
import { ResetPasswordDto } from './dto/reset-password.dto';

@Controller('users')
export class UsersAdminController {
  constructor(
    private readonly listUsers: ListPlatformUsersUseCase,
    private readonly resetUserPassword: ResetUserPasswordUseCase,
  ) {}

  @Get()
  @RequirePermissions('users:read')
  list() {
    return this.listUsers.execute();
  }

  @Post(':userId/reset-password')
  @HttpCode(200)
  @RequirePermissions('users:update')
  reset(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: ResetPasswordDto,
    @CurrentUserId() actorId: string,
  ) {
    return this.resetUserPassword.execute(userId, dto.password, actorId);
  }
}
