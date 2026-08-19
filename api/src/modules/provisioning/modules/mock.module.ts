import { Injectable } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { ModuleResult, ProvisionContext, ServerModule } from './types';

@Injectable()
export class MockServerModule implements ServerModule {
  name = 'mock';

  async createAccount(ctx: ProvisionContext): Promise<ModuleResult> {
    const octet = Number.parseInt(ctx.serviceNo.replace(/\D/g, '').slice(-4) || '1', 10) % 250;
    const ip = `10.8.${(octet % 250) + 1}.${(octet % 250) + 2}`;
    const username = `cw${ctx.serviceNo.slice(-6).toLowerCase()}`;
    const password = ctx.password || randomBytes(8).toString('base64url');
    return {
      success: true,
      username,
      password,
      dedicatedIp: ip,
      assignedIps: [ip],
      moduleData: { provider: 'mock', vmid: 1000 + octet, node: 'mock-node-a', hostname: ctx.hostname || ctx.domain },
      message: 'Mock provisioned',
    };
  }

  async suspendAccount(): Promise<ModuleResult> {
    return { success: true, message: 'suspended' };
  }
  async unsuspendAccount(): Promise<ModuleResult> {
    return { success: true, message: 'unsuspended' };
  }
  async terminateAccount(): Promise<ModuleResult> {
    return { success: true, message: 'terminated' };
  }
  async changePassword(): Promise<ModuleResult> {
    return { success: true, message: 'password-reset' };
  }
  async reboot(): Promise<ModuleResult> {
    return { success: true, message: 'rebooted' };
  }
  async shutdown(): Promise<ModuleResult> {
    return { success: true, message: 'shutdown' };
  }
  async boot(): Promise<ModuleResult> {
    return { success: true, message: 'started' };
  }
  async reinstall(ctx: ProvisionContext): Promise<ModuleResult> {
    return { success: true, message: `reinstalled:${ctx.osTemplate || 'default'}` };
  }
  async changePackage(): Promise<ModuleResult> {
    return { success: true, message: 'resized' };
  }
  async usage(): Promise<Record<string, unknown>> {
    return {
      cpuPercent: 12.5,
      memUsedMb: 512,
      memTotalMb: 2048,
      diskUsedGb: 12,
      diskTotalGb: 40,
      netInGb: 8.2,
      netOutGb: 21.4,
    };
  }
}
