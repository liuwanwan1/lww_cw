import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export type AuthUser = {
  id: string;
  email: string;
  type: 'CLIENT' | 'STAFF';
  clientId?: string;
  permissions: string[];
  roles: string[];
};

export const CurrentUser = createParamDecorator((data: keyof AuthUser | undefined, ctx: ExecutionContext) => {
  const req = ctx.switchToHttp().getRequest();
  const user = req.user as AuthUser;
  return data ? user?.[data] : user;
});
