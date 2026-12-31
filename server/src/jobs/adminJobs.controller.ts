import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { PlatformViewers, Roles } from '../auth/roles.decorator';
import { Role } from '../users/enums/role.enum';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { AdminJobsService, toJobRunDto } from './adminJobs.service';
import {
  JobRunDto,
  JobRunListResponseDto,
  JobRunsQueryDto,
  PlatformJobDto,
  UpdatePlatformJobDto,
} from './dto/jobs.dto';

@Controller('admin/jobs')
@Roles(Role.PLATFORM_ADMIN)
export class AdminJobsController {
  constructor(private readonly adminJobsService: AdminJobsService) {}

  @Get()
  @PlatformViewers()
  @ApiOperation({
    summary:
      'Every platform job with its schedule and last run (platform admins and viewers)',
  })
  @ApiResponse({ status: 200, type: [PlatformJobDto] })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  list(): Promise<PlatformJobDto[]> {
    return this.adminJobsService.list();
  }

  @Get(':key')
  @PlatformViewers()
  @ApiOperation({ summary: 'One platform job (platform admins and viewers)' })
  @ApiParam({ name: 'key', type: String })
  @ApiResponse({ status: 200, type: PlatformJobDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  find(@Param('key') key: string): Promise<PlatformJobDto> {
    return this.adminJobsService.find(key);
  }

  @Get(':key/runs')
  @PlatformViewers()
  @ApiOperation({
    summary: "A job's runs, newest first (platform admins and viewers)",
  })
  @ApiParam({ name: 'key', type: String })
  @ApiResponse({ status: 200, type: JobRunListResponseDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  runs(
    @Param('key') key: string,
    @Query() query: JobRunsQueryDto,
  ): Promise<JobRunListResponseDto> {
    return this.adminJobsService.runs(key, query);
  }

  @Post(':key/run')
  @HttpCode(202)
  @ApiOperation({
    summary: 'Start a job now (platform admins only)',
    description:
      'Returns once the run has started. Its status is RUNNING until it finishes.',
  })
  @ApiParam({ name: 'key', type: String })
  @ApiResponse({ status: 202, type: JobRunDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  @ApiResponse({
    status: 409,
    type: ErrorResponseDto,
    description: 'The job is already running',
  })
  async runNow(
    @Param('key') key: string,
    @CurrentUser() user: JwtPayload,
  ): Promise<JobRunDto> {
    return toJobRunDto(await this.adminJobsService.runNow(key, user));
  }

  @Patch(':key')
  @ApiOperation({
    summary:
      "Turn a job's schedule on or off, or change how often it runs (platform admins only)",
  })
  @ApiParam({ name: 'key', type: String })
  @ApiResponse({ status: 200, type: PlatformJobDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  update(
    @Param('key') key: string,
    @Body() dto: UpdatePlatformJobDto,
  ): Promise<PlatformJobDto> {
    return this.adminJobsService.update(key, dto);
  }
}
