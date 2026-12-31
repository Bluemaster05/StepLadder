import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { PlatformViewers, Roles } from '../auth/roles.decorator';
import { Role } from '../users/enums/role.enum';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { AdminLogsService } from './adminLogs.service';
import { LoggingSettingsService } from './loggingSettings.service';
import { AppLogsQueryDto, RequestLogsQueryDto } from './dto/logs-query.dto';
import {
  AppLogDetailDto,
  AppLogListResponseDto,
  RequestLogDetailDto,
  RequestLogListResponseDto,
} from './dto/logs.dto';
import {
  LoggingSettingsDto,
  UpdateLoggingSettingsDto,
} from './dto/logging-settings.dto';

@Controller('admin/logs')
@Roles(Role.PLATFORM_ADMIN)
export class AdminLogsController {
  constructor(
    private readonly adminLogsService: AdminLogsService,
    private readonly loggingSettingsService: LoggingSettingsService,
  ) {}

  @Get('requests')
  @PlatformViewers()
  @ApiOperation({
    summary:
      'List recorded API requests, newest first (platform admins and viewers)',
    description:
      'Which requests are recorded depends on the request log mode. Paginate with nextCursor.',
  })
  @ApiResponse({ status: 200, type: RequestLogListResponseDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  listRequests(
    @Query() query: RequestLogsQueryDto,
  ): Promise<RequestLogListResponseDto> {
    return this.adminLogsService.listRequests(query);
  }

  @Get('requests/:id')
  @PlatformViewers()
  @ApiOperation({
    summary:
      'One recorded request with its headers, bodies and the logs it produced (platform admins and viewers)',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, type: RequestLogDetailDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  findRequest(
    @Param('id', ParseIntPipe) id: number,
  ): Promise<RequestLogDetailDto> {
    return this.adminLogsService.findRequest(id);
  }

  @Get('app')
  @PlatformViewers()
  @ApiOperation({
    summary:
      'List errors and warnings from the API and grading workers, newest first (platform admins and viewers)',
  })
  @ApiResponse({ status: 200, type: AppLogListResponseDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  listAppLogs(@Query() query: AppLogsQueryDto): Promise<AppLogListResponseDto> {
    return this.adminLogsService.listAppLogs(query);
  }

  @Get('app/:id')
  @PlatformViewers()
  @ApiOperation({
    summary: 'One log with its stack trace (platform admins and viewers)',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, type: AppLogDetailDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  findAppLog(@Param('id', ParseIntPipe) id: number): Promise<AppLogDetailDto> {
    return this.adminLogsService.findAppLog(id);
  }

  @Get('settings')
  @PlatformViewers()
  @ApiOperation({
    summary: 'Request log mode and log retention (platform admins and viewers)',
  })
  @ApiResponse({ status: 200, type: LoggingSettingsDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  settings(): Promise<LoggingSettingsDto> {
    return this.loggingSettingsService.get();
  }

  @Patch('settings')
  @ApiOperation({
    summary:
      'Change the request log mode or log retention (platform admins only)',
  })
  @ApiResponse({ status: 200, type: LoggingSettingsDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  updateSettings(
    @Body() dto: UpdateLoggingSettingsDto,
  ): Promise<LoggingSettingsDto> {
    return this.loggingSettingsService.update(dto);
  }
}
