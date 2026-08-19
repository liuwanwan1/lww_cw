import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest();
    const method = req.method as string;
    if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(method)) {
      return next.handle();
    }
    const user = req.user;
    return next.handle().pipe(
      tap(async () => {
        try {
          await this.prisma.auditLog.create({
            data: {
              userId: user?.id,
              userType: user?.type,
              action: method,
              resource: req.route?.path || req.path,
              resourceId: req.params?.id,
              ip: req.ip,
              userAgent: req.headers['user-agent'],
              payload: {
                params: req.params,
                query: req.query,
              },
            },
          });
        } catch {
          /* audit must not break business */
        }
      }),
    );
  }
}
