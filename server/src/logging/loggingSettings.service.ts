import { Injectable } from '@nestjs/common';
import { EntityManager, wrap } from '@mikro-orm/postgresql';
import { getPlatformSettings } from '../grader-configs/graderConfigStore';
import { type PlatformSettings } from '../grader-configs/entities/platform-settings.entity';
import { EndpointLimit } from '../performance/entities/endpoint-limit.entity';
import {
  LoggingSettingsDto,
  UpdateLoggingSettingsDto,
} from './dto/logging-settings.dto';

// Every request checks these, so they are cached. Other API processes see a change within this long
const CACHE_MS = 10_000;

/** What decides whether a request is saved. */
export interface RequestLoggingRules extends LoggingSettingsDto {
  // Only endpoints with limits of their own, by endpointKey
  endpointLimits: ReadonlyMap<
    string,
    Pick<EndpointLimit, 'slowRequestMs' | 'flagOverMs'>
  >;
}

export function endpointKey(method: string, route: string): string {
  return `${method} ${route}`;
}

function toDto(settings: PlatformSettings): LoggingSettingsDto {
  return {
    requestLogMode: settings.requestLogMode,
    logRetentionDays: settings.logRetentionDays,
    slowRequestMs: settings.slowRequestMs,
  };
}

@Injectable()
export class LoggingSettingsService {
  // The lookup itself is cached, so requests that miss together share one query
  private cache?: { rules: Promise<RequestLoggingRules>; expiresAt: number };

  constructor(private readonly em: EntityManager) {}

  /** The settings and endpoint limits, up to 10 seconds old. */
  cached(): Promise<RequestLoggingRules> {
    if (this.cache && this.cache.expiresAt > Date.now()) {
      return this.cache.rules;
    }
    const rules = this.loadRules();
    const entry = { rules, expiresAt: Date.now() + CACHE_MS };
    this.cache = entry;
    // Don't keep a failed lookup: the next request tries again
    rules.catch(() => {
      if (this.cache === entry) this.cache = undefined;
    });
    return rules;
  }

  /** Have the next request read the settings and limits again. */
  clearCache() {
    this.cache = undefined;
  }

  private async loadRules(): Promise<RequestLoggingRules> {
    const [settings, limits] = await Promise.all([
      this.get(),
      this.em.fork().find(EndpointLimit, {}),
    ]);
    return {
      ...settings,
      endpointLimits: new Map(
        limits.map((limit) => [endpointKey(limit.method, limit.route), limit]),
      ),
    };
  }

  async get(): Promise<LoggingSettingsDto> {
    return toDto(await getPlatformSettings(this.em.fork()));
  }

  async update(dto: UpdateLoggingSettingsDto): Promise<LoggingSettingsDto> {
    const em = this.em.fork();
    const settings = await getPlatformSettings(em);
    wrap(settings).assign({
      ...(dto.requestLogMode !== undefined && {
        requestLogMode: dto.requestLogMode,
      }),
      ...(dto.logRetentionDays !== undefined && {
        logRetentionDays: dto.logRetentionDays,
      }),
      ...(dto.slowRequestMs !== undefined && {
        slowRequestMs: dto.slowRequestMs,
      }),
    });
    await em.flush();
    this.clearCache();
    return toDto(settings);
  }
}
