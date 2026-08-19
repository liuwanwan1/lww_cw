import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { compare, hash } from 'bcryptjs';
import { JwtService } from '@nestjs/jwt';
import { authenticator } from 'otplib';
import * as QRCode from 'qrcode';
import { decrypt, encrypt, randomToken, sha256 } from '../../common/crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { SequenceService } from '../../common/sequence.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SettingsService } from '../settings/settings.service';

const BCRYPT_ROUNDS = 12;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly seq: SequenceService,
    private readonly notify: NotificationsService,
    private readonly settings: SettingsService,
  ) {}

  async register(dto: {
    email: string;
    password: string;
    contactName?: string;
    companyName?: string;
    phone?: string;
    affiliateCode?: string;
    locale?: string;
  }) {
    const exists = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    if (exists) throw new BadRequestException('EMAIL_TAKEN');
    const passwordHash = await hash(dto.password, BCRYPT_ROUNDS);
    const autoVerify = process.env.NODE_ENV !== 'production';
    let affiliateId: string | undefined;
    if (dto.affiliateCode) {
      const aff = await this.prisma.affiliate.findUnique({ where: { code: dto.affiliateCode } });
      if (aff && aff.status === 'ACTIVE') affiliateId = aff.id;
    }
    const user = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: {
          email: dto.email.toLowerCase(),
          phone: dto.phone,
          passwordHash,
          type: 'CLIENT',
          displayName: dto.contactName,
          locale: dto.locale || 'zh-CN',
          emailVerifiedAt: autoVerify ? new Date() : null,
        },
      });
      const clientNo = await this.seq.next('client', tx);
      await tx.client.create({
        data: {
          userId: u.id,
          clientNo,
          contactName: dto.contactName,
          companyName: dto.companyName,
          referredById: affiliateId,
        },
      });
      if (affiliateId) {
        await tx.affiliate.update({
          where: { id: affiliateId },
          data: { signups: { increment: 1 } },
        });
      }
      return u;
    });
    if (!autoVerify) {
      await this.issueEmailToken(user.id, user.email, 'EMAIL_VERIFY', 'auth.verify');
    }
    return this.issueTokens(user.id);
  }

  async login(email: string, password: string, totp?: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      include: { client: true, roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
    });
    if (!user) throw new BadRequestException('INVALID_CREDENTIALS');
    if (user.status === 'DISABLED') throw new ForbiddenException('ACCOUNT_DISABLED');
    if (user.lockedUntil && user.lockedUntil > new Date()) throw new ForbiddenException('ACCOUNT_LOCKED');
    const ok = await compare(password, user.passwordHash);
    if (!ok) {
      const failed = user.failedLogins + 1;
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLogins: failed,
          lockedUntil: failed >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null,
          status: failed >= 5 ? 'LOCKED' : user.status,
        },
      });
      throw new BadRequestException('INVALID_CREDENTIALS');
    }
    if (user.totpEnabled) {
      if (!totp) {
        return {
          totpRequired: true,
          preAuthToken: this.jwt.sign({ sub: user.id, stage: 'totp' }, { secret: process.env.JWT_ACCESS_SECRET, expiresIn: 300 }),
        };
      }
      const secret = user.totpSecretEnc ? decrypt(user.totpSecretEnc) : '';
      if (!authenticator.check(totp, secret)) throw new BadRequestException('TOTP_INVALID');
    }
    await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLogins: 0, lockedUntil: null, status: 'ACTIVE', lastLoginAt: new Date() },
    });
    return this.issueTokens(user.id);
  }

  async refresh(refreshToken: string) {
    const tokenHash = sha256(refreshToken);
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash } });
    if (!row || row.revokedAt || row.expiresAt < new Date()) {
      throw new ForbiddenException('REFRESH_INVALID');
    }
    await this.prisma.refreshToken.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
    return this.issueTokens(row.userId);
  }

  async logout(refreshToken: string) {
    const tokenHash = sha256(refreshToken);
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { ok: true };
  }

  async forgot(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (user) await this.issueEmailToken(user.id, user.email, 'RESET_PASSWORD', 'auth.reset');
    return { ok: true };
  }

  async resetPassword(token: string, password: string) {
    const row = await this.consumeToken(token, 'RESET_PASSWORD');
    await this.prisma.user.update({
      where: { id: row.userId },
      data: { passwordHash: await hash(password, BCRYPT_ROUNDS) },
    });
    await this.prisma.refreshToken.updateMany({
      where: { userId: row.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { ok: true };
  }

  async verifyEmail(token: string) {
    const row = await this.consumeToken(token, 'EMAIL_VERIFY');
    await this.prisma.user.update({
      where: { id: row.userId },
      data: { emailVerifiedAt: new Date() },
    });
    return { ok: true };
  }

  async totpSetup(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const secret = authenticator.generateSecret();
    const otpauth = authenticator.keyuri(user.email, process.env.APP_NAME || 'CloudWing', secret);
    const qr = await QRCode.toDataURL(otpauth);
    await this.prisma.user.update({
      where: { id: userId },
      data: { totpSecretEnc: encrypt(secret) },
    });
    return { secret, qr, otpauth };
  }

  async totpEnable(userId: string, code: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.totpSecretEnc) throw new BadRequestException('TOTP_NOT_SETUP');
    const secret = decrypt(user.totpSecretEnc);
    if (!authenticator.check(code, secret)) throw new BadRequestException('TOTP_INVALID');
    await this.prisma.user.update({ where: { id: userId }, data: { totpEnabled: true } });
    return { ok: true };
  }

  async totpDisable(userId: string, password: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await compare(password, user.passwordHash))) throw new BadRequestException('INVALID_CREDENTIALS');
    await this.prisma.user.update({
      where: { id: userId },
      data: { totpEnabled: false, totpSecretEnc: null },
    });
    return { ok: true };
  }

  oauthRedirect(provider: string) {
    const app = process.env.API_URL || 'http://localhost:3000';
    const prefix = process.env.API_PREFIX || 'api/v1';
    const redirect = `${app}/${prefix}/auth/oauth/${provider}/callback`;
    if (provider === 'google') {
      const id = process.env.OAUTH_GOOGLE_CLIENT_ID;
      if (!id) throw new BadRequestException('OAUTH_NOT_CONFIGURED');
      const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      u.searchParams.set('client_id', id);
      u.searchParams.set('redirect_uri', redirect);
      u.searchParams.set('response_type', 'code');
      u.searchParams.set('scope', 'openid email profile');
      return u.toString();
    }
    if (provider === 'github') {
      const id = process.env.OAUTH_GITHUB_CLIENT_ID;
      if (!id) throw new BadRequestException('OAUTH_NOT_CONFIGURED');
      const u = new URL('https://github.com/login/oauth/authorize');
      u.searchParams.set('client_id', id);
      u.searchParams.set('redirect_uri', redirect);
      u.searchParams.set('scope', 'user:email');
      return u.toString();
    }
    throw new BadRequestException('OAUTH_PROVIDER_UNSUPPORTED');
  }

  async oauthCallback(provider: string, code: string) {
    const axios = (await import('axios')).default;
    const app = process.env.API_URL || 'http://localhost:3000';
    const prefix = process.env.API_PREFIX || 'api/v1';
    const redirect = `${app}/${prefix}/auth/oauth/${provider}/callback`;
    let email = '';
    let providerUserId = '';
    if (provider === 'google') {
      const tokenRes = await axios.post('https://oauth2.googleapis.com/token', {
        code,
        client_id: process.env.OAUTH_GOOGLE_CLIENT_ID,
        client_secret: process.env.OAUTH_GOOGLE_CLIENT_SECRET,
        redirect_uri: redirect,
        grant_type: 'authorization_code',
      });
      const info = await axios.get('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: { Authorization: `Bearer ${tokenRes.data.access_token}` },
      });
      email = info.data.email;
      providerUserId = info.data.id;
    } else if (provider === 'github') {
      const tokenRes = await axios.post(
        'https://github.com/login/oauth/access_token',
        {
          code,
          client_id: process.env.OAUTH_GITHUB_CLIENT_ID,
          client_secret: process.env.OAUTH_GITHUB_CLIENT_SECRET,
          redirect_uri: redirect,
        },
        { headers: { Accept: 'application/json' } },
      );
      const info = await axios.get('https://api.github.com/user', {
        headers: { Authorization: `Bearer ${tokenRes.data.access_token}` },
      });
      const emails = await axios.get('https://api.github.com/user/emails', {
        headers: { Authorization: `Bearer ${tokenRes.data.access_token}` },
      });
      email = (emails.data as Array<{ email: string; primary: boolean }>).find((e) => e.primary)?.email || info.data.email;
      providerUserId = String(info.data.id);
    } else {
      throw new BadRequestException('OAUTH_PROVIDER_UNSUPPORTED');
    }
    if (!email) throw new BadRequestException('OAUTH_NO_EMAIL');
    let user = await this.prisma.user.findFirst({
      where: { OR: [{ email }, { oauthAccounts: { some: { provider, providerUserId } } }] },
    });
    if (!user) {
      const issued = await this.register({
        email,
        password: randomToken(16),
        contactName: email.split('@')[0],
      });
      user = await this.prisma.user.findUniqueOrThrow({ where: { id: issued.user.id } });
    }
    await this.prisma.oauthAccount.upsert({
      where: { provider_providerUserId: { provider, providerUserId } },
      create: { userId: user.id, provider, providerUserId },
      update: { userId: user.id },
    });
    return this.issueTokens(user.id);
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        client: true,
        roles: { include: { role: true } },
      },
    });
    const { passwordHash, totpSecretEnc, ...safe } = user;
    return safe;
  }

  private async issueEmailToken(userId: string, email: string, type: string, template: string) {
    const token = randomToken(24);
    await this.prisma.verificationToken.create({
      data: {
        userId,
        type,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + 24 * 3600 * 1000),
      },
    });
    const app = process.env.APP_URL || 'http://localhost:5173';
    const link =
      type === 'RESET_PASSWORD' ? `${app}/reset-password?token=${token}` : `${app}/verify-email?token=${token}`;
    await this.notify.sendEmail(email, template, { link, token });
  }

  private async consumeToken(token: string, type: string) {
    const row = await this.prisma.verificationToken.findUnique({ where: { tokenHash: sha256(token) } });
    if (!row || row.type !== type || row.usedAt || row.expiresAt < new Date()) {
      throw new BadRequestException('TOKEN_INVALID');
    }
    await this.prisma.verificationToken.update({ where: { id: row.id }, data: { usedAt: new Date() } });
    return row;
  }

  async issueTokens(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        client: true,
        roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
      },
    });
    const roles = user.roles.map((r) => r.role.slug);
    const permissions = [
      ...new Set(user.roles.flatMap((r) => r.role.permissions.map((p) => p.permission.code))),
    ];
    const payload = {
      sub: user.id,
      email: user.email,
      type: user.type,
      clientId: user.client?.id,
      roles,
      permissions,
    };
    const accessToken = this.jwt.sign(payload);
    const refresh = randomToken(32);
    const days = 7;
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256(refresh),
        expiresAt: new Date(Date.now() + days * 86400 * 1000),
      },
    });
    return {
      accessToken,
      refreshToken: refresh,
      user: {
        id: user.id,
        email: user.email,
        type: user.type,
        displayName: user.displayName,
        totpEnabled: user.totpEnabled,
        clientId: user.client?.id,
        clientNo: user.client?.clientNo,
        balance: user.client?.balance?.toString(),
        currency: user.client?.currency,
        kycStatus: user.client?.kycStatus,
        roles,
        permissions,
      },
    };
  }
}
