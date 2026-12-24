import {
  DefaultLogger,
  type LogContext,
  type LoggerOptions,
} from '@mikro-orm/core';
import { currentLogContext } from '../logging/logContext';

/**
 * MikroORM's logger, which also adds each query to the request it ran for. MikroORM
 * reports every query here whether or not query logging is on.
 */
export class QueryTimingLogger extends DefaultLogger {
  static override create(this: void, options: LoggerOptions) {
    return new QueryTimingLogger(options);
  }

  override logQuery(context: { query: string } & LogContext) {
    // Transaction statements (begin, commit) arrive without a time
    if (context.took !== undefined) {
      currentLogContext()?.queries?.add(context.query, context.took);
    }
    super.logQuery(context);
  }
}
