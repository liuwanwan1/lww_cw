import { Injectable } from '@nestjs/common';
import axios from 'axios';
import { ModuleResult, ProvisionContext, ServerModule } from './types';

@Injectable()
export class CpanelModule implements ServerModule {
  name = 'cpanel';

  private url(ctx: ProvisionContext, path: string) {
    if (!ctx.server) throw new Error('SERVER_NOT_ASSIGNED');
    const proto = ctx.server.secure ? 'https' : 'http';
    return `${proto}://${ctx.server.hostname}:${ctx.server.port || 2087}${path}`;
  }

  private auth(ctx: ProvisionContext) {
    const token = ctx.server?.accessHash || ctx.server?.password || '';
    return { Authorization: `whm ${ctx.server?.username}:${token}` };
  }

  async createAccount(ctx: ProvisionContext): Promise<ModuleResult> {
    const username = (ctx.hostname || ctx.serviceNo).replace(/[^a-z0-9]/gi, '').slice(0, 8).toLowerCase();
    const domain = ctx.domain || `${username}.example.com`;
    await axios.get(this.url(ctx, '/json-api/createacct'), {
      headers: this.auth(ctx),
      params: { 'api.version': 1, username, domain, password: ctx.password },
    });
    return { success: true, username, moduleData: { domain } };
  }
  async suspendAccount(ctx: ProvisionContext) {
    await axios.get(this.url(ctx, '/json-api/suspendacct'), {
      headers: this.auth(ctx),
      params: { 'api.version': 1, user: ctx.username },
    });
    return { success: true };
  }
  async unsuspendAccount(ctx: ProvisionContext) {
    await axios.get(this.url(ctx, '/json-api/unsuspendacct'), {
      headers: this.auth(ctx),
      params: { 'api.version': 1, user: ctx.username },
    });
    return { success: true };
  }
  async terminateAccount(ctx: ProvisionContext) {
    await axios.get(this.url(ctx, '/json-api/removeacct'), {
      headers: this.auth(ctx),
      params: { 'api.version': 1, username: ctx.username },
    });
    return { success: true };
  }
  async changePassword(ctx: ProvisionContext) {
    await axios.get(this.url(ctx, '/json-api/passwd'), {
      headers: this.auth(ctx),
      params: { 'api.version': 1, user: ctx.username, password: ctx.password },
    });
    return { success: true };
  }
  async reboot(): Promise<ModuleResult> {
    return { success: true, message: 'hosting-no-reboot' };
  }
  async shutdown(): Promise<ModuleResult> {
    return { success: true };
  }
  async boot(): Promise<ModuleResult> {
    return { success: true };
  }
  async reinstall(): Promise<ModuleResult> {
    return { success: true };
  }
  async changePackage(ctx: ProvisionContext) {
    await axios.get(this.url(ctx, '/json-api/changepackage'), {
      headers: this.auth(ctx),
      params: { 'api.version': 1, user: ctx.username, pkg: ctx.config['package'] },
    });
    return { success: true };
  }
}

@Injectable()
export class DirectAdminModule implements ServerModule {
  name = 'directadmin';

  private async post(ctx: ProvisionContext, path: string, body: Record<string, string>) {
    if (!ctx.server) throw new Error('SERVER_NOT_ASSIGNED');
    const proto = ctx.server.secure ? 'https' : 'http';
    const url = `${proto}://${ctx.server.hostname}:${ctx.server.port || 2222}${path}`;
    const { data } = await axios.post(url, new URLSearchParams(body), {
      auth: { username: ctx.server.username || 'admin', password: ctx.server.password || '' },
    });
    return data;
  }

  async createAccount(ctx: ProvisionContext): Promise<ModuleResult> {
    const username = (ctx.hostname || ctx.serviceNo).replace(/[^a-z0-9]/gi, '').slice(0, 8).toLowerCase();
    await this.post(ctx, '/CMD_API_ACCOUNT_USER', {
      action: 'create',
      username,
      email: `${username}@localhost`,
      passwd: ctx.password || 'ChangeMe_123',
      passwd2: ctx.password || 'ChangeMe_123',
      domain: ctx.domain || `${username}.example.com`,
    });
    return { success: true, username };
  }
  async suspendAccount(ctx: ProvisionContext): Promise<ModuleResult> {
    await this.post(ctx, '/CMD_API_SELECT_USERS', { suspend: 'Suspend', select0: ctx.username || '' });
    return { success: true };
  }
  async unsuspendAccount(ctx: ProvisionContext): Promise<ModuleResult> {
    await this.post(ctx, '/CMD_API_SELECT_USERS', { suspend: 'Unsuspend', select0: ctx.username || '' });
    return { success: true };
  }
  async terminateAccount(ctx: ProvisionContext): Promise<ModuleResult> {
    await this.post(ctx, '/CMD_API_SELECT_USERS', { delete: 'yes', select0: ctx.username || '' });
    return { success: true };
  }
  async changePassword(ctx: ProvisionContext): Promise<ModuleResult> {
    await this.post(ctx, '/CMD_API_USER_PASSWD', { username: ctx.username || '', passwd: ctx.password || '' });
    return { success: true };
  }
  async reboot(): Promise<ModuleResult> {
    return { success: true };
  }
  async shutdown(): Promise<ModuleResult> {
    return { success: true };
  }
  async boot(): Promise<ModuleResult> {
    return { success: true };
  }
  async reinstall(): Promise<ModuleResult> {
    return { success: true };
  }
  async changePackage(): Promise<ModuleResult> {
    return { success: true };
  }
}
