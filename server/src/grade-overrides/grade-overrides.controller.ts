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
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import { SetGradeOverrideDto } from './dto/grade-override.dto';
import { GradeOverridesService } from './grade-overrides.service';

/** Only the course's teacher: CourseRoles without a role leaves TAs out. */
@Controller()
@CourseRoles()
@ApiParam({ name: 'id', type: Number })
@ApiParam({ name: 'studentId', type: Number })
@ApiResponse({ status: 204 })
@ApiResponse({ status: 403, type: ErrorResponseDto })
@ApiResponse({ status: 404, type: ErrorResponseDto })
export class GradeOverridesController {
  constructor(private readonly gradeOverrides: GradeOverridesService) {}

  @Put('steps/:id/students/:studentId/grade-override')
  @HttpCode(204)
  @ApiOperation({
    summary: "Set a student's grade on a step, whatever their attempts earned",
  })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  setForStep(
    @Param('id', ParseIntPipe) id: number,
    @Param('studentId', ParseIntPipe) studentId: number,
    @Body() { grade }: SetGradeOverrideDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<void> {
    return this.gradeOverrides.setForStep(id, studentId, grade, user);
  }

  @Delete('steps/:id/students/:studentId/grade-override')
  @HttpCode(204)
  @ApiOperation({ summary: "Go back to the grade the student's work earned" })
  clearForStep(
    @Param('id', ParseIntPipe) id: number,
    @Param('studentId', ParseIntPipe) studentId: number,
  ): Promise<void> {
    return this.gradeOverrides.clearForStep(id, studentId);
  }

  @Put('assignments/:id/students/:studentId/grade-override')
  @HttpCode(204)
  @ApiOperation({
    summary:
      "Set a student's grade on an assignment, whatever its steps add up to",
  })
  @ApiResponse({ status: 400, type: ErrorResponseDto })
  setForAssignment(
    @Param('id', ParseIntPipe) id: number,
    @Param('studentId', ParseIntPipe) studentId: number,
    @Body() { grade }: SetGradeOverrideDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<void> {
    return this.gradeOverrides.setForAssignment(id, studentId, grade, user);
  }

  @Delete('assignments/:id/students/:studentId/grade-override')
  @HttpCode(204)
  @ApiOperation({ summary: 'Go back to the sum of the step grades' })
  clearForAssignment(
    @Param('id', ParseIntPipe) id: number,
    @Param('studentId', ParseIntPipe) studentId: number,
  ): Promise<void> {
    return this.gradeOverrides.clearForAssignment(id, studentId);
  }
}
