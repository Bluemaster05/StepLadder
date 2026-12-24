import { Injectable, NotFoundException } from '@nestjs/common';
import { type FilterQuery } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { AppLog } from './entities/app-log.entity';
import { RequestLog } from './entities/request-log.entity';
import {
  AppLogsQueryDto,
  RequestLogsQueryDto,
  type StatusClass,
} from './dto/logs-query.dto';
import {
  AppLogDetailDto,
  AppLogListItemDto,
  AppLogListResponseDto,
  RequestLogDetailDto,
  RequestLogListItemDto,
  RequestLogListResponseDto,
} from './dto/logs.dto';

const DEFAULT_PAGE_SIZE = 50;
// A request detail shows at most this many logs
const MAX_REQUEST_LOGS = 200;

// For $ilike: match the text literally, anywhere
function containing(text: string): string {
  return `%${text.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

function statusRange(status: StatusClass) {
  const low = Number(status[0]) * 100;
  return { $gte: low, $lt: low + 100 };
}

function createdAtRange(query: { from?: Date; to?: Date }) {
  if (!query.from && !query.to) return undefined;
  return {
    ...(query.from && { $gte: query.from }),
    ...(query.to && { $lt: query.to }),
  };
}

function requestLineOf(meta: Record<string, unknown> | null | undefined) {
  return typeof meta?.request === 'string' ? meta.request : null;
}

function toAppLogListItem(log: AppLog): AppLogListItemDto {
  return {
    id: log.id,
    createdAt: log.createdAt,
    level: log.level,
    source: log.source,
    context: log.context ?? null,
    message: log.message,
    hasStack: Boolean(log.stack),
    requestId: log.requestId ?? null,
    request: requestLineOf(log.meta),
    gradingRunId: log.gradingRunId ?? null,
    submissionId: log.submissionId ?? null,
    processId: log.processId,
  };
}

function toAppLogDetail(
  log: AppLog,
  requestRecorded: boolean,
): AppLogDetailDto {
  return {
    ...toAppLogListItem(log),
    stack: log.stack ?? null,
    meta: log.meta ?? null,
    requestRecorded,
  };
}

function toRequestLogListItem(log: RequestLog): RequestLogListItemDto {
  return {
    id: log.id,
    requestId: log.requestId,
    createdAt: log.createdAt,
    method: log.method,
    path: log.path,
    route: log.route ?? null,
    statusCode: log.statusCode,
    durationMs: log.durationMs,
    flaggedOverMs: log.flaggedOverMs ?? null,
    dbMs: log.dbMs ?? null,
    queryCount: log.queryCount ?? null,
    userId: log.user?.id ?? null,
    userEmail: log.userEmail ?? null,
    userRoles: log.userRoles ?? null,
    errorName: log.errorName ?? null,
    errorMessage: log.errorMessage ?? null,
    errorCount: log.errorCount,
    warnCount: log.warnCount,
  };
}

/** Reads the app log and request log for platform admins. Newest first, paged by id. */
@Injectable()
export class AdminLogsService {
  constructor(private readonly em: EntityManager) {}

  async listRequests(
    query: RequestLogsQueryDto,
  ): Promise<RequestLogListResponseDto> {
    const where: FilterQuery<RequestLog> = {};
    const slowest = query.sort === 'slowest';
    if (query.cursor && !slowest) where.id = { $lt: query.cursor };
    if (query.status) where.statusCode = statusRange(query.status);
    if (query.method) where.method = query.method;
    if (query.path) where.path = { $ilike: containing(query.path) };
    if (query.route) where.route = query.route;
    if (query.minDurationMs !== undefined) {
      where.durationMs = { $gte: query.minDurationMs };
    }
    if (query.user) where.userEmail = { $ilike: containing(query.user) };
    if (query.requestId) where.requestId = query.requestId;
    if (query.flagged) where.flaggedOverMs = { $ne: null };
    if (query.hasLogs) {
      where.$or = [{ errorCount: { $gt: 0 } }, { warnCount: { $gt: 0 } }];
    }
    const createdAt = createdAtRange(query);
    if (createdAt) where.createdAt = createdAt;

    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const rows = await this.em.find(RequestLog, where, {
      orderBy: slowest ? { durationMs: 'desc', id: 'desc' } : { id: 'desc' },
      limit: limit + 1,
    });
    const page = rows.slice(0, limit);
    return {
      items: page.map(toRequestLogListItem),
      nextCursor:
        rows.length > limit && !slowest ? page[page.length - 1].id : null,
    };
  }

  async findRequest(id: number): Promise<RequestLogDetailDto> {
    const log = await this.em.findOne(RequestLog, { id });
    if (!log) {
      throw new NotFoundException(`Request log ${id} not found`);
    }
    const logs = await this.em.find(
      AppLog,
      { requestId: log.requestId },
      { orderBy: { id: 'asc' }, limit: MAX_REQUEST_LOGS },
    );
    return {
      ...toRequestLogListItem(log),
      query: log.query ?? null,
      ip: log.ip ?? null,
      userAgent: log.userAgent ?? null,
      requestHeaders: log.requestHeaders ?? null,
      requestBody: log.requestBody ?? null,
      responseBody: log.responseBody ?? null,
      slowestQueries: log.slowestQueries ?? null,
      logs: logs.map((appLog) => toAppLogDetail(appLog, true)),
    };
  }

  async listAppLogs(query: AppLogsQueryDto): Promise<AppLogListResponseDto> {
    const where: FilterQuery<AppLog> = {};
    if (query.cursor) where.id = { $lt: query.cursor };
    if (query.level) where.level = query.level;
    if (query.source) where.source = query.source;
    if (query.requestId) where.requestId = query.requestId;
    if (query.gradingRunId) where.gradingRunId = query.gradingRunId;
    if (query.search) {
      const pattern = containing(query.search);
      where.$or = [
        { message: { $ilike: pattern } },
        { context: { $ilike: pattern } },
      ];
    }
    const createdAt = createdAtRange(query);
    if (createdAt) where.createdAt = createdAt;

    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const rows = await this.em.find(AppLog, where, {
      orderBy: { id: 'desc' },
      limit: limit + 1,
    });
    const page = rows.slice(0, limit);
    return {
      items: page.map(toAppLogListItem),
      nextCursor: rows.length > limit ? page[page.length - 1].id : null,
    };
  }

  async findAppLog(id: number): Promise<AppLogDetailDto> {
    const log = await this.em.findOne(AppLog, { id });
    if (!log) {
      throw new NotFoundException(`Log ${id} not found`);
    }
    const requestRecorded = log.requestId
      ? (await this.em.count(RequestLog, { requestId: log.requestId })) > 0
      : false;
    return toAppLogDetail(log, requestRecorded);
  }
}
