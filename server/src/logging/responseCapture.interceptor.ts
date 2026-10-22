import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { currentLogContext } from './logContext';

/** Keeps what each handler returned, for the request log. Errors are kept by AllExceptionsFilter. */
@Injectable()
export class ResponseCaptureInterceptor implements NestInterceptor {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    return next.handle().pipe(
      tap((body: unknown) => {
        const audit = currentLogContext()?.audit;
        if (audit) audit.responseBody = body;
      }),
    );
  }
}
