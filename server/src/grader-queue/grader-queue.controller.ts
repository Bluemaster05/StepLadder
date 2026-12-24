import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import {
  GraderQueueQueryDto,
  GraderQueueScopeQueryDto,
} from './dto/grader-queue-query.dto';
import {
  GraderQueueCountsDto,
  GraderQueueDetailDto,
  GraderQueueResponseDto,
} from './dto/grader-queue.dto';
import { GraderQueueService } from './grader-queue.service';

// Access is checked in the service: only work in courses the user teaches or TAs is listed
@Controller('grader-queue')
export class GraderQueueController {
  constructor(private readonly graderQueueService: GraderQueueService) {}

  @Get()
  @ApiOperation({
    summary: "Students' work to grade, one row per student and step",
    description:
      'Only courses the user teaches or TAs. Paginate with nextCursor.',
  })
  @ApiResponse({ status: 200, type: GraderQueueResponseDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  list(
    @CurrentUser() user: JwtPayload,
    @Query() query: GraderQueueQueryDto,
  ): Promise<GraderQueueResponseDto> {
    return this.graderQueueService.list(user, query);
  }

  @Get('counts')
  @ApiOperation({
    summary: 'How many students need grading and have submitted, per step',
  })
  @ApiResponse({ status: 200, type: GraderQueueCountsDto })
  counts(
    @CurrentUser() user: JwtPayload,
    @Query() query: GraderQueueScopeQueryDto,
  ): Promise<GraderQueueCountsDto> {
    return this.graderQueueService.counts(user, query);
  }

  @Get(':solutionId')
  @ApiOperation({ summary: 'One row with its attempts and step' })
  @ApiParam({ name: 'solutionId', type: Number })
  @ApiResponse({ status: 200, type: GraderQueueDetailDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  detail(
    @CurrentUser() user: JwtPayload,
    @Param('solutionId', ParseIntPipe) solutionId: number,
  ): Promise<GraderQueueDetailDto> {
    return this.graderQueueService.detail(user, solutionId);
  }
}
