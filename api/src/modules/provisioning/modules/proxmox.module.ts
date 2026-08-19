import { Injectable } from '@nestjs/common';
import axios from 'axios';
import { ModuleResult, ProvisionContext, ServerModule } from './types';

@Injectable()
export class ProxmoxModule implements ServerModule {
  name = 'proxmox';

  private async client(ctx: ProvisionContext) {
    if (!ctx.server) throw new Error('SERVER_NOT_ASSIGNED');
    const proto = ctx.server.secure ? 'https' : 'http';
    const port = ctx.server.port || 8006;
    const base = `${proto}://${ctx.server.hostname}:${port}/api2/json`;
    const { data } = await axios.post(
      `${base}/access/ticket`,
      new URLSearchParams({ username: ctx.server.username || 'root@pam', password: ctx.server.password || '' }),
    );
    return axios.create({
      baseURL: base,
      headers: { CSRFPreventionToken: data.data.CSRFPreventionToken, Cookie: `PVEAuthCookie=${data.data.ticket}` },
    });
  }

  async createAccount(ctx: ProvisionContext): Promise<ModuleResult> {
    const http = await this.client(ctx);
    const node = String(ctx.server?.config?.['node'] || 'pve');
    const vmid = Number(ctx.moduleData['vmid'] || Date.now() % 9000 + 100);
    await http.post(`/nodes/${node}/qemu`, {
      vmid,
      name: ctx.hostname || ctx.serviceNo,
      cores: ctx.config['cpu'] || 2,
      memory: ctx.config['memory'] || 2048,
      ostype: 'l26',
    });
    await http.post(`/nodes/${node}/qemu/${vmid}/status/start`);
    return { success: true, moduleData: { vmid, node }, username: 'root' };
  }

  private async statusAction(ctx: ProvisionContext, action: string): Promise<ModuleResult> {
    const http = await this.client(ctx);
    const node = String(ctx.moduleData['node'] || ctx.server?.config?.['node'] || 'pve');
    const vmid = ctx.moduleData['vmid'];
    await http.post(`/nodes/${node}/qemu/${vmid}/status/${action}`);
    return { success: true, message: action };
  }

  async suspendAccount(ctx: ProvisionContext) {
    return this.statusAction(ctx, 'shutdown');
  }
  async unsuspendAccount(ctx: ProvisionContext) {
    return this.statusAction(ctx, 'start');
  }
  async terminateAccount(ctx: ProvisionContext) {
    const http = await this.client(ctx);
    const node = String(ctx.moduleData['node'] || 'pve');
    await http.delete(`/nodes/${node}/qemu/${ctx.moduleData['vmid']}`);
    return { success: true };
  }
  async changePassword(): Promise<ModuleResult> {
    return { success: true, message: 'set-via-guest-agent' };
  }
  async reboot(ctx: ProvisionContext) {
    return this.statusAction(ctx, 'reboot');
  }
  async shutdown(ctx: ProvisionContext) {
    return this.statusAction(ctx, 'shutdown');
  }
  async boot(ctx: ProvisionContext) {
    return this.statusAction(ctx, 'start');
  }
  async reinstall(ctx: ProvisionContext): Promise<ModuleResult> {
    await this.terminateAccount(ctx);
    return this.createAccount(ctx);
  }
  async changePackage(): Promise<ModuleResult> {
    return { success: true };
  }
}
