export type ProvisionContext = {
  serviceId: string;
  serviceNo: string;
  domain?: string | null;
  username?: string | null;
  password?: string | null;
  osTemplate?: string | null;
  hostname?: string | null;
  config: Record<string, unknown>;
  moduleData: Record<string, unknown>;
  productName: string;
  server: {
    hostname: string;
    username?: string | null;
    password?: string | null;
    accessHash?: string | null;
    port?: number | null;
    secure: boolean;
    config?: Record<string, unknown> | null;
  } | null;
};

export type ModuleResult = {
  success: boolean;
  username?: string;
  password?: string;
  dedicatedIp?: string;
  assignedIps?: string[];
  moduleData?: Record<string, unknown>;
  message?: string;
};

export interface ServerModule {
  name: string;
  createAccount(ctx: ProvisionContext): Promise<ModuleResult>;
  suspendAccount(ctx: ProvisionContext): Promise<ModuleResult>;
  unsuspendAccount(ctx: ProvisionContext): Promise<ModuleResult>;
  terminateAccount(ctx: ProvisionContext): Promise<ModuleResult>;
  changePassword(ctx: ProvisionContext): Promise<ModuleResult>;
  reboot(ctx: ProvisionContext): Promise<ModuleResult>;
  shutdown(ctx: ProvisionContext): Promise<ModuleResult>;
  boot(ctx: ProvisionContext): Promise<ModuleResult>;
  reinstall(ctx: ProvisionContext): Promise<ModuleResult>;
  changePackage(ctx: ProvisionContext): Promise<ModuleResult>;
  usage?(ctx: ProvisionContext): Promise<Record<string, unknown>>;
}
