import {
  Body,
  Controller,
  Get,
  HttpCode,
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
import { Roles } from '../auth/roles.decorator';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { PageQueryDto } from '../common/dto/page.dto';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { Role } from '../users/enums/role.enum';
import { AnalyticsService } from './analytics.service';
import { AnalyticsDataService } from './analyticsData.service';
import {
  AnalyticsQueryDto,
  AssignmentAnalyticsDto,
  CourseAnalyticsDto,
  RecordStepActivityDto,
  StepAnalyticsDto,
  TimelineDto,
} from './dto/analytics.dto';

@Controller()
export class AnalyticsController {
  constructor(
    private readonly analytics: AnalyticsService,
    private readonly data: AnalyticsDataService,
  ) {}

  @Get('courses/:id/analytics')
  @Roles(Role.TEACHER)
  @ApiOperation({
    summary: "How a course's published assignments and students are doing",
  })
  @ApiParam({ name: 'id', description: 'The ID of the course', type: Number })
  @ApiResponse({ status: 200, type: CourseAnalyticsDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  course(
    @Param('id', ParseIntPipe) id: number,
    @Query() query: AnalyticsQueryDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<CourseAnalyticsDto> {
    return this.analytics.course(id, user, query.timeZone);
  }

  @Get('assignments/:id/analytics')
  @Roles(Role.TEACHER)
  @ApiOperation({
    summary: 'Grades, attempts, time and progress of an assignment',
    description:
      'For the students enrolled now, without draft steps. Time on a step is what the browser measured, or the time from opening it to handing in when that is longer (students often work in another program). Gaps of over an hour count as time away.',
  })
  @ApiParam({ name: 'id', description: 'The ID of the assignment' })
  @ApiResponse({ status: 200, type: AssignmentAnalyticsDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  assignment(
    @Param('id', ParseIntPipe) id: number,
    @Query() query: AnalyticsQueryDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<AssignmentAnalyticsDto> {
    return this.analytics.assignment(id, user, query.timeZone);
  }

  @Get('assignments/:id/analytics/timeline')
  @Roles(Role.TEACHER)
  @ApiOperation({
    summary: 'When each student handed in each attempt, a page at a time',
  })
  @ApiParam({ name: 'id', description: 'The ID of the assignment' })
  @ApiResponse({ status: 200, type: TimelineDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  timeline(
    @Param('id', ParseIntPipe) id: number,
    @Query() query: PageQueryDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<TimelineDto> {
    return this.analytics.timeline(id, user, query);
  }

  @Get('assignments/:id/analytics/export')
  @Roles(Role.TEACHER)
  @ApiOperation({
    summary: "Download an assignment's analytics as a CSV file",
    description:
      'One row per student, with the grade, attempts and minutes of each step.',
  })
  @ApiParam({ name: 'id', description: 'The ID of the assignment' })
  @ApiProduces('text/csv')
  @ApiResponse({
    status: 200,
    description: 'A CSV file',
    schema: { type: 'string', format: 'binary' },
  })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  async export(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ): Promise<StreamableFile> {
    const { fileName, csv } = await this.analytics.export(id, user);
    return new StreamableFile(Buffer.from(csv, 'utf8'), {
      type: 'text/csv; charset=utf-8',
      disposition: `attachment; filename="${fileName}"`,
    });
  }

  @Get('steps/:id/analytics')
  @Roles(Role.TEACHER)
  @ApiOperation({
    summary: 'How students did on one step: attempts, time and feedback',
  })
  @ApiParam({ name: 'id', description: 'The ID of the step', type: Number })
  @ApiResponse({ status: 200, type: StepAnalyticsDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  step(
    @Param('id', ParseIntPipe) id: number,
    @Query() query: AnalyticsQueryDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<StepAnalyticsDto> {
    return this.analytics.step(id, user, query.timeZone);
  }

  @Post('steps/:id/activity')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Add active time to your total for a step',
    description:
      "Sent by the student's assignment page. Does nothing for anyone who isn't a student of the course.",
  })
  @ApiParam({ name: 'id', description: 'The ID of the step', type: Number })
  @ApiResponse({ status: 204 })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  @ApiResponse({ status: 401, type: ErrorResponseDto })
  recordActivity(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: RecordStepActivityDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<void> {
    return this.data.recordActivity(user.id, id, body.seconds);
  }
}
