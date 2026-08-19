import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS_KEY, ROLES_KEY } from '../decorators/auth.decorators';
import { AuthUser } from '../decorators/current-user.decorator';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const perms = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const roles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!perms?.length && !roles?.length) return true;
    const user = context.switchToHttp().getRequest().user as AuthUser;
    if (!user) throw new ForbiddenException('FORBIDDEN');
    if (user.roles?.includes('super_admin')) return true;
    if (roles?.length && !roles.some((r) => user.roles?.includes(r))) {
      throw new ForbiddenException('ROLE_DENIED');
    }
    if (perms?.length && !perms.every((p) => user.permissions?.includes(p))) {
      throw new ForbiddenException('PERMISSION_DENIED');
    }
    return true;
  }
}
