import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/auth.decorators';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthService } from './auth.service';
import { LoginDto, RefreshDto, RegisterDto, ResetDto } from './dto/auth.dto';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 8, ttl: 60000 } })
  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto.email, dto.password, dto.totp);
  }

  @Public()
  @Post('refresh')
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto.refreshToken);
  }

  @Public()
  @Post('logout')
  logout(@Body() dto: RefreshDto) {
    return this.auth.logout(dto.refreshToken);
  }

  @Public()
  @Post('forgot-password')
  forgot(@Body('email') email: string) {
    return this.auth.forgot(email);
  }

  @Public()
  @Post('reset-password')
  reset(@Body() dto: ResetDto) {
    return this.auth.resetPassword(dto.token, dto.password);
  }

  @Public()
  @Post('verify-email')
  verify(@Body('token') token: string) {
    return this.auth.verifyEmail(token);
  }

  @Post('totp/setup')
  totpSetup(@CurrentUser('id') userId: string) {
    return this.auth.totpSetup(userId);
  }

  @Post('totp/enable')
  totpEnable(@CurrentUser('id') userId: string, @Body('code') code: string) {
    return this.auth.totpEnable(userId, code);
  }

  @Post('totp/disable')
  totpDisable(@CurrentUser('id') userId: string, @Body('password') password: string) {
    return this.auth.totpDisable(userId, password);
  }

  @Public()
  @Get('oauth/:provider')
  oauthStart(@Param('provider') provider: string, @Res() res: Response) {
    return res.redirect(this.auth.oauthRedirect(provider));
  }

  @Public()
  @Get('oauth/:provider/callback')
  async oauthCb(
    @Param('provider') provider: string,
    @Query('code') code: string,
    @Res() res: Response,
  ) {
    const tokens = await this.auth.oauthCallback(provider, code);
    const app = process.env.APP_URL || 'http://localhost:5173';
    res.redirect(`${app}/oauth/callback#access=${tokens.accessToken}&refresh=${tokens.refreshToken}`);
  }

  @Get('me')
  me(@CurrentUser('id') userId: string) {
    return this.auth.me(userId);
  }
}
