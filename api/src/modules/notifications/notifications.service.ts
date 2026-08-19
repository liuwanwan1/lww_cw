import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import axios from 'axios';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class NotificationsService {
  private readonly log = new Logger(NotificationsService.name);
  private transporter: nodemailer.Transporter | null = null;

  constructor(private readonly prisma: PrismaService) {
    if (process.env.SMTP_HOST) {
      this.transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        secure: Number(process.env.SMTP_PORT) === 465,
        auth:
          process.env.SMTP_USER
            ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
            : undefined,
      });
    }
  }

  interpolate(tpl: string, vars: Record<string, string>) {
    return tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? '');
  }

  async sendEmail(to: string, code: string, vars: Record<string, string>, locale = 'zh-CN') {
    const tpl = await this.prisma.emailTemplate.findUnique({
      where: { code_locale: { code, locale } },
    });
    const subject = tpl ? this.interpolate(tpl.subject, vars) : code;
    const body = tpl ? this.interpolate(tpl.body, vars) : JSON.stringify(vars);
    try {
      if (this.transporter) {
        await this.transporter.sendMail({
          from: process.env.SMTP_FROM || 'noreply@localhost',
          to,
          subject,
          html: body.replace(/\n/g, '<br/>'),
        });
      } else {
        this.log.log(`[email:${code}] to=${to} subject=${subject}`);
      }
      await this.prisma.notificationLog.create({
        data: { channel: 'EMAIL', toAddr: to, template: code, payload: vars, status: 'SENT' },
      });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      await this.prisma.notificationLog.create({
        data: { channel: 'EMAIL', toAddr: to, template: code, payload: vars, status: 'FAILED', error: msg },
      });
      this.log.error(msg);
    }
  }

  async inApp(userId: string, title: string, body: string, link?: string) {
    await this.prisma.inAppNotification.create({ data: { userId, title, body, link } });
  }

  async alert(title: string, detail: string) {
    const email = process.env.ALERT_EMAIL;
    if (email) await this.sendEmail(email, 'ops.alert', { title, detail });
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chat = process.env.TELEGRAM_CHAT_ID;
    if (token && chat) {
      try {
        await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, {
          chat_id: chat,
          text: `*${title}*\n${detail}`,
          parse_mode: 'Markdown',
        });
      } catch (e) {
        this.log.error(e);
      }
    }
    this.log.warn(`ALERT ${title}: ${detail}`);
  }
}
