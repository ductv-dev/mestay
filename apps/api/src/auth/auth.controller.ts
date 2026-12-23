import { loginSchema, type AuthUser, type LoginInput, type LoginResponse } from '@mestay/shared';
import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { AllowWhenReadOnly, CurrentUser, DuringHomeSetup, Public } from '../common/decorators';
import type { RequestUser } from '../common/request-user';
import { ZodPipe } from '../common/zod.pipe';
import { AuthService } from './auth.service';
import { clientInfo } from './guards';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  login(
    @Body(new ZodPipe(loginSchema)) body: LoginInput,
    @Req() req: Request,
  ): Promise<LoginResponse> {
    return this.auth.login(body, clientInfo(req));
  }

  @Get('me')
  @DuringHomeSetup()
  me(@CurrentUser() user: RequestUser): Promise<AuthUser> {
    return this.auth.me(user.id);
  }

  @Post('logout')
  @DuringHomeSetup()
  @AllowWhenReadOnly()
  @HttpCode(204)
  logout(@CurrentUser() user: RequestUser) {
    return this.auth.logout(user);
  }
}
