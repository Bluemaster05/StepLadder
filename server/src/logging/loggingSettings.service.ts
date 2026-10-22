import { Injectable } from '@nestjs/common';
import { EntityManager, wrap } from '@mikro-orm/postgresql';
import { getPlatformSettings } from '../grader-configs/graderConfigStore';
import { RequestLogModeEnum } from './enums/requestLogMode.enum';
import {
  LoggingSettingsDto,
  UpdateLoggingSettingsDto,
} from './dto/logging-settings.dto';

// Every request checks the mode, so it is cached. Other API processes see a change within this long
const MODE_CACHE_MS = 10_000;

@Injectable()
export class LoggingSettingsService {
  // The lookup itself is cached, so requests that miss together share one query
  private cachedMode?: { mode: Promise<RequestLogModeEnum>; expiresAt: number };

  constructor(private readonly em: EntityManager) {}

  requestLogMode(): Promise<RequestLogModeEnum> {
    if (this.cachedMode && this.cachedMode.expiresAt > Date.now()) {
      return this.cachedMode.mode;
    }
    const mode = getPlatformSettings(this.em.fork()).then(
      (settings) => settings.requestLogMode,
    );
    const entry = { mode, expiresAt: Date.now() + MODE_CACHE_MS };
    this.cachedMode = entry;
    // Don't keep a failed lookup: the next request tries again
    mode.catch(() => {
      if (this.cachedMode === entry) this.cachedMode = undefined;
    });
    return mode;
  }

  async get(): Promise<LoggingSettingsDto> {
    const settings = await getPlatformSettings(this.em.fork());
    return {
      requestLogMode: settings.requestLogMode,
      logRetentionDays: settings.logRetentionDays,
    };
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
    });
    await em.flush();
    this.cachedMode = undefined;
    return {
      requestLogMode: settings.requestLogMode,
      logRetentionDays: settings.logRetentionDays,
    };
  }
}
