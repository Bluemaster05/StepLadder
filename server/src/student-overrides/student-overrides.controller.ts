import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Param,
  ParseIntPipe,
  Put,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { CourseRoles } from '../auth/course-roles.decorator';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import {
  SetAttemptOverrideDto,
  SetDueDateOverrideDto,
} from './dto/student-override.dto';
import { StudentOverridesService } from './student-overrides.service';

/** Only the course's teacher, unless a route names more: CourseRoles without a role leaves TAs out. */
@Controller()
@CourseRoles()
@ApiParam({ name: 'id', type: Number })
@ApiParam({ name: 'studentId', type: Number })
@ApiResponse({ status: 204 })
@ApiResponse({ status: 403, type: ErrorResponseDto })
@ApiResponse({ status: 404, type: ErrorResponseDto })
export class StudentOverridesController {
  constructor(private readonly studentOverrides: StudentOverridesService) {}

  @Put('steps/:id/students/:studentId/attempt-override')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Grant a student extra attempts on a step with an attempt limit',
  })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  setExtraAttempts(
    @Param('id', ParseIntPipe) id: number,
    @Param('studentId', ParseIntPipe) studentId: number,
    @Body() { extraAttempts }: SetAttemptOverrideDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<void> {
    return this.studentOverrides.setExtraAttempts(
      id,
      studentId,
      extraAttempts,
      user,
    );
  }

  @Delete('steps/:id/students/:studentId/attempt-override')
  @HttpCode(204)
  @ApiOperation({
    summary: "Remove a student's extra attempts on a step",
  })
  clearExtraAttempts(
    @Param('id', ParseIntPipe) id: number,
    @Param('studentId', ParseIntPipe) studentId: number,
  ): Promise<void> {
    return this.studentOverrides.clearExtraAttempts(id, studentId);
  }

  @Delete('steps/:id/students/:studentId/cooldown')
  @CourseRoles(CourseMembershipRole.TEACHING_ASSISTANT)
  @HttpCode(204)
  @ApiOperation({
    summary:
      "End a student's current resubmission cooldown on a step, so they can submit again now",
  })
  resetCooldown(
    @Param('id', ParseIntPipe) id: number,
    @Param('studentId', ParseIntPipe) studentId: number,
  ): Promise<void> {
    return this.studentOverrides.resetCooldown(id, studentId);
  }

  @Put('assignments/:id/students/:studentId/due-date-override')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Set a custom or extended due date for a student on an assignment',
  })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  setDueDate(
    @Param('id', ParseIntPipe) id: number,
    @Param('studentId', ParseIntPipe) studentId: number,
    @Body() { dueDate }: SetDueDateOverrideDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<void> {
    return this.studentOverrides.setDueDate(id, studentId, dueDate, user);
  }

  @Delete('assignments/:id/students/:studentId/due-date-override')
  @HttpCode(204)
  @ApiOperation({
    summary: "Remove a student's custom due date on an assignment",
  })
  clearDueDate(
    @Param('id', ParseIntPipe) id: number,
    @Param('studentId', ParseIntPipe) studentId: number,
  ): Promise<void> {
    return this.studentOverrides.clearDueDate(id, studentId);
  }
}
