import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiResponse,
} from '@nestjs/swagger';
import { createReadStream } from 'fs';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { GradingRunsService } from './grading-runs.service';
import {
  GradingRunGroupsQueryDto,
  GradingRunsFilterQueryDto,
  GradingRunsListQueryDto,
  GradingRunsScopeQueryDto,
} from './dto/grading-runs-query.dto';
import {
  GradingHealthDto,
  GradingRunDetailDto,
  GradingRunGroupDto,
  GradingRunListResponseDto,
  GradingRunsSummaryDto,
  RerunRunResponseDto,
  RerunLatestDto,
  RerunLatestResponseDto,
  SubmissionDetailDto,
} from './dto/grading-run.dto';

// Access is checked in the service: teachers and TAs see runs in their own courses only
@Controller('grading-runs')
export class GradingRunsController {
  constructor(private readonly gradingRunsService: GradingRunsService) {}

  @Get()
  @ApiOperation({
    summary: 'List grading runs, newest first',
    description:
      'Teachers and TAs only. Filter by course, assignment, step, status, trigger, time range or student. Paginate with nextCursor.',
  })
  @ApiResponse({ status: 200, type: GradingRunListResponseDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  list(
    @CurrentUser() user: JwtPayload,
    @Query() query: GradingRunsListQueryDto,
  ): Promise<GradingRunListResponseDto> {
    return this.gradingRunsService.list(user, query);
  }

  @Get('summary')
  @ApiOperation({
    summary:
      'Counts, median queue wait and grading time, and the steps failing most, for the same filters as the list (except status, which is ignored so every status is counted)',
  })
  @ApiResponse({ status: 200, type: GradingRunsSummaryDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  summary(
    @CurrentUser() user: JwtPayload,
    @Query() query: GradingRunsFilterQueryDto,
  ): Promise<GradingRunsSummaryDto> {
    return this.gradingRunsService.summary(user, query);
  }

  @Get('groups')
  @ApiOperation({
    summary:
      'How grading stands per assignment or step, most recently graded first',
    description:
      "Counts the latest run of each student's latest attempt, so grading the same work again doesn't add to the totals.",
  })
  @ApiResponse({ status: 200, type: [GradingRunGroupDto] })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  groups(
    @CurrentUser() user: JwtPayload,
    @Query() query: GradingRunGroupsQueryDto,
  ): Promise<GradingRunGroupDto[]> {
    return this.gradingRunsService.groups(user, query);
  }

  @Get('health')
  @ApiOperation({
    summary:
      'Whether grading is running: workers online, and queued/running runs in scope',
  })
  @ApiResponse({ status: 200, type: GradingHealthDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  health(
    @CurrentUser() user: JwtPayload,
    @Query() query: GradingRunsScopeQueryDto,
  ): Promise<GradingHealthDto> {
    return this.gradingRunsService.health(user, query);
  }

  @Post('rerun-latest')
  @ApiOperation({
    summary: "Re-run grading for each student's latest submission on a step",
    description:
      "For after fixing or changing a grader, to bring everyone's score up to date. Uses the current grader; students are not charged extra attempts. Latest submissions still being graded are listed as skipped.",
  })
  @ApiResponse({ status: 201, type: RerunLatestResponseDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  rerunLatest(
    @CurrentUser() user: JwtPayload,
    @Body() body: RerunLatestDto,
  ): Promise<RerunLatestResponseDto> {
    return this.gradingRunsService.rerunLatest(user, body.stepId);
  }

  @Post(':id/rerun')
  @ApiOperation({
    summary: "Grade this run's submission again with the current grader",
    description:
      'Creates a new run for the same submission. The student is not charged an extra attempt.',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 201, type: RerunRunResponseDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  @ApiResponse({
    status: 409,
    description:
      'The step is not autograded, or the submission is still being graded',
    type: ErrorResponseDto,
  })
  @ApiResponse({ status: 503, type: ErrorResponseDto })
  rerunRun(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<RerunRunResponseDto> {
    return this.gradingRunsService.rerunRun(user, id);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'One grading run, including its output and logs',
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiResponse({ status: 200, type: GradingRunDetailDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  detail(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<GradingRunDetailDto> {
    return this.gradingRunsService.detail(user, id);
  }

  @Get('submissions/:submissionId')
  @ApiOperation({
    summary: 'One submission with all of its grading runs',
    description:
      "Includes the student's other submissions on the same step. Teachers and TAs of the course only.",
  })
  @ApiParam({ name: 'submissionId', type: Number })
  @ApiResponse({ status: 200, type: SubmissionDetailDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  submissionDetail(
    @CurrentUser() user: JwtPayload,
    @Param('submissionId', ParseIntPipe) submissionId: number,
  ): Promise<SubmissionDetailDto> {
    return this.gradingRunsService.submissionDetail(user, submissionId);
  }

  @Get('submissions/:submissionId/file')
  @ApiOperation({ summary: "Download a submission's uploaded file" })
  @ApiParam({ name: 'submissionId', type: Number })
  @ApiProduces('application/octet-stream')
  @ApiResponse({ status: 200, description: 'The uploaded file' })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  async submissionUploadFile(
    @CurrentUser() user: JwtPayload,
    @Param('submissionId', ParseIntPipe) submissionId: number,
  ): Promise<StreamableFile> {
    const file = await this.gradingRunsService.submissionUploadFile(
      user,
      submissionId,
    );
    return new StreamableFile(createReadStream(file.filePath), {
      type: file.mimeType,
      disposition: `attachment; filename="${file.downloadName.replace(/[^ -~]|"/g, '_')}"`,
    });
  }

  @Get(':id/files/submission')
  @ApiOperation({
    summary: "Download the student's uploaded file for this run",
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiProduces('application/octet-stream')
  @ApiResponse({ status: 200, description: 'The uploaded file' })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  async submissionFile(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<StreamableFile> {
    const file = await this.gradingRunsService.submissionFile(user, id);
    return new StreamableFile(createReadStream(file.filePath), {
      type: file.mimeType,
      disposition: `attachment; filename="${file.downloadName.replace(/[^ -~]|"/g, '_')}"`,
    });
  }

  @Get(':id/files/activity')
  @ApiOperation({
    summary: "Download this run's activity log (gzipped strace output)",
  })
  @ApiParam({ name: 'id', type: Number })
  @ApiProduces('application/gzip')
  @ApiResponse({ status: 200, description: 'The gzipped log' })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  async activityFile(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<StreamableFile> {
    const file = await this.gradingRunsService.activityFile(user, id);
    return new StreamableFile(createReadStream(file.filePath), {
      type: 'application/gzip',
      disposition: `attachment; filename="${file.downloadName}"`,
    });
  }

  @Get(':id/files/grader')
  @ApiOperation({ summary: 'Download the grading file this run used' })
  @ApiParam({ name: 'id', type: Number })
  @ApiProduces('application/zip')
  @ApiResponse({ status: 200, description: 'The zip file' })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  async graderFile(
    @CurrentUser() user: JwtPayload,
    @Param('id', ParseIntPipe) id: number,
  ): Promise<StreamableFile> {
    const file = await this.gradingRunsService.graderFile(user, id);
    return new StreamableFile(createReadStream(file.filePath), {
      type: 'application/zip',
      disposition: `attachment; filename="${file.downloadName}"`,
    });
  }
}
