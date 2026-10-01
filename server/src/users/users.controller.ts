import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  ParseIntPipe,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { CreateTeacherDto } from './dto/create-teacher.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { UserResponseDto } from './dto/user-response.dto';
import { Roles } from '../auth/roles.decorator';
import { Role } from './enums/role.enum';
import { ErrorResponseDto } from '../common/dto/error-response.dto';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) { }

  @Post('teacher')
  @Roles(Role.PLATFORM_ADMIN)
  @ApiOperation({ summary: 'Create a new teacher' })
  @ApiResponse({
    status: 201,
    description: 'Teacher created successfully',
    type: UserResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request. Invalid input data.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only platform admins can create teachers.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Conflict. User with this email already exists.',
    type: ErrorResponseDto,
  })
  async createTeacher(@Body() createTeacherDto: CreateTeacherDto) {
    return await this.usersService.createTeacher(createTeacherDto);
  }

  @Get()
  @Roles(Role.TEACHER)
  @ApiOperation({ summary: 'Get all users' })
  @ApiResponse({
    status: 200,
    description: 'List of users',
    type: [UserResponseDto],
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required to view users.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only teachers can view users.',
    type: ErrorResponseDto,
  })
  async findAll() {
    return await this.usersService.findAll();
  }

  @Get('course/:courseId')
  @Roles(Role.TEACHER)
  @ApiOperation({ summary: 'Get all users in a specific course' })
  @ApiResponse({
    status: 200,
    description: 'List of users in the course',
    type: [UserResponseDto],
  })
  @ApiResponse({
    status: 401,
    description:
      'Unauthorized. Authentication is required to view users in a course.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only teachers can view users in a course.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified course does not exist.',
    type: ErrorResponseDto,
  })
  @ApiParam({
    name: 'courseId',
    description: 'The ID of the course to retrieve users from',
    type: Number,
  })
  async findAllInCourse(courseId: number) {
    // return this.usersService.findAllInCourse(courseId);
    return null; // Placeholder until the service method is implemented
  }

  @Get(':id')
  @Roles(Role.TEACHER)
  @ApiOperation({ summary: 'Get a user by ID' })
  @ApiParam({
    name: 'id',
    description: 'The ID of the user to retrieve',
    type: Number,
  })
  @ApiResponse({ status: 200, description: 'The user', type: UserResponseDto })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required to view a user.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only teachers can view a user.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified user does not exist.',
    type: ErrorResponseDto,
  })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return await this.usersService.findOne(id);
  }

  // Updating a users may not make sense
  // @Patch(':id')
  // @ApiOperation({ summary: 'Update a user' })
  // @ApiParam({ name: 'id', description: 'The ID of the user to update', type: Number })
  // @ApiResponse({ status: 200, description: 'The updated user', type: UserResponseDto })
  // async update(@Param('id', ParseIntPipe) id: number, @Body() updateUserDto: UpdateUserDto) {
  //   return await this.usersService.update(id, updateUserDto);
  // }

  @Delete(':id')
  @Roles(Role.TEACHER)
  @ApiOperation({ summary: 'Delete a user' })
  @ApiParam({
    name: 'id',
    description: 'The ID of the user to delete',
    type: Number,
  })
  @ApiResponse({
    status: 200,
    description: 'The user was deleted',
    type: UserResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized. Authentication is required to delete a user.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only teachers can delete users.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified user does not exist.',
    type: ErrorResponseDto,
  })
  async remove(@Param('id', ParseIntPipe) id: number) {
    return await this.usersService.remove(id);
  }
}
