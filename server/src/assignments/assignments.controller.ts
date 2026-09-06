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
import { AssignmentQueryDto } from './dto/query-assignment.dto';
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
} from '@nestjs/swagger';
import { AssignmentResponseDto } from './dto/assignment-response.dto';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { Roles } from '../auth/roles.decorator';
import { Role } from '../users/enums/role.enum';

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
