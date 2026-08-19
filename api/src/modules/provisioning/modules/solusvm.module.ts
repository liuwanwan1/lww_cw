import { Injectable } from '@nestjs/common';
import axios from 'axios';
import { ModuleResult, ProvisionContext, ServerModule } from './types';

@Injectable()
export class SolusvmModule implements ServerModule {
  name = 'solusvm';

  private async call(ctx: ProvisionContext, action: string, extra: Record<string, string> = {}) {
    if (!ctx.server) throw new Error('SERVER_NOT_ASSIGNED');
    const proto = ctx.server.secure ? 'https' : 'http';
    const url = `${proto}://${ctx.server.hostname}:${ctx.server.port || 5656}/api/admin/command.php`;
    const params = new URLSearchParams({
      id: ctx.server.username || '',
      key: ctx.server.accessHash || ctx.server.password || '',
      action,
      ...extra,
    });
    const { data } = await axios.post(url, params);
    return String(data);
  }

  async createAccount(ctx: ProvisionContext): Promise<ModuleResult> {
    const res = await this.call(ctx, 'vserver-create', {
      type: 'kvm',
      node: String(ctx.server?.config?.['node'] || '1'),
      hostname: ctx.hostname || ctx.serviceNo,
      template: ctx.osTemplate || 'linux',
    });
    return { success: res.includes('success') || res.includes('<status>success'), moduleData: { raw: res } };
  }
  async suspendAccount(ctx: ProvisionContext) {
    await this.call(ctx, 'vserver-suspend', { vserverid: String(ctx.moduleData['vserverid'] || '') });
    return { success: true };
  }
  async unsuspendAccount(ctx: ProvisionContext) {
    await this.call(ctx, 'vserver-unsuspend', { vserverid: String(ctx.moduleData['vserverid'] || '') });
    return { success: true };
  }
  async terminateAccount(ctx: ProvisionContext) {
    await this.call(ctx, 'vserver-terminate', { vserverid: String(ctx.moduleData['vserverid'] || '') });
    return { success: true };
  }
  async changePassword(ctx: ProvisionContext) {
    await this.call(ctx, 'vserver-rootpassword', {
      vserverid: String(ctx.moduleData['vserverid'] || ''),
      rootpassword: ctx.password || '',
    });
    return { success: true };
  }
  async reboot(ctx: ProvisionContext) {
    await this.call(ctx, 'vserver-reboot', { vserverid: String(ctx.moduleData['vserverid'] || '') });
    return { success: true };
  }
  async shutdown(ctx: ProvisionContext) {
    await this.call(ctx, 'vserver-shutdown', { vserverid: String(ctx.moduleData['vserverid'] || '') });
    return { success: true };
  }
  async boot(ctx: ProvisionContext) {
    await this.call(ctx, 'vserver-boot', { vserverid: String(ctx.moduleData['vserverid'] || '') });
    return { success: true };
  }
  async reinstall(ctx: ProvisionContext) {
    await this.call(ctx, 'vserver-rebuild', {
      vserverid: String(ctx.moduleData['vserverid'] || ''),
      template: ctx.osTemplate || 'linux',
    });
    return { success: true };
  }
  async changePackage(): Promise<ModuleResult> {
    return { success: true };
  }
}
