import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import {
  GraderQueueQueryDto,
  GraderQueueScopeQueryDto,
  GraderQueueStudentsQueryDto,
  GraderQueueStudentWorkQueryDto,
} from './dto/grader-queue-query.dto';
import {
  GraderQueueCountsDto,
  GraderQueueDetailDto,
  GraderQueueResponseDto,
  GraderQueueStudentsResponseDto,
  GraderQueueStudentWorkDto,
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

  @Get('students')
  @ApiOperation({
    summary: 'Students with how much of their work needs grading',
    description:
      'One row per student and course, in courses the user teaches or TAs.',
  })
  @ApiResponse({ status: 200, type: GraderQueueStudentsResponseDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  students(
    @CurrentUser() user: JwtPayload,
    @Query() query: GraderQueueStudentsQueryDto,
  ): Promise<GraderQueueStudentsResponseDto> {
    return this.graderQueueService.students(user, query);
  }

  @Get('students/:studentId')
  @ApiOperation({ summary: "One student's work on every step of a course" })
  @ApiParam({ name: 'studentId', type: Number })
  @ApiResponse({ status: 200, type: GraderQueueStudentWorkDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  studentWork(
    @CurrentUser() user: JwtPayload,
    @Param('studentId', ParseIntPipe) studentId: number,
    @Query() query: GraderQueueStudentWorkQueryDto,
  ): Promise<GraderQueueStudentWorkDto> {
    return this.graderQueueService.studentWork(user, studentId, query);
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
