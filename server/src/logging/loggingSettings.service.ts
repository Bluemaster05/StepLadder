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
  private cachedMode?: { mode: RequestLogModeEnum; expiresAt: number };

  constructor(private readonly em: EntityManager) {}

  async requestLogMode(): Promise<RequestLogModeEnum> {
    if (this.cachedMode && this.cachedMode.expiresAt > Date.now()) {
      return this.cachedMode.mode;
    }
    const settings = await getPlatformSettings(this.em.fork());
    this.cachedMode = {
      mode: settings.requestLogMode,
      expiresAt: Date.now() + MODE_CACHE_MS,
    };
    return settings.requestLogMode;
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
