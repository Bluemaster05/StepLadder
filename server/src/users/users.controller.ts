import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Patch,
  ParseIntPipe,
  Query,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { CreateTeacherDto } from './dto/create-teacher.dto';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserRolesDto } from './dto/update-user-roles.dto';
import { UserListResponseDto, UsersQueryDto } from './dto/user-list.dto';
import { ApiOperation, ApiParam, ApiResponse } from '@nestjs/swagger';
import { UserResponseDto } from './dto/user-response.dto';
import { Roles } from '../auth/roles.decorator';
import { Role } from './enums/role.enum';
import { ErrorResponseDto } from '../common/dto/error-response.dto';
import { CurrentUser } from '../common/decorators/currentUser.decorator';
import { type JwtPayload } from '../common/types/JwtPayload.interface';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Post()
  @Roles(Role.PLATFORM_ADMIN)
  @ApiOperation({ summary: 'Create a user with the given account roles' })
  @ApiResponse({
    status: 201,
    description: 'User created successfully',
    type: UserResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'Bad Request. Invalid input, or roles other than one role or TEACHER and PLATFORM_ADMIN together.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only platform admins can create users.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description: 'Conflict. User with this email already exists.',
    type: ErrorResponseDto,
  })
  async create(@Body() createUserDto: CreateUserDto) {
    return await this.usersService.create(
      createUserDto.email,
      createUserDto.password,
      createUserDto.roles,
    );
  }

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
  // Teachers look up students to enroll; platform admins manage accounts
  @Roles(Role.TEACHER, Role.PLATFORM_ADMIN)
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
    description: 'Forbidden. Only teachers and platform admins can view users.',
    type: ErrorResponseDto,
  })
  async findAll() {
    return await this.usersService.findAll();
  }

  // Declared before :id so "search" isn't read as an id
  @Get('search')
  @Roles(Role.PLATFORM_ADMIN)
  @ApiOperation({
    summary: 'Search users a page at a time, with counts per role',
  })
  @ApiResponse({
    status: 200,
    description: 'One page of users in email order',
    type: UserListResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Bad Request. Invalid query.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only platform admins can search users.',
    type: ErrorResponseDto,
  })
  async search(@Query() query: UsersQueryDto) {
    return await this.usersService.findPage(query);
  }

  @Get(':id')
  @Roles(Role.TEACHER, Role.PLATFORM_ADMIN)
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
    description:
      'Forbidden. Only teachers and platform admins can view a user.',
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

  @Patch(':id/roles')
  @Roles(Role.PLATFORM_ADMIN)
  @ApiOperation({ summary: "Set a user's account roles" })
  @ApiParam({
    name: 'id',
    description: 'The ID of the user to update',
    type: Number,
  })
  @ApiResponse({
    status: 200,
    description: 'The updated user',
    type: UserResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'Bad Request. The roles must be one role, or TEACHER and PLATFORM_ADMIN together.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Unauthorized.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden. Only platform admins can change roles.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified user does not exist.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description:
      'Conflict. Admins cannot remove their own admin role, and a user in courses cannot stop or start being a student.',
    type: ErrorResponseDto,
  })
  async updateRoles(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateUserRolesDto: UpdateUserRolesDto,
    @CurrentUser() currentUser: JwtPayload,
  ) {
    return await this.usersService.updateRoles(
      id,
      updateUserRolesDto.roles,
      currentUser,
    );
  }

  @Delete(':id')
  @Roles(Role.PLATFORM_ADMIN)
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
    description: 'Forbidden. Only platform admins can delete users.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Not Found. The specified user does not exist.',
    type: ErrorResponseDto,
  })
  @ApiResponse({
    status: 409,
    description:
      'Conflict. Admins cannot delete their own account, or the user still has data that blocks deletion.',
    type: ErrorResponseDto,
  })
  async remove(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() currentUser: JwtPayload,
  ) {
    return await this.usersService.remove(id, currentUser);
  }
}
