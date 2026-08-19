import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly log = new Logger('Exception');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse();
    const req = ctx.getRequest();
    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const raw = exception instanceof HttpException ? exception.getResponse() : exception;
    const message =
      typeof raw === 'string'
        ? raw
        : (raw as { message?: string | string[] })?.message || 'INTERNAL_ERROR';
    if (status >= 500) {
      this.log.error(exception);
    }
    res.status(status).json({
      statusCode: status,
      error: Array.isArray(message) ? message[0] : message,
      path: req.url,
      timestamp: new Date().toISOString(),
    });
  }
}
