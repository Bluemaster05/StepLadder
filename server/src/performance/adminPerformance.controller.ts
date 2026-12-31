import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import { PlatformViewers, Roles } from '../auth/roles.decorator';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { Role } from '../users/enums/role.enum';
import { AdminPerformanceService } from './adminPerformance.service';
import {
  EndpointLimitsDto,
  EndpointPerformanceDto,
  PerformanceRangeQueryDto,
  RequestPerformanceDto,
  RequestPerformanceQueryDto,
  ServerPerformanceDto,
  UpdateEndpointLimitsDto,
} from './dto/performance.dto';

@Controller('admin/performance')
@Roles(Role.PLATFORM_ADMIN)
export class AdminPerformanceController {
  constructor(private readonly performance: AdminPerformanceService) {}

  @Get('requests')
  @PlatformViewers()
  @ApiOperation({
    summary:
      'Request latency percentiles, overall and over time, for all endpoints or one (platform admins and viewers)',
  })
  @ApiResponse({ status: 200, type: RequestPerformanceDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  requests(
    @Query() query: RequestPerformanceQueryDto,
  ): Promise<RequestPerformanceDto> {
    return this.performance.requests(query);
  }

  @Get('endpoints')
  @PlatformViewers()
  @ApiOperation({
    summary:
      'Latency of each endpoint, most total time first (platform admins and viewers)',
  })
  @ApiResponse({ status: 200, type: [EndpointPerformanceDto] })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  endpoints(
    @Query() query: PerformanceRangeQueryDto,
  ): Promise<EndpointPerformanceDto[]> {
    return this.performance.endpoints(query);
  }

  @Put('limits')
  @ApiOperation({
    summary:
      "Set one endpoint's slow limit and flag limit (platform admins only)",
  })
  @ApiResponse({ status: 200, type: EndpointLimitsDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  updateLimits(
    @Body() dto: UpdateEndpointLimitsDto,
  ): Promise<EndpointLimitsDto> {
    return this.performance.updateLimits(dto);
  }

  @Get('server')
  @PlatformViewers()
  @ApiOperation({
    summary:
      'CPU, memory, event loop delay, database round trip and grading load over time (platform admins and viewers)',
  })
  @ApiResponse({ status: 200, type: ServerPerformanceDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  server(
    @Query() query: PerformanceRangeQueryDto,
  ): Promise<ServerPerformanceDto> {
    return this.performance.server(query);
  }
}
