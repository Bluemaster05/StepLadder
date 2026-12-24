import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  ParseIntPipe,
  Query,
} from '@nestjs/common';
import { AssignmentsService } from './assignments.service';
import { CreateAssignmentDto } from './dto/create-assignment.dto';
import { UpdateAssignmentDto } from './dto/update-assignment.dto';
import { CourseRoles } from '../auth/course-roles.decorator';
import { CourseMembershipRole } from '../courses/enums/course-membership-role.enum';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { type JwtPayload } from '../common/types/JwtPayload.interface';
import {
  CourseIdQueryDto,
  MyProgressDto,
  MyProgressQueryDto,
  StudentCourseProgressDto,
} from './dto/progress-summary.dto';
import { AssignmentQueryDto } from './dto/query-assignment.dto';
import { ApiBody, ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AssignmentResponseDto } from './dto/assignment-response.dto';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { Roles } from '../auth/roles.decorator';
import { Role } from '../users/enums/role.enum';
import { AssignmentStudentBreakdownDto } from './dto/assignment-student-breakdown.dto';
import { StudentAssignmentProgressResponseDto } from './dto/student-assignment-progress.dto';

@Controller('assignments')
export class AssignmentsController {
  constructor(private readonly assignmentsService: AssignmentsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a new assignment' })
  @ApiBody({
    description: 'The data for creating a new assignment',
    type: CreateAssignmentDto,
  })
  @ApiResponse({
    status: 201,
    description: 'The assignment has been successfully created.',
    type: AssignmentResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request. The request data is invalid.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description:
      'Unauthorized. The user must be authenticated to create an assignment.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden. The user does not have permission to create an assignment.',
    type: ErrorResponseDto,
  })
  @Roles(Role.TEACHER)
  create(
    @Body() createAssignmentDto: CreateAssignmentDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.assignmentsService.create(createAssignmentDto, user);
  }

  @Get()
  @ApiOperation({
    summary: 'Get all assignments, optionally filtered by course ID',
  })
  @ApiResponse({
    status: 200,
    description: 'List of all assignments',
    type: [AssignmentResponseDto],
  })
  @ApiResponse({
    status: 401,
    description:
      'Unauthorized. The user must be authenticated to view assignments.',
    type: ErrorResponseDto,
  })
  findAll(@CurrentUser() user: JwtPayload, @Query() query: AssignmentQueryDto) {
    return this.assignmentsService.findAll(user, query.courseId);
  }

  @Get('progress')
  @ApiOperation({
    summary:
      'Your progress on each published assignment in the courses you take as a student',
  })
  @ApiResponse({ status: 200, type: MyProgressDto })
  myProgress(
    @CurrentUser() user: JwtPayload,
    @Query() query: MyProgressQueryDto,
  ): Promise<MyProgressDto> {
    return this.assignmentsService.getMyProgress(user, query.courseId);
  }

  @Get('students/:studentId/progress')
  @ApiOperation({
    summary: "One student's progress on every assignment of a course",
  })
  @ApiParam({ name: 'studentId', type: Number })
  @ApiResponse({ status: 200, type: StudentCourseProgressDto })
  @ApiResponse({ status: 403, type: ErrorResponseDto })
  @ApiResponse({ status: 404, type: ErrorResponseDto })
  studentCourseProgress(
    @Param('studentId', ParseIntPipe) studentId: number,
    @Query() query: CourseIdQueryDto,
    @CurrentUser() user: JwtPayload,
  ): Promise<StudentCourseProgressDto> {
    return this.assignmentsService.getStudentCourseProgress(
      query.courseId,
      studentId,
      user,
    );
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a specific assignment by ID' })
  @ApiParam({
    name: 'id',
    description: 'The ID of the assignment',
    type: Number,
  })
  @ApiResponse({
    status: 200,
    description: 'The requested assignment',
    type: AssignmentResponseDto,
  })
  @ApiResponse({
    status: 401,
    description:
      'Unauthorized. The user must be authenticated to view the assignment.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description:
      'Not Found. The assignment with the specified ID does not exist.',
    type: ErrorResponseDto,
  })
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.assignmentsService.findOne(id, user);
  }

  @Get(':id/students')
  @ApiOperation({
    summary:
      'Get progress breakdown for all students in the course for this assignment',
  })
  @ApiParam({
    name: 'id',
    description: 'The ID of the assignment',
    type: Number,
  })
  @ApiResponse({
    status: 200,
    description: 'Breakdown per student for this assignment',
    type: [AssignmentStudentBreakdownDto],
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden. Only teachers and teaching assistants of this course can view student progress.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description:
      'Not Found. The assignment with the specified ID does not exist.',
    type: ErrorResponseDto,
  })
  @CourseRoles(CourseMembershipRole.TEACHING_ASSISTANT)
  getStudentBreakdown(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.assignmentsService.getStudentBreakdown(id, user);
  }

  @Get(':id/students/:studentId/steps')
  @ApiOperation({
    summary:
      'Get all steps and progress information for a specific student on this assignment',
  })
  @ApiParam({
    name: 'id',
    description: 'The ID of the assignment',
    type: Number,
  })
  @ApiParam({
    name: 'studentId',
    description: 'The ID of the student',
    type: Number,
  })
  @ApiResponse({
    status: 200,
    description: 'Detailed steps and progress for the student',
    type: StudentAssignmentProgressResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden. Only teachers and teaching assistants of this course can view student steps.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The assignment or student does not exist.',
    type: ErrorResponseDto,
  })
  @CourseRoles(CourseMembershipRole.TEACHING_ASSISTANT)
  getStudentSteps(
    @Param('id', ParseIntPipe) id: number,
    @Param('studentId', ParseIntPipe) studentId: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.assignmentsService.getStudentSteps(id, studentId, user);
  }

  @Get(':id/students/:studentId')
  @CourseRoles(CourseMembershipRole.TEACHING_ASSISTANT)
  getStudentStepsAlias(
    @Param('id', ParseIntPipe) id: number,
    @Param('studentId', ParseIntPipe) studentId: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.assignmentsService.getStudentSteps(id, studentId, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an existing assignment' })
  @ApiParam({
    name: 'id',
    description: 'The ID of the assignment to update',
    type: Number,
  })
  @ApiBody({
    description: 'The data for updating the assignment',
    type: UpdateAssignmentDto,
  })
  @ApiResponse({
    status: 200,
    description: 'The assignment has been successfully updated.',
    type: AssignmentResponseDto,
  })
  @ApiResponse({
    status: 401,
    description:
      'Unauthorized. The user must be authenticated to update the assignment.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden. The user does not have permission to update the assignment.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description:
      'Not Found. The assignment with the specified ID does not exist.',
    type: ErrorResponseDto,
  })
  @CourseRoles(CourseMembershipRole.TEACHING_ASSISTANT)
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateAssignmentDto: UpdateAssignmentDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.assignmentsService.update(id, updateAssignmentDto, user);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete an existing assignment' })
  @ApiParam({
    name: 'id',
    description: 'The ID of the assignment to delete',
    type: Number,
  })
  @ApiResponse({
    status: 200,
    description: 'The assignment has been successfully deleted.',
    type: AssignmentResponseDto,
  })
  @ApiResponse({
    status: 401,
    description:
      'Unauthorized. The user must be authenticated to delete the assignment.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description:
      'Forbidden. The user does not have permission to delete the assignment.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description:
      'Not Found. The assignment with the specified ID does not exist.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description:
      'Conflict. The assignment cannot be deleted because it has associated submissions.',
    type: ErrorResponseDto,
  })
  @CourseRoles(CourseMembershipRole.TEACHING_ASSISTANT)
  remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.assignmentsService.remove(id, user);
  }
}
