import { Body, Controller, Get, Headers, Param, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/auth.decorators';
import { PaymentsService } from '../payments/payments.service';
import { AffiliatesService } from '../affiliates/affiliates.service';

@ApiTags('public')
@SkipThrottle()
@Controller()
export class PublicController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly affiliates: AffiliatesService,
  ) {}

  @Public()
  @Get('health')
  health() {
    return { ok: true, name: process.env.APP_NAME || 'CloudWing', ts: new Date().toISOString() };
  }

  @Public()
  @Post('payments/callback/:gateway')
  callback(
    @Param('gateway') gateway: string,
    @Query() query: Record<string, string>,
    @Body() body: Record<string, string>,
    @Headers() headers: Record<string, string>,
    @Req() req: Request,
  ) {
    const raw = typeof req.body === 'string' ? req.body : JSON.stringify(body || {});
    return this.payments.handleCallback(gateway, { ...query, ...body }, raw, headers);
  }

  @Public()
  @Get('r/:code')
  async ref(@Param('code') code: string, @Req() req: Request) {
    await this.affiliates.track(code, req.ip, req.headers['user-agent'], req.headers.referer);
    return { ok: true, code };
  }
}
