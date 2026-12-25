import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiResponse } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import {
  CreateSimilarityFlagDto,
  SimilarityCompareFileQueryDto,
  SimilarityCompareQueryDto,
  SimilarityGroupsQueryDto,
  UpdateSimilarityFlagStatusDto,
  UpdateSimilarityGroupStatusDto,
} from './dto/similarity-query.dto';
import {
  SimilarityComparisonDto,
  SimilarityFileComparisonDto,
  SimilarityGroupsDto,
  SimilarityStudentDto,
  SimilaritySummaryDto,
  SimilarityUpdateResultDto,
  SolutionSimilarityDto,
} from './dto/similarity.dto';
import { SimilarityService } from './similarity.service';

// Access is checked in the service: only the course's teacher and TAs get anything
@Controller('similarity')
@ApiResponse({ status: 403, type: ErrorResponseDto })
@ApiResponse({ status: 404, type: ErrorResponseDto })
export class SimilarityController {
  constructor(private readonly similarityService: SimilarityService) {}

  @Get('assignments/:assignmentId/summary')
  @ApiOperation({
    summary: 'Open similarity flags and the last scan, per step',
  })
  @ApiResponse({ status: 200, type: SimilaritySummaryDto })
  summary(
    @CurrentUser() user: JwtPayload,
    @Param('assignmentId', ParseIntPipe) assignmentId: number,
  ): Promise<SimilaritySummaryDto> {
    return this.similarityService.summary(user, assignmentId);
  }

  @Get('assignments/:assignmentId/groups')
  @ApiOperation({
    summary: 'Groups of similar submissions, and students staff flagged',
  })
  @ApiResponse({ status: 200, type: SimilarityGroupsDto })
  groups(
    @CurrentUser() user: JwtPayload,
    @Param('assignmentId', ParseIntPipe) assignmentId: number,
    @Query() query: SimilarityGroupsQueryDto,
  ): Promise<SimilarityGroupsDto> {
    return this.similarityService.groups(user, assignmentId, query);
  }

  @Get('solutions/:solutionId')
  @ApiOperation({ summary: "Flags on one student's work on a step" })
  @ApiResponse({ status: 200, type: SolutionSimilarityDto })
  forSolution(
    @CurrentUser() user: JwtPayload,
    @Param('solutionId', ParseIntPipe) solutionId: number,
  ): Promise<SolutionSimilarityDto> {
    return this.similarityService.forSolution(user, solutionId);
  }

  @Get('compare')
  @ApiOperation({
    summary: 'Compare two submissions on a step, file by file',
  })
  @ApiResponse({ status: 200, type: SimilarityComparisonDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  compare(
    @CurrentUser() user: JwtPayload,
    @Query() query: SimilarityCompareQueryDto,
  ): Promise<SimilarityComparisonDto> {
    return this.similarityService.compare(user, query);
  }

  @Get('compare/file')
  @ApiOperation({ summary: 'Two files with the lines they share' })
  @ApiResponse({ status: 200, type: SimilarityFileComparisonDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  compareFile(
    @CurrentUser() user: JwtPayload,
    @Query() query: SimilarityCompareFileQueryDto,
  ): Promise<SimilarityFileComparisonDto> {
    return this.similarityService.compareFile(user, query);
  }

  @Get('steps/:stepId/students')
  @ApiOperation({ summary: 'Students who submitted on the step' })
  @ApiResponse({ status: 200, type: [SimilarityStudentDto] })
  students(
    @CurrentUser() user: JwtPayload,
    @Param('stepId', ParseIntPipe) stepId: number,
  ): Promise<SimilarityStudentDto[]> {
    return this.similarityService.students(user, stepId);
  }

  @Post('steps/:stepId/flags')
  @ApiOperation({
    summary: 'Flag one submission, or two as similar to each other',
  })
  @ApiResponse({ status: 201, type: SimilarityUpdateResultDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  @ApiResponse({ status: 409, type: ErrorResponseDto })
  createFlag(
    @CurrentUser() user: JwtPayload,
    @Param('stepId', ParseIntPipe) stepId: number,
    @Body() dto: CreateSimilarityFlagDto,
  ): Promise<SimilarityUpdateResultDto> {
    return this.similarityService.createFlag(user, stepId, dto);
  }

  @Post('steps/:stepId/scan')
  @HttpCode(202)
  @ApiOperation({ summary: 'Compare the submissions on a step now' })
  @ApiResponse({ status: 202, description: 'The scan was queued.' })
  @ApiResponse({ status: 503, type: ErrorResponseDto })
  requestScan(
    @CurrentUser() user: JwtPayload,
    @Param('stepId', ParseIntPipe) stepId: number,
  ): Promise<void> {
    return this.similarityService.requestScan(user, stepId);
  }

  @Patch('steps/:stepId/groups/:groupKey/status')
  @ApiOperation({
    summary: 'Confirm, dismiss or reopen a group, or one student in it',
  })
  @ApiResponse({ status: 200, type: SimilarityUpdateResultDto })
  setGroupStatus(
    @CurrentUser() user: JwtPayload,
    @Param('stepId', ParseIntPipe) stepId: number,
    @Param('groupKey', ParseIntPipe) groupKey: number,
    @Body() dto: UpdateSimilarityGroupStatusDto,
  ): Promise<SimilarityUpdateResultDto> {
    return this.similarityService.setGroupStatus(user, stepId, groupKey, dto);
  }

  @Patch('flags/:flagId/status')
  @ApiOperation({ summary: 'Confirm, dismiss or reopen one flag' })
  @ApiResponse({ status: 200, type: SimilarityUpdateResultDto })
  setFlagStatus(
    @CurrentUser() user: JwtPayload,
    @Param('flagId', ParseIntPipe) flagId: number,
    @Body() { status }: UpdateSimilarityFlagStatusDto,
  ): Promise<SimilarityUpdateResultDto> {
    return this.similarityService.setFlagStatus(user, flagId, status);
  }

  @Delete('flags/:flagId')
  @ApiOperation({ summary: 'Take back a flag staff added' })
  @ApiResponse({ status: 200, type: SimilarityUpdateResultDto })
  @ApiResponse({ status: 409, type: ErrorResponseDto })
  removeFlag(
    @CurrentUser() user: JwtPayload,
    @Param('flagId', ParseIntPipe) flagId: number,
  ): Promise<SimilarityUpdateResultDto> {
    return this.similarityService.removeFlag(user, flagId);
  }
}
